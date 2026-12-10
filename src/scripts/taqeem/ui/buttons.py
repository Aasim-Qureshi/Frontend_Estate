"""Button, modal and scoped-click helpers."""

import asyncio
import json
from nodriver import cdp
from scripts.taqeem.ui.stderr import print


async def click_button_by_icon(page, text: str, has_icon: bool, timeout: float = 20) -> bool:
    """Click the enabled, visible button containing `text`, choosing between the two
    same-text buttons by whether it has a <mat-icon> (opener: yes, submit: no)."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    js = f"""
    (() => {{
        const vis = e => e.getBoundingClientRect().width > 0;
        const want = {json.dumps(text, ensure_ascii=False)};
        const b = [...document.querySelectorAll('button')].find(b =>
            vis(b) && !b.disabled
            && (b.innerText || '').includes(want)
            && (!!b.querySelector('mat-icon')) === {'true' if has_icon else 'false'});
        if (!b) return false;
        b.scrollIntoView({{block: 'center'}});
        b.click();
        return true;
    }})()
    """
    while loop.time() < deadline:
        if await page.evaluate(js):
            print(f"[+] Clicked {text!r} (icon={has_icon})")
            return True
        await asyncio.sleep(0.3)
    print(f"[!] {text!r} (icon={has_icon}) never clickable")
    return False


async def click_testid_button(page, testid: str, timeout: float = 10) -> bool:
    """Click the visible, enabled <button data-testid=...>, waiting for it to become enabled."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    selector = f"button[data-testid='{testid}']"

    while loop.time() < deadline:
        btn_id = await page.evaluate(f"""
            (() => {{
                const btns = [...document.querySelectorAll("{selector}")]
                    .filter(b => b.getBoundingClientRect().width > 0 && !b.disabled);
                if (!btns.length) return null;
                const b = btns[btns.length - 1];
                if (!b.id) b.id = 'auto-' + Math.random().toString(36).slice(2);
                return b.id;
            }})()
        """)
        if btn_id:
            btn = await page.query_selector(f"#{btn_id}")
            if btn:
                await btn.scroll_into_view()
                await btn.click()
                print(f"[+] Clicked {testid}")
                return True
        await asyncio.sleep(0.1)

    print(f"[!] {testid} button never became enabled/visible")
    return False


async def close_modal_by_empty_click(page, appear_timeout: float = 5, close_timeout: float = 3) -> bool:
    """Wait for a modal, click the empty backdrop area (trusted CDP click), confirm it closed."""
    loop = asyncio.get_event_loop()
    modal_open_js = """
        (() => [...document.querySelectorAll(
            'mat-dialog-container, .cdk-overlay-backdrop-showing, .modal.show'
        )].some(e => e.getBoundingClientRect().width > 0))()
    """

    # 1. Wait for the modal to appear
    deadline = loop.time() + appear_timeout
    while loop.time() < deadline:
        if await page.evaluate(modal_open_js):
            break
        await asyncio.sleep(0.05)
    else:
        print("[i] No modal appeared, continuing")
        return True

    # 2. Click an empty corner (far from the centered modal)
    x, y = 15, 15
    await page.send(cdp.input_.dispatch_mouse_event("mouseMoved", x=x, y=y))
    await page.send(cdp.input_.dispatch_mouse_event(
        "mousePressed", x=x, y=y, button=cdp.input_.MouseButton.LEFT, click_count=1))
    await page.send(cdp.input_.dispatch_mouse_event(
        "mouseReleased", x=x, y=y, button=cdp.input_.MouseButton.LEFT, click_count=1))

    # 3. Confirm it closed
    deadline = loop.time() + close_timeout
    while loop.time() < deadline:
        if not await page.evaluate(modal_open_js):
            print("[+] Modal closed")
            return True
        await asyncio.sleep(0.05)

    # Fallback: Escape key
    print("[!] Backdrop click didn't close it, trying Escape")
    for t in ("keyDown", "keyUp"):
        await page.send(cdp.input_.dispatch_key_event(
            t, key="Escape", code="Escape",
            windows_virtual_key_code=27, native_virtual_key_code=27))
    await asyncio.sleep(0.4)
    closed = not await page.evaluate(modal_open_js)
    print("[+] Modal closed via Escape" if closed else "[!] Modal still open")
    return closed


async def click_button_scoped(page, texts: list, timeout: float = 15) -> str | None:
    """Click the first enabled button whose normalised text contains any of `texts`.
    Searches the topmost dialog first, then falls back to the whole document."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    js = f"""
    (() => {{
        const vis = e => e.getBoundingClientRect().width > 0;
        const norm = s => (s || '')
            .normalize('NFKC')
            .replace(/[\\u200b-\\u200f\\u202a-\\u202e\\u064B-\\u065F\\u0640]/g, '')
            .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
            .replace(/\\s+/g, ' ').trim();
        const wanted = {json.dumps(texts, ensure_ascii=False)}.map(norm);

        const dialogs = [...document.querySelectorAll('mat-dialog-container, .modal.show')].filter(vis);
        const roots = dialogs.length ? [dialogs[dialogs.length - 1], document] : [document];

        for (const root of roots) {{
            const btns = [...root.querySelectorAll('button')].filter(b => vis(b) && !b.disabled);
            for (let i = 0; i < wanted.length; i++) {{
                const b = btns.find(b => norm(b.innerText).includes(wanted[i]));
                if (b) {{ b.scrollIntoView({{block: 'center'}}); b.click(); return {json.dumps(texts, ensure_ascii=False)}[i]; }}
            }}
        }}
        return null;
    }})()
    """
    while loop.time() < deadline:
        hit = await page.evaluate(js)
        if hit:
            print(f"[+] Clicked button {hit!r}")
            return hit
        await asyncio.sleep(0.3)

    info = await page.evaluate("""JSON.stringify([...document.querySelectorAll('button')]
        .filter(b => b.getBoundingClientRect().width > 0)
        .map(b => ({t: (b.innerText || '').trim(), dis: b.disabled,
                    dlg: !!b.closest('mat-dialog-container, .modal.show')})))""")
    print(f"[!] none of {texts} clickable. Visible buttons: {info}")
    wanted_codes = [[hex(ord(c)) for c in t] for t in texts]
    print(f"[i] wanted code points: {wanted_codes}")
    return None
