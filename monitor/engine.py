"""Strategy signal evaluation and report snapshot assembly."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from .config import CST, SOURCE_URLS
from .indicators import (
    amc_metrics_at,
    compute_weekly_kdj,
    latest_amc_metrics,
    latest_temperature_metrics,
    merge_live_into_weekly_bars,
    minutes_between,
    _series,
)

GROUP_LABELS = {
    "temperature": "温度计抄底",
    "active_market_cap": "活跃市值",
    "weekly_kdj": "周线 KDJ",
}

ACTION_LABELS = {
    "BUY": "买入触发",
    "SELL": "卖出触发",
    "WAIT": "暂不触发",
    "HOLD": "继续持有",
    "STALE": "数据未更新",
}


def _round(value: float | None, digits: int = 4) -> float | None:
    return None if value is None else round(value, digits)


def _pct(value: float | None, digits: int = 2) -> str:
    return "—" if value is None else f"{value:+.{digits}f}%"


def _num(value: float | None, digits: int = 2) -> str:
    return "—" if value is None else f"{value:,.{digits}f}"


def _quote_brief(quote: dict[str, Any] | None) -> dict[str, Any] | None:
    if not quote:
        return None
    return {
        "symbol": quote.get("symbol"),
        "name": quote.get("name"),
        "price": quote.get("price"),
        "prev_close": quote.get("prev_close"),
        "change_pct": _round(quote.get("change_pct"), 4),
        "quote_time": quote.get("quote_time"),
        "date": quote.get("date"),
    }


def _base_result(card: dict[str, Any], group_key: str, kind: str, state: str) -> dict[str, Any]:
    normalized_state = "holding" if state == "holding" else "cash"
    return {
        "id": card.get("id"),
        "name": card.get("name"),
        "instrument_name": card.get("instrument_name"),
        "group_key": group_key,
        "group_label": GROUP_LABELS[group_key],
        "kind": kind,
        "threshold": card.get("threshold"),
        "execution": card.get("execution"),
        "state": normalized_state,
        "state_label": "持仓" if normalized_state == "holding" else "空仓",
        "state_date": (card.get("latest") or {}).get("date"),
        "state_source": "公开策略卡片 latest（上一交易日收盘口径）",
        "latest_signal": (card.get("latest") or {}).get("signal"),
        "latest_position": (card.get("latest") or {}).get("position"),
        "action": "WAIT",
        "action_label": ACTION_LABELS["WAIT"],
        "triggered": False,
        "buy_trigger": False,
        "sell_trigger": False,
        "buy_condition": False,
        "sell_condition": False,
        "reason": "",
        "warning": None,
        "quote": None,
    }


def _set_action(result: dict[str, Any], action: str) -> None:
    result["action"] = action
    result["action_label"] = ACTION_LABELS[action]
    result["buy_trigger"] = action == "BUY"
    result["sell_trigger"] = action == "SELL"
    result["triggered"] = action in {"BUY", "SELL"}


def evaluate_temperature(
    card: dict[str, Any],
    metrics: dict[str, Any],
    quotes: dict[str, dict[str, Any]],
    trade_date: str,
) -> dict[str, Any]:
    result = _base_result(card, "temperature", "temperature", (card.get("latest") or {}).get("state", "cash"))
    threshold = float(card.get("threshold", 30))
    raw = float(metrics["temperature_raw"])
    fresh = metrics["date"] == trade_date
    result["threshold"] = threshold
    result["signal_field"] = "temperature_raw"
    result["buy_condition"] = raw < threshold
    result["sell_condition"] = raw > threshold
    result["metrics"] = dict(metrics)
    etf = card.get("etf") or {}
    result["quote"] = _quote_brief(quotes.get(str(etf.get("symbol"))))
    result["reference_price"] = result["quote"]["price"] if result["quote"] else None

    if not fresh:
        _set_action(result, "STALE")
        result["reason"] = f"原始温度最新日期 {metrics['date']} 未更新到交易日 {trade_date}，不生成交易动作"
        result["warning"] = "市场温度数据滞后一天或以上"
        return result

    state = result["state"]
    if state == "cash":
        if result["buy_condition"]:
            _set_action(result, "BUY")
            result["reason"] = f"空仓，且原始温度 {_num(raw)} < 买入阈值 {threshold:g}，触发按当日收盘买入"
        else:
            _set_action(result, "WAIT")
            if raw == threshold:
                result["reason"] = f"空仓，原始温度 {_num(raw)} 正好等于阈值 {threshold:g}；规则为严格低于才买，保持等待"
            else:
                result["reason"] = f"空仓，原始温度 {_num(raw)} 未低于买入阈值 {threshold:g}，继续等待"
    else:
        if result["sell_condition"]:
            _set_action(result, "SELL")
            result["reason"] = f"持仓，且原始温度 {_num(raw)} > 退出阈值 {threshold:g}，触发按当日收盘卖出"
        else:
            _set_action(result, "HOLD")
            result["reason"] = f"持仓，原始温度 {_num(raw)} 未高于退出阈值 {threshold:g}，继续持有"
    return result


def _rotation_ranking(
    card: dict[str, Any],
    quotes: dict[str, dict[str, Any]],
    trade_date: str,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
    rotation = card.get("rotation") or {}
    candidates = rotation.get("candidates") or []
    limit = int(rotation.get("position_limit", 1) or 1)
    rows: list[dict[str, Any]] = []
    for candidate in candidates:
        symbol = str(candidate.get("symbol"))
        quote = quotes.get(symbol)
        tradable = bool(
            quote
            and quote.get("date") == trade_date
            and quote.get("price") is not None
            and float(quote.get("price") or 0) > 0
            and quote.get("change_pct") is not None
        )
        rows.append(
            {
                "symbol": symbol,
                "name": candidate.get("name"),
                "index_name": candidate.get("index_name"),
                "price": quote.get("price") if quote else None,
                "change_pct": _round(quote.get("change_pct"), 4) if quote else None,
                "quote_time": quote.get("quote_time") if quote else None,
                "tradable": tradable,
            }
        )
    rows.sort(
        key=lambda row: (
            0 if row["tradable"] else 1,
            -(row["change_pct"] if row["change_pct"] is not None else -1e9),
            row["symbol"],
        )
    )
    tradable_rows = [row for row in rows if row["tradable"]]
    selected = tradable_rows[:limit] if len(tradable_rows) >= limit else []
    selected_symbols = {row["symbol"] for row in selected}
    for rank, row in enumerate(rows, start=1):
        row["rank"] = rank if row["tradable"] else None
        row["selected"] = row["symbol"] in selected_symbols
    return rows, selected, limit


def evaluate_amc(
    card: dict[str, Any],
    metrics: dict[str, Any],
    quotes: dict[str, dict[str, Any]],
    trade_date: str,
) -> dict[str, Any]:
    is_rotation = bool(card.get("rotation"))
    kind = "rotation" if is_rotation else "amc_etf"
    result = _base_result(
        card, "active_market_cap", kind, (card.get("latest") or {}).get("state", "cash")
    )
    threshold = float(card.get("threshold", 4))
    single = float(metrics["single_day_pct"])
    two_day = float(metrics["two_day_pct"])
    entry = (single >= threshold - 1e-9) or (two_day >= threshold - 1e-9)
    exit_condition = bool(metrics["below_ma10"])
    fresh = metrics["date"] == trade_date
    result["threshold"] = threshold
    result["metrics"] = dict(metrics)
    result["buy_condition"] = entry
    result["sell_condition"] = exit_condition

    if is_rotation:
        ranking, selected, limit = _rotation_ranking(card, quotes, trade_date)
        result["ranking"] = ranking
        result["selected_symbols"] = [row["symbol"] for row in selected]
        result["selected_label"] = "、".join(f"{row['name']}({row['symbol']})" for row in selected)
        result["position_limit"] = limit
        result["weight_per_selected"] = _round(1.0 / limit, 4) if selected else None
        result["quote"] = None
        result["reference_price"] = None
    else:
        etf = card.get("etf") or {}
        result["quote"] = _quote_brief(quotes.get(str(etf.get("symbol"))))
        result["reference_price"] = result["quote"]["price"] if result["quote"] else None

    if not fresh:
        _set_action(result, "STALE")
        result["reason"] = f"活跃市值最新日期 {metrics['date']} 未更新到交易日 {trade_date}，不生成交易动作"
        result["warning"] = "活跃市值数据滞后一天或以上"
        return result

    hit_text = []
    if single >= threshold - 1e-9:
        hit_text.append(f"单日 {_pct(single)} ≥ {threshold:g}%")
    if two_day >= threshold - 1e-9:
        hit_text.append(f"两日累计 {_pct(two_day)} ≥ {threshold:g}%")
    miss_text = f"单日 {_pct(single)}、两日累计 {_pct(two_day)} 均未达到 {threshold:g}%"
    entry_text = "；".join(hit_text) if hit_text else miss_text
    ma_text = f"活跃市值 {_num(float(metrics['value']), 0)}"
    ma_compare = (
        f"{ma_text} < MA10 {_num(float(metrics['ma10']), 2)}"
        if exit_condition
        else f"{ma_text} ≥ MA10 {_num(float(metrics['ma10']), 2)}"
    )

    state = result["state"]
    if state == "cash":
        if entry:
            if is_rotation:
                limit = result["position_limit"]
                if len(result["selected_symbols"]) >= limit:
                    _set_action(result, "BUY")
                    weight_text = f"各 {100.0 / limit:.0f}%" if limit > 1 else "100%"
                    result["reason"] = (
                        f"空仓，{entry_text}，触发买入；当日可交易涨幅排序前 {limit}："
                        f"{result['selected_label']}（{weight_text}）"
                    )
                else:
                    _set_action(result, "WAIT")
                    result["reason"] = (
                        f"空仓，{entry_text}，但可交易候选仅 {len(result['selected_symbols'])} 只，"
                        f"不足 {limit} 只，规则要求空仓等待"
                    )
            else:
                _set_action(result, "BUY")
                result["reason"] = f"空仓，{entry_text}，触发按当日收盘买入"
        else:
            _set_action(result, "WAIT")
            extra = f"；{ma_compare}（跌破条件已成立，但空仓不产生卖出）" if exit_condition else ""
            result["reason"] = f"空仓，未触发买入：{miss_text}{extra}"
    else:
        if exit_condition:
            _set_action(result, "SELL")
            result["reason"] = f"持仓，且 {ma_compare}，触发按当日收盘卖出"
        else:
            _set_action(result, "HOLD")
            result["reason"] = f"持仓，且 {ma_compare}，继续持有；{entry_text}（持仓期间不换标的）"
    return result


def evaluate_kdj(
    card: dict[str, Any],
    weekly: dict[str, Any],
    live_merge_meta: dict[str, Any],
    quote: dict[str, Any] | None,
    trade_date: str,
) -> dict[str, Any]:
    result = _base_result(card, "weekly_kdj", "weekly_kdj", (card.get("latest") or {}).get("state", "cash"))
    rule = card.get("weekly_kdj") or {}
    entry_level = float(rule.get("entry", 0))
    exit_level = float(rule.get("exit", 100))
    j = float(weekly["j_precise"])
    result["entry_level"] = entry_level
    result["exit_level"] = exit_level
    result["metrics"] = dict(weekly)
    result["metrics"]["live_merge"] = dict(live_merge_meta)
    result["quote"] = _quote_brief(quote)
    result["reference_price"] = result["quote"]["price"] if result["quote"] else None
    result["buy_condition"] = j <= entry_level
    result["sell_condition"] = j >= exit_level
    result["is_nowcast"] = bool(quote and quote.get("date") == trade_date)

    state = result["state"]
    if state == "cash":
        if result["buy_condition"]:
            _set_action(result, "BUY")
            result["reason"] = (
                f"空仓，当周实时预估 J={weekly['j']:.2f} ≤ 买入阈值 {entry_level:g}，"
                "触发本周最后一个交易日按收盘买入"
            )
        else:
            _set_action(result, "WAIT")
            result["reason"] = (
                f"空仓，当周实时预估 J={weekly['j']:.2f} 未 ≤ 买入阈值 {entry_level:g}，继续等待"
            )
    else:
        if result["sell_condition"]:
            _set_action(result, "SELL")
            result["reason"] = (
                f"持仓，当周实时预估 J={weekly['j']:.2f} ≥ 退出阈值 {exit_level:g}，"
                "触发按本周最后交易日收盘卖出"
            )
        else:
            _set_action(result, "HOLD")
            result["reason"] = (
                f"持仓，当周实时预估 J={weekly['j']:.2f} 未 ≥ 退出阈值 {exit_level:g}，继续持有"
            )
    return result


def build_report(
    cards_payload: dict[str, Any],
    amc_payload: dict[str, Any],
    temperature_payload: dict[str, Any],
    weekly_payload: dict[str, Any],
    quotes: dict[str, dict[str, Any]],
    *,
    now: datetime,
    fetched_at: str | None = None,
    forced: bool = False,
) -> dict[str, Any]:
    """Evaluate all 10 strategies and return a JSON-serialisable report."""
    now = now.astimezone(CST) if now.tzinfo else now.replace(tzinfo=CST)
    cards = cards_payload.get("cards") or []
    if not isinstance(cards, list) or not cards:
        raise ValueError("strategies/cards payload contains no cards")
    market_quote = quotes.get("000001")
    if not market_quote:
        raise ValueError("missing SSE composite market clock quote (000001)")
    trade_date = str(market_quote.get("date") or "")
    if not trade_date:
        raise ValueError("market clock quote lacks a date")

    amc_metrics = latest_amc_metrics(amc_payload)
    temp_metrics = latest_temperature_metrics(temperature_payload)

    weekly_bars_raw = weekly_payload.get("bars") or []
    weekly_quote = quotes.get("512890")
    if not weekly_quote:
        raise ValueError("missing live ETF quote for 512890 (weekly KDJ)")
    weekly_merged, merge_meta = merge_live_into_weekly_bars(weekly_bars_raw, weekly_quote)
    weekly_metrics = compute_weekly_kdj(weekly_merged)
    weekly_metrics["live_merge"] = merge_meta

    results: list[dict[str, Any]] = []
    for card in cards:
        cid = str(card.get("id") or "")
        if card.get("weekly_kdj"):
            result = evaluate_kdj(card, weekly_metrics, merge_meta, weekly_quote, trade_date)
        elif card.get("rotation") or cid.startswith("active-market-cap-"):
            result = evaluate_amc(card, amc_metrics, quotes, trade_date)
        else:
            result = evaluate_temperature(card, temp_metrics, quotes, trade_date)
        results.append(result)

    warnings: list[dict[str, str]] = []
    if amc_metrics["date"] != trade_date:
        warnings.append(
            {
                "level": "error",
                "code": "AMC_STALE",
                "message": f"活跃市值最新日期 {amc_metrics['date']} 不是交易日 {trade_date}，6 个活跃市值策略本次不触发。",
            }
        )
    if temp_metrics["date"] != trade_date:
        warnings.append(
            {
                "level": "error",
                "code": "TEMPERATURE_STALE",
                "message": f"市场温度最新日期 {temp_metrics['date']} 不是交易日 {trade_date}，3 个温度计策略本次不触发。",
            }
        )
    temp_age = minutes_between(temp_metrics.get("calculated_at"), now)
    if temp_age is not None and temp_age > 20 and temp_metrics["date"] == trade_date:
        warnings.append(
            {
                "level": "warn",
                "code": "TEMPERATURE_LAG",
                "message": (
                    f"市场温度源计算时间为 {temp_metrics['calculated_at']}，距本次运行约 {temp_age:.0f} 分钟；"
                    "原始温度可能尚未反映 14:30 的盘中变化，请结合行情复核。"
                ),
            }
        )
    quote_age = minutes_between(market_quote.get("quote_time"), now)
    if quote_age is not None and quote_age > 15:
        warnings.append(
            {
                "level": "warn",
                "code": "QUOTE_LAG",
                "message": f"实时行情时间为 {market_quote.get('quote_time')}，距本次运行约 {quote_age:.0f} 分钟。",
            }
        )
    if amc_metrics["date"] == trade_date:
        warnings.append(
            {
                "level": "info",
                "code": "AMC_TIMESTAMP",
                "message": "活跃市值公开接口未提供分时计算时间，仅能确认最新数据日期为当前交易日。",
            }
        )
    for card in cards:
        latest = card.get("latest") or {}
        if latest.get("date") and str(latest.get("date")) >= trade_date:
            warnings.append(
                {
                    "level": "warn",
                    "code": "BASELINE_NOT_PREVIOUS",
                    "message": (
                        f"{card.get('name')}·{card.get('instrument_name')} 的公开最新日期为 {latest.get('date')}，"
                        "不早于行情交易日；持仓基线可能已包含当日收盘结果，请人工复核。"
                    ),
                }
            )

    buy = [row for row in results if row["buy_trigger"]]
    sell = [row for row in results if row["sell_trigger"]]
    waiting = [row for row in results if row["action"] == "WAIT"]
    holding = [row for row in results if row["action"] == "HOLD"]
    stale = [row for row in results if row["action"] == "STALE"]
    report: dict[str, Any] = {
        "schema": "touzikexue-strategy-monitor-report/v1",
        "generated_at": now.isoformat(timespec="seconds"),
        "generated_at_text": now.strftime("%Y-%m-%d %H:%M:%S"),
        "trade_date": trade_date,
        "as_of_quote_time": market_quote.get("quote_time"),
        "forced_run": bool(forced),
        "summary": {
            "strategy_count": len(results),
            "buy_trigger_count": len(buy),
            "sell_trigger_count": len(sell),
            "hold_count": len(holding),
            "wait_count": len(waiting),
            "stale_count": len(stale),
            "buy_trigger_names": [f"{row['name']} · {row['instrument_name']}" for row in buy],
            "sell_trigger_names": [f"{row['name']} · {row['instrument_name']}" for row in sell],
        },
        "market": {
            "sse_composite": _quote_brief(market_quote),
            "is_trading_day": True,
        },
        "indicators": {
            "active_market_cap": amc_metrics,
            "market_temperature": temp_metrics,
            "weekly_kdj_512890": weekly_metrics,
        },
        "strategies": results,
        "warnings": warnings,
        "sources": SOURCE_URLS,
        "disclaimer": (
            "本邮件由公开策略规则与公开/实时行情自动计算，仅用于信息监控与规则复核，不构成投资建议或收益承诺。"
            "触发信号按策略约定的当日/当周收盘价执行口径描述，不等于实际成交价；市场有风险，决策需独立判断。"
        ),
    }
    if fetched_at:
        report["source_fetched_at"] = fetched_at
    return report


def find_indicator_row(report: dict[str, Any], date_prefix: str, list_key: str = "series") -> dict[str, Any]:
    """Test helper: evaluate an AMC snapshot at a historical date from the report inputs."""
    raise NotImplementedError("Use amc_metrics_at directly in tests; reports only contain the latest snapshot.")
