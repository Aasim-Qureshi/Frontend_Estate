"""Taqeem evaluators-site constants and small page helpers shared by the login
flow (getCompanies) and the real-estate flow."""
import asyncio
import json
import sys
from urllib.parse import urlparse

REPORTS_URL = "https://eservices-evaluators.taqeem.gov.sa/my-reports"
APP_HOST = "eservices-evaluators.taqeem.gov.sa"


async def page_url(page) -> str:
    try:
        return await page.evaluate("window.location.href") or ""
    except Exception:
        return ""


def host_of(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower()
    except Exception:
        return ""


async def wait_for_app_page(page, timeout: float = 20) -> str:
    """Wait until the tab is on the app host (checked by hostname, not substring)
    and the OIDC callback fragment (#state=...&code=...) has been consumed."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    url = ""
    while loop.time() < deadline:
        url = await page_url(page)
        if host_of(url) == APP_HOST and "code=" not in url.split("#", 1)[-1]:
            return url
        await asyncio.sleep(0.5)
    return url


async def click_text(page, text: str, timeout: float = 20) -> bool:
    """Click the first visible, enabled <button> whose text contains `text`."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    js = f"""
    (() => {{
        const vis = e => e.getBoundingClientRect().width > 0;
        const want = {json.dumps(text, ensure_ascii=False)};
        const b = [...document.querySelectorAll('button')]
            .find(b => vis(b) && !b.disabled && (b.innerText || '').includes(want));
        if (!b) return false;
        b.scrollIntoView({{block: 'center'}});
        b.click();
        return true;
    }})()
    """
    while loop.time() < deadline:
        if await page.evaluate(js):
            print(f"[+] Clicked {text!r}", file=sys.stderr, flush=True)
            return True
        await asyncio.sleep(0.3)
    print(f"[!] {text!r} never clickable", file=sys.stderr, flush=True)
    return False
