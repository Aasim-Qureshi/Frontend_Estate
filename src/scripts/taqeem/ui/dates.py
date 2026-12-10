"""Date constants and the calendar date pickers."""

import asyncio
from scripts.taqeem.ui.stderr import print
from scripts.taqeem.ui.primitives import jeval


DATE_FMT = "%d/%m/%Y"      # change this if the field shows another order, e.g. "%m/%d/%Y" or "%Y-%m-%d"


_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


TODAY = "__TODAY__"   # sentinel: pick today's date from the calendar popup


class DateStr(str):
    """A concrete, already-formatted date (in DATE_FMT). Typed with real key events
    via fill_field, never bulk-injected with the native value setter."""


async def pick_date(page, cid: str, value: str, timeout: float = 8) -> bool:
    """Pick a specific date (formatted DATE_FMT) via the calendar popup.
    Locale-independent: year by text (digits normalised), month/day by cell position."""
    from datetime import datetime
    d = datetime.strptime(str(value), DATE_FMT)

    opened = await page.evaluate(f"""
        (() => {{
            const el = document.getElementById({cid!r});
            const b = el && el.closest('mat-form-field')
                         ?.querySelector('mat-datepicker-toggle button');
            if (!b) return false;
            b.scrollIntoView({{block: 'center'}});
            b.click();
            return true;
        }})()
    """)
    if not opened:
        print(f"[!] No datepicker toggle for #{cid}")
        return False

    loop = asyncio.get_event_loop()

    async def js(expr):
        return await page.evaluate(expr)

    async def wait_for(expr, t=timeout):
        end = loop.time() + t
        while loop.time() < end:
            if await js(expr):
                return True
            await asyncio.sleep(0.1)
        return False

    # 1. open the multi-year view
    if not await wait_for("!!document.querySelector('.mat-calendar-period-button')"):
        print("[!] calendar never opened")
        return False
    await js("document.querySelector('.mat-calendar-period-button').click()")
    await asyncio.sleep(0.3)

    # 2. find the year (page backwards/forwards through the 24-year grid)
    for _ in range(12):
        years = await jeval(page, """(() => [...document.querySelectorAll(
            '.mat-calendar-body-cell')].map(c => (c.innerText || '').trim()))()""")
        nums = [int(t.translate(_AR_DIGITS)) for t in years if t.translate(_AR_DIGITS).isdigit()]
        if not nums:
            await asyncio.sleep(0.2)
            continue
        if d.year in nums:
            idx = nums.index(d.year)
            await js(f"document.querySelectorAll('.mat-calendar-body-cell')[{idx}].click()")
            break
        btn = "previous" if d.year < min(nums) else "next"
        await js(f"document.querySelector('.mat-calendar-{btn}-button').click()")
        await asyncio.sleep(0.3)
    else:
        print(f"[!] year {d.year} not reachable in calendar")
        return False
    await asyncio.sleep(0.3)

    # 3. month (12 cells, in order)
    await js(f"document.querySelectorAll('.mat-calendar-body-cell')[{d.month - 1}].click()")
    await asyncio.sleep(0.3)

    # 4. day (cells in order; day N = Nth cell)
    ok = await js(f"""(() => {{
        const c = document.querySelectorAll('.mat-calendar-body-cell')[{d.day - 1}];
        if (!c || c.classList.contains('mat-calendar-body-disabled')) return false;
        c.click(); return true;
    }})()""")
    if not ok:
        print(f"[!] day {d.day} missing/disabled (date outside allowed range?)")
        return False

    await asyncio.sleep(0.4)
    el = await page.query_selector(f"#{cid}")
    got = await el.apply("(e) => e.value")
    print(f"[{'+' if got else '!'}] date #{cid}: wanted {value!r}, got {got!r}")
    return bool(got)


async def pick_today(page, cid: str, timeout: float = 8) -> bool:
    """Open the datepicker next to control #cid and click today's cell."""
    opened = await page.evaluate(f"""
        (() => {{
            const el = document.getElementById({cid!r});
            const b = el && el.closest('mat-form-field')
                         ?.querySelector('mat-datepicker-toggle button');
            if (!b) return false;
            b.scrollIntoView({{block: 'center'}});
            b.click();
            return true;
        }})()
    """)
    if not opened:
        print(f"[!] No datepicker toggle for #{cid}")
        return False

    loop = asyncio.get_event_loop()
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        clicked = await page.evaluate("""
            (() => {
                const t = document.querySelector('.mat-calendar-body-today');
                if (!t) return false;
                (t.closest('.mat-calendar-body-cell') || t).click();
                return true;
            })()
        """)
        if clicked:
            break
        await asyncio.sleep(0.1)
    else:
        print("[!] Today cell not found in calendar")
        return False

    await asyncio.sleep(0.4)
    el = await page.query_selector(f"#{cid}")
    got = await el.apply("(e) => e.value")
    print(f"[{'+' if got else '!'}] date #{cid}: {got!r}")
    return bool(got)
