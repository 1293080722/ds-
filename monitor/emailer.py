"""QQ Mail SMTP delivery for monitor reports (standard library only)."""

from __future__ import annotations

import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid
from pathlib import Path
from typing import Any

from .render import build_subject, render_html, render_text


def build_email(
    report: dict[str, Any],
    *,
    sender: str,
    recipient: str,
    sender_name: str = "镜像网站策略监控",
    charts: list[dict[str, Any]] | None = None,
) -> EmailMessage:
    available_charts: list[dict[str, Any]] = []
    for chart in charts or []:
        path = Path(str(chart.get("path", "")))
        if chart.get("cid") and path.is_file():
            available_charts.append({**chart, "path_obj": path})
    message = EmailMessage()
    message["Subject"] = build_subject(report)
    message["From"] = formataddr((sender_name, sender))
    message["To"] = recipient
    message["Date"] = formatdate(localtime=True)
    message["Message-ID"] = make_msgid(idstring="touzikexue-monitor", domain=sender.split("@")[-1] or "localhost")
    message["X-Auto-Response-Suppress"] = "All"
    message.set_content(render_text(report))
    message.add_alternative(render_html(report, available_charts), subtype="html")
    html_part = message.get_body(preferencelist=("html",))
    if html_part is not None:
        for chart in available_charts:
            path = chart["path_obj"]
            subtype = path.suffix.lower().lstrip(".") or "png"
            if subtype == "jpg":
                subtype = "jpeg"
            # CID must use the angle-bracket form in the MIME header; the HTML
            # img src uses the bare cid value ("cid:chart-01@...").
            html_part.add_related(
                path.read_bytes(),
                maintype="image",
                subtype=subtype,
                cid=f"<{chart['cid']}>",
                disposition="inline",
                filename=str(chart.get("filename") or path.name),
            )
    return message


def read_smtp_config(environ: dict[str, str] | None = None) -> dict[str, str]:
    env = os.environ if environ is None else environ
    user = (env.get("QQ_SMTP_USER") or "").strip()
    auth_code = (env.get("QQ_SMTP_AUTH_CODE") or "").strip()
    recipient = (env.get("MAIL_TO") or user).strip()
    host = (env.get("QQ_SMTP_HOST") or "smtp.qq.com").strip()
    port = int((env.get("QQ_SMTP_PORT") or "465").strip())
    return {"user": user, "auth_code": auth_code, "recipient": recipient, "host": host, "port": str(port)}


def send_email(
    report: dict[str, Any], config: dict[str, str], charts: list[dict[str, Any]] | None = None
) -> None:
    missing = [
        name
        for name, value in (
            ("QQ_SMTP_USER", config.get("user")),
            ("QQ_SMTP_AUTH_CODE", config.get("auth_code")),
            ("MAIL_TO", config.get("recipient")),
        )
        if not value
    ]
    if missing:
        raise RuntimeError("missing SMTP configuration: " + ", ".join(missing))
    message = build_email(
        report,
        sender=config["user"],
        recipient=config["recipient"],
        charts=charts,
    )
    context = ssl.create_default_context()
    with smtplib.SMTP_SSL(
        config.get("host") or "smtp.qq.com",
        int(config.get("port") or 465),
        timeout=30,
        context=context,
    ) as smtp:
        smtp.login(config["user"], config["auth_code"])
        smtp.send_message(message)
