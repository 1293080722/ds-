"""Capture the daily strategy-page charts for the report email.

The monitor's numeric inputs come from the target site's public APIs.  This
module adds an optional last step for the HTML email: render every strategy
detail page from the *target* site in a headless browser and save a screenshot
of the top of that page (title, metrics and the main strategy chart).

Playwright is imported lazily so the core report/delivery tests stay
dependency-free.  GitHub Actions installs Playwright and Chromium before
running the monitor.  Any capture error is recorded and reported in the
email, but never suppressed silently.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Callable
from urllib.parse import quote

from . import config


class ScreenshotError(RuntimeError):
    """The strategy chart screenshots could not be captured."""


def screenshot_base_url() -> str:
    """Return the public strategies base URL that is screenshotted."""
    override = os.environ.get("TOUZIKEXUE_STRATEGY_BASE_URL", "").strip()
    return (override or config.SOURCE_URLS["strategies"]).rstrip("/")


def plan_chart_captures(report: dict[str, Any], out_dir: str | Path) -> list[dict[str, Any]]:
    """Build one screenshot target per strategy row in the report.

    This is pure metadata (no browser required) and is also what gets written
    to report.json after a successful capture.
    """
    root = Path(out_dir)
    root.mkdir(parents=True, exist_ok=True)
    base = screenshot_base_url()
    planned: list[dict[str, Any]] = []
    for index, row in enumerate(report.get("strategies", []), start=1):
        strategy_id = str(row.get("id") or f"strategy-{index}")
        filename = f"{index:02d}-{strategy_id}.png"
        planned.append(
            {
                "index": index,
                "id": strategy_id,
                "name": str(row.get("name") or ""),
                "instrument_name": str(row.get("instrument_name") or ""),
                "group_label": str(row.get("group_label") or ""),
                "cid": f"chart-{index:02d}@touzikexue-monitor",
                "filename": filename,
                "path": str(root / filename),
                "url": f"{base}/{quote(strategy_id, safe='')}",
            }
        )
    return planned


def _public_metadata(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    keys = ("index", "id", "name", "instrument_name", "group_label", "cid", "filename")
    return [{key: item[key] for key in keys} for item in items]


def _capture_one(context: Any, item: dict[str, Any], wait_ms: int, timeout_ms: int) -> None:
    """Capture a single detail page. Caller closes the page on failure."""
    page = context.new_page()
    try:
        page.goto(item["url"], wait_until="domcontentloaded", timeout=timeout_ms)
        # The original React page renders its strategy chart on a canvas and
        # exposes load state through the surrounding KPI headings / toolbar.
        # Do not rely on our clone's labels here: the target site uses
        # "策略图表快捷操作" as the toolbar aria-label rather than "策略主图".
        page.wait_for_selector("canvas", state="visible", timeout=timeout_ms)
        try:
            page.wait_for_function(
                """() => {
                    const text = (document.body && document.body.innerText) || "";
                    return (
                        document.querySelectorAll("canvas").length > 0 &&
                        (
                            text.includes("累计收益") ||
                            text.includes("收益与交易统计") ||
                            !!document.querySelector('[aria-label="策略图表快捷操作"]')
                        )
                    );
                }""",
                timeout=min(timeout_ms, 20000),
            )
        except Exception as exc:
            # Keep just enough page context in the Actions log to distinguish
            # an anti-bot interstitial from a slow public API response.
            try:
                title = page.title()
                snippet = page.evaluate(
                    "() => ((document.body && document.body.innerText) || '').slice(0, 280)"
                )
            except Exception:
                title, snippet = "", ""
            raise ScreenshotError(
                f"detail page did not finish rendering ({type(exc).__name__}); "
                f"title={title!r}; text={snippet!r}"
            ) from exc
        page.add_style_tag(
            content="*{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}"
        )
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(wait_ms)
        page.screenshot(path=item["path"], full_page=False, type="png", timeout=30000)
        data = Path(item["path"]).read_bytes()
        if len(data) < 1000 or data[:8] != b"\x89PNG\r\n\x1a\n":
            raise ScreenshotError(f"screenshot is empty or not a PNG ({len(data)} bytes)")
    finally:
        page.close()


def capture_strategy_charts(
    report: dict[str, Any],
    out_dir: str | Path,
    *,
    wait_ms: int = 4500,
    timeout_ms: int = 45000,
    retries: int = 2,
    logger: Callable[[str], None] = print,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Capture every strategy detail page from the target website.

    Returns ``(captured, failures)``.  Captured entries are metadata plus their
    local ``path``; failures contains short diagnostic strings.  Raises
    ``ScreenshotError`` only if the browser cannot start or the first page
    also gives us no usable basis (callers may still send the numeric report).
    """
    try:
        from playwright.sync_api import sync_playwright  # type: ignore[import-not-found]
    except Exception as exc:  # import error or missing browser package
        raise ScreenshotError(f"Playwright 未安装：{exc}") from exc

    planned = plan_chart_captures(report, out_dir)
    captured: list[dict[str, Any]] = []
    failures: list[str] = []
    if not planned:
        return captured, failures

    try:
        pw = sync_playwright().start()
    except Exception as exc:
        raise ScreenshotError(f"Playwright 启动失败：{exc}") from exc
    browser = None
    try:
        browser = pw.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
        )
        context = browser.new_context(
            viewport={"width": 1600, "height": 1240},
            device_scale_factor=1,
            locale="zh-CN",
            timezone_id="Asia/Shanghai",
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/131.0.0.0 Safari/537.36"
            ),
        )
        context.set_default_timeout(timeout_ms)
        try:
            for item in planned:
                last_error: Exception | None = None
                for attempt in range(1, max(1, retries) + 1):
                    try:
                        _capture_one(context, item, wait_ms, timeout_ms)
                        captured.append(item)
                        logger(f"CHART CAPTURED: {item['id']} -> {item['filename']}")
                        last_error = None
                        break
                    except Exception as exc:
                        last_error = exc
                        logger(
                            f"CHART RETRY: {item['id']} attempt {attempt}/{retries}: "
                            f"{type(exc).__name__}: {str(exc)[:240]}"
                        )
                if last_error is not None:
                    failures.append(f"{item['id']}: {type(last_error).__name__}: {str(last_error)[:240]}")
        finally:
            context.close()
    except Exception as exc:
        if isinstance(exc, ScreenshotError):
            raise
        raise ScreenshotError(f"Playwright/Chromium 启动失败：{type(exc).__name__}: {exc}") from exc
    finally:
        if browser is not None:
            browser.close()
        pw.stop()

    if not captured:
        raise ScreenshotError("所有策略图表截图均失败：" + " | ".join(failures[:3]))
    return captured, failures


def chart_report_metadata(captured: list[dict[str, Any]], failures: list[str] | None = None) -> dict[str, Any]:
    """Compact metadata safe to store in report.json."""
    meta: dict[str, Any] = {"count": len(captured), "images": _public_metadata(captured)}
    if failures:
        meta["failures"] = failures
    return meta
