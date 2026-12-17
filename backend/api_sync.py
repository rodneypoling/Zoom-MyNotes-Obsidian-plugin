"""API-based sync for the 2026 Zoom My Notes site (mynotes.zoom.us).

Zoom moved My Notes off docs.zoom.us and redesigned it, which broke the old
list-scraping flow. This module keeps Playwright only for the signed-in session:
it loads mynotes.zoom.us, copies the auth headers the web app itself sends, and
then calls the same JSON endpoints the app uses, from inside the page:

  GET /api/file/meeting_notes/my_notes   notes list (+ meeting, participants, tags)
  GET /api/file/meeting_notes/shared     notes shared with you (ZOOM_INCLUDE_SHARED=1)
  GET /api/page/{id}/content              note body (base64 JSON blocks)
  GET /api/bridge/meeting/transcripts/v2  speaker-attributed transcript

Each note becomes one Markdown file with YAML frontmatter (date, host,
participants, Zoom tags as Obsidian tags), the note body, and the transcript.

These endpoints are undocumented and read-only here; no write endpoint is called.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import re
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

import config
from index_store import (
    CONTENT_VERSION,
    STATUS_DOWNLOADED,
    STATUS_NO_TRANSCRIPT,
    STATUS_RETRYABLE,
)

log = logging.getLogger("zoom_sync")

MYNOTES = "https://mynotes.zoom.us"
LIST_PATH = "/api/file/meeting_notes/my_notes"
SHARED_PATH = "/api/file/meeting_notes/shared"
SHARED_PAGE_SIZE = 20  # what the site itself asks for
PAGE_SIZE = 50
REQUEST_GAP_S = 0.6  # be polite: the site rate-limits (HTTP 429)
ID_PREFIX = "z_"
NO_TRANSCRIPT_NOTE = "transcript not available yet"

_FETCH_JS = """
async ([url, headers]) => {
  const r = await fetch(url, { headers, credentials: 'include' });
  return [r.status, await r.text()];
}
"""


class ApiError(RuntimeError):
    pass


class ZoomApi:
    """Calls Zoom's My Notes JSON API using the signed-in page's own auth headers."""

    def __init__(self, page) -> None:
        self.page = page
        self.base = ""
        self.headers: Dict[str, str] = {}

    def connect(self) -> None:
        last = ""
        for url in (f"{MYNOTES}/allNotes", f"{MYNOTES}/home"):
            try:
                with self.page.expect_request(
                    lambda r: LIST_PATH in r.url and "authorization" in r.headers,
                    timeout=45_000,
                ) as info:
                    self.page.goto(url, wait_until="domcontentloaded")
                req = info.value
            except Exception as exc:  # noqa: BLE001
                last = str(exc)[:200]
                continue
            self.base = req.url.split("/api/", 1)[0]
            self.headers = {
                k: v
                for k, v in req.headers.items()
                if k == "authorization" or k.startswith("x-zm-")
            }
            self.headers["accept"] = "application/json, text/plain, */*"
            return
        raise ApiError(f"Could not capture My Notes API session ({last})")

    def get_json(self, path: str, params: Optional[Dict[str, Any]] = None) -> Any:
        query = ""
        if params:
            from urllib.parse import urlencode

            query = "?" + urlencode({k: v for k, v in params.items() if v is not None})
        reconnected = False
        for attempt in range(4):
            time.sleep(REQUEST_GAP_S)
            status, text = self.page.evaluate(_FETCH_JS, [self.base + path + query, self.headers])
            if status == 200:
                return json.loads(text) if text else {}
            if status in (401, 403) and not reconnected:
                log.info("API session expired (HTTP %s); re-capturing headers.", status)
                self.connect()
                reconnected = True
                continue
            if status == 429 or status >= 500:
                wait = 5 * (attempt + 1)
                log.info("API HTTP %s on %s; retrying in %ss.", status, path.split("?")[0], wait)
                time.sleep(wait)
                continue
            raise ApiError(f"HTTP {status} for {path.split('?')[0]}: {text[:160]}")
        raise ApiError(f"Gave up on {path.split('?')[0]} after retries")

    def iter_notes(self, max_pages: int) -> Iterator[Dict[str, Any]]:
        token = None
        for _ in range(max_pages):
            data = self.get_json(
                LIST_PATH,
                {
                    "pageSize": PAGE_SIZE,
                    "meetingInfoRequired": "true",
                    "timeType": "modified",
                    "asc": "false",
                    "pageToken": token,
                },
            )
            for entry in data.get("notesList") or []:
                yield entry
            token = data.get("nextPageToken")
            if not token:
                return

    def iter_shared(self, max_pages: int) -> Iterator[Dict[str, Any]]:
        """Shared-with-me entries, reshaped like my_notes entries (+ shared_by)."""
        token = None
        for _ in range(max_pages):
            # shortcut: "pagingToken" mirrors the response's nextPagingToken but is unverified
            # (one shared note on the test account); confirm once someone has >20 shared notes.
            data = self.get_json(SHARED_PATH, {"limit": SHARED_PAGE_SIZE, "asc": "false", "pagingToken": token})
            for entry in data.get("notesList") or []:
                file = entry.get("file") or {}
                inviter = ((entry.get("inviterInfo") or {}).get("user") or {}).get("displayName")
                yield {
                    "notes": file,
                    "meeting": entry.get("meeting") or {},
                    "shared_by": inviter or (file.get("owner") or {}).get("ownerName") or "",
                }
            token = data.get("nextPagingToken")
            if not token:
                return

    def content(self, file_id: str) -> Dict[str, Any]:
        data = self.get_json(
            f"/api/page/{file_id}/content", {"returnEncodedData": "true", "fileId": file_id}
        )
        raw = ((data.get("content") or {}).get("data")) or ""
        if not raw:
            return {}
        return json.loads(base64.b64decode(raw + "=" * (-len(raw) % 4)))

    def transcript(self, file_id: str) -> Dict[str, Any]:
        return self.get_json("/api/bridge/meeting/transcripts/v2", {"meetingId": "", "fileId": file_id})


# --- Note body: Zoom blocks -> Markdown -------------------------------------

_BOLD_ATTR = "8:1"
_ZWSP = "​"


def _runs_to_text(title: Any) -> str:
    if not isinstance(title, str):
        return ""
    if not title.startswith("["):
        return title.replace(_ZWSP, "")
    try:
        runs = json.loads(title)
    except ValueError:
        return title.replace(_ZWSP, "")
    out: List[str] = []
    for run in runs:
        if not isinstance(run, list) or len(run) < 2 or not isinstance(run[1], str):
            continue  # dividers, citations, embeds
        text = run[1].replace(_ZWSP, "")
        attrs = str(run[2]).split("|") if len(run) > 2 else []
        if text.strip() and _BOLD_ATTR in attrs:
            lead = text[: len(text) - len(text.lstrip())]
            trail = text[len(text.rstrip()):]
            text = f"{lead}**{text.strip()}**{trail}"
        out.append(text)
    return "".join(out)


def blocks_to_markdown(doc: Dict[str, Any], page_id: str) -> str:
    blocks: Dict[str, Dict[str, Any]] = (doc or {}).get("blocks") or {}
    children: Dict[str, List[Dict[str, Any]]] = {}
    for blk in blocks.values():
        if blk.get("type") == "BLOCK_TYPE_PAGE":
            continue
        children.setdefault(blk.get("parentId") or page_id, []).append(blk)
    for lst in children.values():
        lst.sort(key=lambda b: str(b.get("seq") or ""))

    lines: List[str] = []

    def emit(parent: str, depth: int) -> None:
        number = 0
        for blk in children.get(parent, []):
            kind = str(blk.get("type") or "").replace("BLOCK_TYPE_", "")
            text = _runs_to_text((blk.get("content") or {}).get("title")).strip()
            pad = "  " * depth
            if kind != "NUMBERED_LIST" and kind != "NUMBERED":
                number = 0
            if kind == "DIVIDER":
                lines.append("\n---\n")
            elif kind.startswith("HEADING") and text:
                level = int(kind[-1]) if kind[-1].isdigit() else 2
                lines.append(f"\n{'#' * min(level + 1, 6)} {text}\n")
            elif kind in ("BULLET", "BULLETED_LIST") and text:
                lines.append(f"{pad}- {text}")
            elif kind in ("NUMBERED_LIST", "NUMBERED") and text:
                number += 1
                lines.append(f"{pad}{number}. {text}")
            elif kind in ("TODO", "CHECKLIST", "TASK") and text:
                lines.append(f"{pad}- [ ] {text}")
            elif kind == "QUOTE" and text:
                lines.append(f"> {text}")
            elif kind == "CODE" and text:
                lines.append(f"```\n{text}\n```")
            elif text:
                lines.append(f"\n{pad}{text}\n")
            emit(blk.get("id"), depth + 1)

    emit(page_id, 0)
    md = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", md).strip()


# --- Transcript ---------------------------------------------------------------


def transcript_to_markdown(data: Dict[str, Any]) -> str:
    items = (data or {}).get("items") or []
    if not items:
        return ""
    names = {}
    for spk in data.get("speakers") or []:
        name = spk.get("speakerName") or spk.get("username") or ""
        names[str(spk.get("userId"))] = name or "Unknown speaker"
    out: List[str] = []
    cur, buf, start = None, [], ""
    for it in items:
        who = names.get(str(it.get("userId")), "Unknown speaker")
        if who != cur and buf:
            out.append(f"**{cur}** [{start}]\n{' '.join(buf)}\n")
            buf = []
        if not buf:
            cur, start = who, str(it.get("startTime") or "").split(".")[0]
        txt = str(it.get("text") or "").strip()
        if txt:
            buf.append(txt)
    if buf:
        out.append(f"**{cur}** [{start}]\n{' '.join(buf)}\n")
    return "\n".join(out).strip()


# --- Frontmatter ----------------------------------------------------------------


def _q(value: Any) -> str:
    return json.dumps(str(value), ensure_ascii=False)


def _tag_slug(name: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9_/-]+", "-", name.strip().lower()).strip("-")
    slug = re.sub(r"-{2,}", "-", slug)
    if not slug or slug.isdigit():
        slug = f"t-{slug or 'tag'}"
    return slug


def _ms_to_local(ms: Any) -> Optional[datetime]:
    try:
        return datetime.fromtimestamp(int(ms) / 1000).astimezone()
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def _iso_to_local(value: Any) -> Optional[datetime]:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).astimezone()
    except ValueError:
        return None


def note_meta(entry: Dict[str, Any]) -> Dict[str, Any]:
    notes = entry.get("notes") or {}
    meeting = entry.get("meeting") or {}
    mn = notes.get("meetingNotes") or {}
    start = _ms_to_local(meeting.get("startTime")) or _iso_to_local(
        (notes.get("createdInfo") or {}).get("time")
    ) or datetime.now().astimezone()
    end = _ms_to_local(meeting.get("endTime"))
    joined, invited = [], []
    for p in entry.get("participants") or []:
        name = str(p.get("name") or "").strip()
        if not name:
            continue
        status = str(p.get("joinStatus") or "").lower()
        target = joined if status in ("", "joined") else invited
        if name not in target:
            target.append(name)
    return {
        "id": notes.get("id") or "",
        "title": notes.get("title") or meeting.get("topic") or "Untitled note",
        "updated": (notes.get("updatedInfo") or {}).get("time") or "",
        "start": start,
        "end": end,
        "topic": meeting.get("topic") or "",
        "number": meeting.get("meetingNumber") or "",
        "host": ((meeting.get("hostInfo") or {}).get("displayName")) or "",
        "joined": joined,
        "invited": invited,
        "participant_count": entry.get("participantSize"),
        "tags": [t.get("name") for t in (mn.get("tags") or []) if t.get("name")],
        "has_recording": bool(mn.get("hasRecording")),
        "shared_by": entry.get("shared_by") or "",
    }


def render_note(meta: Dict[str, Any], body_md: str, transcript_md: str) -> str:
    fm = ["---", f"title: {_q(meta['title'])}", f"date: {meta['start']:%Y-%m-%d}"]
    fm.append(f"start: {meta['start'].isoformat(timespec='minutes')}")
    if meta["end"]:
        fm.append(f"end: {meta['end'].isoformat(timespec='minutes')}")
    if meta["topic"] and meta["topic"] != meta["title"]:
        fm.append(f"meeting_topic: {_q(meta['topic'])}")
    if meta["number"]:
        fm.append(f"meeting_number: {_q(meta['number'])}")
    if meta["host"]:
        fm.append(f"host: {_q(meta['host'])}")
    if meta["joined"]:
        fm.append("participants:")
        fm += [f"  - {_q(n)}" for n in meta["joined"]]
    if meta["invited"]:
        fm.append("invited_not_joined:")
        fm += [f"  - {_q(n)}" for n in meta["invited"]]
    if meta.get("shared_by"):
        fm.append(f"shared_by: {_q(meta['shared_by'])}")
    if meta["participant_count"] is not None:
        fm.append(f"participant_count: {int(meta['participant_count'])}")
    fm.append("tags:")
    fm.append("  - zoom-notes")
    fm += [f"  - zoom/{_tag_slug(t)}" for t in meta["tags"]]
    if meta["tags"]:
        fm.append("zoom_tags:")
        fm += [f"  - {_q(t)}" for t in meta["tags"]]
    fm.append(f"has_transcript: {'true' if transcript_md else 'false'}")
    fm.append(f"has_recording: {'true' if meta['has_recording'] else 'false'}")
    fm.append(f"zoom_note_id: {_q(meta['id'])}")
    fm.append(f"zoom_url: {_q(MYNOTES + '/' + meta['id'])}")
    fm.append("---")
    parts = ["\n".join(fm), f"# {meta['title']}", body_md or "_No notes content._"]
    if transcript_md:
        parts += ["## Transcript", transcript_md]
    return "\n\n".join(parts).rstrip() + "\n"


# --- Sync loop ----------------------------------------------------------------------


def _dest(meta: Dict[str, Any], note_id: str) -> Path:
    day = meta["start"]
    if config.PRIVACY_FILENAMES:
        name = f"{day:%Y-%m-%d}-{note_id}.md"
    else:
        slug = re.sub(r"[^A-Za-z0-9._-]+", "_", meta["title"]).strip("_")[:80] or "note"
        name = f"{day:%Y-%m-%d}-{slug}__{note_id}.md"
    return config.TRANSCRIPTS_DIR / f"{day:%Y-%m}" / name


def _write(dest: Path, text: str) -> Tuple[int, str]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    data = text.encode("utf-8")
    part = dest.with_suffix(dest.suffix + ".part")
    part.write_bytes(data)
    part.replace(dest)
    return len(data), hashlib.sha256(data).hexdigest()


def _is_due(index, note_id: str, meta: Dict[str, Any]) -> bool:
    rec = index.get(note_id)
    if rec is None:
        return True
    if rec.get("status") == STATUS_DOWNLOADED and meta["updated"] and meta["updated"] != rec.get("zoom_updated"):
        return True  # note edited in Zoom since last sync
    return index.should_process(note_id)


def _remember(index, note_id: str, **fields: Any) -> None:
    key = index.resolve_id(note_id) or note_id
    rec = index.transcripts.get(key)
    if rec is not None:
        rec.update(fields)
        index.save()


def process(page, index, lock, stats) -> int:
    """Sync due notes via the API. Returns 0 (ok) or 2 (degraded)."""
    api = ZoomApi(page)
    api.connect()
    max_pages = 1000 if config.BACKFILL else 4
    budget = config.MAX_ITEMS
    degraded = False
    due: List[Tuple[str, Dict[str, Any]]] = []
    ids = set()

    def scan(entries) -> None:
        for entry in entries:
            meta = note_meta(entry)
            if not meta["id"] or meta["id"] in ids:
                continue  # a note you own and were also shared is synced once
            ids.add(meta["id"])
            note_id = ID_PREFIX + meta["id"]
            if _is_due(index, note_id, meta):
                due.append((note_id, meta))

    scan(api.iter_notes(max_pages))
    own = len(ids)
    if config.INCLUDE_SHARED:
        try:
            scan(api.iter_shared(max_pages))
        except Exception as exc:  # noqa: BLE001
            log.error("Could not list notes shared with you: %s", exc)
            degraded = True
    stats.scanned = len(ids)
    log.info("Found %d note(s) via API (%d shared with you; %d due).", len(ids), len(ids) - own, len(due))

    for note_id, meta in due:
        if budget <= 0:
            log.info("Work budget (%d) exhausted; %d note(s) deferred.", config.MAX_ITEMS, len(due) - stats.opened)
            break
        budget -= 1
        if lock is not None:
            try:
                lock.heartbeat()
            except Exception:  # noqa: BLE001
                pass
        label = config.note_label(note_id, meta["title"])
        stats.opened += 1
        try:
            body = blocks_to_markdown(api.content(meta["id"]), meta["id"])
            try:
                transcript = transcript_to_markdown(api.transcript(meta["id"]))
            except ApiError as exc:
                if not meta["shared_by"]:
                    raise
                # The sharer may not allow the transcript; keep the note body.
                log.info("No transcript for shared %s: %s", label, exc)
                transcript = ""
        except Exception as exc:  # noqa: BLE001
            log.error("API error for %s: %s", label, exc)
            stats.failed += 1
            degraded = True
            index.add(note_id, title=meta["title"], status=STATUS_RETRYABLE,
                      source_url=f"{MYNOTES}/{meta['id']}", host=meta["host"],
                      meeting_date=meta["start"].isoformat(timespec="minutes"),
                      last_outcome="api_error", last_error=str(exc)[:300])
            continue

        dest = _dest(meta, note_id)
        prev = index.get(note_id) or {}
        size, digest = _write(dest, render_note(meta, body, transcript))
        old = Path(prev.get("file") or "")
        if old.name and old.is_absolute() and old != dest and old.exists() and config.TRANSCRIPTS_DIR in old.parents:
            old.unlink()  # title/date changed: drop the old filename
        ended_recently = (meta["end"] or meta["start"]) > datetime.now().astimezone() - timedelta(days=3)
        status = STATUS_DOWNLOADED if (transcript or not ended_recently) else STATUS_NO_TRANSCRIPT
        index.add(note_id, title=meta["title"], status=status,
                  source_url=f"{MYNOTES}/{meta['id']}", host=meta["host"],
                  meeting_date=meta["start"].isoformat(timespec="minutes"), file=str(dest),
                  size=size, sha256=digest, content_version=CONTENT_VERSION,
                  has_transcript=bool(transcript),
                  last_outcome="downloaded", last_error="" if transcript else NO_TRANSCRIPT_NOTE)
        _remember(index, note_id, zoom_updated=meta["updated"])
        stats.downloaded += 1
        if transcript:
            stats.transcripts += 1
        else:
            stats.absent += 1
        try:
            shown = str(dest.relative_to(config.TRANSCRIPTS_DIR))
        except ValueError:
            shown = str(dest)
        log.info("Saved %s%s -> %s", label, " + transcript" if transcript else "", shown)

    index.mark_scan(last_run_at=datetime.now().isoformat(timespec="seconds"),
                    last_scanned_count=stats.scanned, last_downloaded=stats.downloaded)
    return 2 if degraded else 0
