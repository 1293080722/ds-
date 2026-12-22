#!/usr/bin/env python3
"""End-to-end API checks for the local Touzi Kexue clone.

Run from the project directory:
    python tests/test_api.py

The test server uses a throwaway SQLite database beside this test file,
so running it never touches the live demo data.
"""
from __future__ import annotations

import json
import os
import shutil
import sys
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server  # noqa: E402


class Client:
    def __init__(self, base: str, token: str | None = None):
        self.base = base
        self.token = token

    def call(self, method: str, path: str, body=None, token: str | None = None, raw: bool = False):
        data = None if body is None else json.dumps(body).encode("utf-8")
        headers = {"Accept": "application/json"}
        if body is not None:
            headers["Content-Type"] = "application/json"
        active = token if token is not None else self.token
        if active:
            headers["Authorization"] = f"Bearer {active}"
        url = self.base + urllib.parse.quote(path, safe="/?=&%+-_.:~")
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                payload = resp.read()
                if raw:
                    return resp.status, payload, dict(resp.headers)
                return resp.status, json.loads(payload)
        except urllib.error.HTTPError as exc:
            try:
                payload = exc.read()
            finally:
                exc.close()
            try:
                parsed = json.loads(payload)
            except Exception:
                parsed = payload
            return exc.code, parsed


class APITest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parent / "_test_storage"
        shutil.rmtree(root, ignore_errors=True)
        root.mkdir(parents=True, exist_ok=True)
        cls.tmp = root
        cls.old_storage = os.environ.get("TOUZIKE_STORAGE")
        # init_db() resolves storage from this environment variable on every start.
        os.environ["TOUZIKE_STORAGE"] = str(root)
        cls.httpd = server.make_server("127.0.0.1", 0, quiet=True)
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        cls.thread.start()
        cls.client = Client(cls.base)

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=3)
        if cls.old_storage is None:
            os.environ.pop("TOUZIKE_STORAGE", None)
        else:
            os.environ["TOUZIKE_STORAGE"] = cls.old_storage
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def login(self, email: str, password: str) -> tuple[str, dict]:
        status, data = self.client.call("POST", "/api/auth/login", {"email": email, "password": password})
        self.assertEqual(status, 200, data)
        return data["access_token"], data["user"]

    def test_01_public_meta_and_health(self):
        status, health = self.client.call("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(health["status"], "ok")
        status, meta = self.client.call("GET", "/api/meta")
        self.assertEqual(status, 200)
        self.assertEqual(set(meta["plans"]), {"free", "basic", "pro"})
        self.assertEqual(meta["plans"]["basic"]["price_per_month"], 58)
        self.assertEqual(meta["plans"]["pro"]["price_per_month"], 128)
        self.assertTrue(meta["local_only"])

    def test_02_public_market_snapshots(self):
        for path in (
            "/api/daily-market-analyses/dates",
            "/api/daily-watch",
            "/api/sector-indicators/heatmap",
            "/api/market-indicators/temperature?days=90",
            "/api/strategies/cards",
            "/api/screener/strategies",
        ):
            status, data = self.client.call("GET", path)
            self.assertEqual(status, 200, f"{path}: {data}")
            self.assertIsInstance(data, (dict, list))
        status, result = self.client.call("GET", "/api/instruments/search?q=茅台")
        self.assertEqual(status, 200)
        items = result if isinstance(result, list) else result.get("items", [])
        self.assertTrue(any(str(it.get("symbol")) == "600519" for it in items), items)

    def test_02b_reverse_engineered_backtests_and_indicators(self):
        status, runs = self.client.call("GET", "/api/strategy-backtest/runs")
        self.assertEqual(status, 200, runs)
        self.assertEqual(len(runs), 4)
        self.assertAlmostEqual(runs[0]["stats"]["total_return_pct"], 81.87, places=2)
        run_id = runs[0]["run_id"]
        base = f"/api/strategy-backtest/runs/{run_id}"
        status, detail = self.client.call("GET", base)
        self.assertEqual(status, 200, detail)
        self.assertEqual(detail["run_id"], run_id)
        self.assertIn("sell_strategy", detail["strategy_spec"])
        self.assertEqual(detail["stats"]["trade_count"], 153)
        status, trades = self.client.call("GET", base + "/trades")
        self.assertEqual(status, 200, trades)
        self.assertEqual(len(trades), detail["stats"]["trade_count"])
        self.assertTrue(trades[0]["symbol"])
        status, daily = self.client.call("GET", base + "/daily")
        self.assertEqual(status, 200, daily)
        self.assertGreater(len(daily), 300)
        self.assertIn("capital_after_close", daily[0])
        status, benchmark = self.client.call("GET", base + "/benchmark")
        self.assertEqual(status, 200, benchmark)
        self.assertEqual(len(benchmark["series"]), 3)
        status, _ = self.client.call("GET", "/api/strategy-backtest/runs/not-a-real-run")
        self.assertEqual(status, 404)

        indicator_paths = (
            "/api/market-indicators/temperature-v2?days=90",
            "/api/market-indicators/active-market-cap?days=90",
            "/api/market-indicators/national-team?view=chart",
            "/api/market-indicators/national-team?view=shares",
            "/api/market-indicators/margin-balance",
            "/api/market-indicators/market-cap-gdp",
            "/api/market-indicators/valuation?days=90",
            "/api/market-indicators/dividend-bond-spread?days=500",
            "/api/market-breadth/right-side-ratio?days=90",
            "/api/market-concentration/industry-cr?days=90",
            "/api/market-indicators/limit-up-height?days=90",
        )
        for path in indicator_paths:
            status, data = self.client.call("GET", path)
            self.assertEqual(status, 200, f"{path}: {data}")
            self.assertIsInstance(data, dict)
        _, temp = self.client.call("GET", "/api/market-indicators/temperature-v2?days=90")
        self.assertEqual(len(temp["temperature_series"]), 90)
        self.assertIn("participation_score", temp["temperature_series"][-1])
        _, ranking = self.client.call("GET", "/api/market-indicators/valuation/ranking")
        self.assertEqual(len(ranking["rows"]), 11)
        self.assertIn("valuation_score", ranking["rows"][0])

        # All 10 strategy details are public snapshots and return the shape used by
        # the full strategy page (no legacy {"card": ...} envelope).
        status, cards = self.client.call("GET", "/api/strategies/cards")
        self.assertEqual(status, 200)
        self.assertEqual(len(cards["cards"]), 10)
        for card in cards["cards"]:
            status, detail = self.client.call("GET", f"/api/strategies/cards/{card['id']}?view=page")
            self.assertEqual(status, 200, f"{card['id']}: {detail}")
            self.assertNotIn("card", detail)
            self.assertEqual(detail["id"], card["id"])
            self.assertIsInstance(detail["history"], list)
            self.assertGreater(len(detail["history"]), 0)
            self.assertIsInstance(detail["trades"], list)
            self.assertIn("performance", detail)
            self.assertIn("capital", detail)
        status, _ = self.client.call("GET", "/api/strategies/cards/not-a-real-strategy?view=page")
        self.assertEqual(status, 404)
        # The legacy entitlement-gated detail endpoint is kept for compatibility.
        status, _ = self.client.call("GET", "/api/strategies/active-market-cap-v1-csi300-etf")
        self.assertEqual(status, 401)

    def test_03_watchlist_requires_login_and_is_per_user(self):
        status, _ = self.client.call("GET", "/api/watchlist")
        self.assertEqual(status, 401)
        token, _ = self.login("demo@touzikexue.local", "Demo@123456")
        user = Client(self.base, token)
        status, data = user.call("POST", "/api/watchlist", {"symbol": "600519"})
        self.assertEqual(status, 201, data)
        self.assertTrue(data["ok"])
        status, listing = user.call("GET", "/api/watchlist")
        self.assertEqual(status, 200)
        self.assertIn("600519", [x["symbol"] for x in listing["items"]])
        # Another account has an isolated list.
        other_token, _ = self.login("member@touzikexue.local", "Member@123456")
        other = Client(self.base, other_token)
        _, other_list = other.call("GET", "/api/watchlist")
        self.assertNotIn("600519", [x["symbol"] for x in other_list["items"]])
        status, _ = user.call("DELETE", "/api/watchlist/600519")
        self.assertEqual(status, 200)
        _, listing = user.call("GET", "/api/watchlist")
        self.assertNotIn("600519", [x["symbol"] for x in listing["items"]])

    def test_04_permissions_follow_membership_plan(self):
        token, user = self.login("demo@touzikexue.local", "Demo@123456")
        demo = Client(self.base, token)
        self.assertEqual(user["membership_plan"], "free")
        status, premium = demo.call("GET", "/api/premium/insights")
        self.assertEqual(status, 403, premium)
        status, created = demo.call("POST", "/api/stock-analyses/generate", {"symbol": "600519"})
        self.assertEqual(status, 403, created)

        member_token, member = self.login("member@touzikexue.local", "Member@123456")
        self.assertEqual(member["membership_plan"], "basic")
        self.assertIn("research:generate", member["entitlements"])
        self.assertNotIn("research:premium", member["entitlements"])
        member_client = Client(self.base, member_token)
        status, report = member_client.call("POST", "/api/stock-analyses/generate", {"symbol": "600519"})
        self.assertEqual(status, 201, report)
        self.assertEqual(report["report"]["symbol"], "600519")
        self.assertTrue(report["report"]["content_markdown"])
        status, _ = member_client.call("GET", "/api/premium/insights")
        self.assertEqual(status, 403)

        pro_token, pro = self.login("pro@touzikexue.local", "Pro@123456")
        self.assertEqual(pro["membership_plan"], "pro")
        self.assertIn("research:premium", pro["entitlements"])
        self.assertIn("strategies:details", pro["entitlements"])
        pro_client = Client(self.base, pro_token)
        status, premium = pro_client.call("GET", "/api/premium/insights")
        self.assertEqual(status, 200, premium)
        self.assertGreater(len(premium["items"]), 0)

    def test_05_purchase_grants_entitlement_without_real_payment(self):
        token, _ = self.login("demo@touzikexue.local", "Demo@123456")
        demo = Client(self.base, token)
        status, before = demo.call("GET", "/api/auth/me")
        self.assertEqual(status, 200)
        # This demo account may already have been upgraded by another test run; use a fresh account.
        status, created = self.client.call(
            "POST", "/api/auth/register",
            {"email": "buyer@example.com", "password": "BuyerPass123", "display_name": "测试买家"},
        )
        self.assertEqual(status, 201, created)
        buyer = Client(self.base, created["access_token"])
        status, purchased = buyer.call("POST", "/api/membership/subscribe", {"plan": "pro", "billing_cycle": "yearly"})
        self.assertEqual(status, 201, purchased)
        self.assertTrue(purchased["demo_billing"] if "demo_billing" in purchased else purchased["ok"])
        self.assertEqual(purchased["order"]["amount_cents"], 128 * 100 * 12 * 0.88)
        self.assertEqual(purchased["user"]["membership_plan"], "pro")
        self.assertIn("screener:hot_concepts", purchased["entitlements"])
        status, premium = buyer.call("GET", "/api/premium/insights")
        self.assertEqual(status, 200, premium)

    def test_06_admin_can_manage_permissions_and_audit(self):
        status, _ = self.client.call("GET", "/api/admin/users")
        self.assertEqual(status, 401)
        user_token, _ = self.login("member@touzikexue.local", "Member@123456")
        status, _ = Client(self.base, user_token).call("GET", "/api/admin/users")
        self.assertEqual(status, 403)
        admin_token, admin = self.login("admin@touzikexue.local", "Admin@123456")
        self.assertEqual(admin["role"], "admin")
        admin_client = Client(self.base, admin_token)
        status, data = admin_client.call("GET", "/api/admin/users")
        self.assertEqual(status, 200, data)
        target = next(u for u in data["users"] if u["email"] == "buyer@example.com")
        status, updated = admin_client.call(
            "PATCH", f"/api/admin/users/{target['id']}",
            {"membership_plan": "basic", "membership_days": 45},
        )
        self.assertEqual(status, 200, updated)
        self.assertEqual(updated["user"]["membership_plan"], "basic")
        status, _ = admin_client.call("PATCH", f"/api/admin/users/{admin['id']}", {"is_active": False})
        self.assertEqual(status, 400)
        status, audit = admin_client.call("GET", "/api/admin/audit?limit=30")
        self.assertEqual(status, 200, audit)
        self.assertTrue(any(a["action"] == "admin.user.update" for a in audit["items"]), audit["items"][:3])

    def test_07_account_registration_login_logout(self):
        status, created = self.client.call(
            "POST", "/api/auth/register",
            {"email": "reader@example.com", "password": "ReaderPass123", "display_name": "新读者"},
        )
        self.assertEqual(status, 201, created)
        token = created["access_token"]
        status, me = Client(self.base, token).call("GET", "/api/auth/me")
        self.assertEqual(status, 200)
        self.assertEqual(me["user"]["email"], "reader@example.com")
        status, _ = self.client.call(
            "POST", "/api/auth/register",
            {"email": "reader@example.com", "password": "ReaderPass123", "display_name": "重复"},
        )
        self.assertEqual(status, 409)
        status, _ = self.client.call("POST", "/api/auth/login", {"email": "reader@example.com", "password": "wrong-password"})
        self.assertEqual(status, 401)
        status, logged_in = self.client.call("POST", "/api/auth/login", {"email": "reader@example.com", "password": "ReaderPass123"})
        self.assertEqual(status, 200)
        status, logout = Client(self.base, logged_in["access_token"]).call("POST", "/api/auth/logout", {})
        self.assertEqual(status, 200)
        status, _ = Client(self.base, logged_in["access_token"]).call("GET", "/api/auth/me")
        self.assertEqual(status, 401)

    def test_08_assistant_answers_with_local_snapshot(self):
        status, reply = self.client.call("POST", "/api/ai/assistant", {"message": "帮我看看 600519 的走势"})
        self.assertEqual(status, 200, reply)
        self.assertIn("600519", reply.get("reply", ""))
        status, _ = self.client.call("POST", "/api/ai/assistant", {"message": "   "})
        self.assertEqual(status, 400)

    def test_09_frontend_assets_and_spa_fallback(self):
        status, html_bytes, headers = self.client.call("GET", "/", raw=True)
        self.assertEqual(status, 200)
        html = html_bytes.decode("utf-8")
        self.assertIn("投资科学", html)
        self.assertIn("/static/js/main.js", html)
        for path in (
            "/static/css/base.css", "/static/css/custom.css", "/static/js/core.js",
            "/static/js/charts.js", "/static/js/pages-market.js", "/static/js/pages-ai.js",
            "/static/js/pages-account.js", "/static/js/main.js", "/static/css/enhance.css",
            "/static/js/pages-backtest.js", "/static/js/pages-indicators.js", "/static/js/pages-extra.js",
        ):
            status, payload, _ = self.client.call("GET", path, raw=True)
            self.assertEqual(status, 200, path)
            self.assertGreater(len(payload), 200, path)
        status, _, _ = self.client.call("GET", "/some/spa/route", raw=True)
        self.assertEqual(status, 200)


if __name__ == "__main__":
    unittest.main(verbosity=2)
