"""Cross-platform checks for the notes-list scan / backfill path.

Runs against backend/tests/mock_notes.html with the same browser channel the
backend uses on this OS (Edge on Windows, Chrome on macOS, Chromium on Linux).

    python backend/tests/test_backfill.py

Env: ZOOM_TEST_EXECUTABLE=<path> launches that browser binary instead.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent
sys.path.insert(0, str(BACKEND))

os.environ["ZOOM_BACKFILL"] = "1"

import config  # noqa: E402
import zoom_notes  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

MOCK = (HERE / "mock_notes.html").as_uri()
TOTAL = 180


def _launch(p):
    exe = os.environ.get("ZOOM_TEST_EXECUTABLE")
    if exe:
        return p.chromium.launch(executable_path=exe, headless=True)
    if config.BROWSER_CHANNEL:
        return p.chromium.launch(channel=config.BROWSER_CHANNEL, headless=True)
    return p.chromium.launch(headless=True)


def check_backfill_config() -> None:
    assert config.BACKFILL
    assert config.MAX_SCROLL_STEPS == 200, config.MAX_SCROLL_STEPS
    assert config.STOP_AFTER_KNOWN == 100, config.STOP_AFTER_KNOWN
    assert config.MAX_ITEMS == 100, config.MAX_ITEMS
    # `sync.py --backfill` must enable backfill before config is imported, in a
    # fresh interpreter without ZOOM_BACKFILL set.
    env = {k: v for k, v in os.environ.items() if k != "ZOOM_BACKFILL"}
    code = (
        "import sys; sys.argv=['sync.py','--backfill']; "
        f"sys.path.insert(0, {str(BACKEND)!r}); "
        "import runpy, types; "
        "src=open(sys.path[0]+'/sync.py',encoding='utf-8').read().split('import lockfile')[0]; "
        "exec(compile(src,'sync_head','exec')); "
        "print(config.BACKFILL, config.MAX_SCROLL_STEPS)"
    )
    out = subprocess.run([sys.executable, "-c", code], env=env, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    assert out.stdout.split() == ["True", "200"], out.stdout


def check_scan(page, url: str) -> None:
    page.goto(url)
    notes = zoom_notes.collect_notes(page, config.MAX_ITEMS, config.MAX_SCROLL_STEPS)
    titles = [n.title for n in notes]
    assert len(notes) == TOTAL, f"{url}: found {len(notes)} notes, expected {TOTAL}"
    assert titles[0] == "Meeting 0" and titles[-1] == f"Meeting {TOTAL - 1}", titles[-3:]
    assert len(set(n.metadata_id() for n in notes)) == TOTAL
    assert page.evaluate("window.decoyClicks") == 0, "clicked the decoy button"
    print(f"  scan ok: {len(notes)} notes ({url.rsplit('/', 1)[-1]})")


def check_open_after_rerender(page) -> None:
    page.goto(MOCK)
    notes = zoom_notes.collect_notes(page, config.MAX_ITEMS, config.MAX_SCROLL_STEPS)
    oldest = notes[-1]
    page.reload()  # list back to 75 rows, like a re-render after opening a note
    try:
        zoom_notes.open_note(page, oldest)
    except Exception:
        # _wait_opened() needs real note chrome; only the row click matters here.
        pass
    assert page.evaluate("window.opened") == oldest.title, page.evaluate("window.opened")
    assert page.evaluate("window.decoyClicks") == 0
    print(f"  open ok: re-expanded list and clicked {oldest.title!r}")


def main() -> int:
    print(f"platform={sys.platform} channel={config.BROWSER_CHANNEL or '(bundled chromium)'}")
    check_backfill_config()
    print("  config ok")
    with sync_playwright() as p:
        browser = _launch(p)
        try:
            page = browser.new_page()
            check_scan(page, MOCK)
            check_scan(page, MOCK + "?labeled=1")
            check_open_after_rerender(page)
        finally:
            browser.close()
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
