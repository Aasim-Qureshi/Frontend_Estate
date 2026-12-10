"""Text/number inputs and the generic fill_field dispatcher."""

import json
from scripts.taqeem.ui.stderr import print
from scripts.taqeem.ui.primitives import find_control_id, jeval, read_value_by_id
from scripts.taqeem.ui.dates import DateStr, TODAY, pick_date, pick_today
from scripts.taqeem.ui.multiselect import ALL, multi_select_all, multi_select_by_label, multi_select_by_text
from scripts.taqeem.ui.select import select_by_label


_FIND_JS = r"""
const vis = e => e.getBoundingClientRect().width > 0;
const clean = l => l.innerText.replace('*', '').replace(/\s+/g, ' ').trim();
const findCtl = (label, index, exact) => {
    const l = [...document.querySelectorAll('input-label')]
        .filter(l => vis(l) && (exact ? clean(l) === label : clean(l).includes(label)))[index];
    return l ? l.parentElement.querySelector('input, mat-select') : null;
};
const resolve = (label, index) => findCtl(label, index, true) || findCtl(label, index, false);
"""


async def classify_fields(page, labels: list) -> list:
    """One round-trip: 'input' | 'select' | 'multi' | None for every label."""
    return await jeval(page, f"""(() => {{
        {_FIND_JS}
        return {json.dumps(labels, ensure_ascii=False)}.map(label => {{
            const el = resolve(label, 0);
            if (!el) return null;
            if (el.tagName === 'MAT-SELECT') return el.hasAttribute('multiple') ? 'multi' : 'select';
            return 'input';
        }});
    }})()""")


async def bulk_fill_inputs(page, items: list) -> dict:
    """Set many <input> values in ONE evaluate. items = [(label, value), ...]
    Returns {label: bool_has_value}."""
    res = await jeval(page, f"""(() => {{
        {_FIND_JS}
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        return {json.dumps([[l, str(v)] for l, v in items], ensure_ascii=False)}.map(([label, value]) => {{
            const el = resolve(label, 0);
            if (!el || el.tagName !== 'INPUT') return [label, false];
            setter.call(el, value);
            for (const t of ['input', 'change', 'blur'])
                el.dispatchEvent(new Event(t, {{bubbles: true}}));
            return [label, el.value !== ''];
        }});
    }})()""")
    for label, ok in res:
        print(f"[{'+' if ok else '!'}] {label}: bulk")
    return dict(res)


async def set_number(page, label: str, value) -> bool:
    """Clear a number input (it may hold '0') and type value."""
    cid = await find_control_id(page, label, 0, exact=True) \
          or await find_control_id(page, label, 0)
    if not cid:
        print(f"[!] No input labelled {label!r}")
        return False
    el = await page.query_selector(f"#{cid}")
    await el.scroll_into_view()
    await el.click()
    await el.apply("""(e) => { e.value = ''; e.dispatchEvent(new Event('input', {bubbles: true})); }""")
    await el.send_keys(str(value))
    await el.apply("(e) => e.blur()")
    got = await read_value_by_id(page, cid)
    ok = str(got) == str(value)
    print(f"[{'+' if ok else '!'}] {label}: wanted {value!r}, got {got!r}")
    return ok


async def _control_kind(page, cid: str) -> str:
    """'multi' | 'select' | 'input'"""
    return await page.evaluate(f"""
        (() => {{
            const el = document.getElementById({cid!r});
            if (!el) return 'input';
            if (el.tagName === 'MAT-SELECT')
                return el.hasAttribute('multiple') ? 'multi' : 'select';
            return 'input';
        }})()
    """)


async def fill_field(page, label: str, value, index: int = 0) -> bool:
    """Auto-detect the control type behind `label` and fill it."""
    cid = await find_control_id(page, label, index, exact=True) \
          or await find_control_id(page, label, index)
    if not cid:
        print(f"[!] No field labelled {label!r}")
        return False

    kind = await _control_kind(page, cid)
    if kind == "multi":
        if value == ALL:
            return await multi_select_all(page, cid)

        if isinstance(value, str):
            return await multi_select_by_text(page, cid, value)

        vals = value if isinstance(value, (list, tuple)) else [value]
        return await multi_select_by_label(page, label, list(vals), index)

    if kind == "select":
        return await select_by_label(page, label, str(value), index)
    if value == TODAY:
        return await pick_today(page, cid)
    if isinstance(value, DateStr):
        return await pick_date(page, cid, str(value))

    # text / number / date input (DateStr values land here too: typed with real key events)
    el = await page.query_selector(f"#{cid}")
    await el.scroll_into_view()
    await el.click()
    await el.send_keys(str(value))
    await el.apply("(e) => e.blur()")  # commits datepicker values and marks the control touched
    got = await el.apply("(e) => e.value")
    ok = bool(got)
    print(f"[{'+' if ok else '!'}] {label}: wanted {value!r}, got {got!r}")
    return ok
