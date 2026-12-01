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


def check_format_transcript() -> None:
    fmt = zoom_notes.format_transcript
    zoom = "15:29:37 --> 15:29:40\nrodney: Yes, good afternoon.\n\n15:29:40 --> 15:29:42\nAngela: Good, you?\n"
    assert fmt(zoom) == "**rodney** (15:29:37): Yes, good afternoon.\n\n**Angela** (15:29:40): Good, you?"
    vtt = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nDhaval Shah: Hello.\n\n2\n00:00:05.500 --> 00:00:07.000\nno speaker here\n"
    assert fmt(vtt) == "**Dhaval Shah** (00:00:01): Hello.\n\n(00:00:05): no speaker here", fmt(vtt)
    viewer = "AS\nAlec Schweikert\n11:53:53\nI've been nice.\nAlso this.\nRP\nrodney\n11:54:02\nYou have.\n"
    assert fmt(viewer) == "**Alec Schweikert** (11:53:53): I've been nice. Also this.\n\n**rodney** (11:54:02): You have.", fmt(viewer)
    copied = "Alec Schweikert 11:53:53\nI've been nice.\nAlso this.\nrodney 11:54:02\nYou have.\n"
    assert fmt(copied) == fmt(viewer), fmt(copied)
    shift = zoom_notes._to_local_times
    owner = "08:53:53 --> 08:53:58\nA: hi at 08:53:53\n\n23:59:59.500 --> 00:00:01\nB: late\n"
    assert shift(owner, copied) == "11:53:53 --> 11:53:58\nA: hi at 08:53:53\n\n02:59:59.500 --> 03:00:01\nB: late\n", shift(owner, copied)
    assert shift(owner, "Alec 08:54:20") == owner  # under 15 min apart: same zone
    assert shift(owner, "") == owner
    assert fmt("just some text") == ""
    body = zoom_notes._compose_markdown("## Note", "just some text")
    assert body.endswith("## Transcript\n\n```text\njust some text\n```"), body
    print("  transcript formatting ok")


def main() -> int:
    print(f"platform={sys.platform} channel={config.BROWSER_CHANNEL or '(bundled chromium)'}")
    config.ensure_dirs()
    check_format_transcript()
    srv, url = _serve()
    session = _session(use_saved_state=False)
    try:
        page = session.page
        page.goto(url, wait_until="domcontentloaded")
        notes = zoom_notes.collect_notes(page, max_items=25, max_scroll_steps=3)
        assert len(notes) == 5, f"found {len(notes)} notes"

        for note in (notes[0], notes[-1]):
            # Pointer resting on the sidebar's More button: its tooltip covers rows.
            page.hover("#sidemore")
            assert page.locator("#tip").is_visible()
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
            assert f"**Speaker A** (15:29:37): transcript line for {note.title}" in text, text[-300:]
            assert "**Speaker B** (15:29:41): Sure: second line." in text, text[-300:]
            assert "## Transcript" in text and "-->" not in text, text[-300:]
            if note is notes[0]:
                # Zoom's Export > Markdown, cleaned of BOM / CRLF / trailing spaces.
                assert text.startswith("## Quick recap\n\nSummary body for"), text[:120]
                assert "\r" not in text and "\ufeff" not in text and " \n" not in text
                assert "\n\n\n" not in text, "blank-line runs not collapsed"
                how = "Markdown export"
            else:
                # No Export menu on this mock note: falls back to Copy page content.
                assert text.startswith(f"# {note.title}"), text[:120]
                how = "copy fallback"
            print(f"  captured {note.title!r} ({how}): note + transcript ({result.size} bytes)")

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
