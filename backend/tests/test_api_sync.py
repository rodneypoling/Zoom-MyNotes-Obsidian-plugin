"""Unit tests for api_sync's converters (no browser, no network).

    python backend/tests/test_api_sync.py
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
TMP = Path(tempfile.mkdtemp(prefix="zoomsync-api-"))
os.environ["ZOOM_DATA_DIR"] = str(TMP / "data")
os.environ["ZOOM_LOGS_DIR"] = str(TMP / "logs")
os.environ["ZOOM_TRANSCRIPTS_DIR"] = str(TMP / "out")

import api_sync  # noqa: E402


def _runs(*parts):
    return json.dumps([[0, text, attrs] for text, attrs in parts])


def test_blocks_to_markdown() -> None:
    page = "PAGE1"
    blocks = {
        page: {"id": page, "type": "BLOCK_TYPE_PAGE", "content": {"title": "Demo"}, "seq": "a0"},
        "h": {"id": "h", "parentId": page, "type": "BLOCK_TYPE_HEADING2", "seq": "a1",
              "content": {"title": _runs(("Decisions", "aiGenerated:true"))}},
        "b1": {"id": "b1", "parentId": page, "type": "BLOCK_TYPE_BULLET", "seq": "a2",
               "content": {"title": _runs(("Ship ", "26:\"u\""), ("v2", "8:1|aiGenerated:true"), (" now​", ""))}},
        "b2": {"id": "b2", "parentId": "b1", "type": "BLOCK_TYPE_BULLET", "seq": "a0",
               "content": {"title": _runs(("nested", ""))}},
        "d": {"id": "d", "parentId": page, "type": "BLOCK_TYPE_DIVIDER", "seq": "aJ",
              "content": {"title": json.dumps([[0, {"divider": "solid"}, ""]])}},
        "p": {"id": "p", "parentId": page, "type": "BLOCK_TYPE_PARAGRAPH", "seq": "b0",
              "content": {"title": json.dumps([[0, "See ", ""], [0, {"citation": {"id": "x"}}, ""], [0, "notes", ""]])}},
    }
    md = api_sync.blocks_to_markdown({"blocks": blocks}, page)
    assert md.startswith("### Decisions"), md
    assert "- Ship **v2** now" in md, md
    assert "  - nested" in md, md
    assert "---" in md and md.index("---") > md.index("nested"), md
    assert md.rstrip().endswith("See notes"), md
    assert "​" not in md


def test_transcript_grouping() -> None:
    data = {
        "items": [
            {"text": "Hello", "startTime": "00:00:10.000", "userId": "1"},
            {"text": "there.", "startTime": "00:00:12.000", "userId": "1"},
            {"text": "Hi!", "startTime": "00:00:15.500", "userId": "2"},
            {"text": "Who?", "startTime": "00:00:20.000", "userId": "9"},
        ],
        "speakers": [
            {"userId": "1", "username": "Ana", "speakerName": ""},
            {"userId": "2", "username": "", "speakerName": "Ben"},
        ],
    }
    md = api_sync.transcript_to_markdown(data)
    assert md.startswith("**Ana** [00:00:10]\nHello there."), md
    assert "**Ben** [00:00:15]\nHi!" in md, md
    assert "**Unknown speaker** [00:00:20]\nWho?" in md, md
    assert api_sync.transcript_to_markdown({"items": []}) == ""


def test_meta_and_frontmatter() -> None:
    entry = {
        "notes": {"id": "N1", "title": "Weekly: Sync", "updatedInfo": {"time": "2026-01-02T03:04:05Z"},
                  "meetingNotes": {"tags": [{"name": "Weekly Forecast Call"}, {"name": "2026"}], "hasRecording": True}},
        "meeting": {"topic": "Weekly: Sync", "meetingNumber": "123", "hostInfo": {"displayName": "Ana"},
                    "startTime": "1767323045000", "endTime": "1767326645000"},
        "participants": [{"name": "Ana", "joinStatus": "joined"}, {"name": "Ben", "joinStatus": "joined"},
                         {"name": "Cy", "joinStatus": "not_joined"}, {"name": "Ana", "joinStatus": "joined"}],
        "participantSize": 3,
    }
    meta = api_sync.note_meta(entry)
    assert meta["joined"] == ["Ana", "Ben"] and meta["invited"] == ["Cy"], meta
    doc = api_sync.render_note(meta, "Body", "**Ana** [00:00:01]\nHi")
    fm = doc.split("---\n")[1]
    assert 'title: "Weekly: Sync"' in fm, fm
    assert "meeting_topic" not in fm  # same as title
    assert "  - zoom-notes" in fm and "  - zoom/weekly-forecast-call" in fm and "  - zoom/t-2026" in fm, fm
    assert 'participants:\n  - "Ana"\n  - "Ben"' in fm and 'invited_not_joined:\n  - "Cy"' in fm, fm
    assert "has_transcript: true" in fm and "has_recording: true" in fm, fm
    assert 'zoom_url: "https://mynotes.zoom.us/N1"' in fm, fm
    assert "\n# Weekly: Sync\n" in doc and "## Transcript" in doc
    dest = api_sync._dest(meta, "z_N1")
    assert dest.name.endswith("-Weekly_Sync__z_N1.md") and dest.parent.name == f"{meta['start']:%Y-%m}", dest


def test_shared_notes() -> None:
    import config
    from index_store import IndexStore, STATUS_DOWNLOADED
    from sync import RunStats

    shared_page = {
        "notesList": [
            {"file": {"id": "S1", "title": "Breakout", "updatedInfo": {"time": "2026-01-03T00:00:00Z"},
                      "owner": {"ownerName": "Owner"}},
             "inviterInfo": {"user": {"displayName": "Alec"}},
             "meeting": {"topic": "Breakout", "startTime": "1767323045000", "endTime": "1767326645000"}},
            {"file": {"id": "N1", "title": "Mine, shared back"}, "meeting": {}},  # also in my_notes
        ],
        "nextPagingToken": "",
    }

    class FakeApi(api_sync.ZoomApi):
        def connect(self):
            pass

        def get_json(self, path, params=None):
            assert path == api_sync.SHARED_PATH, path
            return shared_page

        def iter_notes(self, max_pages):
            yield {"notes": {"id": "N1", "title": "Mine"}, "meeting": {"startTime": "1767323045000"}}

        def content(self, file_id):
            return {}

        def transcript(self, file_id):
            if file_id == "S1":
                raise api_sync.ApiError("HTTP 403 for transcript")
            return {}

    shared = list(FakeApi(None).iter_shared(1))
    assert shared[0]["shared_by"] == "Alec" and shared[0]["notes"]["id"] == "S1", shared
    assert shared[1]["shared_by"] == "", shared  # no inviter or owner given
    meta = api_sync.note_meta(shared[0])
    assert 'shared_by: "Alec"' in api_sync.render_note(meta, "Body", "")
    assert "shared_by" not in api_sync.render_note(api_sync.note_meta({"notes": {"id": "X"}}), "", "")

    real, config.INCLUDE_SHARED = api_sync.ZoomApi, True
    api_sync.ZoomApi = FakeApi
    try:
        index = IndexStore.load(TMP / "data" / "shared-index.json")
        stats = RunStats()
        code = api_sync.process(None, index, None, stats)
    finally:
        api_sync.ZoomApi, config.INCLUDE_SHARED = real, False
    assert code == 0 and stats.scanned == 2 and stats.downloaded == 2, (code, stats)
    rec = index.get("z_S1")
    assert rec["status"] == STATUS_DOWNLOADED and not rec["has_transcript"], rec
    text = Path(rec["file"]).read_text(encoding="utf-8")
    assert 'shared_by: "Alec"' in text and "has_transcript: false" in text, text
    assert "shared_by" not in Path(index.get("z_N1")["file"]).read_text(encoding="utf-8")


if __name__ == "__main__":
    test_blocks_to_markdown()
    test_transcript_grouping()
    test_meta_and_frontmatter()
    test_shared_notes()
    print("api_sync converters: ok")
