"""Offline tests for the daily strategy indicator monitor (stdlib only)."""

from __future__ import annotations

import contextlib
import copy
import io
import json
import math
import shutil
import unittest
import uuid
from contextlib import contextmanager
from datetime import datetime
from email import policy
from pathlib import Path
from unittest import mock

from monitor.config import CST
from monitor.emailer import build_email, read_smtp_config, send_email
from monitor.engine import build_report, evaluate_amc, evaluate_kdj, evaluate_temperature
from monitor.indicators import (
    amc_metrics_at,
    compute_weekly_kdj,
    latest_amc_metrics,
    latest_temperature_metrics,
    merge_live_into_weekly_bars,
    parse_tencent_quotes,
    _series,
)
from monitor.render import build_subject, render_html, render_text
from monitor.screenshots import plan_chart_captures
from monitor import run as monitor_run


FIXTURES = Path(__file__).resolve().parent / "fixtures" / "monitor"
MONITOR_TIME = datetime(2026, 12, 22, 14, 30, 0, tzinfo=CST)

@contextmanager
def local_tmp():
    """Use workspace storage; some Windows sandbox temp ACLs are read-only."""
    root = Path(__file__).resolve().parent / "_tmp_monitor"
    root.mkdir(exist_ok=True)
    path = root / ("run-" + uuid.uuid4().hex[:12])
    path.mkdir()
    try:
        yield str(path)
    finally:
        shutil.rmtree(path, ignore_errors=True)


def load_fixture(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8-sig"))


class MonitorFixtures:
    cards_payload = load_fixture("cards.json")
    cards = {card["id"]: card for card in cards_payload["cards"]}
    amc_payload = load_fixture("amc.json")
    temperature_payload = load_fixture("temperature.json")
    weekly_payload = load_fixture("weekly_bars.json")
    quotes_text = (FIXTURES / "quotes_tencent.txt").read_text(encoding="utf-8")
    quotes = parse_tencent_quotes(quotes_text)


class IndicatorTests(unittest.TestCase):
    def test_quote_parser_reads_live_fields_and_time(self):
        quotes = MonitorFixtures.quotes
        self.assertEqual(
            set(quotes),
            {"000001", "512890", "510300", "588000", "159915", "510500", "512100"},
        )
        quote = quotes["512890"]
        self.assertEqual(quote["date"], "2026-12-22")
        self.assertEqual(quote["quote_time"], "2026-12-22T13:52:58+08:00")
        self.assertGreater(quote["price"], 0)
        self.assertIsNotNone(quote["change_pct"])
        self.assertEqual(quotes["000001"]["name"], "上证指数")

    def test_amc_latest_metrics_match_known_values(self):
        metrics = latest_amc_metrics(MonitorFixtures.amc_payload)
        self.assertEqual(metrics["date"], "2026-12-22")
        self.assertEqual(metrics["value"], 133797.0)
        self.assertEqual(metrics["single_day_pct"], -1.5725)
        self.assertEqual(metrics["two_day_pct"], -1.0984)
        self.assertEqual(metrics["ma10"], 139846.2)
        self.assertTrue(metrics["below_ma10"])

    def test_amc_entry_accepts_single_or_two_day_move(self):
        rows = _series(MonitorFixtures.amc_payload, "series")
        by_date = {row["date"]: i for i, row in enumerate(rows)}
        single = amc_metrics_at(rows, by_date["2026-11-27"])
        self.assertGreater(single["single_day_pct"], 4)
        self.assertTrue(single["single_day_pct"] >= 4 or single["two_day_pct"] >= 4)
        two_day = amc_metrics_at(rows, by_date["2026-11-24"])
        self.assertLess(two_day["single_day_pct"], 4)
        self.assertGreater(two_day["two_day_pct"], 4)
        self.assertTrue(two_day["single_day_pct"] >= 4 or two_day["two_day_pct"] >= 4)
        quiet = amc_metrics_at(rows, len(rows) - 1)
        self.assertFalse(quiet["single_day_pct"] >= 4 or quiet["two_day_pct"] >= 4)

    def test_temperature_metrics_use_raw_and_composite(self):
        metrics = latest_temperature_metrics(MonitorFixtures.temperature_payload)
        self.assertEqual(metrics["date"], "2026-12-22")
        self.assertEqual(metrics["temperature_raw"], 27.78)
        self.assertEqual(metrics["temperature"], 35.109)
        self.assertEqual(metrics["calculated_at"], "2026-12-22 11:33")
        self.assertEqual(metrics["regime"], "cool")
        self.assertEqual(metrics["direction"], "stable")
        self.assertTrue(metrics["is_complete"])

    def test_weekly_kdj_matches_published_history(self):
        bars = MonitorFixtures.weekly_payload["bars"]
        completed = [row for row in bars if row["date"] <= "2026-12-18"]
        result = compute_weekly_kdj(completed)
        self.assertEqual(result["date"], "2026-12-18")
        self.assertTrue(math.isclose(result["j_precise"], 57.17736604290266, abs_tol=1e-6))
        self.assertTrue(math.isclose(result["k"], 68.5554, abs_tol=5e-4))
        self.assertTrue(math.isclose(result["d"], 74.2445, abs_tol=5e-4))

        full = compute_weekly_kdj(bars)
        self.assertEqual(full["date"], "2026-12-21")
        self.assertTrue(math.isclose(full["j_precise"], 40.29662390272307, abs_tol=1e-5))

    def test_live_quote_updates_current_week_kdj(self):
        quote = MonitorFixtures.quotes["512890"]
        merged, meta = merge_live_into_weekly_bars(MonitorFixtures.weekly_payload["bars"], quote)
        last = merged[-1]
        self.assertEqual(last["date"], "2026-12-21")  # Monday labels the current unfinished week
        self.assertEqual(last["close"], quote["price"])
        self.assertGreaterEqual(last["high"], quote["high"])
        self.assertLessEqual(last["low"], quote["low"])
        self.assertTrue(meta["updated_existing_week"])
        result = compute_weekly_kdj(merged)
        self.assertTrue(math.isclose(result["j"], 46.0579, abs_tol=5e-4))
        self.assertEqual(result["window_high"], 1.273)
        self.assertEqual(result["window_low"], 1.192)
        # Ensure the original captured payload was not mutated.
        self.assertEqual(MonitorFixtures.weekly_payload["bars"][-1]["close"], 1.226)

    def test_new_week_quote_appends_partial_bar(self):
        quote = copy.deepcopy(MonitorFixtures.quotes["512890"])
        quote["date"] = "2026-12-28"
        quote["quote_time"] = "2026-12-28T10:00:00+08:00"
        merged, meta = merge_live_into_weekly_bars(MonitorFixtures.weekly_payload["bars"], quote)
        self.assertEqual(len(merged), len(MonitorFixtures.weekly_payload["bars"]) + 1)
        self.assertEqual(merged[-1]["date"], "2026-12-28")
        self.assertTrue(meta["appended_partial_week"])


class SignalRuleTests(unittest.TestCase):
    def setUp(self):
        self.quotes = MonitorFixtures.quotes
        self.trade_date = "2026-12-22"
        self.temperature = latest_temperature_metrics(MonitorFixtures.temperature_payload)
        self.amc = latest_amc_metrics(MonitorFixtures.amc_payload)

    def test_temperature_cash_below_threshold_buys(self):
        for card_id in (
            "cold-temperature-csi300-etf",
            "cold-temperature-star50-etf",
            "cold-temperature-chinext-etf",
        ):
            result = evaluate_temperature(
                MonitorFixtures.cards[card_id], self.temperature, self.quotes, self.trade_date
            )
            self.assertEqual(result["action"], "BUY")
            self.assertTrue(result["buy_trigger"])
            self.assertFalse(result["sell_trigger"])

    def test_temperature_equal_threshold_and_holding_exit(self):
        card = copy.deepcopy(MonitorFixtures.cards["cold-temperature-csi300-etf"])
        equal = dict(self.temperature, temperature_raw=30.0, date=self.trade_date)
        result = evaluate_temperature(card, equal, self.quotes, self.trade_date)
        self.assertEqual(result["action"], "WAIT")
        self.assertFalse(result["buy_trigger"])

        card["latest"]["state"] = "holding"
        high = dict(self.temperature, temperature_raw=30.01, date=self.trade_date)
        result = evaluate_temperature(card, high, self.quotes, self.trade_date)
        self.assertEqual(result["action"], "SELL")
        self.assertTrue(result["sell_trigger"])

        cool = dict(self.temperature, temperature_raw=29.0, date=self.trade_date)
        result = evaluate_temperature(card, cool, self.quotes, self.trade_date)
        self.assertEqual(result["action"], "HOLD")
        self.assertFalse(result["triggered"])

    def test_temperature_stale_data_never_triggers(self):
        stale = dict(self.temperature, date="2026-12-21")
        result = evaluate_temperature(
            MonitorFixtures.cards["cold-temperature-csi300-etf"], stale, self.quotes, self.trade_date
        )
        self.assertEqual(result["action"], "STALE")
        self.assertFalse(result["triggered"])

    def test_amc_cash_wait_and_holding_sell(self):
        card = MonitorFixtures.cards["active-market-cap-v1-csi300-etf"]
        cash = evaluate_amc(card, self.amc, self.quotes, self.trade_date)
        self.assertEqual(cash["action"], "WAIT")
        self.assertTrue(cash["sell_condition"])
        self.assertFalse(cash["triggered"])

        holding = copy.deepcopy(card)
        holding["latest"]["state"] = "holding"
        sell = evaluate_amc(holding, self.amc, self.quotes, self.trade_date)
        self.assertEqual(sell["action"], "SELL")
        self.assertTrue(sell["sell_trigger"])
        above = dict(self.amc, value=150000.0, below_ma10=False)
        hold = evaluate_amc(holding, above, self.quotes, self.trade_date)
        self.assertEqual(hold["action"], "HOLD")

    def test_amc_single_day_or_two_day_entry(self):
        card = copy.deepcopy(MonitorFixtures.cards["active-market-cap-v1-csi300-etf"])
        single = dict(self.amc, single_day_pct=4.0, two_day_pct=0.0, below_ma10=True)
        result = evaluate_amc(card, single, self.quotes, self.trade_date)
        self.assertEqual(result["action"], "BUY")
        two_day = dict(self.amc, single_day_pct=0.5, two_day_pct=4.2, below_ma10=True)
        result = evaluate_amc(card, two_day, self.quotes, self.trade_date)
        self.assertEqual(result["action"], "BUY")
        neither = dict(self.amc, single_day_pct=3.99, two_day_pct=3.99, below_ma10=False)
        result = evaluate_amc(card, neither, self.quotes, self.trade_date)
        self.assertEqual(result["action"], "WAIT")

    def test_rotation_ranking_top_one_vs_top_two(self):
        entry = dict(self.amc, single_day_pct=4.8, two_day_pct=5.2, below_ma10=False)
        one = evaluate_amc(
            MonitorFixtures.cards["active-market-cap-v1-rotation"], entry, self.quotes, self.trade_date
        )
        self.assertEqual(one["action"], "BUY")
        self.assertEqual(one["selected_symbols"][0], "510300")
        self.assertEqual(len(one["selected_symbols"]), 1)

        two = evaluate_amc(
            MonitorFixtures.cards["active-market-cap-v1-rotation-five-top-two"],
            entry,
            self.quotes,
            self.trade_date,
        )
        self.assertEqual(two["action"], "BUY")
        self.assertEqual(two["selected_symbols"], ["510300", "510500"])
        self.assertEqual(two["position_limit"], 2)
        self.assertAlmostEqual(two["weight_per_selected"], 0.5)

        three = evaluate_amc(
            MonitorFixtures.cards["active-market-cap-v1-rotation"], entry, self.quotes, self.trade_date
        )
        self.assertNotIn("512100", [row["symbol"] for row in three["ranking"]])

    def test_rotation_top_two_needs_two_tradable_candidates(self):
        entry = dict(self.amc, single_day_pct=4.8, two_day_pct=5.2, below_ma10=False)
        only_one = {symbol: self.quotes[symbol] for symbol in ("510300",)}
        result = evaluate_amc(
            MonitorFixtures.cards["active-market-cap-v1-rotation-five-top-two"],
            entry,
            only_one,
            self.trade_date,
        )
        self.assertEqual(result["action"], "WAIT")
        self.assertTrue(result["buy_condition"])
        self.assertFalse(result["buy_trigger"])

    def test_weekly_kdj_thresholds(self):
        card = copy.deepcopy(MonitorFixtures.cards["weekly-kdj-dividend-lowvol-etf"])
        weekly = {"j": 46.0579, "j_precise": 46.0579, "k": 62.16, "d": 70.22}
        meta = {"price": 1.232, "quote_time": "2026-12-22T13:52:58+08:00"}
        result = evaluate_kdj(card, weekly, meta, self.quotes["512890"], self.trade_date)
        self.assertEqual(result["action"], "WAIT")
        buy = evaluate_kdj(card, dict(weekly, j=0.0, j_precise=0.0), meta, self.quotes["512890"], self.trade_date)
        self.assertEqual(buy["action"], "BUY")
        card["latest"]["state"] = "holding"
        hold = evaluate_kdj(card, weekly, meta, self.quotes["512890"], self.trade_date)
        self.assertEqual(hold["action"], "HOLD")
        sell = evaluate_kdj(card, dict(weekly, j=100.0, j_precise=100.0), meta, self.quotes["512890"], self.trade_date)
        self.assertEqual(sell["action"], "SELL")


class ReportAndDeliveryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = build_report(
            MonitorFixtures.cards_payload,
            MonitorFixtures.amc_payload,
            MonitorFixtures.temperature_payload,
            MonitorFixtures.weekly_payload,
            MonitorFixtures.quotes,
            now=MONITOR_TIME,
            fetched_at="2026-12-22T14:30:00+08:00",
        )

    def test_full_report_counts_and_coverage(self):
        report = self.report
        self.assertEqual(report["summary"]["strategy_count"], 10)
        self.assertEqual(report["summary"]["buy_trigger_count"], 3)
        self.assertEqual(report["summary"]["sell_trigger_count"], 0)
        self.assertEqual(report["summary"]["wait_count"], 7)
        self.assertEqual(report["summary"]["stale_count"], 0)
        self.assertEqual(
            {row["group_key"] for row in report["strategies"]},
            {"active_market_cap", "temperature", "weekly_kdj"},
        )
        self.assertEqual(len(report["strategies"]), 10)
        self.assertEqual(report["trade_date"], "2026-12-22")
        self.assertEqual(report["as_of_quote_time"], "2026-12-22T13:52:57+08:00")

    def test_report_flags_known_source_lags(self):
        codes = {warning["code"] for warning in self.report["warnings"]}
        self.assertIn("TEMPERATURE_LAG", codes)
        self.assertIn("QUOTE_LAG", codes)
        self.assertIn("AMC_TIMESTAMP", codes)
        self.assertNotIn("AMC_STALE", codes)
        self.assertNotIn("TEMPERATURE_STALE", codes)
        lag = next(w for w in self.report["warnings"] if w["code"] == "TEMPERATURE_LAG")
        self.assertIn("11:33", lag["message"])
        self.assertIn("177", lag["message"])

    def test_text_subject_and_html_are_complete(self):
        subject = build_subject(self.report)
        self.assertIn("2026-12-22 14:30", subject)
        self.assertIn("买入触发 3", subject)
        text = render_text(self.report)
        for needle in (
            "今日结论：买入触发 3 项",
            "温度计抄底 · 沪深300ETF [空仓 → 买入触发]",
            "五指数前两名等权",
            "候选实时涨幅",
            "实时预估 J=46.06",
            "不构成投资建议",
        ):
            self.assertIn(needle, text)
        html = render_html(self.report)
        self.assertTrue(html.startswith("<!doctype html>"))
        for needle in (
            "投资科学 · 策略指标每日监控",
            "买入触发",
            "温度计抄底",
            "五指数前两名等权",
            "46.06",
            "数据质量与时效提示",
            "不构成投资建议",
        ):
            self.assertIn(needle, html)
        self.assertEqual(html.count("<table"), html.count("</table>"))
        self.assertNotIn("<script", html.lower())
        # The temperature raw/combined pair is trusted local markup.  It must
        # never be escaped into visible text in the email HTML.
        self.assertNotIn("&lt;span", html)
        self.assertNotIn("&lt;/span&gt;", html)
        self.assertRegex(
            html,
            r'<div style="font-size:25px;[^"]*">\d+\.\d+ <span style="font-size:14px;color:#8a8f98;font-weight:500;">/ \d+\.\d+</span></div>',
        )

    def test_email_message_contains_alternative_parts(self):
        message = build_email(
            self.report, sender="123456@qq.com", recipient="123456@qq.com"
        )
        self.assertIn("【镜像网站策略监控】", str(message["Subject"]))
        self.assertNotIn("投资科学策略监控", str(message["Subject"]))
        self.assertEqual(message["To"], "123456@qq.com")
        self.assertIn("123456@qq.com", message["From"])
        text_part = message.get_body(preferencelist=("plain",))
        html_part = message.get_body(preferencelist=("html",))
        self.assertIsNotNone(text_part)
        self.assertIsNotNone(html_part)
        self.assertIn("<!doctype html>", html_part.get_content())

    def test_chart_gallery_plan_and_inline_email_attachments(self):
        with local_tmp() as tmp:
            plan = plan_chart_captures(self.report, tmp)
            self.assertEqual(len(plan), 10)
            self.assertEqual(len({item["id"] for item in plan}), 10)
            self.assertTrue(plan[0]["url"].startswith("https://touzikexue.com/strategies/"))
            self.assertEqual(plan[0]["cid"], "chart-01@touzikexue-monitor")
            for item in plan:
                Path(item["path"]).write_bytes(b"\x89PNG\r\n\x1a\n" + b"chart-payload" * 8)

            charts = plan[:2]
            html = render_html(self.report, charts)
            self.assertIn("三、当日策略板块图表截图", html)
            self.assertIn('src="cid:chart-01@touzikexue-monitor"', html)
            self.assertIn('src="cid:chart-02@touzikexue-monitor"', html)
            self.assertEqual(html.count('src="cid:'), 2)

            message = build_email(
                self.report,
                sender="123456@qq.com",
                recipient="123456@qq.com",
                charts=charts,
            )
            image_parts = [part for part in message.walk() if part.get_content_maintype() == "image"]
            self.assertEqual(len(image_parts), 2)
            self.assertEqual(
                [part.get("Content-ID") for part in image_parts],
                ["<chart-01@touzikexue-monitor>", "<chart-02@touzikexue-monitor>"],
            )
            self.assertTrue(all(part.get_content_type() == "image/png" for part in image_parts))
            self.assertTrue(all(part.get("Content-Disposition", "").startswith("inline") for part in image_parts))
            html_body = message.get_body(preferencelist=("html",)).get_content()
            self.assertIn('src="cid:chart-01@touzikexue-monitor"', html_body)

    def test_chart_capture_warning_is_visible_in_email(self):
        report = copy.deepcopy(self.report)
        report["chart_screenshot_warning"] = "当日网站策略图表截图生成失败（测试提示）"
        html = render_html(report, [])
        self.assertIn("三、当日策略板块图表截图", html)
        self.assertIn("当日网站策略图表截图生成失败（测试提示）", html)

    def test_smtp_transport_uses_ssl_login_and_send(self):
        config = read_smtp_config(
            {
                "QQ_SMTP_USER": "123456@qq.com",
                "QQ_SMTP_AUTH_CODE": "example-auth-code",
            }
        )
        self.assertEqual(config["recipient"], "123456@qq.com")
        self.assertEqual(config["host"], "smtp.qq.com")
        self.assertEqual(config["port"], "465")
        with mock.patch("monitor.emailer.smtplib.SMTP_SSL") as smtp_ssl:
            send_email(self.report, config)
        smtp_ssl.assert_called_once()
        args, kwargs = smtp_ssl.call_args
        self.assertEqual(args[0], "smtp.qq.com")
        self.assertEqual(args[1], 465)
        client = smtp_ssl.return_value.__enter__.return_value
        client.login.assert_called_once_with("123456@qq.com", "example-auth-code")
        client.send_message.assert_called_once()

    def test_cli_dry_run_and_weekend_gate(self):
        with local_tmp() as tmp:
            json_out = Path(tmp) / "report.json"
            html_out = Path(tmp) / "report.html"
            text_out = Path(tmp) / "report.txt"
            stream = io.StringIO()
            with contextlib.redirect_stdout(stream):
                code = monitor_run.main(
                    [
                        "--fixtures-dir",
                        str(FIXTURES),
                        "--now",
                        "2026-12-22T14:30:00+08:00",
                        "--dry-run",
                        "--json-out",
                        str(json_out),
                        "--html-out",
                        str(html_out),
                        "--text-out",
                        str(text_out),
                    ]
                )
            self.assertEqual(code, 0)
            self.assertIn("DRY-RUN", stream.getvalue())
            self.assertEqual(json.loads(json_out.read_text(encoding="utf-8"))["summary"]["buy_trigger_count"], 3)
            self.assertTrue(html_out.exists())
            self.assertTrue(text_out.exists())

            weekend_json = Path(tmp) / "skip.json"
            stream = io.StringIO()
            with contextlib.redirect_stdout(stream):
                code = monitor_run.main(
                    [
                        "--fixtures-dir",
                        str(FIXTURES),
                        "--now",
                        "2026-12-26T14:30:00+08:00",
                        "--json-out",
                        str(weekend_json),
                    ]
                )
            self.assertEqual(code, 0)
            self.assertTrue(json.loads(weekend_json.read_text(encoding="utf-8"))["skipped"])
            self.assertIn("周末", stream.getvalue())

    def test_missing_smtp_config_fails_after_dry_run_output(self):
        with local_tmp() as tmp:
            stream_out, stream_err = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(stream_out), contextlib.redirect_stderr(stream_err):
                code = monitor_run.main(
                    [
                        "--fixtures-dir",
                        str(FIXTURES),
                        "--now",
                        "2026-12-22T14:30:00+08:00",
                        "--json-out",
                        str(Path(tmp) / "r.json"),
                    ]
                )
            self.assertEqual(code, 2)
            self.assertIn("QQ_SMTP", stream_err.getvalue())
            self.assertTrue((Path(tmp) / "r.json").exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
