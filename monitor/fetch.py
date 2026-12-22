"""Resilient, dependency-free HTTP/data-source helpers."""

from __future__ import annotations

import json
import time
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from . import config


class FetchError(RuntimeError):
    """A public upstream endpoint could not be fetched or decoded."""


class HttpClient:
    def __init__(
        self,
        *,
        timeout: float = 25.0,
        retries: int = 3,
        backoff: float = 1.8,
        user_agent: str = "touzikexue-strategy-monitor/1.0 (+https://github.com)",
    ) -> None:
        self.timeout = timeout
        self.retries = retries
        self.backoff = backoff
        self.user_agent = user_agent

    def get_bytes(self, url: str, *, headers: dict[str, str] | None = None) -> bytes:
        request_headers = {
            "User-Agent": self.user_agent,
            "Accept": "application/json,text/plain,*/*",
            "Accept-Language": "zh-CN,zh;q=0.9",
        }
        if headers:
            request_headers.update(headers)
        last_error: Exception | None = None
        for attempt in range(self.retries):
            try:
                request = Request(url, headers=request_headers)
                with urlopen(request, timeout=self.timeout) as response:
                    return response.read()
            except HTTPError as exc:
                last_error = exc
                # 4xx responses (other than a transient 429) will not improve on retry.
                if 400 <= exc.code < 500 and exc.code != 429:
                    break
            except (URLError, TimeoutError, ConnectionError, OSError) as exc:
                last_error = exc
            if attempt + 1 < self.retries:
                time.sleep(self.backoff * (2**attempt))
        message = f"GET {url} failed after {self.retries} attempt(s): {last_error}"
        raise FetchError(message) from last_error

    def get_json(self, url: str) -> Any:
        raw = self.get_bytes(url)
        try:
            return json.loads(raw.decode("utf-8-sig"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise FetchError(f"GET {url} returned invalid JSON: {exc}") from exc

    def get_text(self, url: str, *, encoding: str = "utf-8") -> str:
        raw = self.get_bytes(url, headers={"Referer": "https://gu.qq.com/"})
        try:
            return raw.decode(encoding, errors="replace")
        except LookupError as exc:
            raise FetchError(f"Unsupported quote encoding: {encoding}") from exc


def fetch_public_sources(client: HttpClient, api_base: str | None = None) -> dict[str, Any]:
    """Fetch all public strategy and indicator inputs used by the engine."""
    base = (api_base or config.API_BASE).rstrip("/")
    return {
        "cards_payload": client.get_json(base + config.API_PATHS["cards"]),
        "amc_payload": client.get_json(base + config.API_PATHS["active_market_cap"]),
        "temperature_payload": client.get_json(base + config.API_PATHS["temperature"]),
        "weekly_bars_payload": client.get_json(base + config.API_PATHS["weekly_bars"]),
        "quotes_text": client.get_text(config.QUOTE_URL, encoding="gbk"),
    }
