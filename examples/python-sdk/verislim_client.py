"""Minimal zero-dependency Python SDK client for the VeriSlim REST API."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any


class VeriSlimClient:
    """HTTP client for a running VeriSlim server (default http://127.0.0.1:3460)."""

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:3460",
        api_key: str | None = None,
        timeout: float = 10.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key if api_key is not None else os.environ.get("VERISLIM_API_KEY")
        self.timeout = timeout

    def _request(self, method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
        headers = {"Accept": "application/json"}
        data: bytes | None = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(body).encode("utf-8")
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"VeriSlim HTTP {exc.code}: {detail}") from exc

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/health")

    def compress_cli(self, command: str, raw_output: str, max_lines: int = 40) -> dict[str, Any]:
        return self._request(
            "POST",
            "/v1/cli/compress",
            {"command": command, "rawOutput": raw_output, "maxLines": max_lines},
        )

    def encode_toon(self, data: Any) -> dict[str, Any]:
        return self._request("POST", "/v1/toon/encode", {"data": data})

    def sandbox_store(self, source: str, raw_text: str, summary_lines: int = 8) -> dict[str, Any]:
        return self._request(
            "POST",
            "/v1/sandbox/store",
            {"source": source, "rawText": raw_text, "summaryLines": summary_lines},
        )

    def sandbox_query(self, handle_id: str, keyword: str, limit: int = 10) -> dict[str, Any]:
        return self._request(
            "POST",
            "/v1/sandbox/query",
            {"handleId": handle_id, "keyword": keyword, "limit": limit},
        )

    def savings_report(self) -> dict[str, Any]:
        return self._request("GET", "/v1/savings/report")
