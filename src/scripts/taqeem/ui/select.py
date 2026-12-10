"""Single-select and radio helpers."""

import asyncio
import json
from scripts.taqeem.ui.stderr import print
from scripts.taqeem.ui.primitives import click_option, close_overlays, find_control_id, jeval, norm, open_select, opts_expr, read_value_by_id


async def select_by_label(page, label: str, option_text: str, index: int = 0,
                          timeout: float = 10) -> bool:
    loop = asyncio.get_event_loop()
    cid = await find_control_id(page, label, index)
    if not cid:
        print(f"[!] No select labelled {label!r}")
        return False

    select = await page.query_selector(f"#{cid}")
    await select.scroll_into_view()

    deadline = loop.time() + timeout          # cascading selects: wait until enabled
    while loop.time() < deadline:
        if await select.apply("(e) => e.getAttribute('aria-disabled') !== 'true'"):
            break
        await asyncio.sleep(0.1)
    else:
        print(f"[!] {label} stayed disabled")
        return False

    if not await open_select(page, cid):
        print(f"[!] {label}: dropdown never opened / has no options")
        await close_overlays(page)
        return False

    opts = await jeval(page, opts_expr(cid))
    want = norm(option_text)
    hit = (next((o for o in opts if norm(o["text"]) == want), None)
           or next((o for o in opts if want in norm(o["text"])), None))
    if not hit:
        print(f"[!] Option {option_text!r} not found for {label}. Options seen ({len(opts)}):")
        for o in opts:
            print(f"      - {o['text']!r}")
        await close_overlays(page)
        return False

    async def confirmed(wait=2.0):
        end = loop.time() + wait
        st = {}
        while loop.time() < end:
            st = json.loads(await select.apply("""(e) => JSON.stringify({
                empty: e.classList.contains('mat-mdc-select-empty'),
                value: (e.querySelector('.mat-mdc-select-value-text')?.innerText || '').trim()
            })"""))
            if not st["empty"]:
                return st
            await asyncio.sleep(0.05)
        return None

    await click_option(page, cid, hit["i"])
    st = await confirmed()
    if not st:                                  # fallback: JS click on the same option
        await click_option(page, cid, hit["i"], js=True)
        st = await confirmed()
    await close_overlays(page)                 # never leave a panel open
    if st:
        print(f"[+] {label}: {st['value'] or hit['text']!r}")
        return True
    print(f"[!] {label}: selection not confirmed")
    return False


async def select_mat_option(page, testid: str, option_text: str, timeout: float = 10) -> bool:
    loop = asyncio.get_event_loop()

    # Pick the visible, topmost instance (last in DOM = latest overlay)
    sel_id = await page.evaluate(f"""
        (() => {{
            const els = [...document.querySelectorAll("mat-select[data-testid='{testid}']")];
            const vis = els.filter(e => e.getBoundingClientRect().width > 0);
            console.log(els.length);
            return vis.length ? vis[vis.length - 1].id : null;
        }})()
    """)
    if not sel_id:
        print("[!] no visible mat-select found")
        return False

    count = await page.evaluate(
        f"document.querySelectorAll(\"mat-select[data-testid='{testid}']\").length")
    print(f"[i] {count} instance(s) of {testid}; using #{sel_id}")

    select = await page.query_selector(f"#{sel_id}")
    await select.scroll_into_view()
    await select.click()

    panel = f"#{sel_id}-panel"
    target, deadline = None, loop.time() + timeout
    while loop.time() < deadline and not target:
        for opt in await page.query_selector_all(f"{panel} mat-option"):
            text = await opt.apply("(el) => (el.innerText || '').trim()")
            if option_text in text:
                target = opt
                break
        if not target:
            await asyncio.sleep(0.05)
    if not target:
        print("[!] option not found in this select's panel")
        return False

    await target.mouse_move()
    await target.mouse_click()

    # Verify against THIS select only
    deadline = loop.time() + 3
    state = None
    while loop.time() < deadline:
        state = await select.apply("""
            (el) => ({
                empty: el.classList.contains('mat-mdc-select-empty'),
                value: (el.querySelector('.mat-mdc-select-value-text')?.innerText || '').trim()
            })
        """)
        if not state["empty"] and option_text in state["value"]:
            return True
        await asyncio.sleep(0.05)

    print(f"[!] not confirmed: {state}")
    return False


async def select_first_matching(page, label: str, contains: str | None = None,
                                timeout: float = 10) -> bool:
    """Pick the first option (optionally whose text contains `contains`) of the select
    labelled exactly `label`. Falls back to the first enabled option."""
    loop = asyncio.get_event_loop()
    cid = await find_control_id(page, label, 0, exact=True) \
          or await find_control_id(page, label, 0)
    if not cid:
        print(f"[!] No select labelled {label!r}")
        return False
    select = await page.query_selector(f"#{cid}")
    await select.scroll_into_view()

    deadline = loop.time() + timeout            # cascading: wait until enabled
    while loop.time() < deadline:
        if await select.apply("(e) => e.getAttribute('aria-disabled') !== 'true'"):
            break
        await asyncio.sleep(0.2)
    else:
        print(f"[!] {label} stayed disabled")
        return False

    # options may load late after the previous select changes
    opts = []
    for _ in range(3):
        if not await open_select(page, cid):
            await close_overlays(page)
            await asyncio.sleep(0.5)
            continue
        opts = await jeval(page, opts_expr(cid))
        if opts:
            break
    enabled = [o for o in opts if not o["dis"]]
    if not enabled:
        print(f"[!] {label}: no options")
        await close_overlays(page)
        return False

    want = norm(contains) if contains else None
    hit = next((o for o in enabled if want and want in norm(o["text"])), enabled[0])
    await click_option(page, cid, hit["i"])
    await asyncio.sleep(0.5)
    await close_overlays(page)
    val = await read_value_by_id(page, cid)
    print(f"[{'+' if val else '!'}] {label}: picked {hit['text']!r} (value={val!r})")
    return bool(val)


async def select_radio(page, testid: str, text: str, timeout: float = 10) -> bool:
    """Click a mat-radio-button inside mat-radio-group[data-testid=...] by visible text."""
    loop = asyncio.get_event_loop()
    want = norm(text)
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        found = await page.evaluate(f"""
            (() => {{
                document.querySelectorAll('[data-pick]').forEach(e => e.removeAttribute('data-pick'));
                const g = document.querySelector("mat-radio-group[data-testid='{testid}']");
                if (!g) return false;
                const r = [...g.querySelectorAll('mat-radio-button')]
                    .find(r => (r.innerText || '').trim().includes({text!r}));
                if (!r) return false;
                (r.querySelector('label') || r).setAttribute('data-pick', '1');
                return true;
            }})()
        """)
        if found:
            el = await page.query_selector("[data-pick='1']")
            await el.scroll_into_view()
            await el.mouse_move()
            await el.mouse_click()
            await asyncio.sleep(0.5)
            checked = await page.evaluate(f"""
                (() => {{
                    const g = document.querySelector("mat-radio-group[data-testid='{testid}']");
                    return [...g.querySelectorAll('mat-radio-button')]
                        .some(r => r.classList.contains('mat-mdc-radio-checked')
                                   && (r.innerText || '').includes({text!r}));
                }})()
            """)
            print(f"[{'+' if checked else '!'}] radio {testid}: {text!r}")
            return bool(checked)
        await asyncio.sleep(0.2)
    print(f"[!] radio {testid}/{text!r} not found")
    return False


async def select_when_options(page, label: str, timeout: float = 15) -> bool:
    """Select the first enabled option of `label`, waiting for options to load
    and verifying the value actually stuck."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    attempt = 0
    while loop.time() < deadline:
        attempt += 1
        cid = await find_control_id(page, label, 0, exact=True)
        if not cid:
            await asyncio.sleep(0.3)
            continue
        sel = await page.query_selector(f"#{cid}")
        if await sel.apply("(e) => e.getAttribute('aria-disabled') === 'true'"):
            await asyncio.sleep(0.3)
            continue
        if await read_value_by_id(page, cid):
            return True                      # already filled
        if await open_select(page, cid, attempts=1):
            opts = [o for o in await jeval(page, opts_expr(cid)) if not o["dis"]]
            if opts:
                await click_option(page, cid, opts[0]["i"], js=(attempt % 2 == 0))
                await asyncio.sleep(0.5)
                await close_overlays(page)
                val = await read_value_by_id(page, cid)
                if val:
                    print(f"[+] {label}: {val!r}")
                    return True
        await close_overlays(page)
        await asyncio.sleep(0.5)
    print(f"[!] {label}: never got a value")
    return False
