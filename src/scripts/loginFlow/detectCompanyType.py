"""Full Fetch: work out whether a Taqeem company (facility) files real-estate or
equipment reports.

PROTOTYPE. Taqeem only shows the asset page (step 2) after step 1 is saved, so
this creates a real DRAFT report on Taqeem for the company, filled with the
dummy defaults (random report number, see realEstate/defaults.py). Drafts are
NOT deleted; the draft's report number is returned so it can be found and
removed by hand.

How the type is read on step 2:
  * equipment-only controls ("إضافة أصل جزئي يدوياً" / Excel upload) visible
    -> equipment
  * otherwise click "إضافة أصل" and see which form opens:
      "رقم القطعة" (plot number)        -> real-estate
      "الوصف الكلي" (overall description) -> equipment
Opening the add-asset form does not save anything.

Runs inside the Python worker (action "detect-company-type"). stdout is the
JSON channel, so logs go to stderr.
"""
import asyncio
import json
import traceback

from scripts.core.utils import log
from scripts.realEstate import flow as re_flow
from scripts.realEstate.defaults import (
    AMOUNT, STEP2_DATA, STEP2_LAT, STEP2_LATE, STEP2_LNG, step1_data,
)
from scripts.realEstate.forms import fill_form
from scripts.realEstate.valuer_form import LABEL_ROLES, LABEL_VALUER, _set_percentage
from scripts.taqeem.site import APP_HOST, REPORTS_URL, click_text, host_of, wait_for_app_page
from scripts.taqeem.ui.inputs import fill_field
from scripts.taqeem.ui.multiselect import ALL
from scripts.taqeem.ui.primitives import wait_form_ready
from scripts.taqeem.ui.select import select_first_matching

REAL_ESTATE = "real-estate"
EQUIPMENT = "equipment"

_EQUIPMENT_MARKERS = ("إضافة أصل جزئي يدوياً", "رفع ملف الإكسل", "Upload Excel File")
_ADD_ASSET = "إضافة أصل"
_RE_FORM_LABEL = "رقم القطعة"
_EQ_FORM_LABEL = "الوصف الكلي"


def _result(status, facility, **extra):
    return {"status": status, "facilityId": facility, **extra}


async def _visible_button_with_text(page, texts) -> bool:
    js = f"""
    (() => {{
        const want = {json.dumps(list(texts), ensure_ascii=False)};
        return [...document.querySelectorAll('button')].some(b => {{
            if (b.getBoundingClientRect().width <= 0) return false;
            let t = b.innerText || '';
            b.querySelectorAll('mat-icon').forEach(i => {{ t = t.replace(i.innerText || '', ''); }});
            t = t.replace(/\\s+/g, ' ').trim();
            return want.some(w => t === w);
        }});
    }})()
    """
    try:
        return bool(await page.evaluate(js))
    except Exception:
        return False


async def _visible_label(page, text) -> bool:
    js = f"""
    (() => {{
        const want = {json.dumps(text, ensure_ascii=False)};
        const clean = l => (l.innerText || '').replace('*', '').replace(/\\s+/g, ' ').trim();
        return [...document.querySelectorAll('input-label, label, mat-label')]
            .some(l => l.getBoundingClientRect().width > 0 && clean(l) === want);
    }})()
    """
    try:
        return bool(await page.evaluate(js))
    except Exception:
        return False


async def _fill_step1_defaults(page) -> tuple[bool, str]:
    """Fill step 1 with dummy defaults and the company's first valuer, then save.
    Returns (saved, report_number)."""
    data = step1_data()
    if not await wait_form_ready(page, ready_label="نوع التقرير"):
        return False, data["رقم التقرير"]

    await fill_form(page, data)
    # The default valuer id in defaults.py belongs to one company; pick whichever
    # valuer this company offers instead.
    await select_first_matching(page, LABEL_VALUER)
    await _set_percentage(page, 0, 100)
    try:
        await fill_field(page, LABEL_ROLES, ALL)
    except Exception as e:
        log(f"[detectType] roles not filled: {e}", "WARN")
    await asyncio.sleep(0.5)

    if not await click_text(page, "حفظ ومتابعة", timeout=15):
        return False, data["رقم التقرير"]
    return True, data["رقم التقرير"]


async def _read_type_from_step2(page, timeout: float = 45) -> str | None:
    """Wait for step 2, then decide real-estate vs equipment."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    on_step2 = False
    while loop.time() < deadline:
        if await _visible_button_with_text(page, _EQUIPMENT_MARKERS):
            return EQUIPMENT
        if await _visible_button_with_text(page, (_ADD_ASSET,)):
            on_step2 = True
            break
        await asyncio.sleep(0.5)
    if not on_step2:
        return None

    # Equipment controls can render a moment after the add-asset button.
    await asyncio.sleep(2)
    if await _visible_button_with_text(page, _EQUIPMENT_MARKERS):
        return EQUIPMENT

    if not await click_text(page, _ADD_ASSET, timeout=10):
        return None
    deadline = loop.time() + 30
    while loop.time() < deadline:
        if await _visible_label(page, _RE_FORM_LABEL):
            return REAL_ESTATE
        if await _visible_label(page, _EQ_FORM_LABEL):
            return EQUIPMENT
        await asyncio.sleep(0.5)
    return None


async def detect_company_type(browser, facility_id) -> dict:
    facility = str(facility_id or "").strip()
    if not facility:
        return _result("FAILED", facility, error="No company (facility) given.")

    page = None
    draft_number = None
    try:
        log(f"[detectType] {facility}: opening my-reports", "STEP")
        page = await browser.get(REPORTS_URL, new_tab=True)
        await asyncio.sleep(3)
        url = await wait_for_app_page(page)
        if host_of(url) != APP_HOST:
            return _result("FAILED", facility,
                           error=f"Not signed in on the evaluators site (landed on {url}).")

        re_flow._current_capture = None   # _fail() in the shared flow reads this
        job = re_flow.Job(
            record_id=None, facility=facility, pdf="", record={},
            step1=step1_data(), step2=dict(STEP2_DATA), step2_late=dict(STEP2_LATE),
            lat=STEP2_LAT, lng=STEP2_LNG, amount=AMOUNT,
        )
        failure = await re_flow._open_report_dialog(page, job)
        if failure:
            return _result("FAILED", facility, step=failure.get("step"), error=failure.get("error"))

        saved, draft_number = await _fill_step1_defaults(page)
        if not saved:
            return _result("FAILED", facility, step="step1",
                           error="Could not fill/save step 1 with default values.",
                           draftReportNumber=draft_number)
        log(f"[detectType] {facility}: draft created (report number {draft_number})", "WARN")

        detected = await _read_type_from_step2(page)
        if not detected:
            return _result("FAILED", facility, step="step2",
                           error="Reached no recognisable asset form on step 2.",
                           draftReportNumber=draft_number)

        log(f"[detectType] {facility}: type = {detected}", "OK")
        return _result("SUCCESS", facility, type=detected, draftReportNumber=draft_number)
    except Exception as e:
        return _result("FAILED", facility, error=str(e), traceback=traceback.format_exc(),
                       draftReportNumber=draft_number)
    finally:
        if page:
            try:
                await page.close()
            except Exception:
                pass
