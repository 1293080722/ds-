#!/usr/bin/env python3
"""TouziKexue local clone: static SPA + snapshot market data + local auth/permissions.

Only the Python standard library is required.  The site's public, read-only
market snapshots are served locally; accounts, sessions, memberships, orders,
watchlists, generated research reports and the admin console live in SQLite.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import math
import mimetypes
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
STATIC_DIR = ROOT / "static"
STORAGE_DIR = Path(os.environ.get("TOUZIKE_STORAGE", str(ROOT / "storage"))).resolve()
DB_PATH = STORAGE_DIR / "touzikexue.db"
CACHE_DIR = STORAGE_DIR / "cache"
UPSTREAM = "https://touzikexue.com"

APP_NAME = "投研 clone"
SESSION_TTL_SECONDS = 7 * 24 * 3600
PASSWORD_ITERATIONS = 240_000
MAX_BODY_BYTES = 256 * 1024
SYMBOL_RE = re.compile(r"^[A-Za-z0-9.]{2,16}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
EMAIL_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$")

INIT_LOCK = threading.Lock()
JSON_CACHE: dict[str, tuple[int, Any]] = {}
JSON_CACHE_LOCK = threading.Lock()


# ---------------------------------------------------------------------------
# Static metadata / plans
# ---------------------------------------------------------------------------

PLANS: dict[str, dict[str, Any]] = {
    "free": {
        "id": "free",
        "name": "免费体验",
        "tagline": "浏览公开行情与基础研究内容",
        "price_per_month": 0,
        "features": ["每日行情与市场快照", "基础投研文章", "自选股管理", "本地账号与数据隔离"],
        "missing": ["AI 生成研报", "投研助手", "财务打分列", "热门概念筛选"],
    },
    "basic": {
        "id": "basic",
        "name": "普通会员",
        "tagline": "解锁高效的数据处理与 AI 工具",
        "price_per_month": 58,
        "features": ["AI 简报", "本地生成股票研报", "投研助手问答", "财务打分数值", "自选股管理"],
        "missing": ["热门概念筛选", "深度研究优选内容"],
    },
    "pro": {
        "id": "pro",
        "name": "高级会员",
        "tagline": "完整权限，包含普通会员全部权益",
        "price_per_month": 128,
        "features": [
            "包含普通会员全部权益",
            "热门概念筛选与解锁",
            "策略核心指标全部可见",
            "深度研究优选内容",
            "优先体验新功能",
        ],
        "missing": [],
    },
}

BILLING_CYCLES = {
    "monthly": {"label": "按月付", "months": 1, "days": 30, "discount": 1.0},
    "quarterly": {"label": "3个月", "months": 3, "days": 90, "discount": 0.95},
    "yearly": {"label": "12个月", "months": 12, "days": 365, "discount": 0.88},
}

ENTITLEMENTS: dict[str, list[str]] = {
    "free": ["market:read", "watchlist:manage", "assistant:basic"],
    "basic": [
        "market:read",
        "watchlist:manage",
        "assistant:basic",
        "assistant:stock",
        "research:generate",
        "screener:financial_score",
    ],
    "pro": [
        "market:read",
        "watchlist:manage",
        "assistant:basic",
        "assistant:stock",
        "research:generate",
        "screener:financial_score",
        "screener:hot_concepts",
        "research:premium",
        "strategies:details",
    ],
}

INDEX_NAMES = {
    "hysz_v1": "活跃市值V1",
    "sh000001": "上证指数",
    "sz399006": "创业板指",
    "sh000688": "科创50",
    "ths883957": "同花顺全A",
    "sz399001": "深证成指",
    "sh000300": "沪深300",
    "sh000852": "中证1000",
    "sh932000": "中证2000",
    "csi000922": "中证红利",
    "sh000905": "中证500",
    "sh000016": "上证50",
}


def utc_now() -> int:
    return int(time.time())


def iso_from_ts(ts: int | None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def iso_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_json(name_or_path: str | Path) -> Any:
    path = Path(name_or_path)
    if not path.is_absolute():
        path = DATA_DIR / path
    st = path.stat()
    key = str(path)
    with JSON_CACHE_LOCK:
        cached = JSON_CACHE.get(key)
        if cached and cached[0] == st.st_mtime_ns:
            return cached[1]
    with path.open("r", encoding="utf-8") as fh:
        obj = json.load(fh)
    with JSON_CACHE_LOCK:
        JSON_CACHE[key] = (st.st_mtime_ns, obj)
    return obj


def error(status: int, detail: str, code: str | None = None, **extra: Any) -> None:
    raise APIError(status, detail, code, extra)


class APIError(Exception):
    def __init__(self, status: int, detail: str, code: str | None = None, extra: dict[str, Any] | None = None):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        self.code = code or HTTPStatus(status).name.lower().replace(" ", "_")
        self.extra = extra or {}


# ---------------------------------------------------------------------------
# SQLite / authentication / permissions
# ---------------------------------------------------------------------------


def db() -> sqlite3.Connection:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 8000")
    return conn


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
    membership_plan TEXT NOT NULL DEFAULT 'free' CHECK(membership_plan IN ('free','basic','pro')),
    membership_expires_at INTEGER,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_login_at INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER,
    user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS watchlist (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    added_at INTEGER NOT NULL,
    PRIMARY KEY(user_id, symbol)
);
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL,
    billing_cycle TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'CNY',
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    paid_at INTEGER
);
CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    name TEXT NOT NULL,
    title TEXT NOT NULL,
    content_markdown TEXT NOT NULL,
    model_label TEXT NOT NULL,
    validation_status TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_symbol ON reports(symbol, id DESC);
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target TEXT,
    detail TEXT,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(id DESC);
"""


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS)
    return "pbkdf2_sha256$%d$%s$%s" % (PASSWORD_ITERATIONS, salt.hex(), digest.hex())


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iteration_s, salt_hex, digest_hex = stored.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        candidate = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iteration_s)
        )
        return hmac.compare_digest(candidate.hex(), digest_hex)
    except Exception:
        return False


def seed_user(conn: sqlite3.Connection, email: str, password: str, name: str, role: str, plan: str, years: int) -> None:
    now = utc_now()
    expires = now + years * 365 * 86400 if plan != "free" else None
    conn.execute(
        "INSERT INTO users(email,password_hash,display_name,role,membership_plan,membership_expires_at,"
        "is_active,created_at,updated_at) VALUES(?,?,?,?,?,?,1,?,?)",
        (email, hash_password(password), name, role, plan, expires, now, now),
    )


def init_db() -> None:
    global STORAGE_DIR, DB_PATH, CACHE_DIR
    STORAGE_DIR = Path(os.environ.get("TOUZIKE_STORAGE", str(ROOT / "storage"))).resolve()
    DB_PATH = STORAGE_DIR / "touzikexue.db"
    CACHE_DIR = STORAGE_DIR / "cache"
    with INIT_LOCK:
        STORAGE_DIR.mkdir(parents=True, exist_ok=True)
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        conn = db()
        try:
            conn.executescript(SCHEMA)
            count = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
            if count == 0:
                admin_email = os.environ.get("TOUZIKE_ADMIN_EMAIL", "admin@touzikexue.local").strip().lower()
                admin_password = os.environ.get("TOUZIKE_ADMIN_PASSWORD", "Admin@123456")
                seed_user(conn, admin_email, admin_password, "站点管理员", "admin", "pro", 10)
                seed_user(conn, "member@touzikexue.local", "Member@123456", "普通会员", "user", "basic", 1)
                seed_user(conn, "pro@touzikexue.local", "Pro@123456", "高级会员", "user", "pro", 1)
                seed_user(conn, "demo@touzikexue.local", "Demo@123456", "体验用户", "user", "free", 1)
            conn.commit()
        finally:
            conn.close()


def effective_plan(row: sqlite3.Row | dict[str, Any]) -> tuple[str, str]:
    stored = row["membership_plan"]
    expires = row["membership_expires_at"]
    if stored == "free":
        return "free", "inactive"
    if expires is not None and int(expires) <= utc_now():
        return "free", "expired"
    return stored, "active"


def serialize_user(row: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    plan, status = effective_plan(row)
    entitlements = ["*"] if row["role"] == "admin" else list(ENTITLEMENTS[plan])
    return {
        "id": row["id"],
        "email": row["email"],
        "display_name": row["display_name"],
        "name": row["display_name"],
        "role": row["role"],
        "is_active": bool(row["is_active"]),
        "membership_plan": plan,
        "selected_plan": row["membership_plan"],
        "plan_name": PLANS[plan]["name"],
        "entitlements": entitlements,
        "membership": {
            "plan": plan,
            "selected_plan": row["membership_plan"],
            "plan_name": PLANS[plan]["name"],
            "status": status,
            "expires_at": iso_from_ts(row["membership_expires_at"]),
        },
        "created_at": iso_from_ts(row["created_at"]),
        "last_login_at": iso_from_ts(row["last_login_at"]),
    }


def has_entitlement(user: dict[str, Any], entitlement: str) -> bool:
    return "*" in user.get("entitlements", []) or entitlement in user.get("entitlements", [])


def require_entitlement(user: dict[str, Any], entitlement: str) -> None:
    if not has_entitlement(user, entitlement):
        error(
            403,
            "当前会员等级不足，请开通相应会员后再使用",
            "upgrade_required",
            required_entitlement=entitlement,
            current_plan=user["membership"]["plan"],
        )


def audit(conn: sqlite3.Connection, actor_id: int | None, action: str, target: str | None = None, detail: Any = None) -> None:
    if detail is not None and not isinstance(detail, str):
        detail = json.dumps(detail, ensure_ascii=False, separators=(",", ":"))
    conn.execute(
        "INSERT INTO audit_logs(actor_user_id,action,target,detail,created_at) VALUES(?,?,?,?,?)",
        (actor_id, action, target, detail, utc_now()),
    )


def create_session(conn: sqlite3.Connection, user_id: int, user_agent: str = "") -> tuple[str, int]:
    token = secrets.token_urlsafe(36)
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    now = utc_now()
    expires = now + SESSION_TTL_SECONDS
    conn.execute(
        "INSERT INTO sessions(user_id,token_hash,created_at,expires_at,user_agent) VALUES(?,?,?,?,?)",
        (user_id, token_hash, now, expires, user_agent[:300]),
    )
    return token, expires


def order_json(row: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    cycle = BILLING_CYCLES.get(row["billing_cycle"], {"label": row["billing_cycle"]})
    return {
        "id": row["id"],
        "order_no": row["order_no"],
        "plan": row["plan"],
        "plan_name": PLANS.get(row["plan"], {}).get("name", row["plan"]),
        "billing_cycle": row["billing_cycle"],
        "billing_label": cycle["label"],
        "amount_cents": row["amount_cents"],
        "amount": row["amount_cents"] / 100,
        "currency": row["currency"],
        "status": row["status"],
        "created_at": iso_from_ts(row["created_at"]),
        "paid_at": iso_from_ts(row["paid_at"]),
        "demo": True,
    }


# ---------------------------------------------------------------------------
# Public data helpers
# ---------------------------------------------------------------------------

_INSTRUMENTS: dict[str, dict[str, Any]] | None = None


def build_instruments() -> dict[str, dict[str, Any]]:
    global _INSTRUMENTS
    if _INSTRUMENTS is not None:
        return _INSTRUMENTS
    items: dict[str, dict[str, Any]] = {}

    def add(symbol: str, name: str, market: str = "CN") -> None:
        if not symbol or not name:
            return
        current = items.get(symbol)
        if not current or (len(name) > len(current.get("name", "")) and not current.get("name")):
            items[symbol] = {"symbol": symbol, "name": name, "market": market}

    for path in sorted(DATA_DIR.glob("kline-*.json")):
        try:
            k = load_json(path)
            if k.get("symbol") and k.get("name"):
                add(str(k["symbol"]), str(k["name"]))
        except Exception:
            pass
    try:
        recent = load_json("stock-analyses-recent.json")
        for it in recent.get("items", []):
            add(str(it.get("symbol", "")), str(it.get("name", "")))
    except Exception:
        pass
    try:
        for s in load_json("screener.json"):
            p = DATA_DIR / f"screener-{s['key']}-latest.json"
            if p.exists():
                for it in load_json(p).get("items", []):
                    add(str(it.get("symbol", "")), str(it.get("name", "")))
    except Exception:
        pass
    add("600519", "贵州茅台")
    add("688256", "寒武纪")
    add("510300", "沪深300ETF华泰柏瑞")
    # Stable numeric ids are only cosmetic in this clone.
    for idx, (sym, item) in enumerate(items.items(), start=1):
        if sym == "600519":
            item["id"] = 691
        elif sym == "688256":
            item["id"] = 2238
        else:
            item["id"] = idx
        item["symbol"] = sym
    _INSTRUMENTS = items
    return items


def lookup_instrument(symbol: str) -> tuple[str, str]:
    symbol = symbol.strip()
    items = build_instruments()
    if symbol in items:
        return symbol, items[symbol]["name"]
    p = DATA_DIR / f"kline-{symbol}.json"
    if p.exists():
        k = load_json(p)
        return symbol, k.get("name", symbol)
    return symbol, symbol


def kline_snapshot(symbol: str, limit: int = 250, allow_upstream: bool = True) -> dict[str, Any] | None:
    symbol = symbol.strip()
    if not SYMBOL_RE.fullmatch(symbol):
        return None
    candidates = [DATA_DIR / f"kline-{symbol}.json", CACHE_DIR / f"kline-{symbol}.json"]
    for p in candidates:
        if p.exists():
            try:
                obj = load_json(p)
                bars = obj.get("bars", [])
                if limit and len(bars) > limit:
                    obj = dict(obj)
                    obj["bars"] = bars[-limit:]
                return obj
            except Exception:
                continue
    if not allow_upstream:
        return None
    url = UPSTREAM + "/api/instruments/" + urllib.parse.quote(symbol, safe="") + "/daily-bars?" + urllib.parse.urlencode(
        {"limit": max(int(limit or 250), 250), "adjust": "qfq"}
    )
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
                "Accept": "application/json",
                "Referer": UPSTREAM + "/",
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status != 200:
                return None
            raw = resp.read()
        obj = json.loads(raw.decode("utf-8"))
        if not isinstance(obj, dict) or not isinstance(obj.get("bars"), list):
            return None
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        (CACHE_DIR / f"kline-{symbol}.json").write_bytes(raw)
        return kline_snapshot(symbol, limit, allow_upstream=False)
    except Exception:
        return None


def upstream_json(path: str) -> Any | None:
    if not path.startswith("/api/"):
        return None
    try:
        req = urllib.request.Request(
            UPSTREAM + path,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
                "Accept": "application/json",
                "Referer": UPSTREAM + "/",
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status != 200:
                return None
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def require_date(value: str | None, field: str = "trade_date") -> str:
    if not value or not DATE_RE.fullmatch(value):
        error(400, f"{field} 需要是 YYYY-MM-DD 格式", "validation_error")
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        error(400, f"{field} 不是有效日期", "validation_error")
    return value


def to_float(value: Any, default: float = 0.0) -> float:
    try:
        if value is None:
            return default
        f = float(value)
        return f if math.isfinite(f) else default
    except Exception:
        return default


def sma(values: list[float], period: int) -> list[float | None]:
    out: list[float | None] = []
    running = 0.0
    for i, v in enumerate(values):
        running += v
        if i >= period:
            running -= values[i - period]
        out.append(running / period if i >= period - 1 else None)
    return out


def create_local_report(user: dict[str, Any], symbol: str) -> dict[str, Any]:
    """Create a deterministic, data-grounded local research note (no paid LLM call)."""
    symbol = symbol.strip()
    if not SYMBOL_RE.fullmatch(symbol):
        error(400, "股票代码格式不正确", "validation_error")
    k = kline_snapshot(symbol, limit=250)
    if not k or not k.get("bars"):
        error(404, "本地暂无该标的行情，无法生成研报", "no_market_data")
    bars = k["bars"]
    name = k.get("name") or lookup_instrument(symbol)[1]
    closes = [to_float(b.get("close")) for b in bars]
    volumes = [to_float(b.get("volume")) for b in bars]
    last = bars[-1]
    close = to_float(last.get("close"))
    change = to_float(last.get("change_pct"))
    ma5 = sum(closes[-5:]) / min(5, len(closes))
    ma20 = sum(closes[-20:]) / min(20, len(closes))
    ma60 = sum(closes[-60:]) / min(60, len(closes))
    recent20 = bars[-20:]
    high20 = max(to_float(b.get("high")) for b in recent20)
    low20 = min(to_float(b.get("low")) for b in recent20)
    avg_vol5 = sum(volumes[-5:]) / min(5, len(volumes))
    avg_vol20 = sum(volumes[-20:]) / min(20, len(volumes))
    vol_ratio = avg_vol5 / avg_vol20 if avg_vol20 else 0.0

    # RSI(14), Wilder-style simple rolling approximation.
    gains: list[float] = []
    losses: list[float] = []
    for i in range(max(1, len(closes) - 14), len(closes)):
        diff = closes[i] - closes[i - 1]
        gains.append(max(diff, 0.0))
        losses.append(max(-diff, 0.0))
    ag = sum(gains) / len(gains) if gains else 0.0
    al = sum(losses) / len(losses) if losses else 0.0
    rsi = 100.0 if al == 0 else 100.0 - 100.0 / (1.0 + ag / al)
    trend = "多头占优" if close > ma20 > ma60 else ("空头占优" if close < ma20 < ma60 else "震荡整理")
    pct = lambda x: f"{x:+.2f}%"
    turnover = last.get("turnover_rate")
    industry = k.get("tdx_industry") or "—"
    hot = "、".join(k.get("hot_concepts") or []) or "—"
    concepts = "、".join(k.get("tdx_concepts") or []) or "—"

    title = f"{name}（{symbol}）本地投研简报：{trend}，关注量价配合与关键区间"
    lines = [
        f"# {title}",
        "",
        f"> 数据截点：{last.get('date', '—')} 收盘/最新快照。数据来自本地缓存的公开行情快照；生成时间 {iso_now()}。",
        "",
        "## 一、核心结论",
        "",
        f"1. **价格位置**：最新价 **{close:.2f}**，当日涨跌幅 **{pct(change)}**。收盘价位于 MA5（{ma5:.2f}）、MA20（{ma20:.2f}）、MA60（{ma60:.2f}）{'之上' if close >= ma20 else '之下'}，中期结构暂判为“{trend}”。",
        f"2. **量能观察**：近 5 日均量 / 近 20 日均量 = **{vol_ratio:.2f}**；{'短线量能有所升温' if vol_ratio > 1.05 else ('量能偏清淡' if vol_ratio < 0.9 else '量能大体平稳')}。当日换手率 {('%.2f%%' % to_float(turnover)) if turnover is not None else '—'}。",
        f"3. **波动区间**：近 20 日高点 {high20:.2f}、低点 {low20:.2f}，现价距离区间上沿 {pct((close / high20 - 1) * 100 if high20 else 0)}、距离下沿 {pct((close / low20 - 1) * 100 if low20 else 0)}。",
        f"4. **动量与风险**：14 日 RSI 约为 **{rsi:.1f}**，{'进入偏热区间，追高需谨慎' if rsi > 70 else ('处于偏冷区间，可留意止跌信号' if rsi < 30 else '处于中性区间')}。",
        "",
        "## 二、公司与题材画像",
        "",
        "| 项目 | 内容 |",
        "| --- | --- |",
        f"| 证券简称 / 代码 | {name} / {symbol} |",
        f"| 通达信行业 | {industry} |",
        f"| 常规概念 | {concepts} |",
        f"| 热门概念 | {hot} |",
        f"| 最新交易日 | {last.get('date', '—')} |",
        "",
        "## 三、技术面拆解",
        "",
        "| 指标 | 当前值 | 解读 |",
        "| --- | ---: | --- |",
        f"| 最新收盘 | {close:.2f} | 当日 {pct(change)} |",
        f"| MA5 | {ma5:.2f} | 短期成本线，现价{'站上' if close >= ma5 else '跌破'} |",
        f"| MA20 | {ma20:.2f} | 月线趋势参考，现价{'站上' if close >= ma20 else '跌破'} |",
        f"| MA60 | {ma60:.2f} | 季度趋势参考，现价{'站上' if close >= ma60 else '跌破'} |",
        f"| 5日/20日均量比 | {vol_ratio:.2f} | {'放量' if vol_ratio > 1.05 else ('缩量' if vol_ratio < 0.9 else '平量')} |",
        f"| RSI(14) | {rsi:.1f} | {'偏热' if rsi > 70 else ('偏冷' if rsi < 30 else '中性')} |",
        "",
        "## 四、后续跟踪清单",
        "",
        f"- **支撑与压力**：先观察近 20 日低点 {low20:.2f} 附近能否形成有效支撑；上方关注 {high20:.2f} 区间上沿的突破与量能确认。",
        f"- **趋势确认**：若股价继续站稳 MA20 且 MA5 上穿 MA20，同时 5 日均量回到 20 日均量上方，趋势信号会更完整。",
        "- **基本面核验**：本简报为本地行情驱动的模板化研究，不包含盈利预测。实际操作前请核对公司公告、定期报告、行业景气与估值。",
        "- **风险提示**：高波动、业绩不及预期、行业政策变化及流动性风险均可能使技术信号失效。",
        "",
        "---",
        "",
        "*免责声明：本内容由本地演示版“Touzi Local Quant”根据缓存行情自动生成，仅用于产品功能演示，不构成任何投资建议或收益承诺。*",
    ]
    content = "\n".join(lines)
    now = utc_now()
    conn = db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        cur = conn.execute(
            "INSERT INTO reports(user_id,symbol,name,title,content_markdown,model_label,validation_status,created_at) "
            "VALUES(?,?,?,?,?,?,?,?)",
            (user["id"], symbol, name, title, content, "Touzi Local Quant · 模板研究", "demo_generated", now),
        )
        report_id = cur.lastrowid
        audit(conn, user["id"], "research.generate", symbol, {"report_id": report_id})
        conn.commit()
    finally:
        conn.close()
    return {
        "id": report_id,
        "title": title,
        "content_markdown": content,
        "model": "local-template-v1",
        "model_label": "Touzi Local Quant · 模板研究",
        "validation_status": "demo_generated",
        "generated_at": iso_from_ts(now),
        "updated_at": iso_from_ts(now),
        "symbol": symbol,
        "name": name,
    }


# ---------------------------------------------------------------------------
# API handlers
# ---------------------------------------------------------------------------


def api_health(h: "Handler") -> tuple[int, Any]:
    return 200, {"status": "ok", "app": "touzikexue-clone", "version": "1.0.0", "time": iso_now(), "mode": "local-demo"}


def api_meta(h: "Handler") -> tuple[int, Any]:
    return 200, {
        "name": "投资科学 · 本地克隆版",
        "mode": "local-demo",
        "data_snapshot_date": "2026-12-22",
        "data_snapshot_note": "行情与内容是公开页面的时点快照，不是实时行情。",
        "source": "https://touzikexue.com/",
        "demo_billing": True,
        "plans": PLANS,
        "billing_cycles": BILLING_CYCLES,
        "disclaimer": "本站为独立的本地克隆演示，与目标网站无关联；所有数据、功能及会员权限均为本地演示。",
        "local_only": True,
    }


def api_register(h: "Handler") -> tuple[int, Any]:
    body = h.read_json()
    email = str(body.get("email", "")).strip().lower()
    password = body.get("password", "")
    display_name = str(body.get("display_name", "")).strip() or email.split("@")[0]
    if not isinstance(password, str) or not isinstance(email, str):
        error(400, "邮箱和密码格式不正确", "validation_error")
    if not EMAIL_RE.fullmatch(email) or len(email) > 120:
        error(400, "请输入有效的邮箱地址", "validation_error", field="email")
    if len(password) < 8 or len(password) > 128:
        error(400, "密码长度需要在 8–128 位之间", "validation_error", field="password")
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        error(400, "密码至少需要包含一个字母和一个数字", "validation_error", field="password")
    if len(display_name) < 2 or len(display_name) > 24:
        error(400, "昵称长度需要在 2–24 个字符之间", "validation_error", field="display_name")
    now = utc_now()
    conn = db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        exists = conn.execute("SELECT id FROM users WHERE email = ? COLLATE NOCASE", (email,)).fetchone()
        if exists:
            error(409, "该邮箱已经注册，请直接登录", "email_taken")
        cur = conn.execute(
            "INSERT INTO users(email,password_hash,display_name,role,membership_plan,membership_expires_at,"
            "is_active,created_at,updated_at,last_login_at) VALUES(?,?,?,?,?,?,1,?,?,?)",
            (email, hash_password(password), display_name, "user", "free", None, now, now, now),
        )
        uid = int(cur.lastrowid)
        token, expires = create_session(conn, uid, h.headers.get("User-Agent", ""))
        audit(conn, uid, "auth.register", email)
        row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        conn.commit()
    finally:
        conn.close()
    return 201, {"access_token": token, "token_type": "bearer", "expires_in": SESSION_TTL_SECONDS, "user": serialize_user(row)}, {
        "Set-Cookie": f"tz_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
    }


def api_login(h: "Handler") -> tuple[int, Any]:
    body = h.read_json()
    email = str(body.get("email", "")).strip().lower()
    password = body.get("password", "")
    if not email or not isinstance(password, str):
        error(400, "请输入邮箱和密码", "validation_error")
    conn = db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM users WHERE email = ? COLLATE NOCASE", (email,)).fetchone()
        if not row or not verify_password(password, row["password_hash"]):
            error(401, "邮箱或密码错误", "invalid_credentials")
        if not row["is_active"]:
            error(403, "账号已被停用，请联系管理员", "account_disabled")
        now = utc_now()
        conn.execute("UPDATE users SET last_login_at=?, updated_at=? WHERE id=?", (now, now, row["id"]))
        token, expires = create_session(conn, row["id"], h.headers.get("User-Agent", ""))
        row = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        conn.commit()
    finally:
        conn.close()
    return 200, {"access_token": token, "token_type": "bearer", "expires_in": SESSION_TTL_SECONDS, "user": serialize_user(row)}, {
        "Set-Cookie": f"tz_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
    }


def api_logout(h: "Handler") -> tuple[int, Any]:
    token = h.read_token()
    if token:
        conn = db()
        try:
            th = hashlib.sha256(token.encode("ascii", "ignore")).hexdigest()
            conn.execute("UPDATE sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL", (utc_now(), th))
            conn.commit()
        finally:
            conn.close()
    return 200, {"ok": True}, {"Set-Cookie": "tz_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"}


def api_me(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    return 200, {"user": user, "entitlements": user["entitlements"], "membership": user["membership"]}


def api_me_update(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    body = h.read_json()
    name = str(body.get("display_name", "")).strip()
    if len(name) < 2 or len(name) > 24:
        error(400, "昵称长度需要在 2–24 个字符之间", "validation_error")
    conn = db()
    try:
        conn.execute("UPDATE users SET display_name=?, updated_at=? WHERE id=?", (name, utc_now(), user["id"]))
        audit(conn, user["id"], "auth.profile.update")
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
    finally:
        conn.close()
    return 200, {"ok": True, "user": serialize_user(row)}


def api_change_password(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    body = h.read_json()
    current = body.get("current_password", "")
    new = body.get("new_password", "")
    if not isinstance(current, str) or not isinstance(new, str):
        error(400, "密码格式不正确", "validation_error")
    if len(new) < 8 or len(new) > 128 or not re.search(r"[A-Za-z]", new) or not re.search(r"\d", new):
        error(400, "新密码至少 8 位，且包含字母和数字", "validation_error")
    conn = db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
        if not verify_password(current, row["password_hash"]):
            error(400, "当前密码不正确", "invalid_password")
        conn.execute("UPDATE users SET password_hash=?, updated_at=? WHERE id=?", (hash_password(new), utc_now(), user["id"]))
        token = h.read_token()
        keep_hash = hashlib.sha256(token.encode("ascii", "ignore")).hexdigest() if token else ""
        conn.execute(
            "UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND token_hash<>?",
            (utc_now(), user["id"], keep_hash),
        )
        audit(conn, user["id"], "auth.password.change")
        conn.commit()
    finally:
        conn.close()
    return 200, {"ok": True, "message": "密码已更新，其他设备上的登录已失效"}


# ---- metrics / market data -------------------------------------------------


def api_daily_dates(h: "Handler") -> tuple[int, Any]:
    obj = load_json("daily-analyses-dates.json")
    try:
        limit = max(1, min(60, int(h.query.get("limit", 30))))
        return 200, {"dates": obj.get("dates", [])[:limit]}
    except ValueError:
        error(400, "limit 参数不正确", "validation_error")


def api_daily_analysis(h: "Handler") -> tuple[int, Any]:
    date = require_date(h.path_params.get("date"), "date")
    path = DATA_DIR / "daily-history" / f"daily-analysis-{date}.json"
    if not path.exists():
        error(404, "该交易日暂无每日分析", "not_found")
    return 200, load_json(path)


def api_stock_analysis_recent(h: "Handler") -> tuple[int, Any]:
    obj = load_json("stock-analyses-recent.json")
    try:
        limit = max(1, min(40, int(h.query.get("limit", 40))))
    except ValueError:
        limit = 40
    return 200, {"items": obj.get("items", [])[:limit]}


def api_stock_analysis(h: "Handler") -> tuple[int, Any]:
    symbol = h.path_params.get("symbol", "")
    if not SYMBOL_RE.fullmatch(symbol):
        error(400, "股票代码格式不正确", "validation_error")
    user = h.optional_user()
    generated: list[dict[str, Any]] = []
    if user:
        conn = db()
        try:
            rows = conn.execute(
                "SELECT * FROM reports WHERE symbol=? AND user_id=? ORDER BY id DESC LIMIT 30", (symbol, user["id"])
            ).fetchall()
            generated = [report_for_api(r, with_content=False) for r in rows]
        finally:
            conn.close()
    snap_path = DATA_DIR / f"stock-analysis-{symbol}.json"
    if snap_path.exists():
        base = dict(load_json(snap_path))
        if generated:
            top = generated[0]
            # Fetch full content only for the most recent generated report.
            conn = db()
            try:
                row = conn.execute("SELECT * FROM reports WHERE id=?", (top["id"],)).fetchone()
                base["report"] = report_for_api(row, with_content=True) if row else base.get("report")
            finally:
                conn.close()
            base["history"] = generated + list(base.get("history") or [])
        return 200, base
    symbol2, name = lookup_instrument(symbol)
    if generated:
        conn = db()
        try:
            row = conn.execute("SELECT * FROM reports WHERE id=?", (generated[0]["id"],)).fetchone()
            report = report_for_api(row, with_content=True) if row else None
        finally:
            conn.close()
        return 200, {"instrument": {"id": build_instruments().get(symbol, {}).get("id", 0), "symbol": symbol, "name": name}, "report": report, "history": generated}
    return 200, {"instrument": {"id": build_instruments().get(symbol, {}).get("id", 0), "symbol": symbol, "name": name}, "report": None, "history": []}


def report_for_api(row: sqlite3.Row, with_content: bool = True) -> dict[str, Any]:
    obj: dict[str, Any] = {
        "id": row["id"],
        "title": row["title"],
        "model": "local-template-v1",
        "model_label": row["model_label"],
        "validation_status": row["validation_status"],
        "generated_at": iso_from_ts(row["created_at"]),
        "updated_at": iso_from_ts(row["created_at"]),
        "symbol": row["symbol"],
        "name": row["name"],
    }
    if with_content:
        obj["content_markdown"] = row["content_markdown"]
    return obj


def api_stock_analysis_generate(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    require_entitlement(user, "research:generate")
    body = h.read_json()
    symbol = str(body.get("symbol", "")).strip()
    if not SYMBOL_RE.fullmatch(symbol):
        error(400, "请输入正确的股票代码", "validation_error")
    report = create_local_report(user, symbol)
    return 201, {"ok": True, "report": report, "message": "已生成一份本地研报"}


def api_quant_articles(h: "Handler") -> tuple[int, Any]:
    return 200, {"items": load_json("quant-articles.json")}


def api_premium_insights(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    require_entitlement(user, "research:premium")
    return 200, {
        "items": [
            {
                "id": "insight-liquidity",
                "tag": "资金面",
                "title": "缩量分化阶段的观察框架",
                "body": "当市场成交额较前一交易日明显收缩时，优先区分“高位拥挤度回落”与“低位承接强度”，而非只看指数涨跌。可结合板块温度、涨跌家数扩散与强势股持续性三条线索交叉验证。",
                "published_at": "2026-12-22T11:37:00+08:00",
            },
            {
                "id": "insight-trend",
                "tag": "策略研究",
                "title": "趋势策略的回撤来源拆解",
                "body": "趋势跟踪的回撤通常来自震荡市中的连续小亏与拐点处的滞后。评价策略时同时观察最大回撤、回撤持续时间与资金占用率，比只看累计收益更接近真实持有体验。",
                "published_at": "2026-12-21T15:30:00+08:00",
            },
            {
                "id": "insight-valuation",
                "tag": "估值",
                "title": "好公司也需要好价格",
                "body": "财务质量解决“是不是好公司”，估值与安全边际解决“是不是好价格”。将财务打分与估值分位分开呈现，可以避免把高质量误当作低风险。",
                "published_at": "2026-12-20T10:00:00+08:00",
            },
        ],
        "access": {"allowed": True, "plan": user["membership"]["plan"]},
    }


def api_daily_watch(h: "Handler") -> tuple[int, Any]:
    current = load_json("daily-watch.json")
    date = h.query.get("trade_date")
    if not date or date == current.get("selected_trade_date"):
        if date:
            require_date(date)
        return 200, current
    require_date(date)
    path = DATA_DIR / "daily-history" / f"daily-watch-{date}.json"
    if path.exists():
        return 200, load_json(path)
    upstream = upstream_json("/api/daily-watch?" + urllib.parse.urlencode({"trade_date": date}))
    if upstream:
        return 200, upstream
    error(404, "该交易日暂无看盘快照", "not_found")


def api_index_snapshots(h: "Handler") -> tuple[int, Any]:
    current = load_json("daily-watch.json")
    date = h.query.get("trade_date") or current.get("selected_trade_date")
    require_date(date)
    p = DATA_DIR / "daily-history" / f"index-snapshots-{date}.json"
    if not p.exists():
        p = DATA_DIR / "index-snapshots.json"
    obj = load_json(p)
    raw_symbols = h.query.get("symbols", "")
    symbols = [s.strip() for s in raw_symbols.split(",") if s.strip()] if raw_symbols else None
    bars = obj.get("bars_by_symbol", {})
    if symbols:
        bars = {s: bars.get(s, []) for s in symbols}
    return 200, {"bars_by_symbol": bars, "names": INDEX_NAMES, "trade_date": date}


def api_heatmap(h: "Handler") -> tuple[int, Any]:
    sector_type = h.query.get("sector_type", "industry")
    if sector_type not in ("industry", "hot", "concept"):
        error(400, "sector_type 只支持 industry、hot、concept", "validation_error")
    market = (h.query.get("market", "CN") or "CN").upper()
    if market != "CN":
        error(404, "本地快照当前仅包含 A 股板块数据", "not_found")
    return 200, load_json(f"heatmap-{sector_type}.json")


def api_limit_stocks(h: "Handler") -> tuple[int, Any]:
    obj = load_json("limit-stocks.json")
    date = h.query.get("trade_date")
    if date and date != obj.get("trade_date"):
        return 200, {"trade_date": date, "limit_up_count": 0, "limit_down_count": 0, "items": [], "trade_dates": obj.get("trade_dates", [])}
    return 200, obj


def api_market_amount(h: "Handler") -> tuple[int, Any]:
    current = load_json("daily-watch.json")
    date = h.query.get("trade_date") or current.get("selected_trade_date")
    require_date(date)
    if date == current.get("selected_trade_date"):
        dist = current.get("intraday_market_distribution", {})
    else:
        p = DATA_DIR / "daily-history" / f"daily-watch-{date}.json"
        if not p.exists():
            error(404, "该交易日暂无成交额快照", "not_found")
        dist = load_json(p).get("intraday_market_distribution", {})
    keys = (
        "trade_date", "market_total_amount", "market_prev_total_amount", "market_amount_as_of",
        "market_amount_scope", "market_amount_currency", "market_amount_source", "market_amount_status",
    )
    return 200, {k: dist.get(k) for k in keys}


def api_daily_sector_rankings(h: "Handler") -> tuple[int, Any]:
    current = load_json("daily-watch.json")
    date = h.query.get("trade_date") or current.get("selected_trade_date")
    require_date(date)
    if date == current.get("selected_trade_date"):
        dw = current
    else:
        p = DATA_DIR / "daily-history" / f"daily-watch-{date}.json"
        if not p.exists():
            error(404, "该交易日暂无板块快照", "not_found")
        dw = load_json(p)
    out = dict(dw.get("sector_rankings") or {})
    out["selected_trade_date"] = date
    return 200, out


def api_temperature(h: "Handler") -> tuple[int, Any]:
    full = load_json("temperature.json")
    try:
        days = int(h.query.get("days", 240))
    except ValueError:
        days = 240
    days = max(30, min(len(full.get("temperature_series", [])) or 730, days))
    out = dict(full)
    out["temperature_series"] = full.get("temperature_series", [])[-days:]
    out["index_bars"] = full.get("index_bars", [])[-days:]
    return 200, out


def api_instruments_search(h: "Handler") -> tuple[int, Any]:
    q = (h.query.get("q", "") or "").strip()
    if not q:
        return 200, []
    ql = q.lower()
    items = list(build_instruments().values())
    starts = [it for it in items if it["symbol"].lower().startswith(ql) or it["name"].lower().startswith(ql)]
    contains = [it for it in items if it not in starts and (ql in it["symbol"].lower() or ql in it["name"].lower())]
    out = (starts + contains)[:12]
    if not out and re.fullmatch(r"\d{6}", q):
        out = [{"id": 0, "symbol": q, "name": q, "market": "CN", "synthetic": True}]
    return 200, out


def api_kline(h: "Handler") -> tuple[int, Any]:
    symbol = h.path_params.get("symbol", "").strip()
    if not SYMBOL_RE.fullmatch(symbol):
        error(400, "证券代码格式不正确", "validation_error")
    try:
        limit = int(h.query.get("limit", 250))
    except ValueError:
        limit = 250
    limit = max(20, min(1000, limit))
    obj = kline_snapshot(symbol, limit=limit)
    if obj is None:
        error(404, "本地暂无该标的行情，且公开数据源暂不可用", "no_market_data")
    return 200, obj


def api_strategies(h: "Handler") -> tuple[int, Any]:
    # The public cards endpoint is already visitor-safe.  Keep every field
    # from the captured response (temperature_signal / rotation / etf etc.):
    # the official React page uses those fields for its signal badges.
    return 200, load_json("strategies.json")


def api_strategy_detail(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    require_entitlement(user, "strategies:details")
    cid = h.path_params.get("id", "")
    for c in load_json("strategies.json").get("cards", []):
        if c.get("id") == cid:
            return 200, {"card": c, "access": {"allowed": True, "plan": user["membership"]["plan"]}}
    error(404, "策略不存在", "not_found")


def api_strategy_public_detail(h: "Handler") -> tuple[int, Any]:
    """Original public strategy page payload (``?view=page`` is visitor-safe).

    The ten snapshots live under data/strategies/<id>.json.  The public cards
    endpoint stays lightweight; full history, trades, annual risk and
    market-chart context are only loaded when a detail route opens.
    """
    cid = h.path_params.get("id", "")
    if not re.fullmatch(r"[a-z0-9-]{2,80}", cid or ""):
        error(400, "策略编号格式不正确", "validation_error")
    path = DATA_DIR / "strategies" / f"{cid}.json"
    if not path.is_file():
        error(404, "未找到该策略", "not_found")
    return 200, load_json(path)


def _backtest_dir(run_id: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_.-]{6,160}", run_id or ""):
        error(400, "回测记录编号格式不正确", "validation_error")
    folder = (DATA_DIR / "backtests" / run_id).resolve()
    base = (DATA_DIR / "backtests").resolve()
    if base not in folder.parents or not folder.is_dir():
        error(404, "回测记录不存在", "not_found")
    return folder


def api_backtest_runs(h: "Handler") -> tuple[int, Any]:
    return 200, load_json(DATA_DIR / "backtests" / "runs.json")


def api_backtest_detail(h: "Handler") -> tuple[int, Any]:
    folder = _backtest_dir(h.path_params.get("run_id", ""))
    return 200, load_json(folder / "detail.json")


def api_backtest_part(h: "Handler") -> tuple[int, Any]:
    folder = _backtest_dir(h.path_params.get("run_id", ""))
    part = h.path_params.get("part", "")
    if part not in {"trades", "daily", "benchmark"}:
        error(404, "回测数据不存在", "not_found")
    return 200, load_json(folder / f"{part}.json")


INDICATOR_FILES: dict[str, tuple[str, str]] = {
    "temperature": ("market-temperature.json", ""),
    "active-market-cap": ("active-market-cap.json", ""),
    "limit-up-height": ("limit-up-height.json", ""),
    "dividend-bond-spread": ("dividend-bond-spread.json", ""),
    "valuation": ("market-valuation.json", ""),
    "market-cap-gdp": ("market-cap-gdp.json", ""),
    "margin-balance": ("margin-balance.json", ""),
}


def api_original_indicator(h: "Handler") -> tuple[int, Any]:
    """Serve the captured responses of the public market-indicator APIs.

    The upstream site exposes slightly different URL prefixes per indicator;
    all of them are mapped onto one local namespace so the SPA can request
    the same snapshots without contacting the network.
    """
    key = h.path_params.get("key", "")
    if key == "right-side-ratio":
        filename = "market-breadth.json"
    elif key == "industry-cr":
        filename = "market-concentration.json"
    elif key == "national-team":
        view = (h.query.get("view") or "chart").lower()
        if view not in {"chart", "dividend", "shares"}:
            error(400, "不支持的视图", "validation_error")
        filename = f"national-team-{view}.json"
    else:
        mapping = INDICATOR_FILES.get(key)
        if not mapping:
            error(404, "指标不存在", "not_found")
        filename = mapping[0]
    return 200, load_json(DATA_DIR / "indicators" / filename)


def api_temperature_v2(h: "Handler") -> tuple[int, Any]:
    full = load_json(DATA_DIR / "indicators" / "market-temperature.json")
    try:
        days = int(h.query.get("days", 240))
    except ValueError:
        days = 240
    days = max(30, min(len(full.get("temperature_series", [])) or 250, days))
    out = dict(full)
    out["temperature_series"] = full.get("temperature_series", [])[-days:]
    out["index_bars"] = full.get("index_bars", [])[-days:]
    return 200, out


def api_valuation_ranking(h: "Handler") -> tuple[int, Any]:
    return 200, load_json(DATA_DIR / "indicators" / "market-valuation-ranking.json")


def api_indicator_alias(h: "Handler") -> tuple[int, Any]:
    """Legacy upstream aliases used by the original indicator page."""
    key = h.path_params.get("key", "")
    filename = {"market-cap-gdp": "market-cap-gdp.json", "margin-balance": "margin-balance.json"}.get(key)
    if not filename:
        error(404, "指标不存在", "not_found")
    return 200, load_json(DATA_DIR / "indicators" / filename)


def api_screener_list(h: "Handler") -> tuple[int, Any]:
    return 200, load_json("screener.json")


def api_factor_dims(h: "Handler") -> tuple[int, Any]:
    return 200, load_json("screener-factor-dims.json")


def api_screener_options(h: "Handler") -> tuple[int, Any]:
    return 200, load_json("screener-options.json")


def get_screener_run(key: str) -> dict[str, Any]:
    if not re.fullmatch(r"[a-z0-9-]{2,50}", key):
        error(404, "策略不存在", "not_found")
    p = DATA_DIR / f"screener-{key}-latest.json"
    if not p.exists():
        error(404, "策略不存在或暂无结果", "not_found")
    return load_json(p)


def api_screener_latest(h: "Handler") -> tuple[int, Any]:
    key = h.path_params.get("key", "")
    obj = get_screener_run(key)
    return 200, obj


def api_screener_hot_concepts(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    require_entitlement(user, "screener:hot_concepts")
    key = h.path_params.get("key", "")
    obj = get_screener_run(key)
    return 200, {
        "strategy_name": key,
        "items": [{"symbol": it["symbol"], "hot_concepts": it.get("hot_concepts") or [], "tdx_concepts": it.get("tdx_concepts") or []} for it in obj.get("items", [])],
        "access": {"allowed": True, "plan": user["membership"]["plan"]},
    }


# ---- local account services ------------------------------------------------


def api_watchlist_get(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    conn = db()
    try:
        rows = conn.execute("SELECT symbol,added_at FROM watchlist WHERE user_id=? ORDER BY added_at DESC, symbol", (user["id"],)).fetchall()
    finally:
        conn.close()
    items: list[dict[str, Any]] = []
    for row in rows:
        sym = row["symbol"]
        k = kline_snapshot(sym, limit=30, allow_upstream=False)
        name = (k or {}).get("name") or lookup_instrument(sym)[1]
        item: dict[str, Any] = {
            "symbol": sym,
            "name": name,
            "added_at": iso_from_ts(row["added_at"]),
            "has_data": bool(k and k.get("bars")),
            "industry": (k or {}).get("tdx_industry"),
        }
        if k and k.get("bars"):
            bar = k["bars"][-1]
            closes = [to_float(b.get("close")) for b in k["bars"][-21:]]
            item.update(
                {
                    "close": to_float(bar.get("close")),
                    "change_pct": to_float(bar.get("change_pct")),
                    "date": bar.get("date"),
                    "spark": closes,
                }
            )
        items.append(item)
    return 200, {"items": items, "count": len(items)}


def api_watchlist_add(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    body = h.read_json()
    symbol = str(body.get("symbol", "")).strip()
    if not SYMBOL_RE.fullmatch(symbol):
        error(400, "证券代码格式不正确", "validation_error")
    if not (re.fullmatch(r"\d{6}", symbol) or symbol in build_instruments() or (DATA_DIR / f"kline-{symbol}.json").exists()):
        error(400, "请选择有效的 A 股证券代码", "validation_error")
    conn = db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        count = conn.execute("SELECT COUNT(*) AS c FROM watchlist WHERE user_id=?", (user["id"],)).fetchone()["c"]
        exists = conn.execute("SELECT 1 FROM watchlist WHERE user_id=? AND symbol=?", (user["id"], symbol)).fetchone()
        if not exists and count >= 50:
            error(400, "自选股最多保存 50 只", "limit_exceeded")
        conn.execute("INSERT OR IGNORE INTO watchlist(user_id,symbol,added_at) VALUES(?,?,?)", (user["id"], symbol, utc_now()))
        conn.commit()
    finally:
        conn.close()
    return 201, {"ok": True, "symbol": symbol, "name": lookup_instrument(symbol)[1], "exists": bool(exists)}


def api_watchlist_delete(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    symbol = h.path_params.get("symbol", "")
    conn = db()
    try:
        conn.execute("DELETE FROM watchlist WHERE user_id=? AND symbol=?", (user["id"], symbol))
        conn.commit()
    finally:
        conn.close()
    return 200, {"ok": True, "symbol": symbol}


def api_plans(h: "Handler") -> tuple[int, Any]:
    return 200, {"plans": PLANS, "billing_cycles": BILLING_CYCLES, "currency": "CNY", "demo": True, "source": "本地演示计费，不接入真实支付，不会产生扣款"}


def api_membership_me(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    conn = db()
    try:
        orders = conn.execute("SELECT * FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 20", (user["id"],)).fetchall()
    finally:
        conn.close()
    return 200, {"membership": user["membership"], "entitlements": user["entitlements"], "orders": [order_json(o) for o in orders], "demo_billing": True}


def api_subscribe(h: "Handler") -> tuple[int, Any]:
    user = h.require_user()
    body = h.read_json()
    plan = body.get("plan")
    cycle = body.get("billing_cycle", "monthly")
    if plan not in ("basic", "pro"):
        error(400, "请选择普通会员或高级会员", "validation_error")
    if cycle not in BILLING_CYCLES:
        error(400, "请选择有效的订阅周期", "validation_error")
    cinfo = BILLING_CYCLES[cycle]
    amount_cents = int(round(PLANS[plan]["price_per_month"] * 100 * cinfo["months"] * cinfo["discount"]))
    now = utc_now()
    conn = db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
        if not row["is_active"]:
            error(403, "账号已被停用", "account_disabled")
        # Local demo: paying user can switch immediately; same-plan renewals extend from current expiry.
        base = now
        if row["membership_plan"] == plan and row["membership_expires_at"] and int(row["membership_expires_at"]) > now:
            base = int(row["membership_expires_at"])
        expires = base + cinfo["days"] * 86400
        order_no = "TZ" + datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S") + secrets.token_hex(3).upper()
        conn.execute(
            "UPDATE users SET membership_plan=?, membership_expires_at=?, updated_at=? WHERE id=?",
            (plan, expires, now, user["id"]),
        )
        cur = conn.execute(
            "INSERT INTO orders(order_no,user_id,plan,billing_cycle,amount_cents,currency,status,created_at,paid_at) "
            "VALUES(?,?,?,?,?,?,?,?,?)",
            (order_no, user["id"], plan, cycle, amount_cents, "CNY", "demo_paid", now, now),
        )
        oid = cur.lastrowid
        audit(conn, user["id"], "membership.subscribe", user["email"], {"plan": plan, "billing_cycle": cycle, "amount_cents": amount_cents, "order_no": order_no, "demo": True})
        conn.commit()
        order = conn.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
        row = conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
    finally:
        conn.close()
    out_user = serialize_user(row)
    return 201, {
        "ok": True,
        "message": "本地会员权限已开通（演示计费，未发生真实扣款）",
        "order": order_json(order),
        "user": out_user,
        "membership": out_user["membership"],
        "entitlements": out_user["entitlements"],
    }


def api_admin_users(h: "Handler") -> tuple[int, Any]:
    admin = h.require_admin()
    q = (h.query.get("q", "") or "").strip().lower()
    conn = db()
    try:
        if q:
            like = "%" + q.replace("%", "\\%").replace("_", "\\_") + "%"
            rows = conn.execute("SELECT * FROM users WHERE email LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\' ORDER BY id", (like, like)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM users ORDER BY id").fetchall()
        all_rows = conn.execute("SELECT * FROM users").fetchall()
    finally:
        conn.close()
    users = [serialize_user(r) for r in rows]
    summary = {
        "total": len(all_rows),
        "active": sum(1 for r in all_rows if r["is_active"]),
        "admins": sum(1 for r in all_rows if r["role"] == "admin"),
        "paid": sum(1 for r in all_rows if effective_plan(r)[0] != "free"),
        "free": sum(1 for r in all_rows if effective_plan(r)[0] == "free"),
    }
    return 200, {"users": users, "summary": summary, "permissions": {"plans": PLANS, "entitlements": ENTITLEMENTS}}


def api_admin_patch_user(h: "Handler") -> tuple[int, Any]:
    admin = h.require_admin()
    try:
        uid = int(h.path_params.get("id", ""))
    except ValueError:
        error(404, "用户不存在", "not_found")
    body = h.read_json()
    allowed = {"role", "is_active", "membership_plan", "membership_days", "display_name"}
    if any(k not in allowed for k in body):
        error(400, "包含不支持的字段", "validation_error")
    conn = db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        target = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        if not target:
            error(404, "用户不存在", "not_found")
        changes: dict[str, Any] = {}
        new_role = target["role"]
        new_active = int(target["is_active"])
        new_plan = target["membership_plan"]
        new_expires = target["membership_expires_at"]
        new_name = target["display_name"]

        if "display_name" in body:
            new_name = str(body["display_name"]).strip()
            if len(new_name) < 2 or len(new_name) > 24:
                error(400, "昵称长度需要在 2–24 个字符之间", "validation_error")
            changes["display_name"] = new_name
        if "role" in body:
            if body["role"] not in ("user", "admin"):
                error(400, "角色只能是 user 或 admin", "validation_error")
            new_role = body["role"]
            if new_role != target["role"]:
                if uid == admin["id"] and new_role != "admin":
                    error(400, "不能移除自己的管理员权限", "self_protection")
                if target["role"] == "admin" and new_role != "admin":
                    n = conn.execute("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND is_active=1").fetchone()["c"]
                    if n <= 1:
                        error(400, "至少需要保留一名管理员", "last_admin")
                changes["role"] = new_role
        if "is_active" in body:
            if not isinstance(body["is_active"], bool):
                error(400, "is_active 需要是布尔值", "validation_error")
            new_active = 1 if body["is_active"] else 0
            if uid == admin["id"] and not body["is_active"]:
                error(400, "不能停用当前登录的管理员账号", "self_protection")
            if new_active != target["is_active"]:
                changes["is_active"] = bool(new_active)
        plan_changed = False
        if "membership_plan" in body:
            plan = body["membership_plan"]
            if plan not in ("free", "basic", "pro"):
                error(400, "会员等级只能是 free、basic 或 pro", "validation_error")
            new_plan = plan
            plan_changed = True
            if plan == "free":
                new_expires = None
            else:
                days = body.get("membership_days", 30)
                if isinstance(days, bool) or not isinstance(days, (int, float)) or int(days) != days or not (1 <= int(days) <= 3650):
                    error(400, "membership_days 需要在 1–3650 天之间", "validation_error")
                # Renew from current expiry when extending the same plan; otherwise start now.
                if target["membership_plan"] == plan and target["membership_expires_at"] and int(target["membership_expires_at"]) > utc_now():
                    base = int(target["membership_expires_at"])
                else:
                    base = utc_now()
                new_expires = base + int(days) * 86400
                changes["membership_days"] = int(days)
            changes["membership_plan"] = plan
        elif "membership_days" in body:
            error(400, "延长期限时请同时指定 membership_plan", "validation_error")

        changes_for_log = {k: v for k, v in changes.items() if k != "membership_days"}
        if "membership_plan" in changes and new_plan != "free":
            changes_for_log["membership_expires_at"] = iso_from_ts(new_expires)
        if changes_for_log or plan_changed:
            conn.execute(
                "UPDATE users SET display_name=?, role=?, is_active=?, membership_plan=?, membership_expires_at=?, updated_at=? WHERE id=?",
                (new_name, new_role, new_active, new_plan, new_expires, utc_now(), uid),
            )
            if new_active == 0:
                conn.execute("UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL", (utc_now(), uid))
            audit(conn, admin["id"], "admin.user.update", target["email"], {"user_id": uid, "changes": changes_for_log})
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    finally:
        conn.close()
    return 200, {"ok": True, "user": serialize_user(row), "message": "用户权限已更新" if changes else "没有变化"}


def api_admin_audit(h: "Handler") -> tuple[int, Any]:
    h.require_admin()
    try:
        limit = max(1, min(200, int(h.query.get("limit", 80))))
    except ValueError:
        limit = 80
    conn = db()
    try:
        rows = conn.execute(
            "SELECT a.*, u.email AS actor_email FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    finally:
        conn.close()
    items = []
    for r in rows:
        try:
            detail = json.loads(r["detail"]) if r["detail"] else None
        except Exception:
            detail = r["detail"]
        items.append({"id": r["id"], "action": r["action"], "target": r["target"], "detail": detail, "actor_email": r["actor_email"], "created_at": iso_from_ts(r["created_at"])})
    return 200, {"items": items, "count": len(items)}


def api_assistant(h: "Handler") -> tuple[int, Any]:
    body = h.read_json()
    message = str(body.get("message", "")).strip()
    if not message:
        error(400, "请输入问题", "validation_error")
    if len(message) > 1000:
        error(400, "问题长度不能超过 1000 字", "validation_error")
    user = h.optional_user()
    reply: str
    m = re.search(r"\b(\d{6})\b", message)
    if m:
        symbol = m.group(1)
        k = kline_snapshot(symbol, limit=80, allow_upstream=False)
        if k and k.get("bars"):
            if user and not has_entitlement(user, "assistant:stock"):
                reply = f"个股 {symbol} 的 AI 解读属于普通会员及以上权益。当前为免费体验账号，可在“会员中心”本地开通后使用。"
            else:
                bars = k["bars"]
                last = bars[-1]
                closes = [to_float(b.get("close")) for b in bars]
                ma20 = sum(closes[-20:]) / min(20, len(closes))
                hi = max(to_float(b.get("high")) for b in bars[-20:])
                lo = min(to_float(b.get("low")) for b in bars[-20:])
                trend = "短期偏强" if closes[-1] > ma20 else "短期偏弱"
                reply = (
                    f"【{k.get('name', symbol)} {symbol} · 本地快照速览】\n"
                    f"• 最新交易日：{last.get('date')}\n• 收盘价：{closes[-1]:.2f} 元，当日涨跌：{to_float(last.get('change_pct')):+.2f}%\n"
                    f"• 20 日均线：{ma20:.2f} 元，现价位于均线{'上方' if closes[-1] >= ma20 else '下方'}（{trend}）\n"
                    f"• 近 20 日区间：{lo:.2f} — {hi:.2f} 元\n\n"
                    "以上由本地规则模板基于缓存行情生成，仅用于演示，不构成投资建议。"
                )
        else:
            reply = f"本地暂无 {symbol} 的行情快照。当前可直接体验：600519 贵州茅台、000001 平安银行、510300 沪深300ETF；也可以到 K 线页搜索其他代码。"
    elif any(w in message for w in ("温度", "情绪", "大盘", "市场")):
        temp = load_json("temperature.json")
        t = temp["temperature_series"][-1]
        dw = load_json("daily-watch.json")
        dist = dw["intraday_market_distribution"]
        reply = (
            "【本地市场温度速览】\n"
            f"• 市场温度原值：{to_float(t.get('temperature_raw')):.1f}，综合温度：{to_float(t.get('temperature')):.1f}\n"
            f"• 上证指数：{to_float(dist.get('sh_latest_close')):.2f}，涨跌：{to_float(dist.get('sh_latest_close'))/to_float(dist.get('sh_prev_close'))*100-100:+.2f}%\n"
            f"• 上涨 {dist.get('rise_count')} 家 / 下跌 {dist.get('fall_count')} 家；涨停-like {dist.get('limit_up_like_count')} 家，跌停-like {dist.get('limit_down_like_count')} 家\n\n"
            "数据为 2026-12-22 的公开快照，仅作功能演示。"
        )
    elif any(w in message for w in ("板块", "行业", "热点", "概念")):
        dw = load_json("daily-watch.json")
        gain = dw["sector_rankings"]["industry"]["gainers"][:5]
        lines = [f"{i+1}. {x['name']}  {x['change_pct']:+.2f}%  温度 {to_float(x.get('temperature')):.0f}" for i, x in enumerate(gain)]
        reply = "【行业涨幅前五 · 2026-12-22 快照】\n" + "\n".join(lines) + "\n\n可前往“板块热度”查看完整热力图。"
    elif any(w in message for w in ("会员", "权限", "升级")):
        reply = "免费体验账号可以查看行情并使用自选股；普通会员解锁本地研报生成和个股助手；高级会员额外解锁热门概念筛选、深度研究优选内容和策略详细指标。你可以在“会员中心”选择套餐并本地开通，演示环境不会真实扣款。"
    elif any(w in message for w in ("策略", "回测", "收益")):
        reply = "策略页面提供活跃市值、温度计、周线 KDJ 三类共 10 张策略卡片，包含累计收益、最大回撤、Sharpe、Calmar 与资金占用率。点击卡片可查看详情；高级会员还可查看完整信号历史字段。"
    else:
        reply = "你好，我是本地规则投研助手。你可以问我：\n• “分析一下 600519”\n• “今天市场温度和大盘怎么样？”\n• “今天哪些行业涨幅靠前？”\n• “会员权限有什么区别？”\n\n我会使用本地缓存的 2026-12-22 公开快照回答，不会把你的问题发送到外部模型。"
    return 200, {"reply": reply, "mode": "local-rules", "authenticated": bool(user), "suggestions": ["分析一下 600519", "今天市场温度和大盘怎么样？", "哪些行业涨幅靠前？", "会员权限有什么区别？"]}


# ---------------------------------------------------------------------------
# HTTP server plumbing
# ---------------------------------------------------------------------------


ROUTES: list[tuple[str, re.Pattern[str], Any]] = [
    ("GET", re.compile(r"^/api/health$"), api_health),
    ("GET", re.compile(r"^/api/meta$"), api_meta),
    ("POST", re.compile(r"^/api/auth/register$"), api_register),
    ("POST", re.compile(r"^/api/auth/login$"), api_login),
    ("POST", re.compile(r"^/api/auth/logout$"), api_logout),
    ("GET", re.compile(r"^/api/auth/me$"), api_me),
    ("PATCH", re.compile(r"^/api/auth/profile$"), api_me_update),
    ("POST", re.compile(r"^/api/auth/change-password$"), api_change_password),
    ("GET", re.compile(r"^/api/daily-market-analyses/dates$"), api_daily_dates),
    ("GET", re.compile(r"^/api/daily-market-analyses/(?P<date>\d{4}-\d{2}-\d{2})$"), api_daily_analysis),
    ("GET", re.compile(r"^/api/stock-analyses/recent$"), api_stock_analysis_recent),
    ("POST", re.compile(r"^/api/stock-analyses/generate$"), api_stock_analysis_generate),
    ("GET", re.compile(r"^/api/stock-analyses/(?P<symbol>[A-Za-z0-9.]{2,16})$"), api_stock_analysis),
    ("GET", re.compile(r"^/api/quant-research/articles$"), api_quant_articles),
    ("GET", re.compile(r"^/api/premium/insights$"), api_premium_insights),
    ("GET", re.compile(r"^/api/daily-watch$"), api_daily_watch),
    ("GET", re.compile(r"^/api/daily-watch/index-snapshots$"), api_index_snapshots),
    ("GET", re.compile(r"^/api/daily-watch/market-amount$"), api_market_amount),
    ("GET", re.compile(r"^/api/daily-watch/limit-stocks$"), api_limit_stocks),
    ("GET", re.compile(r"^/api/daily-watch/sector-rankings$"), api_daily_sector_rankings),
    ("GET", re.compile(r"^/api/sector-indicators/heatmap$"), api_heatmap),
    ("GET", re.compile(r"^/api/limit-stocks$"), api_limit_stocks),
    ("GET", re.compile(r"^/api/market-indicators/temperature$"), api_temperature),
    # ---- captured original indicator APIs (public) -------------------------
    ("GET", re.compile(r"^/api/market-indicators/(?P<key>active-market-cap)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-indicators/(?P<key>limit-up-height)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-indicators/(?P<key>dividend-bond-spread)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-indicators/valuation/ranking$"), api_valuation_ranking),
    ("GET", re.compile(r"^/api/market-indicators/(?P<key>valuation)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-indicators/(?P<key>market-cap-gdp)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-indicators/(?P<key>margin-balance)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-indicators/(?P<key>national-team)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-breadth/(?P<key>right-side-ratio)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/market-concentration/(?P<key>industry-cr)$"), api_original_indicator),
    ("GET", re.compile(r"^/api/(?P<key>market-cap-gdp|margin-balance)$"), api_indicator_alias),
    ("GET", re.compile(r"^/api/market-indicators/temperature-v2$"), api_temperature_v2),
    # ---- original strategy-tracking backtest APIs --------------------------
    ("GET", re.compile(r"^/api/strategy-backtest/runs$"), api_backtest_runs),
    ("GET", re.compile(r"^/api/strategy-backtest/runs/(?P<run_id>[A-Za-z0-9_.-]+)/(?P<part>trades|daily|benchmark)$"), api_backtest_part),
    ("GET", re.compile(r"^/api/strategy-backtest/runs/(?P<run_id>[A-Za-z0-9_.-]+)$"), api_backtest_detail),
    ("GET", re.compile(r"^/api/instruments/search$"), api_instruments_search),
    ("GET", re.compile(r"^/api/instruments/(?P<symbol>[A-Za-z0-9.]{2,16})/daily-bars$"), api_kline),
    ("GET", re.compile(r"^/api/strategies/cards$"), api_strategies),
    ("GET", re.compile(r"^/api/strategies/cards/(?P<id>[a-z0-9-]{2,80})$"), api_strategy_public_detail),
    ("GET", re.compile(r"^/api/strategies/(?P<id>[a-z0-9-]{2,80})$"), api_strategy_detail),
    ("GET", re.compile(r"^/api/screener/strategies$"), api_screener_list),
    ("GET", re.compile(r"^/api/screener/factor-dims$"), api_factor_dims),
    ("GET", re.compile(r"^/api/screener/industry-concept-options$"), api_screener_options),
    ("GET", re.compile(r"^/api/screener/(?P<key>[a-z0-9-]{2,50})/latest$"), api_screener_latest),
    ("GET", re.compile(r"^/api/screener/(?P<key>[a-z0-9-]{2,50})/hot-concepts$"), api_screener_hot_concepts),
    ("GET", re.compile(r"^/api/watchlist$"), api_watchlist_get),
    ("POST", re.compile(r"^/api/watchlist$"), api_watchlist_add),
    ("DELETE", re.compile(r"^/api/watchlist/(?P<symbol>[A-Za-z0-9.]{2,16})$"), api_watchlist_delete),
    ("GET", re.compile(r"^/api/membership/plans$"), api_plans),
    ("GET", re.compile(r"^/api/membership/me$"), api_membership_me),
    ("POST", re.compile(r"^/api/membership/subscribe$"), api_subscribe),
    ("GET", re.compile(r"^/api/admin/users$"), api_admin_users),
    ("PATCH", re.compile(r"^/api/admin/users/(?P<id>\d+)$"), api_admin_patch_user),
    ("GET", re.compile(r"^/api/admin/audit$"), api_admin_audit),
    ("POST", re.compile(r"^/api/ai/assistant$"), api_assistant),
]


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "TouziKexueClone/1.0"
    sys_version = ""

    # These are filled per request in _handle.
    url_path: str
    query: dict[str, str]
    path_params: dict[str, str]

    def log_message(self, fmt: str, *args: Any) -> None:
        if getattr(self.server, "quiet", False):
            return
        sys.stderr.write("[%s] %s %s\n" % (time.strftime("%H:%M:%S"), self.address_string(), fmt % args))

    def do_GET(self) -> None:
        self._handle("GET")

    def do_POST(self) -> None:
        self._handle("POST")

    def do_PATCH(self) -> None:
        self._handle("PATCH")

    def do_DELETE(self) -> None:
        self._handle("DELETE")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Allow", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _handle(self, method: str) -> None:
        try:
            split = urllib.parse.urlsplit(self.path)
            self.url_path = urllib.parse.unquote(split.path)
            self.query = {k: v[-1] for k, v in urllib.parse.parse_qs(split.query, keep_blank_values=True).items()}
            self.path_params = {}
            if self.url_path.startswith("/api/"):
                self._handle_api(method)
            elif method == "GET":
                self._serve_static()
            else:
                self._json(405, {"detail": "Method Not Allowed", "code": "method_not_allowed"})
        except APIError as exc:
            payload = {"detail": exc.detail, "code": exc.code}
            if exc.extra:
                payload.update(exc.extra)
            self._json(exc.status, payload)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:  # keep API errors JSON; log details server-side
            traceback.print_exc()
            self._json(500, {"detail": "服务器内部错误", "code": "internal_error", "request_id": secrets.token_hex(4)})

    def _handle_api(self, method: str) -> None:
        for route_method, pattern, handler in ROUTES:
            if route_method != method:
                continue
            m = pattern.fullmatch(self.url_path)
            if not m:
                continue
            self.path_params = m.groupdict()
            result = handler(self)
            if not isinstance(result, tuple) or len(result) not in (2, 3):
                raise RuntimeError("handler returned invalid result")
            status, payload = result[0], result[1]
            headers = result[2] if len(result) == 3 else None
            self._json(status, payload, headers=headers)
            return
        self._json(404, {"detail": "接口不存在", "code": "not_found"})

    def _json(self, status: int, payload: Any, headers: dict[str, str] | None = None) -> None:
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        if headers:
            for k, v in headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _serve_static(self) -> None:
        if self.url_path == "/favicon.ico":
            self.url_path = "/static/favicon.svg"
        rel = self.url_path
        if rel.startswith("/static/"):
            rel = rel[len("/static/"):]
        elif rel == "/" or rel == "":
            rel = "index.html"
        candidate = (STATIC_DIR / rel.lstrip("/")).resolve()
        static_root = STATIC_DIR.resolve()
        if static_root not in candidate.parents or not candidate.is_file():
            # SPA history fallback for paths without a file extension.
            if "." not in Path(self.url_path).name and self.url_path != "/api":
                candidate = STATIC_DIR / "index.html"
            else:
                self._text(404, "Not Found", "text/plain; charset=utf-8")
                return
        ctype = mimetypes.guess_type(str(candidate))[0] or "application/octet-stream"
        if candidate.suffix == ".js":
            ctype = "text/javascript; charset=utf-8"
        elif candidate.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif candidate.suffix == ".html":
            ctype = "text/html; charset=utf-8"
        elif candidate.suffix == ".svg":
            ctype = "image/svg+xml"
        data = candidate.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        if candidate.suffix == ".html":
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
            )
        self.end_headers()
        self.wfile.write(data)

    def _text(self, status: int, text: str, ctype: str) -> None:
        data = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def read_json(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            error(400, "请求体长度不正确", "invalid_request")
        if length < 0 or length > MAX_BODY_BYTES:
            error(413, "请求体过大", "payload_too_large")
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        try:
            obj = json.loads(raw.decode("utf-8"))
        except Exception:
            error(400, "请求体不是有效的 JSON", "invalid_json")
        if not isinstance(obj, dict):
            error(400, "请求体需要是 JSON 对象", "invalid_json")
        return obj

    def read_token(self) -> str | None:
        auth = self.headers.get("Authorization", "")
        if auth.lower().startswith("bearer "):
            return auth[7:].strip()
        cookie = self.headers.get("Cookie", "")
        for part in cookie.split(";"):
            k, sep, v = part.strip().partition("=")
            if sep and k == "tz_session" and v:
                return v
        return None

    def optional_user(self) -> dict[str, Any] | None:
        token = self.read_token()
        if not token:
            return None
        th = hashlib.sha256(token.encode("ascii", "ignore")).hexdigest()
        conn = db()
        try:
            row = conn.execute(
                "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.is_active=1",
                (th, utc_now()),
            ).fetchone()
        finally:
            conn.close()
        return serialize_user(row) if row else None

    def require_user(self) -> dict[str, Any]:
        user = self.optional_user()
        if not user:
            error(401, "请先登录", "authentication_required")
        return user

    def require_admin(self) -> dict[str, Any]:
        user = self.require_user()
        if user["role"] != "admin":
            error(403, "需要管理员权限", "admin_required")
        return user


class AppServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    quiet = False


def make_server(host: str = "127.0.0.1", port: int = 8765, quiet: bool = False) -> AppServer:
    init_db()
    server = AppServer((host, port), Handler)
    server.quiet = quiet
    return server


def main() -> None:
    parser = argparse.ArgumentParser(description="TouziKexue local clone server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args()
    server = make_server(args.host, args.port, args.quiet)
    print(f"\n  投资科学 · 本地克隆版 已启动")
    print(f"  → http://{args.host}:{args.port}")
    print("  演示账号：admin@touzikexue.local / Admin@123456（管理员）")
    print("  普通会员：member@touzikexue.local / Member@123456")
    print("  高级会员：pro@touzikexue.local / Pro@123456")
    print("  免费用户：demo@touzikexue.local / Demo@123456\n")
    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        print("\nStopping...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
