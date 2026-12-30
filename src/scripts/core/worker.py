import asyncio
import json
import platform
import sys
import traceback

from scripts.core.company_context import set_selected_company
from scripts.loginFlow.companyNavigate import navigate_to_company
from scripts.loginFlow.getCompanies import get_companies
from scripts.loginFlow.getProfile import get_profile
from scripts.loginFlow.login import startLogin, submitOtp
from scripts.loginFlow.newLogin import public_login_flow
from scripts.loginFlow.register import register_user

from .browser import check_browser_status, closeBrowser, get_browser

if platform.system().lower() == "windows":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")

# Serialize heavy browser automation so concurrent IPC (e.g. get-companies during
# public-login) cannot corrupt the shared nodriver session.
_command_serial_lock = asyncio.Lock()


async def _run_command_safe(cmd):
    """Always emit a JSON line with commandId so Electron never hangs on stdin."""
    command_id = cmd.get("commandId")
    action = cmd.get("action")
    try:
        await handle_command(cmd)
    except Exception as e:
        tb = traceback.format_exc()
        print(
            json.dumps(
                {
                    "status": "FAILED",
                    "error": str(e),
                    "traceback": tb,
                    "commandId": command_id,
                }
            ),
            flush=True,
        )
    finally:
        print(
            f"[PY] Finished action: {action} id={command_id}",
            file=sys.stderr,
            flush=True,
        )


async def _process_one_command(cmd):
    async with _command_serial_lock:
        await _run_command_safe(cmd)


# ── Command handlers ─────────────────────────────────────────────────────────
# Each handler prints exactly one JSON line carrying the request's commandId.


async def _cmd_login(cmd):
    browser = await get_browser(force_new=True)
    page = await browser.get(
        "https://sso.taqeem.gov.sa/realms/REL_TAQEEM/protocol/openid-connect/auth"
        "?client_id=cli-qima-valuers&redirect_uri=https%3A%2F%2Fqima.taqeem.gov.sa%2Fkeycloak%2Flogin%2Fcallback"
        "&scope=openid&response_type=code"
    )
    result = await startLogin(
        page,
        cmd.get("email", ""),
        cmd.get("password", ""),
        cmd.get("method", ""),
        cmd.get("autoOtp", False),
    )

    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_public_login(cmd):
    base_url = (
        "https://sso.taqeem.gov.sa/realms/REL_TAQEEM/protocol/openid-connect/auth"
    )

    params = (
        "?client_id=cli-qima-valuers"
        "&redirect_uri=https%3A%2F%2Fqima.taqeem.gov.sa%2Fkeycloak%2Flogin%2Fcallback"
        "&scope=openid"
        "&response_type=code"
    )

    login_url = base_url + params
    is_auth = cmd.get("isAuth", False)

    result = await public_login_flow(login_url, is_auth)
    result["commandId"] = cmd.get("commandId")

    print(json.dumps(result), flush=True)


async def _cmd_otp(cmd):
    browser = await get_browser()
    if not browser or not browser.main_tab:
        result = {
            "status": "FAILED",
            "error": "No active browser session. Please login first.",
            "commandId": cmd.get("commandId"),
        }
        print(json.dumps(result), flush=True)
        return
    page = browser.main_tab
    result = await submitOtp(page, cmd.get("otp", ""), cmd.get("recordId"))
    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_check_status(cmd):
    # Must always finish: a stuck nodriver evaluate used to block the whole command queue
    # (no JSON reply → Electron spinners never end, get-companies / elrajhi never run).
    try:
        result = await asyncio.wait_for(check_browser_status(), timeout=28.0)
    except asyncio.TimeoutError:
        result = {
            "status": "FAILED",
            "error": "Browser check timed out — the automation browser may be busy. If a long task is running, wait for it to finish then retry.",
            "browserOpen": True,
        }
    result["commandId"] = cmd.get("commandId")

    print(json.dumps(result), flush=True)


async def _cmd_open_login_page(cmd):
    login_url = cmd.get("loginUrl") or (
        "https://sso.taqeem.gov.sa/realms/REL_TAQEEM/protocol/openid-connect/auth"
        "?client_id=cli-qima-valuers&redirect_uri=https%3A%2F%2Fqima.taqeem.gov.sa%2Fkeycloak%2Flogin%2Fcallback"
        "&scope=openid&response_type=code"
    )
    only_if_closed = bool(cmd.get("onlyIfClosed", True))
    navigate_if_open = bool(cmd.get("navigateIfOpen", False))
    force_new = bool(cmd.get("forceNew", False))
    opened_new = False
    navigated = False

    try:
        browser_status = await check_browser_status()
        browser_open = bool(browser_status.get("browserOpen"))

        if only_if_closed and browser_open and not force_new:
            result = {
                "status": "SUCCESS",
                "message": "Browser already running; skipped opening login page",
                "browserOpen": True,
                "alreadyOpen": True,
                "openedNewBrowser": False,
                "navigated": False,
            }
        else:
            opened_new = force_new or not browser_open
            b = await get_browser(force_new=force_new, headless_override=False)
            page = b.main_tab
            if page is None:
                page = await b.get("about:blank")

            if opened_new or navigate_if_open or force_new:
                await page.get(login_url)
                navigated = True

            result = {
                "status": "SUCCESS",
                "message": "Opened Taqeem login page in automation browser",
                "browserOpen": True,
                "alreadyOpen": not opened_new,
                "openedNewBrowser": opened_new,
                "navigated": navigated,
                "url": login_url,
            }
    except Exception as e:
        result = {
            "status": "FAILED",
            "error": str(e),
            "browserOpen": False,
            "openedNewBrowser": opened_new,
            "navigated": navigated,
        }

    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_get_companies(cmd):
    try:
        browser = await get_browser()
        result = await asyncio.wait_for(get_companies(browser), timeout=180.0)
    except asyncio.TimeoutError:
        result = {"status": "FAILED", "error": "get-companies timed out.", "data": []}
    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_detect_company_type(cmd):
    """Full Fetch / company management: detect one company's type (creates a
    Taqeem draft, see scripts/loginFlow/detectCompanyType.py)."""
    from scripts.loginFlow.detectCompanyType import detect_company_type

    facility_id = cmd.get("facilityId") or cmd.get("officeId")
    try:
        browser = await get_browser()
        result = await asyncio.wait_for(detect_company_type(browser, facility_id), timeout=300.0)
    except asyncio.TimeoutError:
        result = {"status": "FAILED", "facilityId": facility_id, "error": "detect-company-type timed out."}
    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_get_profile(cmd):
    try:
        result = await asyncio.wait_for(get_profile(), timeout=60.0)
    except asyncio.TimeoutError:
        result = {
            "status": "FAILED",
            "error": "get-profile timed out",
            "data": None,
        }
    result["commandId"] = cmd.get("commandId")

    print(json.dumps(result), flush=True)


async def _cmd_navigate_to_company(cmd):
    company = cmd.get("company") or cmd.get("url")

    # If caller only wants to persist selection, avoid launching browser
    if isinstance(company, dict) and company.get("skipNavigation"):
        selected = set_selected_company(
            company.get("url"),
            name=company.get("name"),
            office_id=company.get("officeId") or company.get("office_id"),
            sector_id=company.get("sectorId") or company.get("sector_id"),
        )
        result = {
            "status": "SUCCESS",
            "message": "Company context stored without navigation",
            "url": selected.get("url"),
            "selectedCompany": selected,
        }
    else:
        browser = await get_browser()
        result = await navigate_to_company(browser, company)

    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_submit_real_estate_report(cmd):
    from scripts.realEstate.flow import run_taqeem_new_flow

    browser = await get_browser()
    record_id = cmd.get("recordId")
    pdf_path = cmd.get("pdfPath")

    result = await run_taqeem_new_flow(
        browser,
        record_id=record_id,
        pdf_path=pdf_path,
        approaches=cmd.get("approachSelections"),
        facility_id=cmd.get("facilityId"),
    )
    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_list_equipment_reports(cmd):
    from scripts.equipment.record_map import list_equipment_records

    result = {
        "status": "SUCCESS",
        "records": list_equipment_records(),
        "commandId": cmd.get("commandId"),
    }
    print(json.dumps(result), flush=True)


async def _cmd_submit_equipment_step1(cmd):
    from scripts.equipment.flow import run_equipment_step1_flow

    browser = await get_browser()
    result = await run_equipment_step1_flow(
        browser,
        record_id=cmd.get("recordId"),
        facility_id=cmd.get("facilityId"),
        assets_mode=cmd.get("assetsMode") or "manual",
    )
    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


async def _cmd_close(cmd):
    await closeBrowser()
    result = {
        "status": "SUCCESS",
        "message": "Browser closed successfully",
        "commandId": cmd.get("commandId"),
    }
    print(json.dumps(result), flush=True)
    return "close"  # Signal to exit


async def _cmd_ping(cmd):
    result = {
        "status": "SUCCESS",
        "message": "pong",
        "commandId": cmd.get("commandId"),
    }
    print(json.dumps(result), flush=True)


async def _cmd_register(cmd):
    user_data = {
        "userType": cmd.get("userType"),
        "phone": cmd.get("phone"),
        "password": cmd.get("password"),
    }

    result = await register_user(user_data)
    result["commandId"] = cmd.get("commandId")
    print(json.dumps(result), flush=True)


# action name -> handler
COMMAND_HANDLERS = {
    "login": _cmd_login,
    "public-login": _cmd_public_login,
    "otp": _cmd_otp,
    "check-status": _cmd_check_status,
    "open-login-page": _cmd_open_login_page,
    "get-companies": _cmd_get_companies,
    "detect-company-type": _cmd_detect_company_type,
    "get-profile": _cmd_get_profile,
    "navigate-to-company": _cmd_navigate_to_company,
    "submit-real-estate-report": _cmd_submit_real_estate_report,
    "list-equipment-reports": _cmd_list_equipment_reports,
    "submit-equipment-step1": _cmd_submit_equipment_step1,
    "close": _cmd_close,
    "ping": _cmd_ping,
    "register": _cmd_register,
}


async def handle_command(cmd):
    """Handle a single command"""
    action = cmd.get("action")
    cid = cmd.get("commandId")

    print(f"[PY] Received action: {action} id={cid}", file=sys.stderr, flush=True)

    handler = COMMAND_HANDLERS.get(action)
    if handler is None:
        print(
            json.dumps(
                {
                    "status": "FAILED",
                    "error": f"Unknown action: {action}",
                    "supported_actions": sorted(COMMAND_HANDLERS),
                    "commandId": cid,
                }
            ),
            flush=True,
        )
        return None
    return await handler(cmd)


async def read_stdin_lines():
    """Generator that yields lines from stdin"""
    loop = asyncio.get_running_loop()
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            break
        yield line.strip()


async def _stdin_to_queue(queue: asyncio.Queue):
    """Read JSON commands from stdin without blocking the automation queue."""
    async for line in read_stdin_lines():
        if not line:
            continue
        try:
            cmd = json.loads(line)
            await queue.put(cmd)
        except json.JSONDecodeError as e:
            print(
                json.dumps(
                    {
                        "status": "FAILED",
                        "error": f"Invalid JSON: {str(e)}",
                        "received": line[:500],
                    }
                ),
                flush=True,
            )
        except Exception as e:
            tb = traceback.format_exc()
            print(
                json.dumps(
                    {
                        "status": "FAILED",
                        "error": f"stdin reader error: {str(e)}",
                        "traceback": tb,
                    }
                ),
                flush=True,
            )
    await queue.put(None)


async def command_handler():
    """
    Process one browser-heavy command at a time.
    stdin is read on a separate async path so commands still enqueue while
    a long job (public-login, get-companies, a report upload) is running.
    """
    queue: asyncio.Queue = asyncio.Queue()
    reader_task = asyncio.create_task(_stdin_to_queue(queue))
    try:
        while True:
            cmd = await queue.get()
            if cmd is None:
                break
            await _process_one_command(cmd)
    finally:
        reader_task.cancel()
        try:
            await reader_task
        except asyncio.CancelledError:
            pass


async def main():
    try:
        await command_handler()
    except Exception as e:
        print(json.dumps({"status": "FATAL", "error": str(e)}), flush=True)
    finally:
        await closeBrowser()


if __name__ == "__main__":
    asyncio.run(main())
