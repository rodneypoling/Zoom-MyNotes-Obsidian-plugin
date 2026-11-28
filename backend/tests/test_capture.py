"""End-to-end smoke test of the backend's Playwright usage on this OS.

Uses the real procs.BrowserSession + config.launch_kwargs/new_context (the same
browser channel, clipboard permissions and download handling as a live sync),
then opens a mock note, captures "Copy page content" from the clipboard,
downloads the transcript, writes the .md, and saves/reloads storage state.

    python backend/tests/test_capture.py

Env: ZOOM_TEST_EXECUTABLE=<path> launches that browser binary instead.
"""

from __future__ import annotations

import functools
import http.server
import os
import sys
import tempfile
import threading
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent
sys.path.insert(0, str(BACKEND))

TMP = Path(tempfile.mkdtemp(prefix="zoomsync-capture-"))
os.environ["ZOOM_DATA_DIR"] = str(TMP / "data")
os.environ["ZOOM_LOGS_DIR"] = str(TMP / "logs")
os.environ["ZOOM_TRANSCRIPTS_DIR"] = str(TMP / "out")
os.environ.setdefault("ZOOM_HEADLESS", "1")

import config  # noqa: E402
import procs  # noqa: E402
import zoom_notes  # noqa: E402


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def _serve() -> tuple[http.server.ThreadingHTTPServer, str]:
    handler = functools.partial(_Quiet, directory=str(HERE))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/mock_note_app.html"


def _session(use_saved_state: bool) -> procs.BrowserSession:
    kwargs = config.launch_kwargs(headless=True)
    exe = os.environ.get("ZOOM_TEST_EXECUTABLE")
    if exe:
        kwargs.pop("channel", None)
        kwargs["executable_path"] = exe
    return procs.BrowserSession(
        headless=True,
        run_token=uuid.uuid4().hex,
        process_names=config.browser_process_names(),
        launch_kwargs=kwargs,
        new_context_fn=config.new_context,
        use_saved_state=use_saved_state,
    ).start()


def main() -> int:
    print(f"platform={sys.platform} channel={config.BROWSER_CHANNEL or '(bundled chromium)'}")
    config.ensure_dirs()
    srv, url = _serve()
    session = _session(use_saved_state=False)
    try:
        page = session.page
        page.goto(url, wait_until="domcontentloaded")
        notes = zoom_notes.collect_notes(page, max_items=25, max_scroll_steps=3)
        assert len(notes) == 5, f"found {len(notes)} notes"

        for note in (notes[0], notes[-1]):
            zoom_notes.open_note(page, note)
            dest = config.TRANSCRIPTS_DIR / f"{note.metadata_id()}.md"
            result = zoom_notes.download_transcript(page, dest)
            assert result.outcome == zoom_notes.DownloadOutcome.DOWNLOADED, (
                result.outcome,
                result.error,
            )
            text = dest.read_text(encoding="utf-8")
            assert f"Summary body for {note.title}" in text, text[:300]
            assert result.has_transcript, "transcript download not captured"
            assert f"transcript line for {note.title}" in text, text[-300:]
            print(f"  captured {note.title!r}: summary + transcript ({result.size} bytes)")

        config.save_storage_state(session.context)
        assert config.STORAGE_STATE.exists()
        shot = zoom_notes.save_diagnostics(page, "smoke")
        assert shot is None or Path(shot).exists()
    finally:
        session.stop()

    # Reload the saved session the way a scheduled run does.
    session = _session(use_saved_state=True)
    try:
        session.page.goto(url, wait_until="domcontentloaded")
        assert zoom_notes.is_logged_in(session.page)
        print("  storage state reload ok")
    finally:
        session.stop()
        srv.shutdown()
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
