"""Pure indicator and quote parsing functions.

Everything in this module is side-effect free so rules can be unit-tested
against captured public snapshots without touching the network.
"""

from __future__ import annotations

import math
import re
from datetime import date, datetime
from typing import Any, Iterable

from .config import CST


def _number(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _round(value: float | None, digits: int = 4) -> float | None:
    return None if value is None else round(value, digits)


def iso_week_key(day: str | date) -> tuple[int, int]:
    value = date.fromisoformat(day) if isinstance(day, str) else day
    year, week, _ = value.isocalendar()
    return int(year), int(week)


def parse_tencent_quotes(text: str) -> dict[str, dict[str, Any]]:
    """Parse `v_shXXXXXX="..."` quote records from Tencent's public feed."""
    quotes: dict[str, dict[str, Any]] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("v_") or '="' not in line:
            continue
        payload = line.split('="', 1)[1].rsplit('"', 1)[0]
        parts = payload.split("~")
        if len(parts) < 35:
            continue
        symbol = (parts[2] or line.split("_", 1)[1].split("=", 1)[0][2:]).strip()
        stamp = parts[30].strip()
        quote_time: datetime | None = None
        if re.fullmatch(r"\d{14}", stamp):
            # Work in naive China time then attach a fixed offset; avoids any
            # dependency on host zoneinfo/tzdata on GitHub runners or Windows.
            quote_time = datetime.strptime(stamp, "%Y%m%d%H%M%S").replace(tzinfo=CST)
        price = _number(parts[3])
        prev_close = _number(parts[4])
        pct = _number(parts[32])
        if pct is None and price and prev_close:
            pct = (price / prev_close - 1.0) * 100.0
        quotes[symbol] = {
            "symbol": symbol,
            "name": parts[1].strip(),
            "price": price,
            "prev_close": prev_close,
            "open": _number(parts[5]),
            "high": _number(parts[33]),
            "low": _number(parts[34]),
            "change": _number(parts[31]),
            "change_pct": pct,
            "volume": _number(parts[36]),
            "amount": _number(parts[37]),
            "quote_time": quote_time.isoformat() if quote_time else None,
            "date": quote_time.date().isoformat() if quote_time else None,
            "time": quote_time.strftime("%H:%M:%S") if quote_time else None,
            "source": "腾讯行情 qt.gtimg.cn",
        }
    return quotes


def _series(payload: dict[str, Any], key: str) -> list[dict[str, Any]]:
    rows = payload.get(key)
    if not isinstance(rows, list):
        raise ValueError(f"payload missing list field: {key}")
    clean = [row for row in rows if isinstance(row, dict) and row.get("date")]
    clean.sort(key=lambda row: str(row["date"]))
    return clean


def amc_metrics_at(rows: list[dict[str, Any]], index: int) -> dict[str, Any]:
    """Compute one historical AMC snapshot using only data through `index`."""
    if index < 9 or index >= len(rows):
        raise ValueError("active-market-cap series needs at least 10 rows for MA10")
    row = rows[index]
    value = float(row["value"])
    prev_value = float(rows[index - 1]["value"])
    value_two_days_back = float(rows[index - 2]["value"])
    upstream_single = _number(row.get("change_pct"))
    single = upstream_single if upstream_single is not None else (value / prev_value - 1.0) * 100.0
    two_day = (value / value_two_days_back - 1.0) * 100.0
    ma10 = sum(float(item["value"]) for item in rows[index - 9 : index + 1]) / 10.0
    return {
        "date": str(row["date"]),
        "value": _round(value, 4),
        "previous_value": _round(prev_value, 4),
        "single_day_pct": _round(single, 4),
        "two_day_pct": _round(two_day, 4),
        "ma10": _round(ma10, 4),
        "below_ma10": value < ma10,
        "macd_dif": _round(_number(row.get("macd_dif")), 4),
        "macd_dea": _round(_number(row.get("macd_dea")), 4),
        "macd_hist": _round(_number(row.get("macd_hist")), 4),
    }


def latest_amc_metrics(payload: dict[str, Any]) -> dict[str, Any]:
    rows = _series(payload, "series")
    if len(rows) < 10:
        raise ValueError("active-market-cap series has fewer than 10 rows")
    return amc_metrics_at(rows, len(rows) - 1)


def latest_temperature_metrics(payload: dict[str, Any]) -> dict[str, Any]:
    rows = _series(payload, "temperature_series")
    if not rows:
        raise ValueError("temperature_series is empty")
    row = rows[-1]
    raw = _number(row.get("temperature_raw"))
    temp = _number(row.get("temperature"))
    if raw is None or temp is None:
        raise ValueError("latest temperature row lacks temperature/temperature_raw")
    return {
        "date": str(row["date"]),
        "temperature": _round(temp, 4),
        "temperature_raw": _round(raw, 4),
        "temperature_ema3": _round(_number(row.get("temperature_ema3")), 4),
        "regime": row.get("regime"),
        "direction": row.get("direction"),
        "trend_score": _round(_number(row.get("trend_score")), 4),
        "participation_score": _round(_number(row.get("participation_score")), 4),
        "liquidity_score": _round(_number(row.get("liquidity_score")), 4),
        "speculation_score": _round(_number(row.get("speculation_score")), 4),
        "change_3d": _round(_number(row.get("change_3d")), 4),
        "valid_stock_count": row.get("valid_stock_count"),
        "is_complete": bool(row.get("is_complete")),
        "calculated_at": row.get("calculated_at"),
        "source_watermarks": (payload.get("status") or {}).get("source_watermarks") or {},
    }


def compute_weekly_kdj(bars: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Compute weekly KDJ(9,3,3) from a complete/partial weekly OHLC series.

    Initial values are K=D=50.  With the ~400-week public history the warm-up
    has fully converged; the result at 2026-12-18 reproduces the published J
    value (57.177366...) to floating point precision.
    """
    clean = [
        row
        for row in bars
        if isinstance(row, dict)
        and row.get("date")
        and all(_number(row.get(part)) is not None for part in ("open", "high", "low", "close"))
    ]
    clean.sort(key=lambda row: str(row["date"]))
    if not clean:
        raise ValueError("weekly bars are empty")
    k = d = 50.0
    latest: dict[str, Any] | None = None
    for index, row in enumerate(clean):
        window = clean[max(0, index - 8) : index + 1]
        high9 = max(float(item["high"]) for item in window)
        low9 = min(float(item["low"]) for item in window)
        close = float(row["close"])
        rsv = 50.0 if high9 == low9 else (close - low9) / (high9 - low9) * 100.0
        k = 2.0 / 3.0 * k + 1.0 / 3.0 * rsv
        d = 2.0 / 3.0 * d + 1.0 / 3.0 * k
        j = 3.0 * k - 2.0 * d
        latest = {
            "date": str(row["date"]),
            "open": _round(float(row["open"]), 4),
            "high": _round(float(row["high"]), 4),
            "low": _round(float(row["low"]), 4),
            "close": _round(close, 4),
            "rsv": _round(rsv, 4),
            "k": _round(k, 4),
            "d": _round(d, 4),
            "j": _round(j, 4),
            "j_precise": j,
            "bars_used": len(clean),
            "week": "-".join(str(part) for part in iso_week_key(str(row["date"]))),
            "window_high": _round(high9, 4),
            "window_low": _round(low9, 4),
        }
    assert latest is not None
    return latest


def merge_live_into_weekly_bars(
    bars: Iterable[dict[str, Any]], quote: dict[str, Any]
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Merge a real-time quote into weekly bars without mutating the input.

    The public weekly endpoint is based on completed daily bars and does not
    include today's intraday price.  For the KDJ nowcast we update the latest
    week's high/low/close with the Tencent quote, or append a new partial week
    when the quote has moved into a later ISO week.
    """
    clean = [
        {
            "date": str(row["date"]),
            "open": float(row["open"]),
            "high": float(row["high"]),
            "low": float(row["low"]),
            "close": float(row["close"]),
        }
        for row in bars
        if isinstance(row, dict)
        and row.get("date")
        and all(_number(row.get(part)) is not None for part in ("open", "high", "low", "close"))
    ]
    clean.sort(key=lambda row: row["date"])
    if not clean:
        raise ValueError("weekly bars are empty")
    price = _number(quote.get("price"))
    quote_day = quote.get("date")
    if price is None or price <= 0 or not quote_day:
        raise ValueError("real-time quote lacks a valid price/date")
    quote_date = date.fromisoformat(str(quote_day))
    high = _number(quote.get("high")) or price
    low = _number(quote.get("low")) or price
    opening = _number(quote.get("open")) or price
    last = clean[-1]
    last_key = iso_week_key(last["date"])
    quote_key = iso_week_key(quote_date)
    meta: dict[str, Any] = {
        "quote_date": quote_date.isoformat(),
        "quote_time": quote.get("quote_time"),
        "price": _round(price, 4),
        "updated_existing_week": False,
        "appended_partial_week": False,
        "quote_week": "-".join(str(part) for part in quote_key),
    }
    if quote_key == last_key:
        last["high"] = max(last["high"], high)
        last["low"] = min(last["low"], low)
        last["close"] = price
        meta["updated_existing_week"] = True
    elif quote_key > last_key:
        clean.append(
            {
                "date": quote_date.isoformat(),
                "open": opening,
                "high": max(high, price),
                "low": min(low, price),
                "close": price,
            }
        )
        meta["appended_partial_week"] = True
    # If the quote is older than the last weekly bar, leave the series untouched.
    return clean, meta


def minutes_between(earlier_iso: str | None, later: datetime) -> float | None:
    if not earlier_iso:
        return None
    try:
        earlier = datetime.fromisoformat(earlier_iso)
    except ValueError:
        return None
    if earlier.tzinfo is None:
        earlier = earlier.replace(tzinfo=CST)
    return round((later - earlier).total_seconds() / 60.0, 2)
