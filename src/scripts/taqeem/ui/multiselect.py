"""Multi-select (tick several options) helpers."""

import asyncio
from scripts.taqeem.ui.stderr import print
from scripts.taqeem.ui.primitives import click_option, close_overlays, escape, find_control_id, jeval, norm, open_select, opts_expr


ALL = "__ALL__"       # sentinel: tick every option in a multi-select


async def multi_select_by_text(page, cid: str, option_text: str) -> bool:
    """Tick one specific option in a multi-select by its visible text."""
    if not await open_select(page, cid):
        print("[!] multi-select dropdown never opened")
        await close_overlays(page)
        return False

    opts = await jeval(page, opts_expr(cid))
    want = norm(option_text)

    print(f"[i] Looking for role: {option_text!r}")

    target = None

    for o in opts:
        if o["dis"]:
            continue

        if norm(o["text"]) == want:
            target = o
            break

    if target is None:
        print(f"[!] Role {option_text!r} not found")
        print("[i] Available options:")
        for o in opts:
            print(f"      - {o['text']!r}")

        await escape(page)
        return False

    if not target["sel"]:
        await click_option(page, cid, target["i"])
        await asyncio.sleep(0.25)

    # Verify selection
    cur = await jeval(page, opts_expr(cid))
    selected = cur[target["i"]]["sel"]

    await escape(page)
    await asyncio.sleep(0.3)

    print(
        f"[{'+' if selected else '!'}] "
        f"{option_text!r}: {'selected' if selected else 'NOT selected'}"
    )

    return selected


async def multi_select_all(page, cid: str) -> bool:
    """Tick every real role. The header/select-all row (icon text 'check_box...') is never clicked."""
    if not await open_select(page, cid):
        print("[!] roles dropdown never opened")
        await close_overlays(page)
        return False

    snap = await jeval(page, opts_expr(cid))
    print(f"[i] {len(snap)} options: " + " | ".join(o["text"] for o in snap))

    def is_header(o):
        return "check_box" in o["text"] or "indeterminate" in o["text"]

    rows = [o for o in snap if not is_header(o) and not o["dis"]]
    for o in rows:
        cur = await jeval(page, opts_expr(cid))      # re-read live state before each click
        if cur[o["i"]]["sel"]:
            continue
        await click_option(page, cid, o["i"])
        await asyncio.sleep(0.25)

    cur = await jeval(page, opts_expr(cid))
    for o in rows:                                      # one JS-click retry for stragglers
        if not cur[o["i"]]["sel"]:
            await click_option(page, cid, o["i"], js=True)
            await asyncio.sleep(0.25)

    cur = await jeval(page, opts_expr(cid))
    missing = [cur[o["i"]]["text"] for o in rows if not cur[o["i"]]["sel"]]
    await escape(page)
    await asyncio.sleep(0.3)
    ok = bool(rows) and not missing
    print(f"[{'+' if ok else '!'}] roles: {len(rows) - len(missing)}/{len(rows)} ticked"
          + (f", missing: {missing}" if missing else ""))
    return ok


async def multi_select_by_label(page, label: str, options: list, index: int = 0,
                                timeout: float = 10) -> bool:
    loop = asyncio.get_event_loop()
    cid = await find_control_id(page, label, index)
    if not cid:
        print(f"[!] No multi-select labelled {label!r}")
        return False

    sel = await page.query_selector(f"#{cid}")
    await sel.scroll_into_view()
    await sel.click()

    ok_all = True
    for text in options:
        target, deadline = None, loop.time() + timeout
        while loop.time() < deadline and not target:
            opts = await page.query_selector_all(f"#{cid}-panel mat-option")
            if not opts:  # custom panelClass: fall back to the overlay container
                opts = await page.query_selector_all(".cdk-overlay-container mat-option")
            for opt in opts:
                t = await opt.apply("(el) => (el.innerText || '').trim()")
                if text in t:
                    target = opt
                    break
            if not target:
                await asyncio.sleep(0.05)
        if not target:
            print(f"[!] Option {text!r} not found for {label}")
            ok_all = False
            continue
        already = await target.apply("(el) => el.getAttribute('aria-selected') === 'true'")
        if not already:
            await target.mouse_move()
            await target.mouse_click()
            await asyncio.sleep(0.15)

    await escape(page)
    await asyncio.sleep(0.2)
    print(f"[{'+' if ok_all else '!'}] {label}: {options}")
    return ok_all
