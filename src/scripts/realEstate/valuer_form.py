import asyncio
import re
import sys

from scripts.taqeem.ui.buttons import click_button_scoped
from scripts.taqeem.ui.primitives import (
    click_option,
    close_overlays,
    find_control_id,
    jeval,
    norm,
    open_select,
    opts_expr,
    read_value_by_id,
)

ADD_VALUER_BUTTON_TEXT = "اضافة المشارك"

LABEL_VALUER = "المقيم"
LABEL_PERCENT = "نسبة المشاركة (%)"
LABEL_ROLES = "الأدوار"

# English role id (from the app) -> Arabic option text in the site's roles multi-select.
# valuation + conclusion share ONE option on the site.
ROLE_LABELS = {
    "inspection": "المعاينة",
    "data": "جمع وتحليل البيانات",
    "report": "إعداد التقرير",
    "valuation": "التقييم واستنتاج القيمة",
    "conclusion": "التقييم واستنتاج القيمة",
    # Only appears in the roles dropdown for the Owner.
    "approval": "اعتماد التقرير",
}

_ID_RE = re.compile(r"(?:\(\s*[A-Za-z]+\s*\)\s*)?\d{3,}")


def _valuer_keys(author):
    """(membership_tokens, name) used to find the author's option in the dropdown.

    Option text looks like 'Name - 1210000414 - أساسي - مالك'. The backend sends
    name and membershipNo separately; the raw signatoryId is only parsed as a
    last resort (when it happens to hold 'name - number' text).
    """
    number = str(author.get("membershipNo") or "")
    name = str(author.get("name") or "")
    if not number and not name:
        raw = str(author.get("signatoryId") or "")
        number = " ".join(_ID_RE.findall(raw))
        name = _ID_RE.sub(" ", raw).replace("-", " ")
    tokens = [norm(t) for t in _ID_RE.findall(number)] or (
        [norm(number)] if number.strip() else []
    )
    return tokens, norm(name.replace("-", " "))


def _pick_valuer_option(opts, author):
    """Prefer the membership number, fall back to the name."""
    tokens, name = _valuer_keys(author)
    enabled = [o for o in opts if not o["dis"]]
    for t in tokens:
        hits = [o for o in enabled if t and t in norm(o["text"])]
        if len(hits) > 1:
            # Same membership number listed more than once: the Owner is the
            # primary member ("أساسي ... مالك"); prefer that entry.
            if author.get("memberRole") == "company_admin":
                hits.sort(key=lambda o: -(("مالك" in o["text"]) * 2 + ("أساسي" in o["text"])))
            print(f"[i] {len(hits)} options match {t!r}; picking {hits[0]['text']!r}", file=sys.stderr)
        if hits:
            return hits[0]
    if name:
        for o in enabled:
            if name in norm(o["text"]):
                return o
    return None


async def _wait_control(page, label, index, timeout=10):
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        cid = await find_control_id(page, label, index, exact=True)             or await find_control_id(page, label, index)
        if cid:
            return cid
        await asyncio.sleep(0.3)
    return None


async def _select_valuer(page, idx, author):
    cid = await _wait_control(page, LABEL_VALUER, idx)
    if not cid:
        print(f"[!] valuer row {idx}: select not found", file=sys.stderr)
        return False
    if not await open_select(page, cid):
        await close_overlays(page)
        print(f"[!] valuer row {idx}: dropdown did not open", file=sys.stderr)
        return False
    opts = await jeval(page, opts_expr(cid))
    hit = _pick_valuer_option(opts, author)
    if not hit:
        print(
            f"[!] valuer row {idx}: no option for name={author.get('name')!r} "
            f"membershipNo={author.get('membershipNo')!r} signatoryId={author.get('signatoryId')!r}",
            file=sys.stderr,
        )
        await close_overlays(page)
        return False
    await click_option(page, cid, hit["i"])
    await asyncio.sleep(0.4)
    await close_overlays(page)
    ok = bool(await read_value_by_id(page, cid))
    print(f"[{'+' if ok else '!'}] valuer row {idx}: {hit['text']!r}")
    return ok


async def _set_percentage(page, idx, value):
    cid = await _wait_control(page, LABEL_PERCENT, idx)
    if not cid:
        print(f"[!] valuer row {idx}: percentage input not found", file=sys.stderr)
        return False
    el = await page.query_selector(f"#{cid}")
    await el.scroll_into_view()
    await el.click()
    await el.apply("(e) => { e.value = ''; e.dispatchEvent(new Event('input', {bubbles: true})); }")
    await el.send_keys(str(value))
    await el.apply("(e) => e.blur()")
    return True


async def fill_valuer_roles(page, idx, roles):
    """Tick the role options for row idx (valuation/conclusion map to one option)."""
    wanted = []
    for r in roles:
        label = ROLE_LABELS.get(r)
        if label is None:
            print(f"[i] valuer row {idx}: no site option configured for role {r!r}", file=sys.stderr)
            continue
        if label not in wanted:
            wanted.append(label)
    if not wanted:
        return True

    cid = await _wait_control(page, LABEL_ROLES, idx)
    if not cid:
        print(f"[!] valuer row {idx}: roles select not found", file=sys.stderr)
        return False

    # The role list depends on the chosen participant (e.g. "اعتماد التقرير" is only offered for
    # the Owner) and can refresh a moment after selecting them. Open the dropdown ONCE per pass,
    # tick every wanted option while it stays open, close once; only reopen if something is missing.
    wants = {label: norm(label) for label in wanted}
    pending = list(wanted)
    for attempt in range(1, 5):
        if not await open_select(page, cid):
            await close_overlays(page)
            await asyncio.sleep(0.8)
            continue
        opts = []
        for label in list(pending):
            expanded = await page.evaluate(
                f"document.getElementById({cid!r})?.getAttribute('aria-expanded') === 'true'")
            if not expanded and not await open_select(page, cid):   # site closed it on us
                break
            opts = await jeval(page, opts_expr(cid))
            target = next((o for o in opts if not o["dis"] and norm(o["text"]) == wants[label]), None)
            if not target:
                continue
            if not target["sel"]:
                await click_option(page, cid, target["i"])
                await asyncio.sleep(0.3)
            cur = await jeval(page, opts_expr(cid))
            if target["i"] < len(cur) and cur[target["i"]]["sel"]:
                pending.remove(label)
        if pending and attempt == 4:
            print(f"[i] valuer row {idx}: options seen: {[o['text'] for o in opts]}", file=sys.stderr)
        await close_overlays(page)
        if not pending:
            break
        await asyncio.sleep(1.0)
    for label in pending:
        print(f"[!] valuer row {idx}: role option {label!r} not found/selected", file=sys.stderr)
    await close_overlays(page)
    return not pending


async def fill_real_estate_valuers(page, valuers):
    """One form row per participant; rows after the first are added with the add button."""
    """Returns True only when every participant was selected, given a percentage and roles."""
    if not valuers:
        return True
    all_ok = True
    try:
        for idx, author in enumerate(valuers):
            if idx > 0:
                clicked = await click_button_scoped(page, [ADD_VALUER_BUTTON_TEXT], timeout=10)
                if not clicked:
                    print(f"[!] could not add valuer row {idx}", file=sys.stderr)
                    return False
                await asyncio.sleep(0.4)

            all_ok &= bool(await _select_valuer(page, idx, author))
            all_ok &= bool(await _set_percentage(page, idx, author.get("percentage") or "0"))
            all_ok &= bool(await fill_valuer_roles(page, idx, author.get("roles") or []))
    except Exception as e:
        print(f"[WARNING] fill_real_estate_valuers failed: {e}", file=sys.stderr)
        return False
    return all_ok
