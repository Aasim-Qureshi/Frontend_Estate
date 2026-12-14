"""PDF handling for step 4: short safe copy of the file and the CDP file-input upload."""
import asyncio
import os
import shutil
import tempfile

from scripts.taqeem.ui.stderr import print

MAX_PDF_NAME = 50  # Taqeem rejects file names longer than 50 characters


def short_pdf_copy(src: str, record_id=None, max_len: int = MAX_PDF_NAME) -> str:
    """Copy the PDF to a short, safe name so Taqeem's 50-char limit is never hit.
    Copies (never renames), so the original download stays untouched."""
    stem = str(record_id or "report")
    name = f"{stem}.pdf"
    if len(name) > max_len:
        name = stem[: max_len - 4] + ".pdf"
    dst_dir = os.path.join(tempfile.gettempdir(), "taqeem-upload")
    os.makedirs(dst_dir, exist_ok=True)
    dst = os.path.join(dst_dir, name)
    shutil.copyfile(src, dst)
    return dst


async def upload_file(page, path: str, testid: str = "input", timeout: float = 20) -> bool:
    """Attach a file to <input type=file> via CDP (no OS dialog)."""
    loop = asyncio.get_event_loop()
    abs_path = os.path.abspath(path)
    if not os.path.isfile(abs_path):
        print(f"[!] File not found: {abs_path}")
        return False

    el = None
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        el = await page.query_selector(
            f"input[type='file'][data-testid='{testid}']"
        ) or await page.query_selector("input[type='file']")
        if el:
            break
        await asyncio.sleep(0.3)
    if not el:
        info = await page.evaluate("""JSON.stringify({
            fileInputs: document.querySelectorAll('input[type=file]').length,
            origin: (document.querySelector('app-report-step-origin')?.innerHTML || '').slice(0, 1500),
            dialogs: [...document.querySelectorAll('mat-dialog-container, .cdk-overlay-pane')]
                .filter(e => e.getBoundingClientRect().width > 0)
                .map(e => (e.innerText || '').trim().slice(0, 80)),
        })""")
        print(f"[!] file input never appeared: {info}")
        return False

    # send_file (CDP DOM.setFileInputFiles) already fires input+change; dispatching them again
    # made the dropzone register the file twice.
    await el.send_file(abs_path)
    await asyncio.sleep(0.3)
    name = await el.apply("(e) => e.files && e.files[0] ? e.files[0].name : ''")
    print(f"[{'+' if name else '!'}] file input holds: {name!r}")
    return bool(name)
