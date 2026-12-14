"""Shared Angular-Material primitives: label lookup, select/overlay handling, form-ready waits."""

import asyncio
import json
import re
import unicodedata
from nodriver import cdp
from scripts.taqeem.ui.stderr import print


_PANEL_JS = """(cid) => {
    const s = document.getElementById(cid);
    let p = s && document.getElementById(s.getAttribute('aria-controls') || '');
    if (!p) {
        const a = [...document.querySelectorAll('.cdk-overlay-pane')];
        p = a[a.length - 1] || null;
    }
    return p;
}"""


_AR_NOISE = re.compile(r"[\u064B-\u065F\u0670\u0640\u200e\u200f\u202a-\u202e]")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "")
    s = _AR_NOISE.sub("", s)
    for a, b in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ى", "ي"), ("ة", "ه")):
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip().lower()


async def jeval(page, expr: str):
    """evaluate() and always get real Python data back (round-trips through JSON)."""
    return json.loads(await page.evaluate(f"JSON.stringify({expr})"))


async def escape(page):
    for t in ("keyDown", "keyUp"):
        await page.send(cdp.input_.dispatch_key_event(
            t, key="Escape", code="Escape",
            windows_virtual_key_code=27, native_virtual_key_code=27))


def opts_expr(cid: str) -> str:
    """JS expression: options of THIS select's open panel only."""
    return f"""(() => {{
        const p = ({_PANEL_JS})({cid!r});
        if (!p) return [];
        return [...p.querySelectorAll('mat-option')].map((o, i) => ({{
            i,
            text: (o.innerText || '').trim().replace(/\\s+/g, ' '),
            sel: o.getAttribute('aria-selected') === 'true',
            dis: o.getAttribute('aria-disabled') === 'true'
        }}));
    }})()"""


async def close_overlays(page):
    # A mat-dialog has its own .cdk-overlay-backdrop-showing; Escape would close the dialog itself.
    # So a bare backdrop only counts when no dialog is open.
    if await page.evaluate("""(() => !!document.querySelector('.mat-mdc-select-panel, .mat-datepicker-popup')
            || (!!document.querySelector('.cdk-overlay-backdrop-showing')
                && !document.querySelector('mat-dialog-container')))()"""):
        await escape(page)
        await asyncio.sleep(0.3)


async def open_select(page, cid: str, attempts: int = 3) -> bool:
    """Real mouse click on the select's trigger; succeed only when it's expanded WITH options."""
    loop = asyncio.get_event_loop()
    sel = await page.query_selector(f"#{cid}")
    if not sel:
        return False
    st = {}
    for n in range(1, attempts + 1):
        await close_overlays(page)
        await sel.scroll_into_view()
        trig = await page.query_selector(f"#{cid} .mat-mdc-select-trigger") or sel
        await trig.mouse_move()
        await trig.mouse_click()
        deadline = loop.time() + 4
        while loop.time() < deadline:
            st = await jeval(page, f"""(() => {{
                const s = document.getElementById({cid!r});
                const p = ({_PANEL_JS})({cid!r});
                return {{expanded: !!s && s.getAttribute('aria-expanded') === 'true',
                         n: p ? p.querySelectorAll('mat-option').length : 0}};
            }})()""")
            if st["expanded"] and st["n"]:
                return True
            await asyncio.sleep(0.15)
        print(f"[i] open attempt {n}/{attempts} for #{cid}: {st}")
    return False


async def click_option(page, cid: str, i: int, js: bool = False) -> bool:
    """Tag option #i of this select's panel, scroll it into view, then click it."""
    tagged = await page.evaluate(f"""(() => {{
        document.querySelectorAll('[data-pick]').forEach(e => e.removeAttribute('data-pick'));
        const p = ({_PANEL_JS})({cid!r});
        const o = p && p.querySelectorAll('mat-option')[{i}];
        if (!o) return false;
        o.setAttribute('data-pick', '1');
        return true;
    }})()""")
    if not tagged:
        return False
    el = await page.query_selector("[data-pick='1']")
    if not el:
        return False
    if js:
        await el.apply("(e) => e.click()")
    else:
        await el.scroll_into_view()   # <- the valuer fix: option may be below the fold
        await el.mouse_move()
        await el.mouse_click()
    return True


async def find_control_id(page, label: str, index: int = 0, exact: bool = False):
    return await page.evaluate(f"""
        (() => {{
            const vis = e => e.getBoundingClientRect().width > 0;
            const clean = l => l.innerText.replace('*', '').replace(/\\s+/g, ' ').trim();
            const labels = [...document.querySelectorAll('input-label')]
                .filter(l => vis(l) && ({'true' if exact else 'false'}
                    ? clean(l) === {label!r}
                    : clean(l).includes({label!r})));
            const l = labels[{index}];
            if (!l) return null;
            const ctl = l.parentElement.querySelector('input, mat-select');
            return ctl ? ctl.id : null;
        }})()
    """)


async def read_value_by_id(page, cid: str) -> str:
    return await page.evaluate(f"""
        (() => {{
            const e = document.getElementById({cid!r});
            if (!e) return '';
            if (e.tagName === 'MAT-SELECT')
                return e.classList.contains('mat-mdc-select-empty') ? '' :
                    (e.querySelector('.mat-mdc-select-value-text')?.innerText || '').trim();
            return e.value || '';
        }})()
    """)


async def read_value(page, label: str, index: int = 0) -> str:
    """Current value of the control under `label` (input value or select text)."""
    cid = await find_control_id(page, label, index)
    if not cid:
        return ""
    return await page.evaluate(f"""
        (() => {{
            const e = document.getElementById({cid!r});
            if (!e) return '';
            if (e.tagName === 'MAT-SELECT')
                return e.classList.contains('mat-mdc-select-empty') ? '' :
                    (e.querySelector('.mat-mdc-select-value-text')?.innerText || '').trim();
            return e.value || '';
        }})()
    """)


async def wait_form_ready(page, ready_label: str | None = None,
                          ready_selector: str | None = None,
                          gone_label: str | None = None,
                          timeout: float = 30) -> bool:
    """
    Wait until the form step is really loaded.

    ready_label    : text of an <input-label> that must be visible (unique to this step)
    ready_selector : CSS selector that must match a visible element
    gone_label     : optional label from the PREVIOUS step that must have disappeared
    Always also requires: no visible skeleton-loader.
    """
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout

    js = f"""
    (() => {{
        const vis = e => e.getBoundingClientRect().width > 0;
        const readyLabel = {json.dumps(ready_label, ensure_ascii=False)};
        const readySel   = {json.dumps(ready_selector)};
        const goneLabel  = {json.dumps(gone_label, ensure_ascii=False)};

        if ([...document.querySelectorAll('skeleton-loader')].some(vis)) return false;

        const hasLabel = t => [...document.querySelectorAll('input-label')]
            .some(l => vis(l) && l.innerText.replace('*', '').trim().includes(t));

        if (goneLabel && hasLabel(goneLabel)) return false;
        if (readyLabel && !hasLabel(readyLabel)) return false;
        if (readySel && ![...document.querySelectorAll(readySel)].some(vis)) return false;

        if (!readyLabel && !readySel) {{
            // fallback: old generic behaviour
            return [...document.querySelectorAll(
                'input.mat-mdc-input-element, mat-select')].some(vis);
        }}
        return true;
    }})()
    """

    while loop.time() < deadline:
        if await page.evaluate(js):
            await asyncio.sleep(0.5)   # small settle time for Angular to finish rendering
            return True
        await asyncio.sleep(0.2)

    print(f"[!] Form never became ready (label={ready_label!r}, selector={ready_selector!r})")
    return False
