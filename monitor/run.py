"""Command-line entry point used by GitHub Actions and local dry runs."""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

from .config import CST
from .emailer import read_smtp_config, send_email
from .engine import build_report
from .fetch import FetchError, HttpClient, fetch_public_sources
from .indicators import parse_tencent_quotes
from .render import render_html, render_text
from .screenshots import (
    ScreenshotError,
    capture_strategy_charts,
    chart_report_metadata,
)


def _parse_now(text: str | None) -> datetime:
    if not text:
        return datetime.now(CST)
    value = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return value.astimezone(CST) if value.tzinfo else value.replace(tzinfo=CST)


def _load_fixture_sources(directory: str) -> dict[str, Any]:
    root = Path(directory)

    def load(name: str) -> Any:
        return json.loads((root / name).read_text(encoding="utf-8-sig"))

    return {
        "cards_payload": load("cards.json"),
        "amc_payload": load("amc.json"),
        "temperature_payload": load("temperature.json"),
        "weekly_bars_payload": load("weekly_bars.json"),
        "quotes_text": (root / "quotes_tencent.txt").read_text(encoding="utf-8"),
    }


def _write_outputs(report: dict[str, Any], args: argparse.Namespace) -> None:
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.html_out:
        Path(args.html_out).write_text(render_html(report), encoding="utf-8")
    if args.text_out:
        Path(args.text_out).write_text(render_text(report), encoding="utf-8")


def _write_skip(reason: str, now: datetime, args: argparse.Namespace) -> None:
    skipped = {
        "schema": "touzikexue-strategy-monitor-report/v1",
        "skipped": True,
        "reason": reason,
        "generated_at": now.isoformat(timespec="seconds"),
        "generated_at_text": now.strftime("%Y-%m-%d %H:%M:%S"),
    }
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(skipped, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.text_out:
        Path(args.text_out).write_text(f"本次未发送：{reason}\n", encoding="utf-8")
    print(f"SKIP: {reason}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="投资科学策略指标每日监控")
    parser.add_argument("--now", help="覆盖当前时间（ISO8601，便于回放测试）")
    parser.add_argument("--fixtures-dir", help="从已保存的公开响应离线回放，不访问网络")
    parser.add_argument("--force", action="store_true", help="手动运行时跳过交易日校验")
    parser.add_argument("--dry-run", action="store_true", help="生成报告但不发送邮件")
    parser.add_argument("--json-out", help="写出结构化报告 JSON")
    parser.add_argument("--html-out", help="写出邮件 HTML")
    parser.add_argument("--text-out", help="写出邮件纯文本")
    parser.add_argument("--api-base", default=None, help="覆盖公开 API 基地址（仅供测试）")
    parser.add_argument(
        "--charts-dir",
        help="从目标网站各策略详情页截取当日图表截图到该目录，并内嵌到邮件底部",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    now = _parse_now(args.now)
    try:
        if args.fixtures_dir:
            sources = _load_fixture_sources(args.fixtures_dir)
        else:
            client = HttpClient()
            sources = fetch_public_sources(client, args.api_base)
    except FetchError as exc:
        print(f"ERROR: 公开数据源获取失败：{exc}", file=sys.stderr)
        return 2
    except (OSError, ValueError) as exc:
        print(f"ERROR: 读取输入失败：{exc}", file=sys.stderr)
        return 2

    try:
        quotes = parse_tencent_quotes(sources["quotes_text"])
        market_quote = quotes.get("000001")
        if not market_quote:
            raise ValueError("实时行情缺少上证指数 000001，无法确认交易日")
        quote_date = market_quote.get("date")
        local_date = now.date().isoformat()
        is_weekday = now.weekday() < 5
        is_trading_day = bool(is_weekday and quote_date == local_date)
        if not args.force and not is_trading_day:
            if not is_weekday:
                reason = f"{local_date} 是周末，休市不发送"
            elif quote_date != local_date:
                reason = (
                    f"实时行情时间戳为 {market_quote.get('quote_time')}，不是本地交易日 {local_date}，"
                    "判断为休市或行情未开盘，不发送"
                )
            else:
                reason = "非交易日，不发送"
            _write_skip(reason, now, args)
            return 0

        report = build_report(
            sources["cards_payload"],
            sources["amc_payload"],
            sources["temperature_payload"],
            sources["weekly_bars_payload"],
            quotes,
            now=now,
            fetched_at=now.isoformat(timespec="seconds"),
            forced=args.force and not is_trading_day,
        )
        report["market"]["is_trading_day"] = is_trading_day
        report["market"]["holiday_gate_passed"] = is_trading_day
    except (KeyError, TypeError, ValueError) as exc:
        print(f"ERROR: 计算监控报告失败：{exc}", file=sys.stderr)
        return 2

    charts = []
    chart_failures: list[str] = []
    if args.charts_dir:
        try:
            charts, chart_failures = capture_strategy_charts(report, args.charts_dir)
            report["chart_screenshots"] = chart_report_metadata(charts, chart_failures)
            print(f"CHARTS CAPTURED: {len(charts)} / {len(report['strategies'])}")
            if chart_failures:
                report["chart_screenshot_warning"] = (
                    f"当日有 {len(chart_failures)} 个策略的网站图表截图未成功，"
                    "其余截图照常内嵌；请查看运行日志了解具体页面。"
                )
                print(f"WARN: {report['chart_screenshot_warning']}")
        except ScreenshotError as exc:
            report["chart_screenshot_warning"] = (
                f"当日网站策略图表截图生成失败（不影响上方文字判定）：{exc}"
            )
            print("WARN: " + report["chart_screenshot_warning"])
        except Exception as exc:  # keep the numeric report deliverable
            report["chart_screenshot_warning"] = (
                f"当日网站策略图表截图生成失败（不影响上方文字判定）："
                f"{type(exc).__name__}: {str(exc)[:300]}"
            )
            print("WARN: " + report["chart_screenshot_warning"])

    try:
        _write_outputs(report, args)
    except OSError as exc:
        print(f"ERROR: 写入报告文件失败：{exc}", file=sys.stderr)
        return 2

    summary = report["summary"]
    headline = (
        f"{report['trade_date']} {report['generated_at_text'][11:16]} 监控："
        f"买入触发 {summary['buy_trigger_count']} / 卖出触发 {summary['sell_trigger_count']} / "
        f"继续持有 {summary['hold_count']} / 暂不触发 {summary['wait_count']}"
    )
    print(headline)
    for row in report["strategies"]:
        print(f"  [{row['action_label']}] {row['name']} · {row['instrument_name']}: {row['reason']}")
    for warning in report["warnings"]:
        print(f"  [{warning['level'].upper()}] {warning['message']}")

    if args.dry_run:
        print("DRY-RUN：未发送邮件。")
        return 0

    config = read_smtp_config()
    if not config["user"] or not config["auth_code"]:
        print(
            "ERROR: 缺少 QQ 邮箱配置，请设置仓库 Secrets/环境变量 QQ_SMTP_USER、QQ_SMTP_AUTH_CODE，"
            "可选 MAIL_TO；本次已生成报告但未发送。",
            file=sys.stderr,
        )
        return 2
    try:
        send_email(report, config, charts=charts)
    except Exception as exc:  # smtplib raises several protocol/SSL exception types
        print(f"ERROR: 邮件发送失败：{type(exc).__name__}: {exc}", file=sys.stderr)
        return 2
    print(f"MAIL SENT: {config['user']} -> {config['recipient']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
