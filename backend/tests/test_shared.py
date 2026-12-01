"""Checks for the optional "Shared with me" sync (ZOOM_INCLUDE_SHARED=1).

Runs against backend/tests/mock_shared.html, a stand-in for Zoom Canvas Home >
Shared with me: welcome dialog, "Select file type" filter, virtualized table,
and notes that open as their own /doc/<id> page.

    python backend/tests/test_shared.py

Env: ZOOM_TEST_EXECUTABLE=<path> launches that browser binary instead.
"""

from __future__ import annotations

import functools
import http.server
import os
import re
import sys
import tempfile
import threading
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent
sys.path.insert(0, str(BACKEND))

TMP = Path(tempfile.mkdtemp(prefix="zoomsync-shared-"))
os.environ["ZOOM_DATA_DIR"] = str(TMP / "data")
os.environ["ZOOM_LOGS_DIR"] = str(TMP / "logs")
os.environ["ZOOM_TRANSCRIPTS_DIR"] = str(TMP / "out")
os.environ["ZOOM_INCLUDE_SHARED"] = "1"
os.environ.pop("ZOOM_SHARED_TYPES", None)
os.environ.setdefault("ZOOM_HEADLESS", "1")

import config  # noqa: E402
import procs  # noqa: E402
import zoom_notes  # noqa: E402
from index_store import IndexStore  # noqa: E402


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def _serve() -> tuple[http.server.ThreadingHTTPServer, str]:
    handler = functools.partial(_Quiet, directory=str(HERE))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/mock_shared.html"


def _session() -> procs.BrowserSession:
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
        use_saved_state=False,
    ).start()


def check_config() -> None:
    assert config.INCLUDE_SHARED
    assert config.shared_types() == ["Meeting summaries", "My Notes"], config.shared_types()
    os.environ["ZOOM_SHARED_TYPES"] = ""
    assert config.shared_types() == []  # empty = one pass over All types
    os.environ.pop("ZOOM_SHARED_TYPES")
    print("  config ok")


def check_ids() -> None:
    a = zoom_notes.NoteRef(index=0, title="Weekly sync", host="Alec", source="shared",
                           list_type="Meeting summaries", dup_rank=0)
    b = zoom_notes.NoteRef(index=5, title="Weekly sync", host="Alec", source="shared",
                           list_type="Meeting summaries", dup_rank=1)
    moved = zoom_notes.NoteRef(index=9, title="Weekly sync", host="Alec", source="shared",
                               list_type="Meeting summaries", dup_rank=0)
    assert a.metadata_id() != b.metadata_id()
    assert a.metadata_id() == moved.metadata_id(), "row position must not change the id"
    mine = zoom_notes.NoteRef(index=0, title="T", host="H", date="Monday Jul 20, 13:58-14:51")
    import hashlib
    legacy = "h_" + hashlib.sha1(b"T|H|Monday Jul 20, 13:58-14:51").hexdigest()[:16]
    assert mine.metadata_id() == legacy, "My Notes ids must not change"
    assert zoom_notes._note_id_from_url("https://docs.zoom.us/doc/hcaIC-nFTTa6s1FGbVF8Bw") \
        == "hcaIC-nFTTa6s1FGbVF8Bw"
    print("  ids ok")


def check_relocate() -> None:
    import sync

    config.ensure_dirs()
    idx = IndexStore.load(TMP / "relocate-index.json")
    old = config.TRANSCRIPTS_DIR / "2026-12" / "2026-12-12-App_redesign__docZZZ123.md"
    mine = config.TRANSCRIPTS_DIR / "2026-12" / "my own notes.md"
    old.parent.mkdir(parents=True, exist_ok=True)
    old.write_text("old", encoding="utf-8")
    mine.write_text("keep", encoding="utf-8")
    idx.add("docZZZ123", title="App redesign", status="downloaded", file=str(old))
    new = config.TRANSCRIPTS_DIR / "2025-12" / "2025-12-12-App_redesign__docZZZ123.md"
    sync._remove_relocated(idx, "docZZZ123", new)
    assert not old.exists(), "stale copy at the old path not removed"
    assert mine.exists()
    idx.add("docYYY456", title="Other", status="downloaded", file=str(mine))
    sync._remove_relocated(idx, "docYYY456", new)
    assert mine.exists(), "removed a file not named with the note id"
    print("  relocate ok")


def check_index_scopes() -> None:
    idx = IndexStore.load(TMP / "scope-index.json")
    idx.mark_scan(watermark_ids=["mine"])
    idx.mark_scan(scope="shared:Meeting summaries", watermark_ids=["theirs"])
    assert idx.watermark_ids() == ["mine"]
    assert idx.watermark_ids("shared:Meeting summaries") == ["theirs"]
    assert idx.watermark_ids("shared:My Notes") == []
    print("  index scopes ok")


def check_alias_merge() -> None:
    idx = IndexStore.load(TMP / "alias-index.json")
    idx.add("h_meta", title="Breakout", status="retryable", last_error="did not open")
    idx.add("docABC", title="Breakout", status="downloaded", file="x.md", aliases=["h_meta"])
    assert "h_meta" not in idx.transcripts, "stale h_ record kept"
    assert idx.resolve_id("h_meta") == "docABC"
    assert not idx.should_process("h_meta") and not idx.should_process("docABC")
    print("  alias merge ok")


def check_sync_date() -> None:
    import datetime as dt
    import sync

    today = dt.date(2026, 11, 30)
    # Zoom omits the year: use the weekday to pick it (meetings are in the past).
    assert sync._year_for(12, 12, 4, today) == dt.date(2025, 12, 12)  # Friday
    assert sync._year_for(11, 30, 0, today) == dt.date(2026, 11, 30)  # Monday, today
    assert sync._year_for(12, 1, 1, today) == dt.date(2026, 12, 1)    # "tomorrow" (time zones)
    assert sync._year_for(2, 29, 3, today) == dt.date(2024, 2, 29)    # leap day
    note = zoom_notes.NoteRef(index=0, title="App redesign - weekly sync", source="shared",
                              opened_date="Friday Dec 12, 10:00 - 10:30")
    day = sync._parse_meeting_date(note, today=dt.datetime(2026, 11, 30))
    assert day.date() == dt.date(2025, 12, 12), day

    note = zoom_notes.NoteRef(index=0, title="Shared meeting", source="shared",
                              opened_date="Monday Nov 30, 12:59 - 14:01")
    day = sync._parse_meeting_date(note, today=__import__("datetime").datetime(2026, 12, 1))
    assert (day.month, day.day) == (11, 30), day
    print("  meeting date ok")


def check_browser(url: str) -> None:
    config.SHARED_URL = url
    config.ALLOWED_HOSTS = tuple(config.ALLOWED_HOSTS) + ("127.0.0.1",)
    config.ensure_dirs()
    session = _session()
    try:
        page = session.page
        assert zoom_notes.open_shared_list(page, "Meeting summaries")
        assert page.locator('[role="dialog"]').count() == 0, "welcome dialog not closed"
        notes = zoom_notes.collect_shared_notes(page, "Meeting summaries")
        # 40 items: 8 are Doc, 1 is My Notes -> 31 meeting summaries.
        assert len(notes) == 31, len(notes)
        assert len({n.metadata_id() for n in notes}) == 31, "duplicate ids"
        assert notes[0].host == "Stephanie Minor", notes[0].host
        weekly = [n for n in notes if n.title == "Weekly sync"]
        assert [n.dup_rank for n in weekly] == [2, 1, 0], [n.dup_rank for n in weekly]
        assert page.evaluate("window.decoyClicks") == 0, "clicked a dialog button other than Close"
        print(f"  shared scan ok: {len(notes)} notes")

        # Oldest "Weekly sync" (dup_rank 0) is item 30 -> docid1030, far down the
        # virtualized list (only reachable by scrolling).
        oldest = weekly[-1]
        zoom_notes.open_shared_note(page, oldest)
        assert oldest.note_id == "docid1030", oldest.note_id
        assert "Nov" in oldest.opened_date, oldest.opened_date
        dest = config.TRANSCRIPTS_DIR / f"{oldest.stable_id()}.md"
        result = zoom_notes.download_transcript(page, dest)
        assert result.outcome == zoom_notes.DownloadOutcome.DOWNLOADED, (result.outcome, result.error)
        assert not result.has_transcript, "meeting summaries have no transcript"
        saved = dest.read_text(encoding="utf-8")
        assert saved.startswith("## Quick recap"), saved[:80]  # via Export > Markdown
        assert "Summary body for Weekly sync" in saved and "## Transcript" not in saved
        print("  open + capture summary ok (no transcript)")

        # Shared My Notes: summary + transcript.
        assert zoom_notes.open_shared_list(page, "My Notes")
        mine = zoom_notes.collect_shared_notes(page, "My Notes")
        assert [n.title for n in mine] == ["Shared meeting 7"], [n.title for n in mine]
        zoom_notes.open_shared_note(page, mine[0])  # opens a pop-up viewer
        assert "mock_mynotes.html" in page.url, page.url
        assert len(page.context.pages) == 1, "pop-up left open"
        assert mine[0].note_id == "docid1007", mine[0].note_id
        assert mine[0].opened_date.startswith("Tuesday Aug 11"), mine[0].opened_date
        dest = config.TRANSCRIPTS_DIR / f"{mine[0].stable_id()}.md"
        result = zoom_notes.download_transcript(page, dest)
        assert result.outcome == zoom_notes.DownloadOutcome.DOWNLOADED, (result.outcome, result.error)
        assert result.has_transcript
        saved = dest.read_text(encoding="utf-8")
        assert saved.startswith("## Key Outcomes\n\nViewer summary for Shared meeting 7."), saved[:90]
        assert "**Alec Schweikert** (11:53:53): first viewer line for Shared meeting 7" in saved, saved
        assert "**rodney** (11:54:02): reply." in saved, saved
        print("  shared My Notes ok (pop-up viewer: Markdown + transcript)")

        check_process(page)

        # The survey can pop up at any point while the list is in use.
        for delay in (2800, 3500, 4500, 6000):
            config.SHARED_URL = f"{url}?welcomeDelay={delay}"
            assert zoom_notes.open_shared_list(page, "Meeting summaries"), delay
            note = zoom_notes.collect_shared_notes(page, "Meeting summaries")[5]
            zoom_notes.open_shared_note(page, note)
            assert note.note_id.startswith("docid"), (delay, note.note_id)
            assert page.evaluate("window.decoyClicks") == 0, "clicked a survey answer"
        config.SHARED_URL = url
        print("  late survey pop-up handled")
    finally:
        session.stop()


def check_process(page) -> None:
    """sync.process_notes over the shared list: budgeted, idempotent, dated files."""
    import sync

    config.MAX_ITEMS = 3
    index = IndexStore.load(TMP / "process-index.json")
    opened = []
    for _ in range(2):
        stats = sync.RunStats()
        code = sync.process_notes(
            page, index, None, stats,
            source=zoom_notes.SOURCE_SHARED, list_type="Meeting summaries",
        )
        assert code == sync.EXIT_OK, code
        assert stats.downloaded == 3, stats
        opened.append(stats.opened)
    assert index.count == 6, index.count
    assert set(index.status_counts()) == {"downloaded"}, index.status_counts()
    files = sorted(p.name for p in config.TRANSCRIPTS_DIR.rglob("*.md") if "Shared_meeting_0_" in p.name)
    assert files and re.match(r"\d{4}-11-01-", files[0]), files
    scan = index.get_scan("shared:Meeting summaries")
    assert scan.get("last_downloaded") == 3, scan
    assert index.get_scan().get("last_downloaded") is None, "My Notes scan state touched"
    print(f"  process_notes ok: 2 runs x 3 notes, {index.count} indexed")


def main() -> int:
    print(f"platform={sys.platform} channel={config.BROWSER_CHANNEL or '(bundled chromium)'}")
    check_config()
    check_ids()
    check_index_scopes()
    check_alias_merge()
    check_sync_date()
    check_relocate()
    srv, url = _serve()
    try:
        check_browser(url)
    finally:
        srv.shutdown()
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
