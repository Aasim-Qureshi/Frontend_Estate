"""Equipment upload: Step 1, then Step 2 (add asset + one partial asset).

Worker action "submit-equipment-step1". Step 1 on Taqeem is identical to Real
Estate, so the page steps are reused from scripts.realEstate.flow. stdout is the
JSON channel, so logs go to stderr.
"""
import asyncio
import json
import os
import traceback

from scripts.core.utils import log
from scripts.equipment.record_map import fetch_equipment_record
from scripts.realEstate import flow as re_flow
from scripts.realEstate.defaults import AMOUNT, DUMMY_PDF, STEP2_DATA, STEP2_LATE, STEP2_LAT, STEP2_LNG, step1_data
from scripts.realEstate.files import upload_file
from scripts.realEstate.record_map import real_step1
from scripts.taqeem.site import APP_HOST, REPORTS_URL, host_of, wait_for_app_page
from scripts.taqeem.ui.buttons import click_button_scoped, click_testid_button
from scripts.taqeem.ui.inputs import fill_field, set_number
from scripts.taqeem.ui.primitives import find_control_id, wait_form_ready
from scripts.taqeem.ui.select import select_by_label, select_first_matching, select_when_options


async def _icon_button(page, text: str, click: bool, need_enabled: bool = True, timeout: float = 30) -> bool:
    """Find a visible <button> with a mat-icon whose own text (icon ligature removed) equals `text`.
    Exact match, so "إضافة أصل" never hits "إضافة أصل جزئي يدوياً". Clicks it when `click`."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    js = f"""
    (() => {{
        const want = {json.dumps(text, ensure_ascii=False)};
        const b = [...document.querySelectorAll('button')].find(b => {{
            if (b.getBoundingClientRect().width <= 0 || !b.querySelector('mat-icon')) return false;
            let t = b.innerText || '';
            b.querySelectorAll('mat-icon').forEach(i => {{ t = t.replace(i.innerText || '', ''); }});
            return t.replace(/\\s+/g, ' ').trim() === want;
        }});
        if (!b) return false;
        if ({'true' if need_enabled else 'false'} && b.disabled) return false;
        if ({'true' if click else 'false'}) {{ b.scrollIntoView({{block: 'center'}}); b.click(); }}
        return true;
    }})()
    """
    while loop.time() < deadline:
        if await page.evaluate(js):
            return True
        await asyncio.sleep(0.4)
    return False


async def _fill_textarea(page, label: str, value: str) -> bool:
    # find_control_id only looks for input/mat-select, so locate the <textarea> ourselves.
    cid = await page.evaluate(f"""
        (() => {{
            const want = {json.dumps(label, ensure_ascii=False)};
            const clean = l => (l.innerText || '').replace('*', '').replace(/\\s+/g, ' ').trim();
            const l = [...document.querySelectorAll('input-label')]
                .find(l => l.getBoundingClientRect().width > 0 && clean(l) === want);
            let ta = null;
            for (let p = l && l.parentElement; p && !ta && p !== document.body; p = p.parentElement)
                ta = p.querySelector('textarea');
            if (!ta) ta = [...document.querySelectorAll('textarea')].find(t => t.getBoundingClientRect().width > 0);
            if (!ta) return null;
            if (!ta.id) ta.id = 'auto-ta-' + Math.random().toString(36).slice(2);
            return ta.id;
        }})()
    """)
    if not cid:
        log(f"[equipment] No textarea found for {label!r}", "WARN")
        return False
    el = await page.query_selector(f"#{cid}")
    await el.scroll_into_view()
    await el.click()
    await el.send_keys(value)
    await el.apply("(e) => e.blur()")
    return bool(await el.apply("(e) => e.value"))


async def _busy(page) -> bool:
    """True while any spinner / progress bar / skeleton is visible."""
    return bool(await page.evaluate("""(() => [...document.querySelectorAll(
        'mat-spinner, mat-progress-spinner, mat-progress-bar, ngx-skeleton-loader, .skeleton-loader, .loading, .spinner'
    )].some(e => e.getBoundingClientRect().width > 0))()"""))


async def _wait_idle(page, quiet: float = 4, timeout: float = 90) -> None:
    """Wait until nothing is loading for `quiet` seconds in a row (or `timeout`)."""
    loop = asyncio.get_event_loop()
    end = loop.time() + timeout
    calm_since = None
    while loop.time() < end:
        if await _busy(page):
            calm_since = None
        else:
            calm_since = calm_since or loop.time()
            if loop.time() - calm_since >= quiet:
                return
        await asyncio.sleep(0.5)
    log("[equipment] Page still busy after waiting; continuing anyway", "WARN")


async def _modal_open(page) -> bool:
    return bool(await page.evaluate(
        "[...document.querySelectorAll('mat-dialog-container')].some(e => e.getBoundingClientRect().width > 0)"
    ))


class _ModalClosed(Exception):
    """The site closed the partial-asset modal on its own (known site bug); reopen and refill."""


async def _try(page, name: str, make, attempts: int = 3) -> bool:
    """Run one field fill; on nodriver errors like "could not find position" (element not laid out
    yet / scrolled away) scroll the modal content, wait, and retry instead of aborting the flow."""
    for n in range(1, attempts + 1):
        if not await _modal_open(page):
            raise _ModalClosed(name)
        try:
            if await make():
                return True
        except Exception as e:
            log(f"[equipment] {name}: attempt {n}/{attempts} raised {e!r:.160}", "WARN")
        if not await _modal_open(page):
            raise _ModalClosed(name)
        await page.evaluate(
            "(() => { const c = document.querySelector('mat-dialog-content'); if (c) c.scrollTop = 0; })()"
        )
        await asyncio.sleep(1)
    log(f"[equipment] {name}: not filled", "WARN")
    return False


async def _fill_partial_asset(page, record: dict) -> bool:
    d = record.get("data", {})
    ev = record.get("evalData", {})
    await asyncio.sleep(1.5)                      # let the dialog finish its open animation
    steps = [
        ("الرقم", lambda: set_number(page, "الرقم", 1)),
        ("الأصل محل التقييم", lambda: fill_field(page, "الأصل محل التقييم", d.get("assetName", "أصل"))),
        ("نوع الأصل", lambda: select_first_matching(page, "نوع الأصل")),
        ("الشركة المصنعة", lambda: fill_field(page, "الشركة المصنعة", d.get("manufacturer", "-"))),
        ("الطراز", lambda: fill_field(page, "الطراز", d.get("model", "-"))),
        ("سنة الصنع", lambda: fill_field(page, "سنة الصنع", d.get("yearOfManufacture", "2020"))),
        ("موقع الأصل", lambda: fill_field(page, "موقع الأصل", d.get("location", "-"))),
        ("الحالة المادية", lambda: _condition(page, d.get("condition", "جيدة"))),
        ("أسلوب التقييم الأساسي", lambda: select_first_matching(page, "أسلوب التقييم الأساسي")),
        ("طريقة التقييم الأساسية", lambda: _method(page)),
        ("قيمة الأسلوب الأساسي", lambda: set_number(page, "قيمة الأسلوب الأساسي", ev.get("finalAssetValue", 100000))),
        ("الوزن الأساسي", lambda: set_number(page, "الوزن الأساسي", 100)),
    ]
    ok = True
    for name, make in steps:
        ok &= await _try(page, name, make)
    return bool(ok)


async def _condition(page, value: str) -> bool:
    return await select_by_label(page, "الحالة المادية", value) \
        or await select_first_matching(page, "الحالة المادية")


async def _method(page) -> bool:
    await asyncio.sleep(0.5)
    await select_when_options(page, "طريقة التقييم الأساسية")
    return await select_first_matching(page, "طريقة التقييم الأساسية")


async def _open_and_fill_partial(page, record: dict, total: float = 120, first_wait: float = 2) -> bool:
    """Open the partial-asset modal and fill it. The site often closes the modal by itself, so
    keep reopening it and refilling for up to `total` seconds."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + total
    log(f"[equipment] Waiting {first_wait:.0f}s before opening the partial-asset modal", "INFO")
    await asyncio.sleep(first_wait)
    attempt = 0
    while loop.time() < deadline:
        attempt += 1
        if not await _modal_open(page):
            log(f"[equipment] Opening partial-asset modal (attempt {attempt})", "STEP")
            if not await _icon_button(page, "إضافة أصل جزئي يدوياً", click=True, timeout=20):
                continue
        if not await wait_form_ready(page, ready_label="الأصل محل التقييم", timeout=10):
            log("[equipment] Modal did not show its fields (closed itself?); retrying", "WARN")
            await asyncio.sleep(2)
            continue
        try:
            await _fill_partial_asset(page, record)
            if not await _modal_open(page):
                raise _ModalClosed("after fill")
            return True
        except _ModalClosed as e:
            log(f"[equipment] Modal closed by itself while filling ({e}); reopening", "WARN")
            await asyncio.sleep(2)
    return False


async def _add_asset(page, record: dict, record_id, settle: bool = True) -> dict | None:
    """Step 2 common part: click "إضافة أصل", fill the description, save. None on success."""
    d = record.get("data", {})
    desc = f"{d.get('assetName', 'أصل')} - {d.get('manufacturer', '')} {d.get('model', '')}".strip()

    await asyncio.sleep(1)
    if not await _icon_button(page, "إضافة أصل", click=True, timeout=15):
        return await re_flow._fail(page, "add_asset", "Could not click 'إضافة أصل'", record_id)

    if not await wait_form_ready(page, ready_label="الوصف الكلي", timeout=20):
        return await re_flow._fail(page, "add_asset", "Asset description form did not open", record_id)
    if not await _fill_textarea(page, "الوصف الكلي", desc):
        return await re_flow._fail(page, "add_asset", "Could not fill 'الوصف الكلي'", record_id)

    if not await click_button_scoped(page, ["حفظ وإضافة الأصل"], timeout=20):
        return await re_flow._fail(page, "save_asset", "'حفظ وإضافة الأصل' not clickable", record_id)
    if settle:
        await asyncio.sleep(5)
        await _wait_idle(page, quiet=5)
        await wait_form_ready(page, timeout=60)
    return None


async def _step2_manual(page, record: dict, record_id) -> dict | None:
    """Step 2, manual route: asset + one partial asset. None on success."""
    failure = await _add_asset(page, record, record_id)
    if failure:
        return failure

    # The partial button only enables once the asset is saved.
    if not await _icon_button(page, "إضافة أصل جزئي يدوياً", click=False, timeout=60):
        return await re_flow._fail(page, "partial_asset", "'إضافة أصل جزئي يدوياً' never became clickable", record_id)

    if not await _open_and_fill_partial(page, record):
        return await re_flow._fail(page, "partial_asset", "Partial asset modal kept closing / could not be filled within 2 minutes", record_id)

    # Let the modal's calculations / loading finish; "حفظ" only enables once the form is valid.
    await asyncio.sleep(2)
    await wait_form_ready(page, timeout=30)
    if not await click_testid_button(page, "continue", timeout=60):
        return await re_flow._fail(page, "partial_asset", "Modal 'حفظ' stayed disabled (form invalid)", record_id)

    for _ in range(120):
        if not await _modal_open(page):
            break
        await asyncio.sleep(0.5)
    else:
        return await re_flow._fail(page, "partial_asset", "Partial asset modal did not close after saving", record_id)

    log("[equipment] Partial asset saved", "OK")
    return None


def _find_assets_xlsx() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    for _ in range(7):
        here = os.path.dirname(here)
        for c in (os.path.join(here, "public", "taqeem_assets.xlsx"), os.path.join(here, "taqeem_assets.xlsx")):
            if os.path.isfile(c):
                return c
    return os.path.join(here, "public", "taqeem_assets.xlsx")


ASSETS_XLSX = _find_assets_xlsx()
_UPLOAD_BUTTONS = ("رفع ملف الإكسل", "Upload Excel File")


_JS_ATTACH = """
(async (b64, name) => {
    const inp = document.querySelector("input[type='file'][accept*='xls']");
    if (!inp) return 'noinput';
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    inp.files = dt.files;
    inp.dispatchEvent(new Event('input', {bubbles: true}));
    inp.dispatchEvent(new Event('change', {bubbles: true}));
    return inp.files.length ? inp.files[0].name : 'empty';
})
"""


async def _step2_excel(page, record: dict, record_id) -> dict | None:
    """Step 2, Excel route (several assets): add the asset description first (the Excel button
    stays disabled until the asset is saved), then attach taqeem_assets.xlsx to the card's hidden
    file input. That input is what the "Upload Excel File" button opens a dialog for, so we set the
    file directly instead and never click that button. None on success."""
    if not os.path.isfile(ASSETS_XLSX):
        return await re_flow._fail(page, "excel_missing", f"Excel file not found: {ASSETS_XLSX}", record_id)

    failure = await _add_asset(page, record, record_id, settle=False)
    if failure:
        return failure

    # Wait for the card's upload button to enable (= asset saved). One poll over both labels,
    # so a label mismatch doesn't burn a full timeout.
    loop = asyncio.get_event_loop()
    end = loop.time() + 60
    enabled = False
    while loop.time() < end and not enabled:
        for label in _UPLOAD_BUTTONS:
            if await _icon_button(page, label, click=False, timeout=0.1):
                enabled = True
                break
        else:
            await asyncio.sleep(0.4)
    if not enabled:
        log("[equipment] Excel upload button never looked enabled; trying the file input anyway", "WARN")

    el = None
    for _ in range(40):
        el = await page.query_selector("input[type='file'][accept*='xls']")
        if el:
            break
        await asyncio.sleep(0.5)
    if not el:
        return await re_flow._fail(page, "excel_input", "Excel file input not found on Step 2", record_id)

    # The site clears the input right after it picks the file up, so reading input.files back
    # looks empty even on success. Trust send_file not raising; only fall back if it did raise
    # (a second attach would upload the file twice).
    name = ""
    try:
        await el.send_file(os.path.abspath(ASSETS_XLSX))     # CDP; fires input/change itself
        name = os.path.basename(ASSETS_XLSX)
    except Exception as e:
        log(f"[equipment] send_file raised {e!r:.160}; falling back to a page script", "WARN")
        import base64
        with open(ASSETS_XLSX, "rb") as f:
            b64 = base64.b64encode(f.read()).decode()
        res = await page.evaluate(
            f"({_JS_ATTACH})({json.dumps(b64)}, {json.dumps(os.path.basename(ASSETS_XLSX))})",
            await_promise=True,
        )
        log(f"[equipment] Excel attach via page script: {res!r}", "INFO")
        name = res if res not in ("noinput", "empty") else ""
    if not name:
        return await re_flow._fail(page, "excel_input", "Excel file was not attached", record_id)
    log(f"[equipment] Excel attached: {name}", "OK")

    await asyncio.sleep(3)
    await _wait_idle(page, quiet=3, timeout=120)
    return None


async def run_equipment_step1_flow(browser, record_id=None, facility_id=None,
                                    assets_mode: str = "manual") -> dict:
    facility = str(facility_id or "").strip()
    if not facility:
        return re_flow._early_fail("facility", "No company (facility) selected.", record_id)
    if not record_id:
        return re_flow._early_fail("record", "No equipment record selected.", record_id)

    try:
        record = await fetch_equipment_record(record_id)
    except Exception as e:
        return re_flow._early_fail("fetch_record", f"Could not load record {record_id}: {e}", record_id)

    step1 = step1_data()
    step1.update(real_step1(record))
    job = re_flow.Job(
        record_id=record_id, facility=facility, pdf="", record=record,
        step1=step1, step2=dict(STEP2_DATA), step2_late=dict(STEP2_LATE),
        lat=STEP2_LAT, lng=STEP2_LNG, amount=AMOUNT,
    )

    page = None
    try:
        log("[equipment] Opening my-reports", "STEP")
        page = await browser.get(REPORTS_URL, new_tab=True)
        await asyncio.sleep(3)

        url = await wait_for_app_page(page)
        if host_of(url) != APP_HOST:
            return re_flow._early_fail(
                "auth", f"Not signed in on the evaluators site (landed on {url}).", record_id,
            )

        # _fail() in the shared flow reads this module-level capture; none here.
        re_flow._current_capture = None

        failure = await re_flow._open_report_dialog(page, job)
        if failure:
            return failure

        failure = await re_flow._fill_step1(page, job)
        if failure:
            return failure

        # Step 2 is reached when the "إضافة أصل" button shows up.
        if not await _icon_button(page, "إضافة أصل", click=False, timeout=45):
            return await re_flow._fail(page, "step1_next", "Still on Step 1 after saving", record_id)
        log("[equipment] Step 1 saved, on Step 2", "OK")

        failure = await (_step2_excel(page, record, record_id) if assets_mode == "excel"
                         else _step2_manual(page, record, record_id))
        if failure:
            return failure

        # Step 2 -> Step 3: wait for the saved asset to finish loading, then continue.
        await asyncio.sleep(2)
        await _wait_idle(page, quiet=3)
        if not await click_button_scoped(page, ["حفظ ومتابعة"], timeout=60):
            return await re_flow._fail(page, "step2_next", "'حفظ ومتابعة' not clickable", record_id)
        # Step 2 is left once the "إضافة أصل" button is gone.
        for _ in range(60):
            if not await _icon_button(page, "إضافة أصل", click=False, need_enabled=False, timeout=0.1):
                break
            await asyncio.sleep(0.5)
        else:
            return await re_flow._fail(page, "step2_next", "Still on Step 2 after 'حفظ ومتابعة'", record_id)
        await wait_form_ready(page, timeout=60)
        log("[equipment] Step 2 saved", "OK")

        # Step 3: click 'حفظ ومتابعة' again.
        if not await click_button_scoped(page, ["حفظ ومتابعة"], timeout=60):
            return await re_flow._fail(page, "step3_next", "Step 3 'حفظ ومتابعة' not clickable", record_id)
        await wait_form_ready(page, timeout=60)
        log("[equipment] Step 3 saved", "OK")

        # Step 4: upload a dummy PDF (dropzone's hidden file input), then save and stop.
        if not await upload_file(page, DUMMY_PDF, timeout=30):
            return await re_flow._fail(page, "step4_upload", f"PDF upload failed ({DUMMY_PDF})", record_id)
        log("[equipment] Dummy PDF attached", "OK")
        if not await click_button_scoped(page, ["حفظ ومتابعة"], timeout=60):
            return await re_flow._fail(page, "step4_save", "Step 4 'حفظ ومتابعة' not clickable", record_id)
        await asyncio.sleep(2)
        log("[equipment] Step 4 saved", "OK")

        return {
            "status": "SUCCESS",
            "message": "Steps 1-4 saved (dummy PDF).",
            "record_id": record_id,
            "report_number": job.step1["رقم التقرير"],
        }
    except Exception as e:
        return {
            "status": "FAILED",
            "error": str(e),
            "traceback": traceback.format_exc(),
            "record_id": record_id,
        }
