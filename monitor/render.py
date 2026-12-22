"""HTML and plain-text email rendering for a monitor report."""

from __future__ import annotations

from html import escape
from typing import Any, Callable

GROUP_ORDER = ["active_market_cap", "temperature", "weekly_kdj"]
ACTION_STYLE = {
    "BUY": {"color": "#c81e2b", "bg": "#fff0ee", "border": "#c81e2b", "label": "买入触发"},
    "SELL": {"color": "#08795b", "bg": "#edf9f3", "border": "#0b8a63", "label": "卖出触发"},
    "HOLD": {"color": "#1c5d99", "bg": "#edf5ff", "border": "#4b83bd", "label": "继续持有"},
    "WAIT": {"color": "#6b7280", "bg": "#f5f6f8", "border": "#cbd1d9", "label": "暂不触发"},
    "STALE": {"color": "#9a6700", "bg": "#fff7df", "border": "#d6a328", "label": "数据未更新"},
}


def _e(value: Any) -> str:
    return escape("—" if value is None else str(value), quote=True)


def _signed_pct(value: float | None, digits: int = 2) -> str:
    return "—" if value is None else f"{value:+.{digits}f}%"


def _num(value: float | None, digits: int = 2) -> str:
    return "—" if value is None else f"{value:,.{digits}f}"


def _time_part(report: dict[str, Any]) -> str:
    text = str(report.get("generated_at_text") or "")
    return text[11:16] if len(text) >= 16 else ""


def build_subject(report: dict[str, Any]) -> str:
    summary = report["summary"]
    parts: list[str] = []
    if summary["buy_trigger_count"]:
        parts.append(f"买入触发 {summary['buy_trigger_count']}")
    if summary["sell_trigger_count"]:
        parts.append(f"卖出触发 {summary['sell_trigger_count']}")
    if not parts:
        parts.append("暂无买卖触发")
    stamp = _time_part(report)
    return f"【镜像网站策略监控】{report['trade_date']} {stamp}｜" + " · ".join(parts)


def render_text(report: dict[str, Any]) -> str:
    ind = report["indicators"]
    amc = ind["active_market_cap"]
    temp = ind["market_temperature"]
    kdj = ind["weekly_kdj_512890"]
    summary = report["summary"]
    lines: list[str] = []
    lines.extend(
        [
            "投资科学 · 策略指标每日监控",
            f"监控时点：{report['generated_at_text']}（北京时间）",
            f"行情快照：{report['as_of_quote_time']}",
            "",
            f"今日结论：买入触发 {summary['buy_trigger_count']} 项；卖出触发 {summary['sell_trigger_count']} 项；"
            f"继续持有 {summary['hold_count']} 项；暂不触发 {summary['wait_count']} 项；数据未更新 {summary['stale_count']} 项。",
        ]
    )
    if summary["buy_trigger_names"]:
        lines.append("买入触发：" + "；".join(summary["buy_trigger_names"]))
    if summary["sell_trigger_names"]:
        lines.append("卖出触发：" + "；".join(summary["sell_trigger_names"]))
    lines.extend(
        [
            "",
            "一、核心指标",
            f"活跃市值：{_num(amc['value'], 2)}（{amc['date']}）；单日 {_signed_pct(amc['single_day_pct'])}；"
            f"两日累计 {_signed_pct(amc['two_day_pct'])}；MA10 {_num(amc['ma10'], 2)}；"
            + ("低于 MA10" if amc["below_ma10"] else "不低于 MA10"),
            f"市场温度：原始 {_num(temp['temperature_raw'], 2)} / 综合 {_num(temp['temperature'], 3)}；"
            f"状态 {_e(temp.get('regime'))} / {_e(temp.get('direction'))}；源计算时间 {_e(temp.get('calculated_at'))}。",
            f"周线 KDJ（512890）：实时预估 J={kdj['j']:.2f}，K={kdj['k']:.2f}，D={kdj['d']:.2f}；"
            f"周线日期 {kdj['date']}，最新价 {kdj['live_merge']['price']}，报价时间 {kdj['live_merge']['quote_time']}。",
            "",
            "二、策略逐项判定",
        ]
    )
    for group in GROUP_ORDER:
        rows = [row for row in report["strategies"] if row["group_key"] == group]
        if not rows:
            continue
        lines.append(f"\n【{rows[0]['group_label']}】")
        for row in rows:
            lines.append(
                f"- {row['name']} · {row['instrument_name']} [{row['state_label']} → {row['action_label']}]"
            )
            lines.append(f"  {row['reason']}")
            if row.get("ranking"):
                rank_parts = []
                for item in row["ranking"]:
                    mark = "★" if item.get("selected") else ""
                    rank_parts.append(
                        f"{item.get('rank') or '-'}. {item['name']}({item['symbol']}) {_signed_pct(item.get('change_pct'))}{mark}"
                    )
                lines.append("  候选实时涨幅：" + "；".join(rank_parts))
    if report.get("warnings"):
        lines.extend(["", "三、数据质量与时效提示"])
        for warning in report["warnings"]:
            lines.append(f"- [{warning['level'].upper()}] {warning['message']}")
    lines.extend(
        [
            "",
            "规则口径：温度计抄底=原始温度严格低于30买入/高于30卖出；活跃市值=单日或两日累计涨幅达到4%入场，"
            "跌破自身MA10退出，轮动变体按当日可交易ETF涨幅取第1或前2名；周线KDJ=J≤0买入/J≥100卖出。",
            "执行口径：信号均按当日（周KDJ为当周最后交易日）收盘价描述；14:30的实时值可能继续变化，实际成交价也不等于收盘价。",
            "数据源：投资科学公开策略与指标接口 + 腾讯公开实时行情。",
            "",
            report["disclaimer"],
        ]
    )
    return "\n".join(lines)


def _indicator_card(
    label: str, value: str, sub: str, accent: str = "#18202a", value_is_html: bool = False
) -> str:
    """Render a metric card.

    Values are plain text by default.  ``value_is_html`` is reserved for
    trusted, locally-constructed markup (the temperature raw/combined pair);
    it must never be used for upstream text.
    """
    value_html = value if value_is_html else _e(value)
    return (
        '<td width="33.33%" valign="top" style="padding:6px;">'
        '<div style="background:#ffffff;border:1px solid #ece7de;border-radius:14px;padding:16px 16px 14px;">'
        f'<div style="font-size:12px;color:#7a746e;letter-spacing:.5px;">{_e(label)}</div>'
        f'<div style="font-size:25px;line-height:1.35;font-weight:800;color:{accent};margin-top:5px;">{value_html}</div>'
        f'<div style="font-size:12px;color:#6f6a65;line-height:1.75;margin-top:5px;">{sub}</div>'
        "</div></td>"
    )


def _chart_gallery_html(report: dict[str, Any], charts: list[dict[str, Any]]) -> str:
    """Build the bottom-of-email gallery of daily strategy chart screenshots."""
    warning = str(report.get("chart_screenshot_warning") or "").strip()
    if not charts and not warning:
        return ""
    parts = [
        '<div style="margin-top:26px;padding-top:19px;border-top:1px solid #e8e1d7;">'
        '<div style="font-size:16px;font-weight:800;color:#1b2028;margin:0 4px 5px;">'
        "三、当日策略板块图表截图</div>"
        '<div style="font-size:11px;color:#8a827b;line-height:1.8;margin:0 4px 4px;">'
        "以下图片由本次任务运行时从目标网站 touzikexue.com/strategies 各策略详情页截取，"
        "展示页面标题、核心指标和策略主图；盘中指标仍会继续变化。</div>"
    ]
    if warning:
        parts.append(
            '<div style="background:#fff8e8;color:#9a6700;border-radius:9px;padding:9px 11px;'
            f'margin:8px 4px;font-size:12px;line-height:1.7;">{_e(warning)}</div>'
        )
    for chart in charts:
        title = f'{chart.get("name", "")} · {chart.get("instrument_name", "")}'.strip(" ·")
        cid = _e(chart.get("cid", ""))
        strategy_id = _e(chart.get("id", ""))
        filename = _e(chart.get("filename", ""))
        parts.append(
            '<div style="margin:17px 4px 0;background:#ffffff;border:1px solid #ece7de;'
            'border-radius:14px;padding:12px 12px 10px;">'
            f'<div style="font-size:14px;font-weight:800;color:#1b2028;margin:0 2px 6px;">'
            f'{_e(chart.get("index", ""))}. {_e(title)}</div>'
            f'<div style="font-size:11px;color:#8a827b;margin:0 2px 9px;">{strategy_id} · {filename}</div>'
            f'<img src="cid:{cid}" width="100%" alt="{_e(title)} 当日图表截图" '
            'style="display:block;width:100%;height:auto;border:1px solid #e8e1d7;border-radius:10px;">'
            "</div>"
        )
    parts.append("</div>")
    return "".join(parts)


def render_html(report: dict[str, Any], charts: list[dict[str, Any]] | None = None) -> str:
    ind = report["indicators"]
    amc = ind["active_market_cap"]
    temp = ind["market_temperature"]
    kdj = ind["weekly_kdj_512890"]
    summary = report["summary"]
    subject = build_subject(report)
    chart_gallery = _chart_gallery_html(report, charts or [])

    indicator_cells = "".join(
        [
            _indicator_card(
                "活跃市值 · 核心入场指标",
                _num(amc["value"], 2),
                f'{_e(amc["date"])}<br>单日 <b style="color:#c81e2b;">{_signed_pct(amc["single_day_pct"])}</b> · '
                f'两日 <b style="color:#c81e2b;">{_signed_pct(amc["two_day_pct"])}</b><br>'
                f'MA10 {_num(amc["ma10"], 2)} · {"低于" if amc["below_ma10"] else "不低于"}均线',
            ),
            _indicator_card(
                "市场温度 · 原始 / 综合",
                f'{_num(temp["temperature_raw"], 2)} <span style="font-size:14px;color:#8a8f98;font-weight:500;">/ {_num(temp["temperature"], 3)}</span>',
                f'{_e(temp["date"])} · 阈值 30<br>状态：{_e(temp.get("regime"))} / {_e(temp.get("direction"))}<br>'
                f'源计算时间：{_e(temp.get("calculated_at"))}',
                "#b34910",
                value_is_html=True,
            ),
            _indicator_card(
                "周线 KDJ · 512890 实时预估",
                f'J {kdj["j"]:.2f}',
                f'K {kdj["k"]:.2f} · D {kdj["d"]:.2f}<br>阈值：J≤0 买 / J≥100 卖<br>'
                f'最新价 {_e(kdj["live_merge"]["price"])} · {_e(kdj["live_merge"]["quote_time"])}',
                "#6c3baa",
            ),
        ]
    )

    buy_names = "".join(
        f'<span style="display:inline-block;margin:3px 6px 3px 0;padding:4px 10px;border-radius:999px;background:#fff0ee;color:#c81e2b;font-size:12px;font-weight:700;">{_e(name)}</span>'
        for name in summary["buy_trigger_names"]
    )
    sell_names = "".join(
        f'<span style="display:inline-block;margin:3px 6px 3px 0;padding:4px 10px;border-radius:999px;background:#edf9f3;color:#08795b;font-size:12px;font-weight:700;">{_e(name)}</span>'
        for name in summary["sell_trigger_names"]
    )
    alert_html = ""
    if buy_names:
        alert_html += (
            '<div style="margin-top:10px;font-size:12px;color:#7a6f68;">买入触发 '
            f'<span style="color:#c81e2b;">{summary["buy_trigger_count"]} 项</span>：{buy_names}</div>'
        )
    if sell_names:
        alert_html += (
            '<div style="margin-top:10px;font-size:12px;color:#7a6f68;">卖出触发 '
            f'<span style="color:#08795b;">{summary["sell_trigger_count"]} 项</span>：{sell_names}</div>'
        )
    if not alert_html:
        alert_html = '<div style="margin-top:10px;font-size:12px;color:#7a6f68;">今日没有策略达到买入或卖出触发条件。</div>'

    group_html = ""
    for group in GROUP_ORDER:
        rows = [row for row in report["strategies"] if row["group_key"] == group]
        if not rows:
            continue
        row_html = ""
        for row in rows:
            style = ACTION_STYLE.get(row["action"], ACTION_STYLE["WAIT"])
            quote = row.get("quote") or {}
            quote_line = ""
            if quote:
                quote_line = (
                    f'<div style="font-size:11px;color:#8a827b;margin-top:4px;">参考价 {_e(quote.get("price"))} '
                    f'· {_signed_pct(quote.get("change_pct"))} · {_e(str(quote.get("time") or quote.get("quote_time") or "")[11:19] if "T" in str(quote.get("quote_time") or "") else str(quote.get("quote_time") or "")[-8:])}</div>'
                )
            rank_html = ""
            if row.get("ranking"):
                bits = []
                for item in row["ranking"]:
                    weight = ""
                    if item.get("selected") and row.get("position_limit", 1) == 2:
                        weight = " ★50%"
                    elif item.get("selected"):
                        weight = " ★"
                    else:
                        weight = ""
                    pct_color = "#c81e2b" if (item.get("change_pct") or 0) > 0 else "#08795b"
                    bits.append(
                        f'<span style="display:inline-block;margin:2px 8px 2px 0;white-space:nowrap;">'
                        f'{_e(item.get("rank") or "-")}. {_e(item["name"])}({_e(item["symbol"])}) '
                        f'<b style="color:{pct_color};">{_signed_pct(item.get("change_pct"))}</b>'
                        f'<span style="color:#b45309;font-weight:700;">{_e(weight)}</span></span>'
                    )
                rank_html = (
                    '<div style="font-size:11px;color:#746c65;margin-top:7px;line-height:1.8;">'
                    '<b style="color:#4b4540;">当日可交易涨幅排名：</b>' + "".join(bits) + "</div>"
                )
            row_html += (
                f'<div style="border:1px solid #ece7de;border-left:4px solid {style["border"]};border-radius:12px;'
                'padding:13px 15px;margin:10px 0;background:#ffffff;">'
                '<table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>'
                '<td valign="top">'
                f'<div style="font-size:14px;font-weight:800;color:#1b2028;">{_e(row["name"])} · {_e(row["instrument_name"])}</div>'
                f'<div style="font-size:11px;color:#8a827b;margin-top:4px;">{_e(row["id"])} · 基线日期 {_e(row["state_date"])} · 当前 {_e(row["state_label"])}</div>'
                f'<div style="font-size:12px;color:#3f4650;line-height:1.8;margin-top:8px;">{_e(row["reason"])}</div>'
                f'{rank_html}{quote_line}'
                "</td>"
                '<td width="104" valign="top" align="right" style="padding-left:10px;">'
                f'<span style="display:inline-block;padding:6px 11px;border-radius:999px;background:{style["bg"]};color:{style["color"]};'
                f'font-size:12px;font-weight:800;white-space:nowrap;">{_e(style["label"])}</span>'
                "</td></tr></table></div>"
            )
        group_html += (
            f'<div style="margin-top:21px;"><div style="font-size:16px;font-weight:800;color:#1b2028;margin-bottom:4px;">'
            f'<span style="display:inline-block;width:4px;height:16px;background:#c81623;border-radius:2px;margin-right:8px;vertical-align:-2px;"></span>'
            f'{_e(rows[0]["group_label"])} <span style="font-weight:500;color:#8a827b;font-size:12px;margin-left:5px;">{len(rows)} 个策略</span></div>'
            f"{row_html}</div>"
        )

    warning_html = ""
    if report.get("warnings"):
        items = []
        for w in report["warnings"]:
            color = {"error": "#b42318", "warn": "#9a6700", "info": "#5d6570"}.get(w.get("level"), "#5d6570")
            bg = {"error": "#fff1ef", "warn": "#fff8e8", "info": "#f5f6f8"}.get(w.get("level"), "#f5f6f8")
            items.append(
                f'<div style="background:{bg};color:{color};border-radius:9px;padding:9px 11px;margin:6px 0;font-size:12px;line-height:1.7;">'
                f'{_e(w["message"])}</div>'
            )
        warning_html = (
            '<div style="margin-top:26px;"><div style="font-size:15px;font-weight:800;color:#1b2028;margin-bottom:8px;">数据质量与时效提示</div>'
            + "".join(items)
            + "</div>"
        )

    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{_e(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f1eb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{_e(subject)}</div>
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f4f1eb;">
<tr><td align="center" style="padding:22px 10px;">
<table width="920" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;max-width:920px;background:#fbfaf8;border:1px solid #e8e1d7;border-radius:20px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei','PingFang SC',Arial,sans-serif;color:#1c222b;">
<tr><td style="background:#c81623;padding:25px 28px 23px;color:#ffffff;">
<div style="font-size:12px;opacity:.82;letter-spacing:2px;font-weight:700;">INVESTMENT SCIENCE · DAILY SIGNAL MONITOR</div>
<div style="font-size:27px;font-weight:850;letter-spacing:1px;margin-top:8px;">投资科学 · 策略指标每日监控</div>
<div style="font-size:13px;opacity:.94;margin-top:10px;line-height:1.8;">{_e(report['trade_date'])} · 北京时间 {_e(_time_part(report))} 自动任务<br>行情快照：{_e(report.get('as_of_quote_time'))}</div>
</td></tr>
<tr><td style="padding:23px 26px 6px;">
<div style="background:#ffffff;border:1px solid #ece7de;border-radius:16px;padding:21px 22px 18px;">
<div style="font-size:12px;color:#8a827b;letter-spacing:1px;font-weight:700;">TODAY'S TRIGGERS · 今日结论</div>
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin-top:10px;"><tr>
<td width="25%" valign="top"><div style="font-size:11px;color:#8a827b;">买入触发</div><div style="font-size:31px;font-weight:850;color:#c81e2b;line-height:1.4;">{summary['buy_trigger_count']}<span style="font-size:12px;font-weight:500;margin-left:3px;">项</span></div></td>
<td width="25%" valign="top"><div style="font-size:11px;color:#8a827b;">卖出触发</div><div style="font-size:31px;font-weight:850;color:#08795b;line-height:1.4;">{summary['sell_trigger_count']}<span style="font-size:12px;font-weight:500;margin-left:3px;">项</span></div></td>
<td width="25%" valign="top"><div style="font-size:11px;color:#8a827b;">继续持有</div><div style="font-size:31px;font-weight:850;color:#1c5d99;line-height:1.4;">{summary['hold_count']}<span style="font-size:12px;font-weight:500;margin-left:3px;">项</span></div></td>
<td width="25%" valign="top"><div style="font-size:11px;color:#8a827b;">暂不触发</div><div style="font-size:31px;font-weight:850;color:#4d5663;line-height:1.4;">{summary['wait_count']}<span style="font-size:12px;font-weight:500;margin-left:3px;">项</span></div></td>
</tr></table>
{alert_html}
<div style="font-size:11px;color:#96908a;margin-top:11px;">共监控 {summary['strategy_count']} 个策略；数据未更新 {summary['stale_count']} 项。颜色仅用于区分信号方向：红色=买入，绿色=卖出。</div>
</div>
</td></tr>
<tr><td style="padding:22px 22px 0;">
<div style="font-size:15px;font-weight:800;margin:0 4px 7px;">一、核心指标快照</div>
<table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>{indicator_cells}</tr></table>
<div style="font-size:11px;color:#8a827b;line-height:1.75;margin:9px 6px 0;">活跃市值入场条件：单日涨幅或两日累计涨幅达到 4%；退出条件：活跃市值低于自身 MA10。市场温度仅原始值参与温度计策略阈值判定，综合值用于观察市场状态。周线 KDJ 为公开周线叠加实时 ETF 报价的当周盘中预估，并非官方收盘值。</div>
</td></tr>
<tr><td style="padding:4px 22px 0;">
<div style="font-size:15px;font-weight:800;margin:22px 4px 0;">二、全部策略逐项判定</div>
{group_html}
</td></tr>
<tr><td style="padding:8px 22px 0;">
{warning_html}
<div style="background:#f3efe8;border-radius:13px;padding:14px 16px;margin-top:23px;font-size:11px;color:#6f665d;line-height:1.85;">
<b style="color:#4a4036;">规则口径</b>　温度计抄底：空仓且原始温度 &lt; 30 买入，持仓且原始温度 &gt; 30 卖出；活跃市值：空仓且单日或两日累计涨幅 ≥ 4% 入场，持仓且跌破 MA10 退出，轮动变体取当日可交易 ETF 涨幅第 1 名或前 2 名（各 50%）；周线 KDJ：J ≤ 0 买入，J ≥ 100 卖出。<br>
<b style="color:#4a4036;">执行口径</b>　所有信号按策略约定的当日收盘（周 KDJ 为当周最后交易日收盘）描述。14:30 的实时指标仍可能变化，实际成交价不等于收盘价；源数据时间不同步时以“数据质量与时效提示”为准。
</div>
<div style="font-size:11px;color:#8a827b;line-height:1.8;margin-top:17px;">{_e(report['disclaimer'])}</div>
{chart_gallery}
<div style="font-size:10px;color:#a7a09a;margin-top:12px;text-align:center;">自动生成于 {_e(report['generated_at_text'])} · 数据源：投资科学公开接口 / 腾讯行情</div>
</td></tr>
</table>
</td></tr></table>
</body></html>"""
