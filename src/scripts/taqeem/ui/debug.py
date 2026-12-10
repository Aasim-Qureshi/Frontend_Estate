"""Debug dumps and validation reporting."""

import json
from scripts.taqeem.ui.stderr import print


async def inspect_form_step(page, dump_prefix: str = "form_step") -> list:
    """Dump every visible control in the current form step to console + files."""
    raw = await page.evaluate("""
        (() => {
            const vis = e => e.getBoundingClientRect().width > 0;
            const root = document.body;
            const nodes = [...root.querySelectorAll(
                'input, textarea, mat-select, mat-radio-group, mat-checkbox, mat-slide-toggle, button'
            )].filter(e => vis(e) && !e.closest('mat-radio-button') && !e.closest('mat-checkbox'));

            const out = nodes.map((el, i) => {
                const field = el.closest('mat-form-field');
                const section = el.closest('mat-expansion-panel, fieldset, mat-card, section, .card');
                const tag = el.tagName.toLowerCase();
                const info = {
                    i, tag,
                    type: el.getAttribute('type') || '',
                    id: el.id || '',
                    testid: el.getAttribute('data-testid') || '',
                    formcontrol: el.getAttribute('formcontrolname') || el.getAttribute('ng-reflect-name') || '',
                    name: el.getAttribute('name') || '',
                    label: (el.closest('app-dynamic-field')?.querySelector('input-label, mat-label, label')?.innerText
                            || field?.querySelector('mat-label, label')?.innerText
                            || el.getAttribute('aria-label') || '').replace('*', '').trim(),
                    required: el.required === true || el.getAttribute('aria-required') === 'true',
                    disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
                    readonly: el.readOnly === true,
                    invalid: el.classList.contains('ng-invalid'),
                    section: (section?.querySelector('h1,h2,h3,h4,legend,mat-panel-title')?.innerText || '').trim().slice(0, 60),
                    isDate: !!field?.querySelector('mat-datepicker-toggle, [matdatepicker]') || el.hasAttribute('matdatepicker'),
                };
                if (tag === 'mat-select') {
                    info.value = (el.querySelector('.mat-mdc-select-value-text')?.innerText || '').trim();
                    info.empty = el.classList.contains('mat-mdc-select-empty');
                    info.panelId = el.getAttribute('aria-controls') || '';
                } else if (tag === 'mat-radio-group') {
                    info.options = [...el.querySelectorAll('mat-radio-button')].map(r => r.innerText.trim());
                } else if (tag === 'button') {
                    info.value = el.innerText.trim();
                } else if (tag === 'input' || tag === 'textarea') {
                    info.value = el.value || '';
                }
                return info;
            });
            return JSON.stringify({
                url: location.href,
                headings: [...document.querySelectorAll('h1,h2,h3')].filter(vis).map(h => h.innerText.trim()).slice(0, 10),
                stepper: [...document.querySelectorAll('mat-step-header')].map(h => h.innerText.trim().replace(/\\s+/g, ' ')),
                controls: out,
                formHTML: root.outerHTML
            });
        })()
    """)

    data = json.loads(raw)
    controls = data["controls"]

    print("\n" + "=" * 80)
    print("FORM STEP ANALYSIS")
    print("URL:      ", data["url"])
    print("Headings: ", data["headings"])
    print("Stepper:  ", data["stepper"])
    print(f"Controls:  {len(controls)}")
    print("=" * 80)
    for c in controls:
        flags = "".join([
            " REQ" if c["required"] else "",
            " DIS" if c["disabled"] else "",
            " RO" if c["readonly"] else "",
            " DATE" if c["isDate"] else "",
            " INVALID" if c["invalid"] else "",
        ])
        key = c["testid"] or c["formcontrol"] or c["id"] or c["name"] or "-"
        print(f"[{c['i']:>2}] {c['tag']:<16} {c['type']:<8} key={key:<28} "
              f"label={c['label']!r} value={c.get('value', '')!r}{flags}"
              + (f" options={c['options']}" if c.get("options") else ""))

    with open(f"{dump_prefix}.json", "w", encoding="utf-8") as f:
        json.dump({k: v for k, v in data.items() if k != "formHTML"}, f, ensure_ascii=False, indent=2)
    with open(f"{dump_prefix}.html", "w", encoding="utf-8") as f:
        f.write(data["formHTML"])
    print(f"\n[+] Saved {dump_prefix}.json and {dump_prefix}.html")

    return controls


async def report_invalid(page):
    """Print which visible controls are still ng-invalid (why a continue button may not work)."""
    bad = await page.evaluate("""JSON.stringify([...document.querySelectorAll(
        'input.ng-invalid, mat-select.ng-invalid')]
        .filter(e => e.getBoundingClientRect().width > 0)
        .map(e => (e.closest('app-dynamic-field')?.querySelector('mat-label')?.innerText || e.id).trim()))""")
    bad = json.loads(bad)
    print(f"[{'!' if bad else '+'}] invalid controls: {bad}")
    return bad
