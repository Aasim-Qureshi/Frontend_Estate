"""Real-estate form orchestration: step 1, asset and valuation-method forms."""

import asyncio
from scripts.taqeem.ui.stderr import print
from scripts.taqeem.ui.primitives import read_value
from scripts.taqeem.ui.dates import DateStr, TODAY
from scripts.taqeem.ui.debug import report_invalid
from scripts.taqeem.ui.inputs import bulk_fill_inputs, classify_fields, fill_field, set_number
from scripts.taqeem.ui.map import fill_map_coords
from scripts.taqeem.ui.multiselect import ALL
from scripts.taqeem.ui.select import select_first_matching, select_radio, select_when_options


async def _fill_rows(page, rows: list) -> None:
    """Bulk-inject plain inputs first; dates, selects and multi-selects are done one by one."""
    # Do NOT convert TODAY here: fill_field handles it via the calendar popup.
    # Real dates (DateStr) also go through fill_field so they are typed with real key events.
    kinds = await classify_fields(page, [l for l, _ in rows])

    def is_plain(v, k):
        return k == "input" and v != TODAY and not isinstance(v, DateStr)

    plain = [(l, v) for (l, v), k in zip(rows, kinds) if is_plain(v, k)]
    others = [(l, v) for (l, v), k in zip(rows, kinds) if not is_plain(v, k)]

    if plain:
        await bulk_fill_inputs(page, plain)

    for label, value in others:                  # dates / selects / multi-selects: real interaction
        try:
            await fill_field(page, label, value)
        except Exception as e:
            print(f"[x] {label}: {type(e).__name__}: {e}")


async def fill_form(page, data: dict, participants: list | None = None,
                    retries: int = 2) -> bool:
    rows = list(data.items())
    for row in participants or []:
        rows += list(row.items())

    await _fill_rows(page, rows)

    # Verify simple fields; refill whatever a re-render cleared.
    for attempt in range(1, retries + 1):
        await asyncio.sleep(1.0)
        bad = [(l, v) for l, v in rows
               if v != ALL and not isinstance(v, (list, tuple))
               and not await read_value(page, l)]
        if not bad:
            print("[+] verify: all fields hold their values")
            return True
        print(f"[!] verify pass {attempt}: empty fields {[l for l, _ in bad]}, refilling")
        await _fill_rows(page, bad)

    return False


async def fill_asset_form(page, data: dict, late: dict | None = None,
                          lat: str = "24.7136", lng: str = "46.6753") -> bool:
    ok = await fill_form(page, data)
    ok &= await fill_map_coords(page, lat, lng)

    for label, value in (late or {}).items():    # region -> city, dict order matters
        ok &= await fill_field(page, label, value)
        await asyncio.sleep(0.5)

    # Region/city can trigger a re-render; make sure earlier fields survived.
    bad = [(l, v) for l, v in data.items() if not await read_value(page, l)]
    if bad:
        print(f"[!] cleared after region/city: {[l for l, _ in bad]}, refilling")
        await _fill_rows(page, bad)

    await report_invalid(page)
    return ok


async def fill_method_form(page, approach_hint="السوق", amount=1000000,
                           method_type="أساسي", weight=100) -> bool:
    if not await select_radio(page, "methodType", method_type):
        print(f"[i] radio {method_type!r} not confirmed by check (continuing)")
    await asyncio.sleep(1)

    await select_when_options(page, "رقم الأصل")
    await select_first_matching(page, "أسلوب التقييم", approach_hint)
    await asyncio.sleep(1)
    await select_first_matching(page, "طريقة التقييم")
    await set_number(page, "الوزن", weight)
    await set_number(page, "القيمة", amount)

    invalid = await report_invalid(page)
    return not invalid
