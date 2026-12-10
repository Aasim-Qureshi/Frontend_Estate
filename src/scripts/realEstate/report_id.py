"""Passive CDP network listener that records the Taqeem report id of the report being created."""
import asyncio
import json
import re

from nodriver import cdp

from scripts.core.utils import log

_UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
_SAVE_NEXT_RE = re.compile(r"/valuation-report/save-and-next(?:[?#]|$)")
_REPORT_URL_RE = re.compile(rf"/valuation-report/({_UUID})(?:[/?#]|$)")


class ReportIdCapture:
    """Watches the tab's network traffic and records the Taqeem report id.
    Primary source : `reportId` in the save-and-next POST response body.
    Fallback/check : UUID in the URL of /valuation-report/<uuid> requests."""

    def __init__(self):
        self.body_id = None
        self.body_number = None      # system-assigned number (RPT-2026-...)
        self.url_id = None
        self._post_requests = set()
        self._tasks = set()

    async def attach(self, page):
        page.add_handler(cdp.network.RequestWillBeSent, self._on_request)
        page.add_handler(cdp.network.ResponseReceived, self._on_response)
        await page.send(cdp.network.enable())

    def _on_request(self, ev):
        try:
            url, method = ev.request.url, (ev.request.method or "").upper()
            if method == "POST" and _SAVE_NEXT_RE.search(url):
                self._post_requests.add(ev.request_id)
            m = _REPORT_URL_RE.search(url)
            if m and method != "OPTIONS" and self.url_id is None:
                self.url_id = m.group(1).lower()
        except Exception:
            pass

    def _on_response(self, ev):
        if ev.request_id in self._post_requests and self.body_id is None:
            t = asyncio.ensure_future(self._read_body(ev.request_id))
            self._tasks.add(t)
            t.add_done_callback(self._tasks.discard)

    async def _read_body(self, request_id):
        # body is only available once loading finished -> retry briefly
        for _ in range(8):
            try:
                body, b64 = await self._page.send(cdp.network.get_response_body(request_id))
                data = json.loads(body)
                if isinstance(data, dict):
                    data = data.get("data") if isinstance(data.get("data"), dict) and "reportId" not in data else data
                rid = (data or {}).get("reportId")
                if rid:
                    if self.body_id is None:
                        self.body_id = str(rid).lower()
                        self.body_number = (data or {}).get("reportNumber")
                        log(f"[taqeemNew] captured reportId={self.body_id} "
                            f"(system number {self.body_number})", "OK")
                    elif self.body_id != str(rid).lower():
                        log(f"[taqeemNew] later save-and-next returned a DIFFERENT "
                            f"reportId {rid} (kept {self.body_id})", "WARN")
                return
            except Exception:
                await asyncio.sleep(0.3)

    async def settle(self, timeout: float = 5):
        if self._tasks:
            await asyncio.wait(list(self._tasks), timeout=timeout)

    @property
    def report_id(self):
        if self.body_id and self.url_id and self.body_id != self.url_id:
            log(f"[taqeemNew] reportId mismatch: body={self.body_id} url={self.url_id}; "
                "using body value", "WARN")
        return self.body_id or self.url_id
