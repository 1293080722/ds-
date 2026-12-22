"""Shared configuration and the small amount of source metadata."""

from __future__ import annotations

import os
from datetime import timedelta, timezone

# China Standard Time has no daylight-saving transitions.
CST = timezone(timedelta(hours=8))

API_BASE = os.environ.get("TOUZIKE_API_BASE", "https://touzikexue.com/api").rstrip("/")
QUOTE_URL = os.environ.get(
    "TOUZIKE_QUOTE_URL",
    "https://qt.gtimg.cn/q=sh000001,sh512890,sh510300,sh588000,sz159915,sh510500,sh512100",
)

# The symbol -> exchange prefix map used by Tencent's public quote endpoint.
QUOTE_SYMBOLS = (
    "000001",
    "512890",
    "510300",
    "588000",
    "159915",
    "510500",
    "512100",
)

API_PATHS = {
    "cards": "/strategies/cards",
    "active_market_cap": "/market-indicators/active-market-cap",
    "temperature": "/market-indicators/temperature",
    "weekly_bars": "/instruments/512890/weekly-bars?limit=1000",
}

SOURCE_URLS = {
    "strategies": "https://touzikexue.com/strategies",
    "strategies_api": f"{API_BASE}/strategies/cards",
    "amc_api": f"{API_BASE}/market-indicators/active-market-cap",
    "temperature_api": f"{API_BASE}/market-indicators/temperature",
    "weekly_bars_api": f"{API_BASE}/instruments/512890/weekly-bars",
    "quotes": "https://qt.gtimg.cn/",
}

SOURCE_WATERMARK_FIELDS = {
    "cards": ("expected_trade_date", "latest.date"),
    "amc": ("series[].date",),
    "temperature": ("calculated_at", "status.source_watermarks", "date"),
    "weekly_bars": ("bars[].date",),
    "quotes": ("quote_time",),
}
