"""Map coordinate entry."""

import asyncio
from scripts.taqeem.ui.stderr import print


async def fill_map_coords(page, lat: str = "24.7136", lng: str = "46.6753",
                          timeout: float = 10) -> bool:
    """Switch the map to coordinates mode, type lat/lng, click 'تحديد الموقع'."""
    loop = asyncio.get_event_loop()

    # 1. Click the "البحث بالإحداثيات" toggle (inside app-shared-map only)
    switched = await page.evaluate("""
        (() => {
            const b = [...document.querySelectorAll('app-shared-map .map-mode-btn')]
                .find(b => (b.innerText || '').includes('البحث بالإحداثيات'));
            if (!b) return false;
            b.scrollIntoView({block: 'center'});
            b.click();
            return true;
        })()
    """)
    if not switched:
        print("[!] coordinates mode button not found")
        return False

    # 2. Wait for the two coord inputs to appear
    inputs = []
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        inputs = await page.query_selector_all("app-shared-map input.coord-input")
        if len(inputs) >= 2:
            break
        await asyncio.sleep(0.2)
    else:
        print("[!] coordinate inputs never appeared")
        return False

    # 3. Type latitude then longitude (real key events so Angular sees them)
    for el, val in zip(inputs[:2], (lat, lng)):
        await el.scroll_into_view()
        await el.click()
        await el.send_keys(val)
        await asyncio.sleep(0.2)
    await inputs[1].apply("(e) => e.blur()")

    # 4. Wait for 'تحديد الموقع' to become enabled, then click it
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        clicked = await page.evaluate("""
            (() => {
                const b = document.querySelector('app-shared-map button.coord-locate-btn');
                if (!b || b.disabled) return false;
                b.scrollIntoView({block: 'center'});
                b.click();
                return true;
            })()
        """)
        if clicked:
            await asyncio.sleep(2)  # let the map place the marker
            vals = [await i.apply("(e) => e.value") for i in inputs[:2]]
            print(f"[+] map location set: lat/lng = {vals}")
            return True
        await asyncio.sleep(0.2)

    print("[!] 'تحديد الموقع' stayed disabled (coords rejected?)")
    return False
