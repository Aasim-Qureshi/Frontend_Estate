"""Real-estate upload: creates one report on the Taqeem evaluators site.

Runs inside the Python worker (scripts/core/worker.py, action
"submit-real-estate-report"):
  * no login here, the worker's already-open, signed-in browser is used
  * never blocks forever: every failure returns a result dict
  * stdout is the JSON channel to Electron, so prints go to stderr

Data comes from the backend record (record_map.py); anything it lacks falls
back to the dummy values in defaults.py.

Steps, in order (each returns None on success or a FAILED dict):
  _open_report_dialog -> _fill_step1 -> _fill_asset -> _fill_methods -> _upload_pdf -> _finish
"""
import asyncio
import json
import os
import tempfile
import traceback
from dataclasses import dataclass, field

from scripts.core.httpClient import http_patch
from scripts.core.utils import log
from scripts.realEstate.defaults import (
    AMOUNT,
    DUMMY_PDF,
    STEP1_PARTICIPANTS,
    STEP2_DATA,
    STEP2_LAT,
    STEP2_LATE,
    STEP2_LNG,
    step1_data,
)
from scripts.realEstate.files import short_pdf_copy, upload_file
from scripts.realEstate.forms import fill_asset_form, fill_form, fill_method_form
from scripts.realEstate.record_map import (
    fetch_record,
    real_amount,
    real_approaches,
    real_coords,
    real_region_city,
    real_step1,
    real_step2,
)
from scripts.realEstate.report_id import ReportIdCapture
from scripts.realEstate.valuer_form import fill_real_estate_valuers
from scripts.realEstate.valuers import extract_valuers
from scripts.taqeem.site import (
    APP_HOST,
    REPORTS_URL,
    click_text,
    host_of,
    page_url,
    wait_for_app_page,
)
from scripts.taqeem.ui.buttons import (
    click_button_by_icon,
    click_button_scoped,
    click_testid_button,
    close_modal_by_empty_click,
)
from scripts.taqeem.ui.debug import inspect_form_step, report_invalid
from scripts.taqeem.ui.inputs import set_number
from scripts.taqeem.ui.primitives import wait_form_ready
from scripts.taqeem.ui.select import select_mat_option
from scripts.taqeem.ui.stderr import print



_current_capture = None   # one run at a time in the worker; _fail() reads this


@dataclass
class Job:
    """Everything one upload needs, resolved before the browser is opened."""
    record_id: str | None
    facility: str
    pdf: str
    record: dict
    step1: dict
    step2: dict
    step2_late: dict
    lat: str
    lng: str
    amount: int
    rows: list = field(default_factory=list)


async def _fail(page, step: str, error: str, record_id=None) -> dict:
    """Log, dump the page's form state for debugging (to the temp dir), return a FAILED dict."""
    log(f"[taqeemNew] {step}: {error}", "ERR")
    try:
        await report_invalid(page)
        await inspect_form_step(
            page, os.path.join(tempfile.gettempdir(), f"taqeem_debug_{step}")
        )
    except Exception as e:
        print(f"[!] could not dump debug info: {e}")
    return {
        "status": "FAILED",
        "step": step,
        "error": error,
        "url": await page_url(page),
        "record_id": record_id,
        "draft_report_id": _current_capture.report_id if _current_capture else None,
    }


def _early_fail(step: str, error: str, record_id) -> dict:
    return {"status": "FAILED", "step": step, "error": error, "record_id": record_id}


async def _wait_for_review_page(page, report_number: str, timeout: float = 30) -> bool:
    """True once the step-5 review page is showing THIS run's report number."""
    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    js = f"""
    (() => {{
        const t = document.body.innerText || '';
        return t.includes({json.dumps(report_number)})
            && t.includes('المشاركون في إعداد التقرير')
            && t.includes('قيمة الرأي النهائي في التقرير');
    }})()
    """
    while loop.time() < deadline:
        try:
            if await page.evaluate(js):
                return True
        except Exception:
            pass
        await asyncio.sleep(0.5)
    return False


# ── Before the browser opens ─────────────────────────────────────────────────

async def _build_job(record_id, pdf_path, approaches, facility_id) -> "Job | dict":
    """Resolve the PDF and the record. Aborts (returns a FAILED dict) rather than
    submitting dummy data to the real site when the record can't be loaded."""
    facility = str(facility_id or "").strip()
    if not facility:
        return _early_fail("facility", "No company (facility) selected.", record_id)

    if pdf_path:
        pdf = os.path.abspath(pdf_path)
        if not os.path.isfile(pdf):
            return _early_fail("pdf_missing", f"Downloaded PDF not found on disk: {pdf}", record_id)
        try:
            pdf = short_pdf_copy(pdf, record_id)
        except Exception as e:
            return _early_fail("pdf_copy", f"Could not prepare PDF for upload: {e}", record_id)
        log(f"[taqeemNew] Using real PDF, uploading as {os.path.basename(pdf)}", "STEP")
    else:
        pdf = DUMMY_PDF
        log("[taqeemNew] No pdf_path supplied, using dummy test.pdf", "WARN")

    step1 = step1_data()
    step2 = dict(STEP2_DATA)
    step2_late = dict(STEP2_LATE)
    lat, lng, amount = STEP2_LAT, STEP2_LNG, AMOUNT
    record = {}
    if record_id:
        try:
            record = await fetch_record(record_id)
        except Exception as e:
            return _early_fail("fetch_record", f"Could not load record {record_id}: {e}", record_id)
        step1.update(real_step1(record))
        step2.update(real_step2(record))
        step2_late = real_region_city(record, STEP2_LATE["المنطقة"], STEP2_LATE["المدينة"])
        lat, lng = real_coords(record, lat, lng)
        amount = real_amount(record, amount)
    else:
        log("[taqeemNew] No record_id supplied, using all dummy data", "WARN")

    return Job(
        record_id=record_id, facility=facility, pdf=pdf, record=record,
        step1=step1, step2=step2, step2_late=step2_late, lat=lat, lng=lng,
        amount=amount, rows=real_approaches(approaches, amount, record),
    )


# ── Steps ────────────────────────────────────────────────────────────────────

async def _open_report_dialog(page, job: Job):
    """Press "create report" (page button, then dialog), pick the facility, continue."""
    rid = job.record_id
    if not await click_text(page, "إنشاء تقرير", timeout=30):
        return await _fail(page, "create_report_1", "Create-report button not found", rid)
    await asyncio.sleep(2)
    if not await click_text(page, "إنشاء تقرير", timeout=30):
        return await _fail(page, "create_report_2", "2nd create-report button not found", rid)
    await asyncio.sleep(2)

    if not await select_mat_option(page, "createReportFacility", job.facility):
        return await _fail(page, "facility", "Failed to select facility", rid)
    if not await click_testid_button(page, "continue"):
        return await _fail(page, "continue", "Continue button not clickable", rid)
    await asyncio.sleep(2)

    if not await close_modal_by_empty_click(page):
        log("[taqeemNew] Modal did not close", "WARN")


async def _fill_step1(page, job: Job):
    """Step 1: report details and participants."""
    rid = job.record_id
    if not await wait_form_ready(page, ready_label="نوع التقرير"):
        return await _fail(page, "step1_load", "Step 1 form never loaded", rid)

    valuers = extract_valuers(job.record) if job.record else []
    if valuers:
        # Real participants from the record: one form row each.
        ok = await fill_form(page, job.step1)
        ok_v = await fill_real_estate_valuers(page, valuers)
        log(f"[taqeemNew] Participants filled ok={ok_v} ({len(valuers)})",
            "OK" if ok_v else "WARN")
        ok = ok and ok_v
    else:
        log("[taqeemNew] No authors on the record, using the default participant", "WARN")
        ok = await fill_form(page, job.step1, STEP1_PARTICIPANTS)
    log(f"[taqeemNew] Step 1 filled ok={ok}", "OK" if ok else "WARN")
    await asyncio.sleep(0.5)
    if not await click_text(page, "حفظ ومتابعة", timeout=15):
        return await _fail(page, "step1_save", "Step 1 save button not clickable", rid)


async def _fill_asset(page, job: Job):
    """Step 2: add and save the asset, then continue."""
    rid = job.record_id
    if not await click_text(page, "إضافة أصل", timeout=30):
        return await _fail(page, "add_asset", "Add-asset button not found", rid)
    if not await wait_form_ready(page, ready_label="رقم القطعة"):
        return await _fail(page, "asset_load", "Asset form never loaded", rid)

    ok = await fill_asset_form(page, job.step2, job.step2_late, job.lat, job.lng)
    log(f"[taqeemNew] Asset form filled ok={ok}", "OK" if ok else "WARN")
    await asyncio.sleep(2)

    if not await click_button_scoped(page, ["حفظ وإضافة الأصل"], timeout=20):
        return await _fail(page, "asset_save", "'حفظ وإضافة الأصل' never became enabled", rid)
    if not await wait_form_ready(page, gone_label="رقم القطعة", timeout=40):
        return await _fail(page, "asset_gone", "Still on the asset form after saving", rid)
    await asyncio.sleep(2)

    if not await click_button_scoped(page, ["حفظ ومتابعة"], timeout=30):
        return await _fail(page, "asset_continue", "Continue after asset not clickable", rid)
    await asyncio.sleep(3)
    await wait_form_ready(page)


async def _fill_methods(page, job: Job):
    """Step 3: one valuation method row per approach, then the final value."""
    rid = job.record_id
    if not await wait_form_ready(page, ready_selector="app-report-step-method"):
        return await _fail(page, "step3_load", "Step 3 never loaded", rid)

    for n, row in enumerate(job.rows, 1):
        if not await click_button_by_icon(page, "إضافة الأسلوب والطريقة", has_icon=True):
            return await _fail(page, f"method_open_{n}", "Method opener not clickable", rid)
        if not await wait_form_ready(
            page, ready_selector="mat-radio-group[data-testid='methodType']"
        ):
            return await _fail(page, f"method_form_{n}", "Method form did not open", rid)
        await asyncio.sleep(1)

        if not await fill_method_form(
            page, row["hint"], row["value"], row["method_type"], row["weight"]
        ):
            return await _fail(page, f"method_fill_{n}", f"Method fill failed ({row['hint']})", rid)
        await asyncio.sleep(1)

        if not await click_button_by_icon(
            page, "إضافة الأسلوب والطريقة", has_icon=False, timeout=20
        ):
            return await _fail(page, f"method_submit_{n}", "Method submit failed", rid)
        await asyncio.sleep(2)

    await set_number(page, "رقم الأصل 1", job.amount)   # final value stays finalAssetValue
    await asyncio.sleep(1)

    if not await click_button_scoped(page, ["حفظ ومتابعة"], timeout=30):
        return await _fail(page, "step3_save", "Step 3 save failed", rid)
    await asyncio.sleep(3)


async def _upload_pdf(page, job: Job):
    """Step 4: attach the PDF."""
    rid = job.record_id
    if not await wait_form_ready(page, ready_selector="app-report-step-origin"):
        return await _fail(page, "step4_load", "Step 4 never loaded", rid)

    if not await upload_file(page, job.pdf):
        return await _fail(page, "step4_upload", f"PDF upload failed ({job.pdf})", rid)
    if not await click_button_scoped(page, ["حفظ ومتابعة"], timeout=60):
        return await _fail(page, "step4_save", "Step 4 save failed", rid)
    await asyncio.sleep(3)


async def _finish(page, job: Job, capture: ReportIdCapture) -> dict:
    """Step 5: the review page means success. Save the Taqeem report id to the backend."""
    if not await _wait_for_review_page(page, job.step1["رقم التقرير"]):
        return await _fail(page, "step5_review",
                           "Review page never showed our report number", job.record_id)
    log("[taqeemNew] Review page reached, report created", "OK")
    await capture.settle()
    report_id = capture.report_id
    db_saved, db_error = False, None
    if report_id:
        db_key = job.record.get("_id") or job.record_id
        try:
            await http_patch(
                f"transactions/{db_key}/set-report-id",
                json={"report_id": report_id},
            )
            db_saved = True
            log(f"[taqeemNew] saved report_id {report_id} to record {db_key}", "OK")
        except Exception as e:
            db_error = str(e)
            log(f"[taqeemNew] report created but DB save failed: {e}", "ERR")
    else:
        log("[taqeemNew] no reportId captured, skipping DB save", "WARN")

    result = {
        "status": "SUCCESS",
        "message": "Report created; review page reached.",
        "record_id": job.record_id,
        "report_number": job.step1["رقم التقرير"],
        "taqeem_report_id": report_id,                      # the UUID to store
        "taqeem_system_report_number": capture.body_number, # RPT-2026-...
        "report_id_missing": report_id is None,
        "report_id_saved": db_saved,
        "report_id_save_error": db_error,
    }
    try:
        await page.close()
    except Exception as e:
        log(f"[taqeemNew] could not close tab: {e}", "WARN")
    return result


# ── Entry point ──────────────────────────────────────────────────────────────

async def run_taqeem_new_flow(browser, record_id=None, pdf_path=None, approaches=None, facility_id=None):
    global _current_capture

    job = await _build_job(record_id, pdf_path, approaches, facility_id)
    if isinstance(job, dict):
        return job

    try:
        log("[taqeemNew] Opening my-reports", "STEP")
        page = await browser.get(REPORTS_URL, new_tab=True)
        await asyncio.sleep(3)

        url = await wait_for_app_page(page)
        if host_of(url) != APP_HOST:
            return _early_fail(
                "auth",
                f"Not signed in on the evaluators site (landed on {url}). "
                "The SSO session from the old login wasn't picked up.",
                record_id,
            )

        capture = ReportIdCapture()
        await capture.attach(page)
        _current_capture = capture

        for step in (_open_report_dialog, _fill_step1, _fill_asset, _fill_methods, _upload_pdf):
            failure = await step(page, job)
            if failure:
                return failure
        return await _finish(page, job, capture)

    except Exception as e:
        return {
            "status": "FAILED",
            "error": str(e),
            "traceback": traceback.format_exc(),
            "record_id": record_id,
        }
