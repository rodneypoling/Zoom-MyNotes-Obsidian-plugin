var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ZoomMyNotesSyncPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var path7 = __toESM(require("path"));

// src/deploy.ts
var fs5 = __toESM(require("fs"));
var path6 = __toESM(require("path"));

// src/platform.ts
var path = __toESM(require("path"));
function hostPlatform() {
  if (process.platform === "win32") return "win32";
  if (process.platform === "darwin") return "darwin";
  if (process.platform === "linux") return "linux";
  return "other";
}
function defaultBrowserChannel() {
  if (hostPlatform() === "win32") return "msedge";
  if (hostPlatform() === "darwin") return "chrome";
  return "";
}
function platformLabel() {
  switch (hostPlatform()) {
    case "win32":
      return "Windows";
    case "darwin":
      return "macOS";
    case "linux":
      return "Linux";
    default:
      return process.platform;
  }
}
function schedulerLabel() {
  switch (hostPlatform()) {
    case "win32":
      return "Task Scheduler";
    case "darwin":
      return "launchd (LaunchAgent)";
    case "linux":
      return "cron";
    default:
      return "background scheduler";
  }
}
function shellQuotePosix(value) {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}
function shellQuotePowerShell(value) {
  return `'${value.replace(/'/g, "''")}'`;
}
function venvPythonCandidates(root) {
  return [
    path.join(root, ".venv", "Scripts", "python.exe"),
    path.join(root, ".venv", "bin", "python3"),
    path.join(root, ".venv", "bin", "python")
  ];
}
function sanitizeJobName(name) {
  const cleaned = (name || "ZoomNotesSync").replace(/[^A-Za-z0-9._-]+/g, "-");
  return cleaned || "ZoomNotesSync";
}

// src/paths.ts
var fs = __toESM(require("fs"));
var path2 = __toESM(require("path"));
function expandPath(raw) {
  if (!raw) return "";
  return path2.normalize(raw.trim());
}
function pathExists(p) {
  try {
    return !!p && fs.existsSync(p);
  } catch {
    return false;
  }
}
function isDir(p) {
  try {
    return pathExists(p) && fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}
function isFile(p) {
  try {
    return pathExists(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}
function resolveSyncRoot(settings) {
  return expandPath(settings.syncRoot);
}
function resolvePython(settings) {
  const explicit = expandPath(settings.pythonPath);
  if (explicit && (isFile(explicit) || pathExists(explicit))) return explicit;
  const root = resolveSyncRoot(settings);
  if (root) {
    for (const c of venvPythonCandidates(root)) {
      if (isFile(c) || pathExists(c)) return c;
    }
  }
  return process.platform === "win32" ? "python" : "python3";
}
function resolveTranscriptsDir(settings, vaultPath) {
  const folder = (settings.outputFolder || "mynotes").replace(/^[\\/]+/, "");
  return path2.normalize(path2.join(vaultPath, folder));
}
function looksLikeSyncRoot(root) {
  if (!isDir(root)) return false;
  return isFile(path2.join(root, "sync.py")) && isFile(path2.join(root, "config.py")) && isFile(path2.join(root, "requirements.txt"));
}
function latestLogPath(root) {
  const logs = path2.join(root, "logs");
  if (!isDir(logs)) return null;
  let best = null;
  for (const name of fs.readdirSync(logs)) {
    if (!/^sync-\d{8}\.log$/i.test(name)) continue;
    const full = path2.join(logs, name);
    try {
      const st = fs.statSync(full);
      if (!best || st.mtimeMs > best.mtime) {
        best = { name: full, mtime: st.mtimeMs };
      }
    } catch {
    }
  }
  return best?.name ?? null;
}
function readTail(filePath, maxBytes = 6e3) {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length <= maxBytes) return buf.toString("utf8");
    return buf.subarray(buf.length - maxBytes).toString("utf8");
  } catch (e) {
    return `Could not read log: ${e instanceof Error ? e.message : String(e)}`;
  }
}

// src/provision.ts
var fs3 = __toESM(require("fs"));
var http = __toESM(require("http"));
var https = __toESM(require("https"));
var path4 = __toESM(require("path"));

// src/backendBundle.generated.ts
var BACKEND_FILES = {
  "sync.py": `"""Scheduled sync entry point.

Run every 30 minutes (via Task Scheduler / run.ps1). Loads the saved session,
scans Zoom notes, downloads transcripts not already in the index, and records
results. Expired sessions trigger interactive re-login in a separate browser
lifecycle, then a fresh sync session continues.

By default Playwright work runs in an isolated child process so hung Edge
teardown cannot pin the lock forever.

Exit codes:
  0 success
  1 hard failure
  2 degraded (partial failures / selector issues)
  3 skipped (lock held by healthy peer)

    python sync.py
    python sync.py --backfill # walk the whole list (load-more), bigger budgets
    python sync.py --worker   # internal: browser phase only (no lock)
"""

from __future__ import annotations

import logging
import os
import re
import subprocess
import sys
import time
import uuid
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

# \`--backfill\` must be visible before config reads the environment; the
# isolated worker child inherits it via os.environ.
if "--backfill" in sys.argv[1:]:
    os.environ["ZOOM_BACKFILL"] = "1"

import config  # noqa: E402
import lockfile
import login as login_module
import procs
import security
import zoom_notes
from index_store import (
    CONTENT_VERSION,
    STATUS_DOWNLOADED,
    STATUS_NO_TRANSCRIPT,
    STATUS_RETRYABLE,
    IndexCorruptError,
    IndexStore,
)
from zoom_notes import DownloadOutcome, OpenMismatchError

log = logging.getLogger("zoom_sync")

EXIT_OK = 0
EXIT_HARD = 1
EXIT_DEGRADED = 2
EXIT_LOCKED = 3


@dataclass
class RunStats:
    scanned: int = 0
    opened: int = 0
    downloaded: int = 0
    transcripts: int = 0
    absent: int = 0
    retryable: int = 0
    failed: int = 0
    skipped_known: int = 0
    selector_broken: int = 0
    orphans: int = 0

    def summary(self, index_size: int, code: int) -> str:
        return (
            f"scanned={self.scanned} opened={self.opened} downloaded={self.downloaded} "
            f"transcripts={self.transcripts} "
            f"absent={self.absent} retryable={self.retryable} selector_broken={self.selector_broken} "
            f"failed={self.failed} skipped_known={self.skipped_known} orphans={self.orphans} "
            f"index={index_size} exit={code}"
        )


def setup_logging() -> None:
    config.ensure_dirs()
    logfile = config.LOGS_DIR / f"sync-{datetime.now():%Y%m%d}.log"
    handlers = [logging.FileHandler(logfile, encoding="utf-8"), logging.StreamHandler(sys.stdout)]
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=handlers,
        force=True,
    )


_MONTH_ABBR = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}


_WEEKDAY_ABBR = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def _year_for(month: int, day: int, weekday: int, today) -> "date | None":
    """Zoom shows 'Friday Dec 12' with no year: pick the most recent year in which
    that date is not in the future and falls on that weekday (meetings are past).
    Falls back to the most recent non-future year if no weekday matches.
    """
    from datetime import date, timedelta

    latest = today + timedelta(days=1)  # time zones: allow "tomorrow"
    fallback = None
    for year in range(today.year, today.year - 8, -1):
        try:
            candidate = date(year, month, day)
        except ValueError:
            continue  # Feb 29 in a non-leap year
        if candidate > latest:
            continue
        if fallback is None:
            fallback = candidate
        if candidate.weekday() == weekday:
            return candidate
    return fallback


def _parse_meeting_date(
    note: zoom_notes.NoteRef, *, today: datetime | None = None
) -> datetime:
    """Best-effort calendar day for path/filename (date part only; time ignored).

    Prefer ISO yyyy-mm-dd in the title (Zoom often embeds it), then the list-row
    date text (e.g. 'Monday Jul 20, 13:58-14:51'), else today.
    """
    now = (today or datetime.now()).date()
    when = note.date or note.opened_date or ""
    for text in (note.title or "", when):
        m = re.search(r"(20\\d{2})-(\\d{2})-(\\d{2})", text)
        if m:
            try:
                return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            except ValueError:
                pass

    raw = when
    m = re.search(
        r"\\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\s+"
        r"(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+"
        r"(\\d{1,2})\\b",
        raw,
        re.IGNORECASE,
    )
    if m:
        day_found = _year_for(
            _MONTH_ABBR[m.group(2)[:3].lower()],
            int(m.group(3)),
            _WEEKDAY_ABBR[m.group(1)[:3].lower()],
            now,
        )
        if day_found is not None:
            return datetime(day_found.year, day_found.month, day_found.day)

    m = re.search(
        r"\\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
        r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|"
        r"Dec(?:ember)?)\\s+(\\d{1,2})(?:st|nd|rd|th)?"
        r"(?:,?\\s*)?(20\\d{2})?\\b",
        note.title or "",
        re.IGNORECASE,
    )
    if m:
        month = _MONTH_ABBR[m.group(1)[:3].lower()]
        day = int(m.group(2))
        year = int(m.group(3)) if m.group(3) else now.year
        try:
            return datetime(year, month, day)
        except ValueError:
            pass

    return datetime(now.year, now.month, now.day)


def _safe_name(note: zoom_notes.NoteRef, meeting_day: datetime | None = None) -> str:
    day = meeting_day or _parse_meeting_date(note)
    prefix = f"{day:%Y-%m-%d}"
    note_id = note.stable_id()
    if config.PRIVACY_FILENAMES:
        return f"{prefix}-{note_id}.md"
    slug = re.sub(r"[^A-Za-z0-9._-]+", "_", note.title).strip("_")[:80] or "note"
    return f"{prefix}-{slug}__{note_id}.md"


def _transcript_dest(note: zoom_notes.NoteRef) -> Path:
    """Month folder under TRANSCRIPTS_DIR: {yyyy-mm}/{yyyy-mm-dd}-{name}.md"""
    day = _parse_meeting_date(note)
    return config.TRANSCRIPTS_DIR / f"{day:%Y-%m}" / _safe_name(note, day)


def _note_ids(note: zoom_notes.NoteRef) -> list[str]:
    ids = [note.metadata_id()]
    if note.note_id:
        ids.append(note.note_id)
    sid = note.stable_id()
    if sid not in ids:
        ids.append(sid)
    return ids


def _is_due(note: zoom_notes.NoteRef, index: IndexStore) -> bool:
    return any(index.should_process(i) for i in _note_ids(note))


def _order_notes_for_processing(
    notes: list[zoom_notes.NoteRef], index: IndexStore, scope: str = ""
) -> list[zoom_notes.NoteRef]:
    """Process every due note first (newest-first), then optional backfill candidates.

    Never bury new top-of-list notes behind known ones \u2014 that interacted badly with
    STOP_AFTER_KNOWN and skipped fresh meetings.
    """
    due: list[zoom_notes.NoteRef] = []
    known: list[zoom_notes.NoteRef] = []
    for note in notes:
        if _is_due(note, index):
            due.append(note)
        else:
            known.append(note)

    # Among known-only tail, optionally rotate from watermark for future backfill
    # discovery logging; we do not open known notes unless should_process says so.
    marks = set(index.watermark_ids(scope))
    if marks and known:
        cut = None
        for i, note in enumerate(known):
            if note.metadata_id() in marks or note.stable_id() in marks:
                cut = i
                break
        if cut is not None and cut > 0:
            known = known[cut:] + known[:cut]
    return due + known


def _remove_relocated(index: IndexStore, note_id: str, dest: Path) -> None:
    """Delete this note's previous file when a re-sync saved it under a new path
    (e.g. a corrected meeting date), so the vault doesn't keep a stale duplicate.

    Only a file the index says this sync wrote, inside the transcripts folder and
    named with this note's id, is ever removed.
    """
    rec = index.get(note_id) or {}
    rel = rec.get("file") or ""
    if not rel:
        return
    old = Path(rel) if Path(rel).is_absolute() else config.BASE_DIR / rel
    try:
        old_res, dest_res = old.resolve(), dest.resolve()
        old_res.relative_to(config.TRANSCRIPTS_DIR.resolve())
    except (OSError, ValueError):
        return
    key = rec.get("id") or note_id
    ids = {note_id, key, *(rec.get("aliases") or [])}
    if old_res == dest_res or not any(f"__{i}." in old_res.name for i in ids if i):
        return
    try:
        if old_res.is_file():
            old_res.unlink()
            log.info("Removed previous copy at old path: %s", old_res.name)
    except OSError as exc:
        log.warning("Could not remove previous copy %s: %s", old_res.name, exc)


def _scan_scope(source: str, list_type: str) -> str:
    """Index scan-state key: "" for My Notes (original layout), else per list."""
    if source == zoom_notes.SOURCE_SHARED:
        return f"shared:{list_type or 'All types'}"
    return ""


def process_notes(
    page,
    index: IndexStore,
    lock: lockfile.LockHandle | None,
    stats: RunStats,
    *,
    source: str = zoom_notes.SOURCE_MY_NOTES,
    list_type: str = "",
) -> int:
    """Scan one list and download. Returns EXIT_OK or EXIT_DEGRADED.

    source="mynotes" walks the My Notes list (default). source="shared" walks
    Home > Shared with me, filtered to list_type ("" = all types).
    """
    shared = source == zoom_notes.SOURCE_SHARED
    scope = _scan_scope(source, list_type)
    if shared:
        where = f"Shared with me ({list_type or 'All types'})"
        if not zoom_notes.open_shared_list(page, list_type):
            log.info("%s: no notes listed.", where)
            return EXIT_OK
        notes = zoom_notes.collect_shared_notes(page, list_type)
        open_fn = zoom_notes.open_shared_note
    else:
        where = "My Notes"
        notes = zoom_notes.collect_notes(page, config.MAX_ITEMS, config.MAX_SCROLL_STEPS)
        open_fn = zoom_notes.open_note
    notes = _order_notes_for_processing(notes, index, scope)
    stats.scanned += len(notes)
    due_count = sum(1 for n in notes if _is_due(n, index))
    log.info("%s: found %d note(s) after scan/scroll (%d due).", where, len(notes), due_count)
    if shared and not notes:
        return EXIT_OK
    if not notes:
        if zoom_notes.is_logged_in(page):
            log.warning(
                "No meeting notes parsed while authenticated. "
                "Selectors may need updating (see zoom_notes.SELECTORS)."
            )
            zoom_notes.save_diagnostics(page, f"empty-list-{datetime.now():%H%M%S}")
            return EXIT_DEGRADED
        log.error("Not authenticated and no notes found.")
        return EXIT_HARD

    consecutive_known = 0
    work_budget = config.MAX_ITEMS
    degraded = False
    last_processed_ids: list[str] = []
    reached_end = True
    due_remaining = due_count

    for note in notes:
        if work_budget <= 0:
            log.info("Work budget (%d) exhausted; remaining notes deferred.", config.MAX_ITEMS)
            reached_end = False
            break

        if lock is not None:
            try:
                lock.heartbeat()
            except Exception:
                pass

        pre_ids = _note_ids(note)
        if not _is_due(note, index):
            consecutive_known += 1
            stats.skipped_known += 1
            last_processed_ids = pre_ids[:3]
            # Only stop early when no due notes remain later in the queue.
            if due_remaining <= 0 and consecutive_known >= config.STOP_AFTER_KNOWN:
                log.info("Hit %d consecutive known notes; stopping scan.", consecutive_known)
                break
            continue

        due_remaining = max(0, due_remaining - 1)
        label = config.note_label(note.metadata_id(), note.title)
        log.info("Processing due note %s", label)
        try:
            open_fn(page, note)
        except OpenMismatchError as exc:
            log.error("Open mismatch for %s: %s", label, exc)
            stats.failed += 1
            degraded = True
            consecutive_known = 0
            work_budget -= 1
            zoom_notes._dismiss_menu(page)
            zoom_notes.save_diagnostics(page, f"mismatch-{note.metadata_id()}")
            index.add(
                note.metadata_id(),
                title=note.title,
                status=STATUS_RETRYABLE,
                host=note.host,
                meeting_date=note.date or note.opened_date,
                last_outcome="open_mismatch",
                last_error=str(exc)[:300],
            )
            continue
        except Exception as exc:  # noqa: BLE001
            log.error("Failed to open note %s: %s", label, exc)
            stats.failed += 1
            degraded = True
            consecutive_known = 0
            work_budget -= 1
            zoom_notes._dismiss_menu(page)
            index.add(
                note.metadata_id(),
                title=note.title,
                status=STATUS_RETRYABLE,
                host=note.host,
                meeting_date=note.date or note.opened_date,
                last_outcome="open_error",
                last_error=str(exc)[:300],
            )
            continue

        stats.opened += 1
        work_budget -= 1
        note_id = note.stable_id()
        meta_id = note.metadata_id()
        aliases = [a for a in _note_ids(note) if a != note_id]
        last_processed_ids = _note_ids(note)[:3]

        if not index.should_process(note_id) and not index.should_process(meta_id):
            log.info("Already have %s (resolved). Skipping.", label)
            # Same note reached via another list/id (e.g. a different shared
            # filter): record the alias so it isn't reopened on every run.
            if meta_id != note_id:
                index.add_alias(note_id, meta_id)
            consecutive_known += 1
            stats.skipped_known += 1
            if consecutive_known >= config.STOP_AFTER_KNOWN:
                break
            continue

        consecutive_known = 0
        dest = _transcript_dest(note)
        try:
            result = zoom_notes.download_transcript(page, dest)
        except Exception as exc:  # noqa: BLE001
            log.error("Download error for %s: %s", label, exc)
            stats.failed += 1
            degraded = True
            index.add(
                note_id,
                title=note.title,
                status=STATUS_RETRYABLE,
                source_url=note.url,
                host=note.host,
                meeting_date=note.date or note.opened_date,
                aliases=aliases,
                last_outcome="error",
                last_error=str(exc)[:300],
            )
            continue

        if result.outcome == DownloadOutcome.DOWNLOADED:
            _remove_relocated(index, note_id, dest)
            try:
                rel = str(dest.relative_to(config.BASE_DIR))
            except ValueError:
                rel = str(dest)
            index.add(
                note_id,
                title=note.title,
                status=STATUS_DOWNLOADED,
                source_url=note.url,
                host=note.host,
                meeting_date=note.date or note.opened_date,
                file=rel,
                aliases=aliases,
                size=result.size,
                sha256=result.sha256,
                last_outcome="downloaded",
                content_version=CONTENT_VERSION,
                has_transcript=result.has_transcript,
            )
            stats.downloaded += 1
            if result.has_transcript:
                stats.transcripts += 1
            try:
                shown = str(dest.relative_to(config.TRANSCRIPTS_DIR))
            except ValueError:
                shown = str(dest)
            log.info(
                "Saved note content%s: %s -> %s",
                " + transcript" if result.has_transcript else "",
                label,
                shown,
            )
        elif result.outcome == DownloadOutcome.ABSENT:
            index.add(
                note_id,
                title=note.title,
                status=STATUS_NO_TRANSCRIPT,
                source_url=note.url,
                host=note.host,
                meeting_date=note.date or note.opened_date,
                aliases=aliases,
                last_outcome="absent",
                last_error=result.error,
            )
            stats.absent += 1
            log.info(
                "No transcript for %s; backoff scheduled. (%s)",
                label,
                (result.error or "")[:200],
            )
        elif result.outcome == DownloadOutcome.SELECTOR_BROKEN:
            index.add(
                note_id,
                title=note.title,
                status=STATUS_RETRYABLE,
                source_url=note.url,
                host=note.host,
                meeting_date=note.date or note.opened_date,
                aliases=aliases,
                last_outcome="selector_broken",
                last_error=result.error,
            )
            stats.selector_broken += 1
            degraded = True
            log.warning("Selector issue for %s: %s", label, result.error)
            zoom_notes.save_diagnostics(page, f"selector-{note.metadata_id()}")
        else:
            index.add(
                note_id,
                title=note.title,
                status=STATUS_RETRYABLE,
                source_url=note.url,
                host=note.host,
                meeting_date=note.date or note.opened_date,
                aliases=aliases,
                last_outcome="retryable",
                last_error=result.error,
            )
            stats.retryable += 1
            degraded = True
            log.warning("Retryable download issue for %s: %s", label, result.error)

    # Persist watermark so the next run can continue deeper into history.
    top_ids = [n.metadata_id() for n in notes[:5]]
    index.mark_scan(
        scope=scope,
        last_run_at=datetime.now().isoformat(timespec="seconds"),
        watermark_ids=last_processed_ids or top_ids,
        last_top_ids=top_ids,
        reached_end=reached_end and consecutive_known >= config.STOP_AFTER_KNOWN,
        last_scanned_count=len(notes),
        last_downloaded=stats.downloaded,
    )
    return EXIT_DEGRADED if degraded else EXIT_OK


def _worse_exit(a: int, b: int) -> int:
    """Combine per-list exit codes: hard failure > degraded > ok."""
    rank = {EXIT_OK: 0, EXIT_DEGRADED: 1, EXIT_HARD: 2}
    return a if rank.get(a, 0) >= rank.get(b, 0) else b


def ensure_authenticated(session: procs.BrowserSession) -> procs.BrowserSession:
    """Ensure session is authenticated. May stop and replace the session."""
    page = session.page
    page.goto(config.NOTES_URL, wait_until="domcontentloaded")
    page.wait_for_timeout(3000)
    if zoom_notes.is_logged_in(page):
        return session

    log.warning("Session expired or missing. Launching interactive login...")
    session.stop()

    if not login_module.interactive_login():
        raise RuntimeError("Interactive login failed or timed out.")

    run_token = f"zoom-sync-{uuid.uuid4().hex}"
    session = procs.BrowserSession(
        headless=config.HEADLESS,
        run_token=run_token,
        process_names=config.browser_process_names(),
        launch_kwargs=config.launch_kwargs(headless=config.HEADLESS),
        new_context_fn=config.new_context,
        use_saved_state=True,
    )
    session.start()
    page = session.page
    page.goto(config.NOTES_URL, wait_until="domcontentloaded")
    page.wait_for_timeout(3000)
    if not zoom_notes.is_logged_in(page):
        raise RuntimeError("Still not authenticated after interactive login.")
    return session


def run_browser_phase(lock: lockfile.LockHandle | None = None) -> int:
    """Browser + index work. Used in-process or as an isolated worker child."""
    stats = RunStats()
    code = EXIT_OK
    session = None

    try:
        index = IndexStore.load(config.INDEX_FILE, backoff_hours=config.absent_backoff_hours())
    except IndexCorruptError as exc:
        log.error("%s", exc)
        return EXIT_HARD

    missing = index.reconcile_files(config.BASE_DIR)
    if missing:
        log.warning("Reconcile: %d downloaded record(s) missing files; will retry.", len(missing))

    requeued = index.requeue_false_absents()
    if requeued:
        log.info(
            "Re-queued %d note(s) previously marked no-transcript (likely menu/UI miss).",
            requeued,
        )

    backfill = index.requeue_pre_transcript()
    if backfill:
        log.info(
            "Re-queued %d already-downloaded note(s) to regenerate in the current layout.",
            backfill,
        )

    orphans = index.find_orphan_files(config.TRANSCRIPTS_DIR, config.BASE_DIR)
    stats.orphans = len(orphans)
    if orphans:
        preview = ", ".join(orphans[:5])
        more = f" (+{len(orphans) - 5} more)" if len(orphans) > 5 else ""
        log.warning("Orphan transcript file(s) not in index: %s%s", preview, more)

    try:
        run_token = f"zoom-sync-{uuid.uuid4().hex}"
        session = procs.BrowserSession(
            headless=config.HEADLESS,
            run_token=run_token,
            process_names=config.browser_process_names(),
            launch_kwargs=config.launch_kwargs(headless=config.HEADLESS),
            new_context_fn=config.new_context,
            use_saved_state=True,
        )
        session.start()
        session = ensure_authenticated(session)
        code = process_notes(session.page, index, lock, stats)

        if config.INCLUDE_SHARED and code != EXIT_HARD:
            for list_type in config.shared_types() or [""]:
                try:
                    shared_code = process_notes(
                        session.page,
                        index,
                        lock,
                        stats,
                        source=zoom_notes.SOURCE_SHARED,
                        list_type=list_type,
                    )
                except Exception as exc:  # noqa: BLE001
                    log.exception(
                        "Shared with me (%s) failed: %s", list_type or "All types", exc
                    )
                    zoom_notes.save_diagnostics(session.page, "shared-list-error")
                    shared_code = EXIT_DEGRADED
                code = _worse_exit(code, shared_code)

        try:
            if session.context is not None:
                config.save_storage_state(session.context)
                log.info("Session state refreshed.")
        except Exception as exc:  # noqa: BLE001
            log.warning("Could not refresh storage state: %s", exc)

    except Exception as exc:  # noqa: BLE001
        log.exception("Sync failed: %s", exc)
        code = EXIT_HARD
    finally:
        if session is not None:
            try:
                session.stop()
            except Exception:
                pass
        try:
            idx_count = IndexStore.load(config.INDEX_FILE).count if config.INDEX_FILE.exists() else 0
        except Exception:
            idx_count = -1
        log.info("Run summary: %s", stats.summary(idx_count, code))
        _touch_sync_stamp(code, stats)

    return code


def _touch_sync_stamp(code: int, stats: RunStats) -> None:
    """Write a root-level stamp so IDE/OpenCode file trees notice external writes.

    data/ is gitignored and often poorly watched; a small root file change is a
    reliable FS event for UIs that cache the tree until restart.
    """
    try:
        stamp = config.BASE_DIR / ".last-sync"
        stamp.write_text(
            f"{datetime.now().isoformat(timespec='seconds')} exit={code} "
            f"downloaded={stats.downloaded} scanned={stats.scanned}\\n",
            encoding="utf-8",
        )
    except OSError:
        pass


def _run_isolated_worker(lock: lockfile.LockHandle) -> int:
    """Spawn a child process for Playwright work; kill the tree on timeout."""
    cmd = [sys.executable, str(Path(__file__).resolve()), "--worker"]
    log.info("Starting isolated browser worker: %s", " ".join(cmd))
    creationflags = 0
    if os.name == "nt":
        # New process group so we can kill the tree.
        creationflags = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)

    env = os.environ.copy()
    env["ZOOM_SYNC_WORKER"] = "1"
    # Child must not re-enter isolation.
    env["ZOOM_WORKER_ISOLATION"] = "0"

    proc = subprocess.Popen(
        cmd,
        cwd=str(config.BASE_DIR),
        env=env,
        creationflags=creationflags,
    )
    deadline = time.time() + config.WORKER_TIMEOUT_SECONDS
    try:
        while True:
            try:
                lock.heartbeat()
            except Exception:
                pass
            rc = proc.poll()
            if rc is not None:
                log.info("Browser worker exited with code %s", rc)
                return int(rc)
            if time.time() >= deadline:
                log.error(
                    "Browser worker timed out after %ss; killing process tree.",
                    config.WORKER_TIMEOUT_SECONDS,
                )
                procs.kill_process_tree(proc.pid)
                try:
                    proc.wait(timeout=15)
                except Exception:
                    pass
                return EXIT_HARD
            time.sleep(2)
    except Exception:
        procs.kill_process_tree(proc.pid)
        raise


def run(*, worker: bool = False) -> int:
    setup_logging()
    log.info("=== Zoom notes sync starting%s ===", " (worker)" if worker else "")
    if config.BACKFILL and not worker:
        log.info(
            "Backfill mode: max_items=%d max_scroll_steps=%d stop_after_known=%d",
            config.MAX_ITEMS,
            config.MAX_SCROLL_STEPS,
            config.STOP_AFTER_KNOWN,
        )

    try:
        config.validate_config()
        config.ensure_dirs()
        config.prune_old_logs()
        if config.APPLY_ACLS:
            acl_paths = [
                config.STORAGE_STATE,
                config.DATA_DIR,
                config.LOGS_DIR,
                config.DIAGNOSTICS_DIR,
            ]
            # Do not lock down an external vault/share (e.g. Obsidian under OneDrive).
            try:
                config.TRANSCRIPTS_DIR.resolve().relative_to(config.DATA_DIR.resolve())
                acl_paths.append(config.TRANSCRIPTS_DIR)
            except ValueError:
                pass
            security.apply_user_only_acls(acl_paths)
    except ValueError as exc:
        log.error("Configuration error: %s", exc)
        return EXIT_HARD

    # Worker child: parent already holds the lock.
    if worker:
        code = run_browser_phase(lock=None)
        log.info("=== Zoom notes sync finished (exit %d) ===", code)
        return code

    lock = lockfile.acquire(config.LOCK_FILE, stale_minutes=config.LOCK_STALE_MINUTES)
    if lock is None:
        log.warning("Another healthy run holds the lock; exiting.")
        return EXIT_LOCKED

    code = EXIT_OK
    try:
        if config.WORKER_ISOLATION:
            code = _run_isolated_worker(lock)
        else:
            code = run_browser_phase(lock)
    except Exception as exc:  # noqa: BLE001
        log.exception("Sync failed: %s", exc)
        code = EXIT_HARD
    finally:
        lock.release()
        log.info("=== Zoom notes sync finished (exit %d) ===", code)

    return code


if __name__ == "__main__":
    is_worker = "--worker" in sys.argv[1:]
    sys.exit(run(worker=is_worker))
`,
  "login.py": '"""Interactive login for Zoom Notes.\n\nRun this once (or whenever the session expires) to open a real browser window,\nlog in manually, and persist the authenticated session to `storage_state.json`.\n\n    python login.py\n\nIt is also imported by `sync.py` to drive the auto re-auth flow when a\nscheduled run detects an expired session.\n"""\n\nfrom __future__ import annotations\n\nimport sys\nimport time\nimport uuid\n\nfrom playwright.sync_api import Error as PWError\n\nimport config\nimport procs\nimport zoom_notes\n\n\ndef _logged_in_page(context):\n    """Return the first open page/tab that looks authenticated, else None."""\n    for pg in list(context.pages):\n        try:\n            if zoom_notes.is_logged_in(pg):\n                return pg\n        except PWError:\n            continue\n    return None\n\n\ndef interactive_login(wait_seconds: int = None) -> bool:\n    """Open a visible browser, let the user sign in, and save the session.\n\n    Returns True if login succeeded and the session was saved. Owns its browser\n    lifecycle completely; callers must not hold another Playwright Edge session\n    open while this runs.\n    """\n    wait_seconds = wait_seconds if wait_seconds is not None else config.LOGIN_WAIT_SECONDS\n    config.ensure_dirs()\n    config.validate_config()\n\n    run_token = f"zoom-login-{uuid.uuid4().hex}"\n    session = procs.BrowserSession(\n        headless=False,\n        run_token=run_token,\n        process_names=config.browser_process_names(),\n        launch_kwargs=config.launch_kwargs(headless=False),\n        new_context_fn=config.new_context,\n        use_saved_state=True,\n    )\n\n    try:\n        session.start()\n        context = session.context\n        page = session.page\n\n        print(f"Opening {config.redact_url(config.NOTES_URL)} ...", flush=True)\n        try:\n            page.goto(config.NOTES_URL, wait_until="domcontentloaded")\n        except PWError as exc:\n            print(f"Initial navigation warning: {exc}", flush=True)\n\n        print("Please complete the sign-in in the browser window.", flush=True)\n        print(f"Waiting up to {wait_seconds}s for the notes list to appear...", flush=True)\n\n        # Let redirects settle before auth checks.\n        time.sleep(5)\n\n        deadline = time.time() + wait_seconds\n        authed_page = None\n        last_report = 0.0\n        while time.time() < deadline:\n            if not context.pages:\n                print("  [info] no tabs open; reopening notes page...", flush=True)\n                try:\n                    newp = context.new_page()\n                    newp.goto(config.NOTES_URL, wait_until="domcontentloaded")\n                except PWError as exc:\n                    print(f"  [info] reopen failed: {exc}", flush=True)\n                    time.sleep(2)\n                    continue\n\n            authed_page = _logged_in_page(context)\n            if authed_page is not None:\n                break\n\n            now = time.time()\n            if now - last_report > 10:\n                urls = []\n                for pg in list(context.pages):\n                    try:\n                        urls.append(config.redact_url(pg.url))\n                    except PWError:\n                        pass\n                print(f"  [waiting] open tabs: {urls}", flush=True)\n                last_report = now\n            time.sleep(2)\n\n        logged_in = authed_page is not None\n        if logged_in:\n            time.sleep(2)\n            try:\n                config.save_storage_state(context)\n                print(\n                    f"Login successful (url: {config.redact_url(authed_page.url)}). "\n                    f"Session saved to {config.STORAGE_STATE}",\n                    flush=True,\n                )\n            except PWError as exc:\n                logged_in = False\n                print(f"Session save failed: {exc}", flush=True)\n        else:\n            print("Timed out / no authenticated tab. Session NOT saved.", flush=True)\n\n        return logged_in\n    finally:\n        session.stop()\n\n\nif __name__ == "__main__":\n    try:\n        ok = interactive_login()\n    except Exception as exc:  # noqa: BLE001\n        print(f"Login failed: {exc}", flush=True)\n        ok = False\n    sys.exit(0 if ok else 1)\n',
  "config.py": `"""Central configuration for the Zoom Notes transcript sync.

All tunables live here so the rest of the code stays declarative. Paths are
resolved relative to this file so the scripts work regardless of the current
working directory (important when launched from Task Scheduler).
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path
from typing import List
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent

# --- Target ---------------------------------------------------------------
_DEFAULT_NOTES_URL = "https://docs.zoom.us/notes?from=client"
NOTES_URL = os.environ.get("ZOOM_NOTES_URL", _DEFAULT_NOTES_URL)

# Hostnames allowed for automated navigation (authenticated browser).
# mynotes.zoom.us is the viewer a shared "My Notes" note opens in (a pop-up).
_DEFAULT_ALLOWED_HOSTS = ("docs.zoom.us", "mynotes.zoom.us")
ALLOWED_HOSTS = tuple(
    h.strip().lower()
    for h in os.environ.get("ZOOM_ALLOWED_HOSTS", ",".join(_DEFAULT_ALLOWED_HOSTS)).split(",")
    if h.strip()
)

# Substring that indicates we were bounced to a sign-in page (not logged in).
SIGNIN_URL_MARKERS = ("/signin", "zoom.us/signin", "/oauth", "/saml")

# --- Filesystem -----------------------------------------------------------
STORAGE_STATE = BASE_DIR / "storage_state.json"
DATA_DIR = Path(os.environ.get("ZOOM_DATA_DIR", str(BASE_DIR / "data")))
# Transcript destination (may live outside the repo, e.g. an Obsidian vault).
# Override with ZOOM_TRANSCRIPTS_DIR. Index/backoff stay under DATA_DIR.
_DEFAULT_TRANSCRIPTS_DIR = str(BASE_DIR / "mynotes")
TRANSCRIPTS_DIR = Path(
    os.environ.get("ZOOM_TRANSCRIPTS_DIR", _DEFAULT_TRANSCRIPTS_DIR)
)
INDEX_FILE = DATA_DIR / "index.json"
LOGS_DIR = Path(os.environ.get("ZOOM_LOGS_DIR", str(BASE_DIR / "logs")))
DIAGNOSTICS_DIR = LOGS_DIR / "diagnostics"
LOCK_FILE = BASE_DIR / "sync.lock"

# --- Browser --------------------------------------------------------------
# Use an installed, IT-approved browser instead of Playwright's bundled
# Chromium (which may be blocked by security policy). Valid channels:
# "msedge", "chrome", "chrome-beta", "msedge-beta", etc. Set to "" (empty)
# to fall back to Playwright's bundled Chromium (requires \`playwright install\`).
# Prefer real desktop browsers: Edge (Windows), Chrome (macOS), Chromium (Linux).
if os.name == "nt":
    _DEFAULT_CHANNEL = "msedge"
elif sys.platform == "darwin":
    _DEFAULT_CHANNEL = "chrome"
else:
    _DEFAULT_CHANNEL = ""
# Empty env var must fall through to default (os.environ.get("", default) returns "").
_raw_channel = os.environ.get("ZOOM_BROWSER_CHANNEL")
BROWSER_CHANNEL = _DEFAULT_CHANNEL if _raw_channel is None or _raw_channel.strip() == "" else _raw_channel.strip()


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "t", "yes", "y", "on")


def _env_int(name: str, default: int, *, minimum: int | None = None, maximum: int | None = None) -> int:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        value = default
    else:
        try:
            value = int(raw.strip())
        except ValueError as exc:
            raise ValueError(f"{name} must be an integer, got {raw!r}") from exc
    if minimum is not None and value < minimum:
        raise ValueError(f"{name} must be >= {minimum}, got {value}")
    if maximum is not None and value > maximum:
        raise ValueError(f"{name} must be <= {maximum}, got {value}")
    return value


def launch_kwargs(headless: bool) -> dict:
    """Build chromium.launch kwargs, honoring the configured browser channel."""
    kwargs: dict = {"headless": headless}
    if BROWSER_CHANNEL:
        kwargs["channel"] = BROWSER_CHANNEL
    args = [
        "--disable-dev-shm-usage",
        "--no-default-browser-check",
        "--disable-blink-features=AutomationControlled",
    ]
    # macOS: avoid background throttling that stalls Zoom\u2019s SPA in automation.
    if sys.platform == "darwin":
        args.extend(
            [
                "--disable-background-timer-throttling",
                "--disable-backgrounding-occluded-windows",
                "--disable-renderer-backgrounding",
            ]
        )
    kwargs["args"] = args
    return kwargs


def new_context(browser, use_saved_state: bool = True):
    """Create a non-persistent context, loading the saved session if present.

    Non-persistent contexts use a throwaway profile, avoiding the profile-lock
    problems that plague persistent contexts on Windows. The authenticated
    session is carried via STORAGE_STATE instead.
    """
    # Note: downloads_path is only valid on launch_persistent_context, not new_context.
    # File downloads are saved via page.expect_download() + download.save_as(...).
    kwargs: dict = {
        "accept_downloads": True,
        "viewport": {"width": 1400, "height": 900},
        "locale": "en-US",
        # Required for Zoom "Copy page content" \u2192 clipboard workflow.
        "permissions": ["clipboard-read", "clipboard-write"],
    }
    if use_saved_state and STORAGE_STATE.exists():
        kwargs["storage_state"] = str(STORAGE_STATE)
    ctx = browser.new_context(**kwargs)
    ctx.set_default_navigation_timeout(NAV_TIMEOUT_MS)
    ctx.set_default_timeout(ACTION_TIMEOUT_MS)
    for host in ALLOWED_HOSTS:
        try:
            ctx.grant_permissions(
                ["clipboard-read", "clipboard-write"],
                origin=f"https://{host}",
            )
        except Exception:
            pass
    return ctx


def save_storage_state(context) -> None:
    """Atomically persist the browser storage state."""
    STORAGE_STATE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STORAGE_STATE.with_suffix(STORAGE_STATE.suffix + ".tmp")
    bak = STORAGE_STATE.with_suffix(STORAGE_STATE.suffix + ".bak")
    context.storage_state(path=str(tmp))
    if STORAGE_STATE.exists():
        try:
            if bak.exists():
                bak.unlink()
            STORAGE_STATE.replace(bak)
        except OSError:
            pass
    tmp.replace(STORAGE_STATE)


def validate_notes_url(url: str = None, *, name: str = "ZOOM_NOTES_URL") -> str:
    """Validate a list URL is https and on an allowed Zoom host. Returns the URL."""
    candidate = (url if url is not None else NOTES_URL).strip()
    parsed = urlparse(candidate)
    if parsed.scheme.lower() != "https":
        raise ValueError(f"{name} must be https, got scheme={parsed.scheme!r}")
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_HOSTS:
        raise ValueError(
            f"{name} host {host!r} is not allowed; allowed={list(ALLOWED_HOSTS)}"
        )
    return candidate


def browser_process_names() -> List[str]:
    """Process image names used by the configured channel (for scoped cleanup)."""
    channel = (BROWSER_CHANNEL or "").lower()
    if os.name == "nt":
        if channel.startswith("msedge"):
            return ["msedge.exe"]
        if channel.startswith("chrome"):
            return ["chrome.exe"]
        return ["chrome.exe", "chromium.exe"]
    # macOS / Linux process names (for pgrep/pkill token cleanup)
    if channel.startswith("msedge") or channel.startswith("edge"):
        return ["Microsoft Edge", "msedge"]
    if channel.startswith("chrome"):
        return ["Google Chrome", "chrome"]
    return ["Chromium", "chrome", "chromium"]


# --- Behaviour ------------------------------------------------------------
# Run headless during scheduled syncs. Re-auth temporarily forces a headed
# window regardless of this value.
HEADLESS = _env_bool("ZOOM_HEADLESS", True)

# Backfill mode (ZOOM_BACKFILL=1 or \`sync.py --backfill\`): walk the whole notes
# list, clicking the list's load-more control, and raise the per-run budgets.
# Explicit ZOOM_* values below still win over these backfill defaults.
BACKFILL = _env_bool("ZOOM_BACKFILL", False)

# Max note open/download attempts per run (work budget, not visibility ceiling).
MAX_ITEMS = _env_int("ZOOM_MAX_ITEMS", 100 if BACKFILL else 25, minimum=1, maximum=500)

# Stop scanning after this many consecutive already-known notes once the list
# end has been reached (or scroll produces no new rows).
STOP_AFTER_KNOWN = _env_int(
    "ZOOM_STOP_AFTER_KNOWN", 100 if BACKFILL else 3, minimum=1, maximum=100
)

# Max scroll / load-more steps while collecting/scanning the notes list.
MAX_SCROLL_STEPS = _env_int(
    "ZOOM_MAX_SCROLL_STEPS", 200 if BACKFILL else 30, minimum=0, maximum=500
)

# Hard ceiling on list rows read per scan (safety valve, not a page size).
MAX_LIST_ROWS = _env_int("ZOOM_MAX_LIST_ROWS", 2000, minimum=50, maximum=20000)

# Optional CSS/Playwright selector for the notes list's "load more" control,
# tried before the built-in candidates (e.g. 'button[aria-label="Load more"]').
LOAD_MORE_SELECTOR = (os.environ.get("ZOOM_LOAD_MORE_SELECTOR") or "").strip()

# --- "Shared with me" -------------------------------------------------------
# Also sync notes other people shared with you (Home > "Shared with me" at
# docs.zoom.us/shared): meeting summaries from calls someone else hosted, and
# My Notes they shared. Off by default. Shared summaries usually have no
# downloadable transcript, so only the summary content is saved for those.
INCLUDE_SHARED = _env_bool("ZOOM_INCLUDE_SHARED", False)
_DEFAULT_SHARED_URL = "https://docs.zoom.us/shared"
SHARED_URL = os.environ.get("ZOOM_SHARED_URL", _DEFAULT_SHARED_URL)

# Which "Select file type" filters to walk on the Shared with me list, in order
# (comma-separated, matched against the filter's option labels). Empty means
# "All types" in one pass (includes plain docs, not just meeting notes).
_DEFAULT_SHARED_TYPES = "Meeting summaries,My Notes"


def shared_types() -> List[str]:
    raw = os.environ.get("ZOOM_SHARED_TYPES")
    if raw is None:
        raw = _DEFAULT_SHARED_TYPES
    return [t.strip() for t in raw.split(",") if t.strip()]

# Timeouts (milliseconds).
NAV_TIMEOUT_MS = _env_int("ZOOM_NAV_TIMEOUT_MS", 45000, minimum=1000)
ACTION_TIMEOUT_MS = _env_int("ZOOM_ACTION_TIMEOUT_MS", 20000, minimum=1000)
DOWNLOAD_TIMEOUT_MS = _env_int("ZOOM_DOWNLOAD_TIMEOUT_MS", 60000, minimum=1000)

# How long (seconds) to wait for the human to finish logging in during the
# interactive re-auth flow.
LOGIN_WAIT_SECONDS = _env_int("ZOOM_LOGIN_WAIT_SECONDS", 300, minimum=30, maximum=3600)

# Treat a lock file older than this many minutes (by heartbeat) as stale.
LOCK_STALE_MINUTES = _env_int("ZOOM_LOCK_STALE_MINUTES", 25, minimum=1, maximum=240)

# Log retention and privacy.
LOG_RETENTION_DAYS = _env_int("ZOOM_LOG_RETENTION_DAYS", 30, minimum=1, maximum=3650)
LOG_TITLES = _env_bool("ZOOM_LOG_TITLES", False)
APPLY_ACLS = _env_bool("ZOOM_APPLY_ACLS", True)
# New downloads only: omit title from filename (date prefix + id only; existing untouched).
PRIVACY_FILENAMES = _env_bool("ZOOM_PRIVACY_FILENAMES", False)
# Require opened-note title to match before downloading (hard fail on clear mismatch).
STRICT_OPEN_VERIFY = _env_bool("ZOOM_STRICT_OPEN_VERIFY", True)
# Run Playwright work in a child process so hung Edge can be killed as a tree.
WORKER_ISOLATION = _env_bool("ZOOM_WORKER_ISOLATION", True)
# Max seconds the parent waits for the browser worker (includes login wait headroom).
WORKER_TIMEOUT_SECONDS = _env_int(
    "ZOOM_WORKER_TIMEOUT_SECONDS", 3600 if BACKFILL else 1200, minimum=60, maximum=7200
)

# Absent-transcript backoff schedule in hours (comma-separated).
_DEFAULT_BACKOFF_HOURS = "6,24,72,168"


def absent_backoff_hours() -> List[int]:
    raw = os.environ.get("ZOOM_ABSENT_BACKOFF_HOURS", _DEFAULT_BACKOFF_HOURS)
    hours: List[int] = []
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        value = int(part)
        if value < 1:
            raise ValueError("ZOOM_ABSENT_BACKOFF_HOURS values must be >= 1")
        hours.append(value)
    if not hours:
        hours = [6, 24, 72, 168]
    return hours


def ensure_dirs() -> None:
    """Create the runtime directories if they don't exist yet."""
    TRANSCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    DIAGNOSTICS_DIR.mkdir(parents=True, exist_ok=True)


def redact_url(url: str) -> str:
    """Strip query string and fragment from a URL for safe logging."""
    if not url:
        return ""
    try:
        parsed = urlparse(url)
        host = parsed.netloc or ""
        path = parsed.path or ""
        return f"{parsed.scheme}://{host}{path}" if parsed.scheme else f"{host}{path}"
    except Exception:
        return re.sub(r"[?#].*$", "", url)


def note_label(note_id: str, title: str = "") -> str:
    """Human-readable log label; titles are opt-in via ZOOM_LOG_TITLES."""
    if LOG_TITLES and title:
        return f"{note_id} ({title})"
    return note_id


def validate_config() -> None:
    """Validate configuration early; raise ValueError on bad values."""
    validate_notes_url(NOTES_URL)
    if INCLUDE_SHARED:
        validate_notes_url(SHARED_URL, name="ZOOM_SHARED_URL")
    # Touch validated ints already parsed at import; re-check backoff.
    absent_backoff_hours()
    if not ALLOWED_HOSTS:
        raise ValueError("ZOOM_ALLOWED_HOSTS must list at least one host")


def prune_old_logs(directory: Path = None, retention_days: int = None) -> int:
    """Delete dated log files older than retention. Returns number removed."""
    import time

    directory = directory or LOGS_DIR
    retention_days = LOG_RETENTION_DAYS if retention_days is None else retention_days
    if not directory.exists():
        return 0
    cutoff = time.time() - (retention_days * 86400)
    removed = 0
    patterns = ("sync-*.log", "run-*.log")
    for pattern in patterns:
        for path in directory.glob(pattern):
            try:
                if path.is_file() and path.stat().st_mtime < cutoff:
                    path.unlink(missing_ok=True)
                    removed += 1
            except OSError:
                continue
    # Cap diagnostics to newest 20 files.
    try:
        diags = sorted(
            DIAGNOSTICS_DIR.glob("*"),
            key=lambda p: p.stat().st_mtime if p.exists() else 0,
            reverse=True,
        )
        for stale in diags[20:]:
            try:
                stale.unlink(missing_ok=True)
            except OSError:
                pass
    except OSError:
        pass
    return removed
`,
  "zoom_notes.py": `"""Playwright page helpers for the Zoom Notes (docs.zoom.us/notes) UI.

Workflow:
  1. Open My Notes list at docs.zoom.us/notes
  2. Open each note
  3. Top-right \u22EE menu \u2192 Export \u2192 "Markdown (.md)" (the note as Markdown);
     falls back to \u22EE \u2192 "Copy page content" (plain text) if the export fails
  4. Top-right \u22EE menu \u2192 "Download transcript" (the raw transcript, when available)
  5. Save one .md file: the note on top, the transcript tidied into a
     "## Transcript" section at the bottom

Optionally (ZOOM_INCLUDE_SHARED=1) the same capture runs over Home >
"Shared with me" (docs.zoom.us/shared): that list is a virtualized table,
filtered by file type, and each row opens as its own /doc/<id> page, so the
list is reopened for every note.

Selectors are centralized and role/text based where possible.
"""

from __future__ import annotations

import hashlib
import logging
import re
import time
import uuid
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import List, Optional, Sequence, Set
from urllib.parse import urlparse

from playwright.sync_api import (
    Error as PWError,
    Locator,
    Page,
    TimeoutError as PWTimeoutError,
)

import config

_log = logging.getLogger("zoom_sync")

# --- Tunable selectors ----------------------------------------------------
SELECTORS = {
    "app_ready": [
        'text=My Notes',
        'button:has-text("Import")',
        'text=Shared folders',
    ],
    "notes_pane_hints": [
        'text=My Notes',
    ],
    "note_items": [
        '[role="listitem"]',
        '[data-testid="note-list-item"]',
    ],
    "kebab": [
        'button[aria-label="More"]',
        'button[aria-label*="More" i]',
        'button[aria-label*="more" i]',
        'button[aria-label*="options" i]',
        'button[aria-label*="Page options" i]',
        'button[aria-haspopup="menu"]',
        'button[data-testid*="more" i]',
        'button[data-testid*="menu" i]',
    ],
    "copy_page_content": [
        '[role="menuitem"]:has-text("Copy page content")',
        '[role="menuitem"]:has-text("Copy Page Content")',
        'text="Copy page content"',
        'text=/copy\\\\s+page\\\\s+content/i',
        'button:has-text("Copy page content")',
    ],
    "download_transcript": [
        '[role="menuitem"]:has-text("Download transcript")',
        '[role="menuitem"]:has-text("Download Transcript")',
        'text="Download transcript"',
        'text=/download\\\\s+transcript/i',
        'button:has-text("Download transcript")',
    ],
    "transcript_tab": [
        '[role="tab"]:has-text("Transcript")',
        'button:has-text("Transcript")',
        'text=Transcript',
    ],
    # The notes list's "load more" control (often an arrow/chevron button at the
    # bottom of the list). Text/aria candidates first; a geometric fallback in
    # click_load_more() handles icon-only buttons with no label.
    "load_more": [
        'button:has-text("Load more")',
        'button:has-text("Show more")',
        'button:has-text("View more")',
        'button:has-text("More notes")',
        '[role="button"]:has-text("Load more")',
        '[role="button"]:has-text("Show more")',
        'button[aria-label*="load more" i]',
        'button[aria-label*="show more" i]',
        'button[aria-label*="view more" i]',
        'button[aria-label*="more notes" i]',
        'button[aria-label*="next page" i]',
        '[data-testid*="load-more" i]',
        '[data-testid*="loadmore" i]',
        '[class*="load-more" i]',
        '[class*="loadMore" i]',
    ],
    "opened_title": [
        '[data-testid="note-title"]',
        '[class*="note-title" i]',
        'main h1',
        '[role="main"] h1',
        'h1',
    ],
}

# Sidebar / chrome labels that must never be treated as meeting notes.
NAV_DENYLIST = {
    "home",
    "search",
    "help me write",
    "starred",
    "notifications",
    "my docs",
    "my notes",
    "meetings",
    "shared folders",
    "import",
    "shared with me",
    "trash",
    "settings",
}

# Opened-view chrome that is NOT the meeting title (strict verify must ignore these).
OPENED_TITLE_DENYLIST = {
    "page options",
    "more",
    "more options",
    "options",
    "download transcript",
    "manual notes",
    "transcript",
    "workflow",
    "share",
    "import",
    "my notes",
}

_ID_FROM_URL = re.compile(
    r"/(?:notes|doc)/([A-Za-z0-9_\\-]{6,})|[?&](?:doc|docId|noteId|id)=([A-Za-z0-9_\\-]{6,})"
    r"|//mynotes\\.[^/]+/([A-Za-z0-9_\\-]{6,})"
)


class DownloadOutcome(str, Enum):
    DOWNLOADED = "downloaded"
    ABSENT = "absent"
    RETRYABLE = "retryable"
    SELECTOR_BROKEN = "selector_broken"


@dataclass
class DownloadResult:
    outcome: DownloadOutcome
    path: Optional[Path] = None
    size: int = 0
    sha256: str = ""
    error: str = ""
    has_transcript: bool = False


class OpenMismatchError(RuntimeError):
    """Opened note title does not match the intended list row."""


SOURCE_MY_NOTES = "mynotes"
SOURCE_SHARED = "shared"


@dataclass
class NoteRef:
    index: int
    title: str
    host: str = ""
    date: str = ""
    note_id: str = ""
    url: str = ""
    raw_text: str = ""
    # "mynotes" (My Notes list) or "shared" (Home > Shared with me).
    source: str = SOURCE_MY_NOTES
    # Shared list only: the file-type filter the row was listed under ("" = all).
    list_type: str = ""
    # Shared list only: occurrence of this title+sharer counted from the oldest
    # row, so recurring meetings with the same title get distinct, stable ids.
    dup_rank: int = 0
    # Meeting date read from the opened note (shared rows list no meeting date).
    opened_date: str = ""

    def stable_id(self) -> str:
        """Stable dedup key: prefer real note id, else hash of metadata."""
        if self.note_id:
            return self.note_id
        return self.metadata_id()

    def metadata_id(self) -> str:
        if self.source == SOURCE_SHARED:
            seed = (
                f"shared|{self.list_type}|{self.title}|{self.host}|{self.dup_rank}"
            ).encode("utf-8")
        else:
            seed = f"{self.title}|{self.host}|{self.date}".encode("utf-8")
        return "h_" + hashlib.sha1(seed).hexdigest()[:16]


def _first_usable(page: Page, candidates: Sequence[str], *, root: Locator = None) -> Optional[Locator]:
    base = root if root is not None else page
    for sel in candidates:
        try:
            loc = base.locator(sel)
            count = loc.count()
        except PWError:
            continue
        for i in range(min(count, 25)):
            item = loc.nth(i)
            try:
                if item.is_visible():
                    return item
            except PWError:
                continue
        # Fall back to first match even if visibility check failed.
        try:
            if count > 0:
                return loc.first
        except PWError:
            continue
    return None


def _all_visible(page: Page, candidates: Sequence[str], *, root: Locator = None) -> List[Locator]:
    base = root if root is not None else page
    for sel in candidates:
        try:
            loc = base.locator(sel)
            count = loc.count()
        except PWError:
            continue
        if count <= 0:
            continue
        items: List[Locator] = []
        for i in range(count):
            item = loc.nth(i)
            try:
                if item.is_visible():
                    items.append(item)
            except PWError:
                continue
        if items:
            return items
    return []


def is_logged_in(page: Page) -> bool:
    """DOM-first auth check against the notes app shell."""
    for sel in SELECTORS["app_ready"]:
        try:
            loc = page.locator(sel)
            if loc.count() > 0 and loc.first.is_visible():
                return True
        except PWError:
            continue

    url = (page.url or "").lower()
    if any(marker in url for marker in config.SIGNIN_URL_MARKERS):
        return False
    try:
        host = (urlparse(page.url or "").hostname or "").lower()
    except Exception:
        host = ""
    if host in config.ALLOWED_HOSTS and "/notes" in url:
        # URL alone is weak; require at least one app_ready attempt already failed.
        return False
    return False


def _note_id_from_url(url: str) -> str:
    m = _ID_FROM_URL.search(url or "")
    if not m:
        return ""
    return m.group(1) or m.group(2) or m.group(3) or ""


def _clean(text: str) -> str:
    return re.sub(r"\\s+", " ", (text or "")).strip()


def _is_nav_title(title: str) -> bool:
    return _clean(title).lower() in NAV_DENYLIST


def _looks_like_note_row(title: str, host: str, date: str, lines: Sequence[str]) -> bool:
    if _is_nav_title(title):
        return False
    if host:
        return True
    if date and len(lines) >= 2:
        return True
    # Single-line chrome labels are not notes.
    if len(lines) <= 1:
        return False
    return True


def wait_for_notes(page: Page, timeout_ms: int = None) -> bool:
    """Wait until note rows render. Returns False on timeout."""
    timeout_ms = timeout_ms or config.ACTION_TIMEOUT_MS
    for sel in SELECTORS["note_items"]:
        try:
            page.wait_for_selector(sel, timeout=timeout_ms, state="visible")
            return True
        except (PWTimeoutError, PWError):
            continue
    return False


def _parse_row_text(raw: str) -> tuple[str, str, str, List[str]]:
    lines = [ln.strip() for ln in (raw or "").splitlines() if ln.strip()]
    if not lines:
        return "", "", "", []
    title = lines[0][:200]
    date = ""
    host = ""
    for ln in lines[1:]:
        if ln.lower().startswith("host:"):
            host = ln.split(":", 1)[1].strip()
        elif not date:
            date = ln
    return title, host, date, lines


def list_notes(page: Page, max_items: int) -> List[NoteRef]:
    """Return up to max_items meeting notes from the list (newest-first)."""
    wait_for_notes(page)
    items = _all_visible(page, SELECTORS["note_items"])
    notes: List[NoteRef] = []
    if not items:
        return notes

    for i, row in enumerate(items):
        if len(notes) >= max_items:
            break
        try:
            raw = row.inner_text(timeout=config.ACTION_TIMEOUT_MS)
        except PWTimeoutError:
            continue
        title, host, date, lines = _parse_row_text(raw)
        if not title:
            continue
        if not _looks_like_note_row(title, host, date, lines):
            continue
        notes.append(
            NoteRef(
                index=i,
                title=title,
                host=host,
                date=date,
                raw_text=raw,
            )
        )
    return notes


def scroll_notes_list(page: Page) -> bool:
    """Scroll the notes list to load more rows. Returns True if scroll ran."""
    items = _all_visible(page, SELECTORS["note_items"])
    if not items:
        return False
    try:
        items[-1].scroll_into_view_if_needed(timeout=config.ACTION_TIMEOUT_MS)
        page.wait_for_timeout(800)
        page.mouse.wheel(0, 1200)
        page.wait_for_timeout(800)
        return True
    except PWError:
        return False


# Marks the geometric load-more candidate so Playwright can click it by locator.
_LOAD_MORE_MARK = "data-zoomsync-loadmore"

_FIND_LOAD_MORE_JS = r"""
(args) => {
  const [itemSels, mark] = args;
  document.querySelectorAll('[' + mark + ']').forEach(e => e.removeAttribute(mark));
  let rows = [];
  for (const sel of itemSels) {
    rows = Array.from(document.querySelectorAll(sel)).filter(r => {
      const b = r.getBoundingClientRect();
      return b.width > 0 && b.height > 0;
    });
    if (rows.length) break;
  }
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  const lb = last.getBoundingClientRect();
  // Walk up to a container that is wider than a row but still list-like.
  let scope = last.parentElement;
  for (let i = 0; i < 4 && scope && scope.parentElement; i++) scope = scope.parentElement;
  const clickables = Array.from(
    (scope || document).querySelectorAll('button, [role="button"], a, [tabindex="0"]')
  );
  const deny = /(more options|page options|options|menu|import|new|create|sort|filter|search|share|close)/i;
  let best = null, bestDist = Infinity;
  for (const el of clickables) {
    if (rows.some(r => r.contains(el))) continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    const label = ((el.getAttribute('aria-label') || '') + ' ' + (el.innerText || '')).trim();
    if (label.length > 40) continue;
    if (deny.test(label) && !/more|load|next|older/i.test(label.replace(/more options/ig, ''))) continue;
    // Must sit at/below the last row and overlap the list horizontally.
    if (b.top < lb.bottom - 4) continue;
    if (b.right < lb.left || b.left > lb.right) continue;
    const dist = b.top - lb.bottom;
    if (dist > 240) continue;
    if (dist < bestDist) { best = el; bestDist = dist; }
  }
  if (!best) return null;
  best.setAttribute(mark, '1');
  return {
    tag: best.tagName.toLowerCase(),
    aria: (best.getAttribute('aria-label') || '').slice(0, 60),
    text: (best.innerText || '').trim().slice(0, 30),
    cls: (best.className && best.className.baseVal === undefined ? String(best.className) : '').slice(0, 80),
    dist: Math.round(bestDist),
  };
}
"""

_load_more_logged = False


def click_load_more(page: Page) -> bool:
    """Click the notes list's load-more control if one is visible. True if clicked."""
    global _load_more_logged
    candidates = list(SELECTORS["load_more"])
    if config.LOAD_MORE_SELECTOR:
        candidates.insert(0, config.LOAD_MORE_SELECTOR)

    target: Optional[Locator] = None
    how = ""
    for sel in candidates:
        try:
            loc = page.locator(sel)
            n = min(loc.count(), 5)
        except PWError:
            continue
        for i in range(n):
            el = loc.nth(i)
            try:
                if el.is_visible() and el.is_enabled():
                    target, how = el, sel
                    break
            except PWError:
                continue
        if target is not None:
            break

    if target is None:
        # Icon-only arrow/chevron under the last row (no text or aria label).
        try:
            info = page.evaluate(_FIND_LOAD_MORE_JS, [SELECTORS["note_items"], _LOAD_MORE_MARK])
        except PWError:
            info = None
        if info:
            target = page.locator(f"[{_LOAD_MORE_MARK}]").first
            how = f"geometric {info}"

    if target is None:
        return False
    try:
        target.scroll_into_view_if_needed(timeout=config.ACTION_TIMEOUT_MS)
        target.click(timeout=config.ACTION_TIMEOUT_MS)
    except PWError:
        return False
    if not _load_more_logged:
        # Selector/geometry only \u2014 never note titles.
        _log.info("Clicked notes-list load-more control (%s).", how)
        _load_more_logged = True
    page.wait_for_timeout(1500)
    return True


def _advance_list(page: Page) -> bool:
    """Try to make more rows appear: load-more first, then scroll."""
    if click_load_more(page):
        return True
    return scroll_notes_list(page)


def collect_notes(page: Page, max_items: int, max_scroll_steps: int = None) -> List[NoteRef]:
    """Collect notes by scrolling and clicking load-more (dedupe by metadata id).

    \`\`max_items\`\` is the per-run *work* budget and no longer caps how many list
    rows are scanned; the scan walks until the list stops growing, the step
    limit is hit, or config.MAX_LIST_ROWS is reached.
    """
    max_scroll_steps = config.MAX_SCROLL_STEPS if max_scroll_steps is None else max_scroll_steps
    row_cap = config.MAX_LIST_ROWS
    seen: Set[str] = set()
    collected: List[NoteRef] = []
    stagnant = 0

    for step in range(max_scroll_steps + 1):
        batch = list_notes(page, max_items=row_cap)
        grew = 0
        for note in batch:
            mid = note.metadata_id()
            if mid in seen:
                continue
            seen.add(mid)
            collected.append(note)
            grew += 1
        if len(collected) >= row_cap:
            break
        if grew:
            stagnant = 0
        else:
            stagnant += 1
        if stagnant >= 3:
            break
        if step >= max_scroll_steps:
            break
        # When scrolling stopped producing rows, prefer the explicit control.
        if stagnant:
            if not _advance_list(page):
                break
        elif not scroll_notes_list(page):
            if not click_load_more(page):
                break
    return collected


def _find_row(items: Sequence[Locator], note: NoteRef) -> Optional[Locator]:
    want_title = _normalize(note.title)
    for row in items:
        try:
            raw = row.inner_text(timeout=3000)
        except PWError:
            continue
        title, host, _date, _lines = _parse_row_text(raw)
        if _normalize(title) == want_title:
            if note.host and host and _normalize(host) != _normalize(note.host):
                continue
            return row
    return None


def _normalize(s: str) -> str:
    return re.sub(r"\\s+", " ", (s or "")).strip().lower()


def _park_mouse(page: Page) -> None:
    """Move the pointer off the sidebar so its hover tooltips close.

    After an earlier click the pointer can rest on a sidebar button (e.g.
    "More"), whose tooltip opens to the right over the notes list and swallows
    clicks on list rows.
    """
    try:
        vp = page.viewport_size or {"width": 1400, "height": 900}
        page.mouse.move(vp["width"] - 5, vp["height"] - 5)
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
    except PWError:
        pass


def click_past_overlays(page: Page, target: Locator) -> Optional[str]:
    """Click target even if a tooltip, coach mark or late pop-up covers it.

    Clears hover tooltips and dialogs first; if the real click is still
    intercepted, sends the click event to the element itself. Returns None on
    success or an error string.
    """
    _park_mouse(page)
    dismiss_dialogs(page)
    try:
        target.click(timeout=min(config.ACTION_TIMEOUT_MS, 8000))
        return None
    except PWError:
        pass
    _park_mouse(page)
    dismiss_dialogs(page)
    try:
        target.click(timeout=4000)
        return None
    except PWError:
        pass
    try:
        target.dispatch_event("click")
        return None
    except PWError as exc:
        return str(exc)[:240]


def open_note(page: Page, note: NoteRef) -> None:
    """Click the note row matching metadata and verify the note view loaded."""
    items = _all_visible(page, SELECTORS["note_items"])
    if not items:
        raise RuntimeError("Note list disappeared before opening a note")

    # Prefer exact raw-text / title match over stale positional index.
    target: Optional[Locator] = _find_row(items, note)
    # Older rows may need the list re-expanded (load-more / scroll) after the
    # app re-renders the list when a note is opened.
    steps = 0
    stalled = 0
    while target is None and steps < config.MAX_SCROLL_STEPS and stalled < 3:
        steps += 1
        before = len(items)
        if not _advance_list(page):
            break
        items = _all_visible(page, SELECTORS["note_items"])
        stalled = stalled + 1 if len(items) <= before else 0
        target = _find_row(items, note)
    if target is None and 0 <= note.index < len(items):
        target = items[note.index]
    if target is None:
        raise RuntimeError(f"Could not locate note row for {note.title!r}")

    err = click_past_overlays(page, target)
    if err:
        raise RuntimeError(f"Could not open note {note.title!r}: {err}")
    # Client-side view swap; wait for note body/title (not just shell chrome).
    page.wait_for_timeout(2500)
    _wait_opened(page, note)
    note.url = page.url
    note.note_id = _note_id_from_url(page.url)


# --- "Shared with me" list (docs.zoom.us/shared) ---------------------------

# Finds the scroll container of the virtualized table and collects every row
# (rows outside the viewport are unmounted, so it scrolls and merges by
# aria-rowindex). Columns are located by header text, with positional fallback.
_JS_SHARED_ROWS = r"""
async (maxSteps) => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const lastLine = (s) => {
    const ls = (s || '').split('\\n').map(x => x.trim()).filter(Boolean);
    return ls.length ? ls[ls.length - 1] : '';
  };
  const headers = [...document.querySelectorAll('[role=columnheader]')]
    .map(h => clean(h.innerText).toLowerCase());
  const col = (name, fb) => {
    const i = headers.findIndex(h => h === name || h.startsWith(name));
    return i >= 0 ? i : fb;
  };
  const iName = col('name', 1), iBy = col('shared by', 2), iWhen = col('shared time', 3);
  const first = document.querySelector('[role=row][aria-rowindex]');
  if (!first) return [];
  let sc = first.parentElement;
  while (sc && !(sc.scrollHeight > sc.clientHeight + 5 &&
                 /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) {
    sc = sc.parentElement;
  }
  const seen = new Map();
  const grab = () => {
    for (const r of document.querySelectorAll('[role=row][aria-rowindex]')) {
      const idx = Number(r.getAttribute('aria-rowindex'));
      if (!Number.isFinite(idx) || seen.has(idx)) continue;
      const cells = [...r.querySelectorAll('[role=cell]')];
      seen.set(idx, {
        index: idx,
        title: clean(cells[iName] && cells[iName].innerText),
        sharedBy: lastLine(cells[iBy] && cells[iBy].innerText),
        sharedTime: clean(cells[iWhen] && cells[iWhen].innerText),
      });
    }
  };
  if (sc) { sc.scrollTop = 0; await sleep(300); }
  grab();
  let stall = 0;
  for (let step = 0; sc && step < maxSteps && stall < 3; step++) {
    const before = sc.scrollTop, n = seen.size;
    sc.scrollTop = before + Math.max(200, sc.clientHeight * 0.8);
    await sleep(350);
    grab();
    stall = (sc.scrollTop === before && seen.size === n) ? stall + 1 : 0;
  }
  if (sc) sc.scrollTop = 0;
  return [...seen.values()].sort((a, b) => a.index - b.index);
}
"""

# Scrolls the virtualized table until the row with aria-rowindex == idx is
# mounted, then centers it. Returns true when the row is on screen.
_JS_SCROLL_TO_ROW = r"""
async ([idx, maxSteps]) => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const sel = \`[role=row][aria-rowindex="\${idx}"]\`;
  const first = document.querySelector('[role=row][aria-rowindex]');
  let sc = first && first.parentElement;
  while (sc && !(sc.scrollHeight > sc.clientHeight + 5 &&
                 /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) {
    sc = sc.parentElement;
  }
  if (!sc) return !!document.querySelector(sel);
  sc.scrollTop = 0;
  await sleep(250);
  for (let step = 0; step < maxSteps; step++) {
    const r = document.querySelector(sel);
    if (r) { r.scrollIntoView({block: 'center'}); await sleep(250); return true; }
    const before = sc.scrollTop;
    sc.scrollTop = before + Math.max(200, sc.clientHeight * 0.8);
    await sleep(250);
    if (sc.scrollTop === before) break;
  }
  return !!document.querySelector(sel);
}
"""

# "Monday Nov 30, 12:59 - 14:01" under the title of an opened meeting summary.
_MEETING_WHEN_RE = re.compile(
    r"\\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\s+"
    r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+\\d{1,2}"
    r"(?:,?\\s*\\d{1,2}:\\d{2}\\s*-\\s*\\d{1,2}:\\d{2})?",
    re.IGNORECASE,
)


# The survey's X: Zoom puts the "Close" label on the aria-hidden icon inside the
# button, so match either form.
_DIALOG_CLOSE = (
    'button[aria-label="Close" i], '
    'button:has(svg[aria-label="Close" i]), '
    'button[title="Close" i]'
)


def _visible_dialogs(page: Page) -> List[Locator]:
    found: List[Locator] = []
    try:
        dialogs = page.locator('[role="dialog"]')
        count = min(dialogs.count(), 5)
    except PWError:
        return found
    for i in range(count):
        try:
            if dialogs.nth(i).is_visible():
                found.append(dialogs.nth(i))
        except PWError:
            continue
    return found


def dismiss_dialogs(page: Page) -> int:
    """Close pop-up dialogs (e.g. the Canvas welcome survey).

    Only the dialog's X (Close) button or the Escape key is used, so no survey
    answer or other choice is ever submitted. Returns how many were closed.
    """
    closed = 0
    for dlg in _visible_dialogs(page):
        try:
            btn = dlg.locator(_DIALOG_CLOSE)
            if btn.count() and btn.first.is_visible():
                _safe_click(btn.first, timeout_ms=3000)
            page.wait_for_timeout(300)
            if dlg.is_visible():
                page.keyboard.press("Escape")
                page.wait_for_timeout(400)
            if not dlg.is_visible():
                closed += 1
        except PWError:
            continue
    return closed


def _wait_for_shared_rows(page: Page, timeout_ms: int) -> bool:
    try:
        page.locator('[role="row"][aria-rowindex]').first.wait_for(
            state="visible", timeout=timeout_ms
        )
        return True
    except (PWTimeoutError, PWError):
        return False


def _shared_filter_label(combo: Locator) -> str:
    try:
        return _clean(combo.inner_text(timeout=2000))
    except PWError:
        return ""


def _select_shared_type(page: Page, list_type: str, attempts: int = 4) -> None:
    """Pick a 'Select file type' option; raises when the filter can't be applied.

    The welcome survey can pop up a moment after the list renders and swallow
    clicks, so each attempt closes dialogs first and verifies the result.
    """
    combo = page.get_by_role("combobox", name=re.compile(r"file\\s*type", re.I)).first
    try:
        combo.wait_for(state="visible", timeout=config.ACTION_TIMEOUT_MS)
    except (PWTimeoutError, PWError) as exc:
        raise RuntimeError("Shared with me: file type filter not found") from exc

    want = list_type.lower()
    option = page.get_by_role("option", name=list_type, exact=True).first
    problem = ""
    for _ in range(attempts):
        dismiss_dialogs(page)
        if _shared_filter_label(combo).lower() == want:
            return
        err = _safe_click(combo)
        if err:
            problem = f"could not open file type filter: {err}"
            _dismiss_menu(page)
            continue
        try:
            option.wait_for(state="visible", timeout=4000)
        except (PWTimeoutError, PWError):
            problem = f"no file type option named {list_type!r}"
            _dismiss_menu(page)  # closes the dropdown or a dialog that blocked it
            page.wait_for_timeout(800)
            continue
        err = _safe_click(option)
        if err:
            problem = f"could not pick {list_type!r}: {err}"
            _dismiss_menu(page)
            continue
        page.wait_for_timeout(1500)
        shown = _shared_filter_label(combo)
        if shown.lower() == want:
            return
        problem = f"file type filter shows {shown!r}, expected {list_type!r}"
        _dismiss_menu(page)
    raise RuntimeError(f"Shared with me: {problem}")


def open_shared_list(page: Page, list_type: str = "") -> bool:
    """Load Home > Shared with me, filtered to list_type. True when rows show.

    The filter resets on every page load, so it is re-applied each time.
    """
    page.goto(config.SHARED_URL, wait_until="domcontentloaded")
    page.wait_for_timeout(2500)
    dismiss_dialogs(page)
    _wait_for_shared_rows(page, config.ACTION_TIMEOUT_MS)
    dismiss_dialogs(page)
    if list_type:
        _select_shared_type(page, list_type)
    # An empty filtered list has no rows at all; that is not an error.
    return _wait_for_shared_rows(page, 5000)


def _shared_rows(page: Page) -> List[dict]:
    steps = max(config.MAX_SCROLL_STEPS, 30)
    rows = page.evaluate(_JS_SHARED_ROWS, steps) or []
    return [r for r in rows if isinstance(r, dict) and _clean(r.get("title", ""))]


def collect_shared_notes(page: Page, list_type: str = "") -> List[NoteRef]:
    """Read every row of the (already open) Shared with me list as NoteRefs."""
    rows = _shared_rows(page)[: config.MAX_LIST_ROWS]
    notes: List[NoteRef] = []
    for r in rows:
        title = _clean(r.get("title", ""))
        if _is_nav_title(title):
            continue
        notes.append(
            NoteRef(
                index=int(r.get("index", len(notes))),
                title=title,
                host=_strip_avatar_initials(r.get("sharedBy", "")),
                raw_text=" | ".join(
                    _clean(r.get(k, "")) for k in ("title", "sharedBy", "sharedTime")
                ),
                source=SOURCE_SHARED,
                list_type=list_type,
            )
        )
    # Newest rows are on top; rank duplicates from the bottom (oldest = 0) so a
    # newly shared instance of a recurring meeting doesn't shift existing ids.
    counts: dict = {}
    for note in reversed(notes):
        key = (note.title.lower(), note.host.lower())
        note.dup_rank = counts.get(key, 0)
        counts[key] = note.dup_rank + 1
    return notes


def _strip_avatar_initials(name: str) -> str:
    """'AS Alec Schweikert' -> 'Alec Schweikert' (avatar initials prefix the name)."""
    parts = _clean(name).split(" ")
    if len(parts) >= 2 and parts[0].isupper() and 1 <= len(parts[0]) <= 3:
        rest = [w for w in parts[1:] if w]
        if "".join(w[0] for w in rest).upper().startswith(parts[0]):
            return " ".join(rest)
    return _clean(name)


def _shared_row_matches(row: dict, note: NoteRef) -> bool:
    return (
        _normalize(row.get("title", "")) == _normalize(note.title)
        and _normalize(_strip_avatar_initials(row.get("sharedBy", "")))
        == _normalize(note.host)
    )


def _locate_shared_row(page: Page, note: NoteRef) -> int:
    """Return the current aria-rowindex for note (the list may have shifted)."""
    # Rows matching title + sharer, top-to-bottom (newest first).
    same = [r for r in _shared_rows(page) if _shared_row_matches(r, note)]
    # dup_rank counts from the bottom (oldest = 0).
    pos = len(same) - 1 - note.dup_rank
    if not same or pos < 0:
        raise RuntimeError(f"Shared row for {note.title!r} is no longer listed")
    return int(same[pos]["index"])


def read_meeting_when(page: Page) -> str:
    """Meeting day/time text shown under an opened note's title ('' if none)."""
    try:
        text = page.evaluate(
            "() => (document.body && document.body.innerText || '').slice(0, 6000)"
        )
    except PWError:
        return ""
    m = _MEETING_WHEN_RE.search(text or "")
    return _clean(m.group(0)) if m else ""


def _follow_popup(page: Page, popup: Page) -> None:
    """Load a pop-up's URL in the main page and close the pop-up.

    Keeps every capture on the one page sync passes around. Only hosts in
    ZOOM_ALLOWED_HOSTS are followed.
    """
    url = ""
    try:
        deadline = time.monotonic() + config.NAV_TIMEOUT_MS / 1000
        while time.monotonic() < deadline:
            url = popup.url or ""
            if url and url != "about:blank":
                break
            popup.wait_for_timeout(250)
    finally:
        try:
            popup.close()
        except PWError:
            pass
    host = (urlparse(url).hostname or "").lower()
    if host not in config.ALLOWED_HOSTS:
        raise RuntimeError(
            f"Shared note opened {config.redact_url(url) or 'a blank page'}, "
            "which is not on an allowed Zoom host"
        )
    page.goto(url, wait_until="domcontentloaded")


def open_shared_note(page: Page, note: NoteRef) -> None:
    """Open a Shared with me row (navigates to its /doc/<id> page) and verify it."""
    if not open_shared_list(page, note.list_type):
        raise RuntimeError("Shared with me list is empty or did not load")
    idx = _locate_shared_row(page, note)
    steps = max(config.MAX_SCROLL_STEPS, 30)
    if not page.evaluate(_JS_SCROLL_TO_ROW, [idx, steps]):
        raise RuntimeError(f"Could not scroll to shared row for {note.title!r}")

    row = page.locator(f'[role="row"][aria-rowindex="{idx}"]').first
    link = row.get_by_role("link").first
    # Meeting summaries open in place as /doc/<id>; a shared "My Notes" opens a
    # pop-up viewer (mynotes.zoom.us/<id>). Watch for either.
    popups: List[Page] = []

    def _on_page(new_page: Page) -> None:
        popups.append(new_page)

    page.context.on("page", _on_page)
    opened = ""
    problem = "did not open"
    try:
        for attempt in range(3):
            # A late pop-up (welcome survey) can swallow the click; close and retry.
            target = link if link.count() else row
            err = click_past_overlays(page, target)
            if err:
                problem = f"click failed: {err}"
            wait_s = 8 if attempt < 2 else config.NAV_TIMEOUT_MS / 1000
            deadline = time.monotonic() + wait_s
            while time.monotonic() < deadline:
                if "/doc/" in (page.url or ""):
                    opened = "doc"
                    break
                if popups:
                    opened = "popup"
                    break
                page.wait_for_timeout(250)
            if opened:
                break
            _dismiss_menu(page)
            if not page.evaluate(_JS_SCROLL_TO_ROW, [idx, steps]):
                problem = "row scrolled out of reach"
    finally:
        try:
            page.context.remove_listener("page", _on_page)
        except Exception:
            pass
    if not opened:
        raise RuntimeError(f"Shared note {note.title!r} {problem}")
    if opened == "popup":
        _follow_popup(page, popups[-1])
    page.wait_for_timeout(2500)
    dismiss_dialogs(page)
    _wait_opened(page, note)
    note.url = page.url
    note.note_id = _note_id_from_url(page.url)
    note.opened_date = read_meeting_when(page)


def _titles_compatible(want: str, shown: str) -> bool:
    """True if opened title reasonably matches the list-row title."""
    w = _normalize(want)
    s = _normalize(shown)
    if not w or not s:
        return True  # cannot verify
    if w == s:
        return True
    # UI may truncate, append date, or include extra whitespace/punctuation.
    w40, s40 = w[:40], s[:40]
    if w40 and (w40 in s or s40 in w):
        return True
    # Token overlap: at least half of significant tokens from want appear in shown.
    w_tokens = [t for t in re.split(r"[^a-z0-9]+", w) if len(t) > 2]
    if not w_tokens:
        return True
    hits = sum(1 for t in w_tokens if t in s)
    return hits >= max(1, (len(w_tokens) + 1) // 2)


def _is_chrome_title(text: str) -> bool:
    t = _normalize(text)
    if not t:
        return True
    if t in OPENED_TITLE_DENYLIST or t in NAV_DENYLIST:
        return True
    # Very short generic labels are almost never meeting titles.
    if len(t) < 4:
        return True
    return False


def _read_opened_title(page: Page) -> str:
    """Return the best candidate meeting title from the opened note view."""
    for sel in SELECTORS["opened_title"]:
        try:
            loc = page.locator(sel)
            count = min(loc.count(), 10)
        except PWError:
            continue
        for i in range(count):
            try:
                item = loc.nth(i)
                if not item.is_visible():
                    continue
                text = _clean(item.inner_text(timeout=1500))
            except PWError:
                continue
            if _is_chrome_title(text):
                continue
            return text
    return ""


def _page_shows_title(page: Page, title: str) -> bool:
    """True if the expected meeting title is visible somewhere on the page."""
    want = _clean(title)
    if not want:
        return False
    # Try progressively shorter prefixes (UI may truncate).
    candidates = [want, want[:80], want[:60], want[:40]]
    seen = set()
    for c in candidates:
        c = c.strip()
        if len(c) < 12 or c in seen:
            continue
        seen.add(c)
        try:
            loc = page.get_by_text(c, exact=False)
            n = min(loc.count(), 8)
            for i in range(n):
                try:
                    if loc.nth(i).is_visible():
                        return True
                except PWError:
                    continue
        except PWError:
            continue
    return False


def _wait_opened(page: Page, note: NoteRef) -> None:
    """Verify the note chrome rendered; hard-fail on clear title mismatch when enabled."""
    # Note body/title often paints after the shell; give it a moment.
    page.wait_for_timeout(800)

    # Strongest signal: expected title text is visible (matches live Zoom layout).
    if _page_shows_title(page, note.title):
        return

    kebab = _first_usable(page, SELECTORS["kebab"])
    if kebab is None:
        page.wait_for_timeout(1200)
        kebab = _first_usable(page, SELECTORS["kebab"])
        if _page_shows_title(page, note.title):
            return

    shown = _read_opened_title(page)

    # Only enforce mismatch when we found a real title candidate (not UI chrome).
    if shown and not _is_chrome_title(shown) and not _titles_compatible(note.title, shown):
        if config.STRICT_OPEN_VERIFY:
            raise OpenMismatchError(
                f"opened title {shown!r} does not match expected {note.title!r}"
            )

    if kebab is None and not shown and not _page_shows_title(page, note.title):
        # Still proceed; copy-page-content will report selector issues.
        page.wait_for_timeout(500)


def _menu_item_labels(page: Page) -> List[str]:
    """Collect visible menu/list item labels for diagnostics."""
    labels: List[str] = []
    try:
        loc = page.get_by_role("menuitem")
        count = min(loc.count(), 40)
        for i in range(count):
            try:
                item = loc.nth(i)
                if not item.is_visible():
                    continue
                text = _clean(item.inner_text(timeout=500))
            except PWError:
                continue
            if text and text not in labels and len(text) < 120:
                labels.append(text)
    except PWError:
        pass
    return labels


def _click_timeout_ms() -> int:
    return min(5000, int(config.ACTION_TIMEOUT_MS))


def _safe_click(locator: Locator, *, timeout_ms: int = None) -> Optional[str]:
    """Click a locator; return None on success or an error string."""
    timeout_ms = timeout_ms if timeout_ms is not None else _click_timeout_ms()
    try:
        locator.scroll_into_view_if_needed(timeout=timeout_ms)
    except PWError:
        pass
    try:
        locator.click(timeout=timeout_ms, force=False)
        return None
    except PWError:
        pass
    try:
        locator.click(timeout=timeout_ms, force=True)
        return None
    except PWError as exc:
        return str(exc)[:240]


def _menuitem_by_name(page: Page, pattern: re.Pattern[str]) -> Optional[Locator]:
    """Return a stable role=menuitem locator matched by accessible name."""
    try:
        loc = page.get_by_role("menuitem", name=pattern)
        if loc.count() <= 0:
            return None
        first = loc.first
        if first.is_visible():
            return first
    except PWError:
        return None
    return None


def _all_kebabs(page: Page) -> List[Locator]:
    """Return distinct visible \u22EE / More buttons; top-right preferred."""
    found: List[Locator] = []
    seen: Set[str] = set()
    for sel in SELECTORS["kebab"]:
        try:
            loc = page.locator(sel)
            count = min(loc.count(), 12)
        except PWError:
            continue
        for i in range(count):
            try:
                item = loc.nth(i)
                if not item.is_visible():
                    continue
                box = item.bounding_box()
                key = (
                    f"{int(box['x'])}:{int(box['y'])}"
                    if box
                    else f"{sel}:{i}"
                )
            except PWError:
                continue
            if key in seen:
                continue
            seen.add(key)
            found.append(item)

    def _sort_key(el: Locator) -> tuple:
        # Prefer upper-right chrome (page options), not sidebar.
        try:
            box = el.bounding_box() or {"x": 0, "y": 9999}
            return (float(box.get("y", 9999)), -float(box.get("x", 0)))
        except PWError:
            return (9999.0, 0.0)

    found.sort(key=_sort_key)
    return found


def _write_text_download(dest: Path, text: str) -> DownloadResult:
    body = (text or "").strip()
    if len(body) < 20:
        return DownloadResult(DownloadOutcome.ABSENT, error="copied page content too short")
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    data = (body + "\\n").encode("utf-8")
    part.write_bytes(data)
    digest = hashlib.sha256(data).hexdigest()
    part.replace(dest)
    return DownloadResult(
        DownloadOutcome.DOWNLOADED,
        path=dest,
        size=len(data),
        sha256=digest,
    )


def _clear_clipboard(page: Page) -> None:
    try:
        page.evaluate(
            """async () => {
                try { await navigator.clipboard.writeText(''); } catch (e) {}
            }"""
        )
    except PWError:
        pass


def _read_clipboard(page: Page) -> str:
    """Read text from the system clipboard via the page context."""
    try:
        text = page.evaluate(
            """async () => {
                try {
                    return await navigator.clipboard.readText();
                } catch (e) {
                    return '';
                }
            }"""
        )
        if isinstance(text, str) and text.strip():
            return text
    except PWError:
        pass
    return ""


def _find_copy_page_content_item(page: Page) -> Optional[Locator]:
    """Locate the Zoom 'Copy page content' menu item."""
    patterns = (
        re.compile(r"copy\\s+page\\s+content", re.I),
        re.compile(r"copy\\s+content", re.I),
        re.compile(r"copy\\s+page", re.I),
    )
    for pat in patterns:
        item = _menuitem_by_name(page, pat)
        if item is not None:
            return item
    item = _first_usable(page, SELECTORS["copy_page_content"])
    if item is not None:
        return item
    # Last resort: any visible control whose text matches.
    try:
        loc = page.get_by_text(re.compile(r"copy\\s+page\\s+content", re.I))
        if loc.count() > 0 and loc.first.is_visible():
            return loc.first
    except PWError:
        pass
    return None


def _capture_summary_text(page: Page) -> tuple[str, str, str]:
    """\u22EE \u2192 Copy page content \u2192 clipboard.

    Returns (text, status, detail). status is one of:
      "ok"              text captured
      "selector_broken" page options (\u22EE) never found
      "retryable"       menu/clipboard failed after retries
    """
    try:
        page.context.grant_permissions(
            ["clipboard-read", "clipboard-write"],
            origin="https://docs.zoom.us",
        )
    except Exception:
        pass

    kebabs = _all_kebabs(page)
    if not kebabs:
        return "", "selector_broken", "page options (\u22EE) not found"

    menu_labels_seen: List[str] = []
    last_error = "Copy page content menu item missing"

    for kebab in kebabs[:6]:
        _dismiss_menu(page)
        _clear_clipboard(page)

        err = _safe_click(kebab)
        if err:
            last_error = f"\u22EE click failed: {err}"
            continue

        page.wait_for_timeout(700)
        for lab in _menu_item_labels(page):
            if lab not in menu_labels_seen:
                menu_labels_seen.append(lab)

        target = _find_copy_page_content_item(page)
        if target is None:
            last_error = "Copy page content menu item missing"
            _dismiss_menu(page)
            continue

        click_err = _safe_click(target, timeout_ms=4000)
        if click_err:
            last_error = f"Copy page content click failed: {click_err}"
            _dismiss_menu(page)
            continue

        # Clipboard write is async after the menu action.
        text = ""
        for _ in range(10):
            page.wait_for_timeout(250)
            text = _read_clipboard(page)
            if text.strip():
                break

        _dismiss_menu(page)

        if not text.strip():
            last_error = "clipboard empty after Copy page content"
            continue

        return text, "ok", ""

    detail = last_error
    if menu_labels_seen:
        detail = f"{last_error}; menu items: [{', '.join(menu_labels_seen[:12])}]"
    return "", "retryable", detail


def _menuitem_named(page: Page, pattern: re.Pattern[str]) -> Optional[Locator]:
    """Visible menu item whose accessible name or text matches pattern."""
    item = _menuitem_by_name(page, pattern)
    if item is not None:
        return item
    try:
        loc = page.locator('[role="menuitem"]').filter(has_text=pattern)
        for i in range(min(loc.count(), 10)):
            if loc.nth(i).is_visible():
                return loc.nth(i)
    except PWError:
        pass
    return None


def _tidy_markdown(text: str) -> str:
    """Normalize Zoom's exported Markdown: BOM, CRLF, trailing spaces, blank runs."""
    text = (text or "").lstrip("\\ufeff").replace("\\r\\n", "\\n").replace("\\r", "\\n")
    lines = [ln.rstrip() for ln in text.split("\\n")]
    out: List[str] = []
    for ln in lines:
        if not ln and out and not out[-1]:
            continue
        out.append(ln)
    return "\\n".join(out).strip()


def _capture_markdown_export(page: Page) -> tuple[str, str, str]:
    """\u22EE \u2192 Export \u2192 Markdown (.md) \u2192 downloaded file text.

    Returns (text, status, detail). status is one of:
      "ok"      Markdown captured
      "absent"  no Export / Markdown menu item (caller falls back to copy)
      "failed"  the item was there but the download failed
    """
    kebabs = _all_kebabs(page)
    if not kebabs:
        return "", "absent", "page options (\u22EE) not found"

    last_error = "Export > Markdown menu item missing"
    saw_item = False
    for kebab in kebabs[:6]:
        _dismiss_menu(page)
        if _safe_click(kebab):
            continue
        page.wait_for_timeout(700)
        export = _menuitem_named(page, re.compile(r"^\\s*export\\s*$", re.I))
        if export is None:
            _dismiss_menu(page)
            continue
        # The format list is a submenu: hovering opens it; click as a fallback.
        try:
            export.hover(timeout=3000)
        except PWError:
            pass
        page.wait_for_timeout(500)
        target = _menuitem_named(page, re.compile(r"markdown", re.I))
        if target is None:
            _safe_click(export, timeout_ms=3000)
            page.wait_for_timeout(500)
            target = _menuitem_named(page, re.compile(r"markdown", re.I))
        if target is None:
            _dismiss_menu(page)
            continue
        saw_item = True
        if _is_disabled(target):
            _dismiss_menu(page)
            return "", "absent", "Markdown export disabled"
        try:
            with page.expect_download(timeout=config.DOWNLOAD_TIMEOUT_MS) as dl_info:
                click_err = _safe_click(target, timeout_ms=4000)
                if click_err:
                    raise PWError(click_err)
            download = dl_info.value
            tmp = config.DATA_DIR / f".export-{uuid.uuid4().hex}.tmp"
            tmp.parent.mkdir(parents=True, exist_ok=True)
            download.save_as(str(tmp))
            try:
                text = tmp.read_text(encoding="utf-8", errors="replace")
            finally:
                try:
                    tmp.unlink()
                except OSError:
                    pass
        except (PWTimeoutError, PWError) as exc:
            last_error = f"Markdown export failed: {str(exc)[:200]}"
            _dismiss_menu(page)
            continue
        _dismiss_menu(page)
        text = _tidy_markdown(text)
        if len(text) >= 20:
            return text, "ok", ""
        last_error = "exported Markdown was empty"
    return "", ("failed" if saw_item else "absent"), last_error


# "15:29:37 --> 15:29:40" (Zoom) or "00:00:01.000 --> 00:00:04.000" (WebVTT).
_CUE_TIME = re.compile(
    r"^\\s*(\\d{1,2}:\\d{2}(?::\\d{2})?)(?:[.,]\\d+)?\\s*-->\\s*\\d{1,2}:\\d{2}(?::\\d{2})?(?:[.,]\\d+)?"
)
_SPEAKER = re.compile(r"^([^:\\n]{1,80}?):\\s+(.*)$", re.S)


_CLOCK_ONLY = re.compile(r"^\\s*(\\d{1,2}:\\d{2}(?::\\d{2})?)\\s*$")
_CLOCK = re.compile(r"\\b(\\d{1,2}):(\\d{2}):(\\d{2})\\b")
_COPY_HEADER = re.compile(r"^(\\S.{0,79}?)\\s+(\\d{1,2}:\\d{2}:\\d{2})$")


def _to_local_times(raw: str, local_text: str) -> str:
    """Shift a downloaded transcript's cue times to the viewer's local times.

    The viewer's Download is in the note owner's time zone with no marker, while
    the on-screen transcript (local_text) is in ours. The offset between the
    first cue and the first on-screen time is rounded to 15 minutes, as zones are.
    """
    lines = raw.split("\\n")
    first = next((m for m in map(_CUE_TIME.match, lines) if m), None)
    local = _CLOCK.search(local_text or "")
    if not first or not local or first.group(1).count(":") != 2:
        return raw

    def secs(h: str, m: str, s: str) -> int:
        return int(h) * 3600 + int(m) * 60 + int(s)

    delta = secs(*local.groups()) - secs(*first.group(1).split(":"))
    delta = round(delta / 900) * 900 % 86400
    if not delta:
        return raw

    def shift(m: re.Match) -> str:
        t = (secs(*m.groups()) + delta) % 86400
        return f"{t // 3600:02d}:{t % 3600 // 60:02d}:{t % 60:02d}"

    return "\\n".join(_CLOCK.sub(shift, ln) if _CUE_TIME.match(ln) else ln for ln in lines)
_INITIALS = re.compile(r"^[A-Z]{1,3}$")


def _format_viewer_transcript(text: str) -> str:
    """The My Notes viewer's transcript: speaker name, a time line, then text.

        AS
        Alec Schweikert
        11:53:53
        I've been pretty nice to you this trip.
    """
    lines: List[str] = []
    for ln in (x.strip() for x in text.split("\\n")):
        m = _COPY_HEADER.match(ln)
        # Copy transcript puts "Name 11:53:53" on one line; the page shows two.
        lines.extend([m.group(1), m.group(2)] if m else [ln])
    starts = [
        i for i, ln in enumerate(lines)
        if _CLOCK_ONLY.match(ln) and i > 0 and lines[i - 1] and not _CLOCK_ONLY.match(lines[i - 1])
    ]
    turns: List[str] = []
    for n, i in enumerate(starts):
        speaker = lines[i - 1]
        end = starts[n + 1] - 1 if n + 1 < len(starts) else len(lines)
        body = [ln for ln in lines[i + 1:end] if ln]
        # The next turn's avatar initials sit just above its speaker name.
        if n + 1 < len(starts) and body and _INITIALS.match(body[-1]):
            body.pop()
        said = " ".join(body)
        if said:
            turns.append(f"**{speaker}** ({_CLOCK_ONLY.match(lines[i]).group(1)}): {said}")
    return "\\n\\n".join(turns)


def format_transcript(raw: str) -> str:
    """Turn Zoom's downloaded transcript into one Markdown line per turn.

        15:29:37 --> 15:29:40
        rodney: Yes, good afternoon.
    becomes
        **rodney** (15:29:37): Yes, good afternoon.

    Returns "" when raw has no recognizable cues (caller keeps it verbatim).
    """
    text = (raw or "").lstrip("\\ufeff").replace("\\r\\n", "\\n").replace("\\r", "\\n")
    turns: List[str] = []
    stamp = ""
    body: List[str] = []

    def flush() -> None:
        said = " ".join(b.strip() for b in body if b.strip())
        if stamp and said:
            m = _SPEAKER.match(said)
            if m:
                turns.append(f"**{m.group(1).strip()}** ({stamp}): {m.group(2).strip()}")
            else:
                turns.append(f"({stamp}): {said}")

    if not any(_CUE_TIME.match(ln) for ln in text.split("\\n")):
        return _format_viewer_transcript(text)

    for line in text.split("\\n"):
        m = _CUE_TIME.match(line)
        if m:
            if body and body[-1].strip().isdigit():
                body.pop()  # WebVTT cue number for this cue
            flush()
            stamp, body = m.group(1), []
            continue
        if not stamp:
            continue  # header (WEBVTT, title) before the first cue
        if not line.strip():
            continue
        body.append(line)
    flush()
    return "\\n\\n".join(turns)


def _is_disabled(locator: Locator) -> bool:
    """True if a menu item is present but disabled/greyed out."""
    try:
        aria = locator.get_attribute("aria-disabled")
        if aria and aria.strip().lower() in ("true", "1"):
            return True
    except PWError:
        pass
    try:
        if locator.get_attribute("disabled") is not None:
            return True
    except PWError:
        pass
    try:
        if not locator.is_enabled():
            return True
    except PWError:
        pass
    return False


def _find_download_transcript_item(page: Page) -> Optional[Locator]:
    """Locate the Zoom 'Download transcript' menu item."""
    item = _menuitem_by_name(page, re.compile(r"download\\s+transcript", re.I))
    if item is not None:
        return item
    return _first_usable(page, SELECTORS["download_transcript"])


def _capture_raw_transcript(page: Page) -> tuple[str, str, str]:
    """\u22EE \u2192 Download transcript \u2192 captured download file text.

    Returns (text, status, detail). status is one of:
      "ok"        transcript text captured
      "absent"    the menu item is missing or greyed out (no transcript)
      "retryable" the item was present but the download failed
    """
    kebabs = _all_kebabs(page)
    if not kebabs:
        return "", "absent", "page options (\u22EE) not found"

    last_error = "Download transcript menu item missing"
    saw_item = False

    for kebab in kebabs[:6]:
        _dismiss_menu(page)

        err = _safe_click(kebab)
        if err:
            last_error = f"\u22EE click failed: {err}"
            continue

        page.wait_for_timeout(700)
        target = _find_download_transcript_item(page)
        if target is None:
            last_error = "Download transcript menu item missing"
            _dismiss_menu(page)
            continue

        saw_item = True
        if _is_disabled(target):
            last_error = "Download transcript disabled (no transcript for this note)"
            _dismiss_menu(page)
            return "", "absent", last_error

        text = ""
        try:
            with page.expect_download(timeout=config.DOWNLOAD_TIMEOUT_MS) as dl_info:
                click_err = _safe_click(target, timeout_ms=4000)
                if click_err:
                    raise PWError(click_err)
            download = dl_info.value
            tmp = config.DATA_DIR / f".transcript-{uuid.uuid4().hex}.tmp"
            tmp.parent.mkdir(parents=True, exist_ok=True)
            download.save_as(str(tmp))
            try:
                text = tmp.read_text(encoding="utf-8", errors="replace")
            finally:
                try:
                    tmp.unlink()
                except OSError:
                    pass
        except (PWTimeoutError, PWError) as exc:
            last_error = f"Download transcript failed: {str(exc)[:200]}"
            _dismiss_menu(page)
            continue

        _dismiss_menu(page)
        if text.strip():
            return text, "ok", ""
        last_error = "downloaded transcript was empty"

    status = "retryable" if saw_item else "absent"
    return "", status, last_error


def _compose_markdown(summary: str, transcript: str) -> str:
    """Note on top; transcript tidied into a '## Transcript' section when present."""
    body = (summary or "").strip()
    tx = (transcript or "").strip()
    if tx:
        tidy = format_transcript(tx)
        if tidy:
            body = f"{body}\\n\\n## Transcript\\n\\n{tidy}"
        else:
            body = f"{body}\\n\\n## Transcript\\n\\n\`\`\`text\\n{tx}\\n\`\`\`"
    return body


def _extract_transcript_from_page(page: Page) -> str:
    """Fallback: scrape main note body if clipboard copy fails."""
    container_sels = [
        "article",
        '[role="article"]',
        "main",
        '[role="main"]',
        '[contenteditable="true"]',
    ]
    best = ""
    for sel in container_sels:
        try:
            loc = page.locator(sel)
            count = min(loc.count(), 8)
        except PWError:
            continue
        for i in range(count):
            try:
                item = loc.nth(i)
                if not item.is_visible():
                    continue
                text = (item.inner_text(timeout=2500) or "").strip()
            except PWError:
                continue
            if len(text) > len(best):
                best = text
        if len(best) > 400:
            break
    return best


def _visible_button(page: Page, name: str, *, popup: Optional[bool] = None) -> Optional[Locator]:
    """Visible button with this exact name; popup filters on aria-haspopup."""
    try:
        loc = page.get_by_role("button", name=name, exact=True)
        for i in range(min(loc.count(), 10)):
            item = loc.nth(i)
            if not item.is_visible():
                continue
            if popup is not None:
                has = (item.get_attribute("aria-haspopup") or "").lower() in ("true", "menu")
                if has != popup:
                    continue
            return item
    except PWError:
        pass
    return None


def _is_notes_viewer(page: Page) -> bool:
    """The mynotes.zoom.us viewer (shared My Notes): Notes / Transcript tabs."""
    return (
        _visible_button(page, "Copy summary") is not None
        or _visible_button(page, "Copy transcript") is not None
    )


def _viewer_tab(page: Page, name: str) -> str:
    """Switch the viewer to a tab; returns an error string, "" on success."""
    # The live viewer's Notes / Transcript switches are role="tab", not buttons.
    btn = None
    try:
        tabs = page.get_by_role("tab", name=name, exact=True)
        if tabs.count() and tabs.first.is_visible():
            btn = tabs.first
    except PWError:
        pass
    btn = btn or _visible_button(page, name)
    if btn is None:
        return f"{name} tab not found"
    err = _safe_click(btn, timeout_ms=4000)
    page.wait_for_timeout(1200)
    return f"{name} tab click failed: {err}" if err else ""


def _download_text(page: Page, trigger: Locator, label: str) -> tuple[str, str]:
    """Click trigger, capture the download, return (text, error)."""
    try:
        with page.expect_download(timeout=config.DOWNLOAD_TIMEOUT_MS) as dl_info:
            err = _safe_click(trigger, timeout_ms=4000)
            if err:
                raise PWError(err)
        download = dl_info.value
        tmp = config.DATA_DIR / f".{label}-{uuid.uuid4().hex}.tmp"
        tmp.parent.mkdir(parents=True, exist_ok=True)
        download.save_as(str(tmp))
        try:
            return tmp.read_text(encoding="utf-8", errors="replace"), ""
        finally:
            try:
                tmp.unlink()
            except OSError:
                pass
    except (PWTimeoutError, PWError) as exc:
        return "", f"{label} download failed: {str(exc)[:200]}"


def _copy_button_text(page: Page, name: str) -> str:
    btn = _visible_button(page, name)
    if btn is None:
        return ""
    _clear_clipboard(page)
    if _safe_click(btn, timeout_ms=4000):
        return ""
    text = ""
    for _ in range(10):
        page.wait_for_timeout(250)
        text = _read_clipboard(page)
        if text.strip():
            break
    return text


def _capture_viewer(page: Page) -> tuple[str, str, str]:
    """Shared My Notes viewer: (note markdown, transcript, detail)."""
    detail = ""
    _viewer_tab(page, "Notes")
    note = ""
    menu_btn = _visible_button(page, "Download", popup=True)
    if menu_btn is not None and _safe_click(menu_btn, timeout_ms=4000) is None:
        page.wait_for_timeout(600)
        md = _menuitem_named(page, re.compile(r"markdown", re.I))
        if md is not None:
            note, detail = _download_text(page, md, "export")
            note = _tidy_markdown(note)
        _dismiss_menu(page)
    if len(note) < 20:
        if detail:
            _log.warning("Markdown download failed (%s); using Copy summary.", detail)
        note = _copy_button_text(page, "Copy summary").strip()

    tab_err = _viewer_tab(page, "Transcript")
    transcript = ""
    t_err = ""
    dl_btn = _visible_button(page, "Download", popup=False)
    if dl_btn is not None:
        transcript, t_err = _download_text(page, dl_btn, "transcript")
        if t_err:
            detail = t_err
    else:
        t_err = "transcript Download button not found"
    copied = _copy_button_text(page, "Copy transcript")
    if transcript.strip():
        if copied.strip():
            transcript = _to_local_times(transcript, copied)
        else:
            _log.info("Copy transcript was empty; transcript times stay in the owner's time zone.")
    else:
        transcript = copied
        if not transcript.strip():
            copy_err = (
                "Copy transcript button not found"
                if _visible_button(page, "Copy transcript") is None
                else "Copy transcript left the clipboard empty"
            )
            _log.warning(
                "Viewer transcript not captured: %s",
                "; ".join(e for e in (tab_err, t_err, copy_err) if e),
            )
    _viewer_tab(page, "Notes")
    return note, transcript, detail


def download_transcript(page: Page, dest: Path) -> DownloadResult:
    """Capture a note as one .md: the note + its transcript.

    Kept name for sync.py compatibility. The note comes from Zoom's Export >
    Markdown (Copy page content if that fails); then the transcript from the
    'Download transcript' menu item (when available) is tidied and appended
    under '## Transcript'.
    """
    if _is_notes_viewer(page):
        note, transcript, detail = _capture_viewer(page)
        if not note.strip():
            save_diagnostics(page, f"viewer-fail-{dest.stem[:40]}")
            return DownloadResult(DownloadOutcome.RETRYABLE, error=detail or "note capture failed")
        result = _write_text_download(dest, _compose_markdown(note, transcript))
        result.has_transcript = bool(transcript.strip())
        return result

    summary, m_status, m_detail = _capture_markdown_export(page)
    s_status, s_detail = "ok", ""
    if not summary.strip():
        if m_status == "failed":
            _log.warning("Markdown export failed (%s); using Copy page content.", m_detail)
        summary, s_status, s_detail = _capture_summary_text(page)

    if not summary.strip():
        # Fallback scrape of the open note body.
        scraped = _extract_transcript_from_page(page)
        if scraped and len(scraped.strip()) >= 40:
            summary = scraped
            s_status = "ok"

    if not summary.strip():
        save_diagnostics(page, f"copy-fail-{dest.stem[:40]}")
        outcome = (
            DownloadOutcome.SELECTOR_BROKEN
            if s_status == "selector_broken"
            else DownloadOutcome.RETRYABLE
        )
        return DownloadResult(outcome, error=s_detail or "summary capture failed")

    transcript, t_status, _t_detail = _capture_raw_transcript(page)

    body = _compose_markdown(summary, transcript)
    result = _write_text_download(dest, body)
    result.has_transcript = bool(transcript.strip()) and t_status == "ok"
    return result


def _dismiss_menu(page: Page) -> None:
    try:
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        # Second escape helps nested overlays.
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
    except PWError:
        pass


def save_diagnostics(page: Page, label: str) -> Optional[Path]:
    """Best-effort screenshot for selector failures."""
    try:
        config.DIAGNOSTICS_DIR.mkdir(parents=True, exist_ok=True)
        safe = re.sub(r"[^A-Za-z0-9._-]+", "_", label)[:60] or "diag"
        path = config.DIAGNOSTICS_DIR / f"{safe}.png"
        page.screenshot(path=str(path), full_page=False)
        return path
    except Exception:
        return None
`,
  "index_store.py": `"""Persistent index of downloaded transcripts, used for deduplication.

The index is a single JSON file mapping a stable note id to a record. Both
successfully downloaded notes and notes that have no transcript are recorded.
Absent transcripts use a backoff schedule so they are rechecked later.

Schema is additive: existing v1 records (no version field) remain readable.
Corrupt indexes are quarantined and never silently replaced with an empty file.
"""

from __future__ import annotations

import json
import shutil
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence

STATUS_DOWNLOADED = "downloaded"
STATUS_NO_TRANSCRIPT = "no_transcript"
STATUS_MISSING_FILE = "missing_file"
STATUS_RETRYABLE = "retryable"

INDEX_VERSION = 2

# Bumped whenever the saved note layout changes. Downloaded records below this
# are re-queued once so they are regenerated with the newest layout.
#   2: raw transcript appended at the bottom
#   3: note saved from Zoom's Export > Markdown; transcript tidied per turn
CONTENT_VERSION = 3


class IndexCorruptError(Exception):
    """Raised when the on-disk index cannot be loaded safely."""


def _now() -> datetime:
    return datetime.now(timezone.utc).astimezone()


def _now_iso() -> str:
    return _now().isoformat(timespec="seconds")


def _parse_iso(value: str) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


@dataclass
class IndexStore:
    path: Path
    _data: Dict[str, Any] = field(default_factory=dict)
    backoff_hours: Sequence[int] = field(default_factory=lambda: (6, 24, 72, 168))

    def __post_init__(self) -> None:
        if not self._data:
            self._data = self._empty()

    @staticmethod
    def _empty() -> Dict[str, Any]:
        return {
            "version": INDEX_VERSION,
            "transcripts": {},
            "scan": {},
            "meta": {},
        }

    @classmethod
    def load(cls, path: Path, *, backoff_hours: Sequence[int] = (6, 24, 72, 168)) -> "IndexStore":
        store = cls(path=path, backoff_hours=tuple(backoff_hours))
        if not path.exists():
            return store
        try:
            raw = path.read_text(encoding="utf-8")
            loaded = json.loads(raw)
        except (json.JSONDecodeError, OSError, UnicodeError) as exc:
            quarantine = path.with_name(
                f"{path.name}.corrupt-{_now().strftime('%Y%m%d%H%M%S')}"
            )
            try:
                shutil.copy2(path, quarantine)
            except OSError:
                quarantine = None
            detail = f"quarantined to {quarantine}" if quarantine else "could not quarantine"
            raise IndexCorruptError(f"Unreadable index at {path} ({detail}): {exc}") from exc

        if not isinstance(loaded, dict) or not isinstance(loaded.get("transcripts"), dict):
            quarantine = path.with_name(
                f"{path.name}.corrupt-{_now().strftime('%Y%m%d%H%M%S')}"
            )
            try:
                shutil.copy2(path, quarantine)
            except OSError:
                pass
            raise IndexCorruptError(f"Malformed index structure at {path}")

        # Preserve all existing fields; fill additive defaults.
        store._data = loaded
        store._data.setdefault("version", 1)
        store._data.setdefault("scan", {})
        store._data.setdefault("meta", {})
        if not isinstance(store._data["scan"], dict):
            store._data["scan"] = {}
        if not isinstance(store._data["meta"], dict):
            store._data["meta"] = {}
        return store

    @property
    def transcripts(self) -> Dict[str, Any]:
        return self._data["transcripts"]

    def has(self, note_id: str) -> bool:
        return self.resolve_id(note_id) is not None

    def resolve_id(self, note_id: str) -> Optional[str]:
        """Return the canonical key for note_id or one of its aliases."""
        if note_id in self.transcripts:
            return note_id
        for key, rec in self.transcripts.items():
            aliases = rec.get("aliases") or []
            if isinstance(aliases, list) and note_id in aliases:
                return key
        return None

    def get(self, note_id: str) -> Optional[Dict[str, Any]]:
        key = self.resolve_id(note_id)
        if key is None:
            return None
        return self.transcripts.get(key)

    def requeue_false_absents(self) -> int:
        """Re-open notes wrongly marked absent due to UI/menu selector misses."""
        markers = (
            "download menu item missing",
            "copy page content",
            "clipboard empty",
            "menu items:",
            "kebab not found",
            "page options",
            "download/click timeout",
            "download timeout",
            "locator.click",
            "requeued for selector",
        )
        count = 0
        for key, rec in list(self.transcripts.items()):
            if rec.get("status") != STATUS_NO_TRANSCRIPT:
                continue
            err = str(rec.get("last_error") or "").lower()
            if not any(m in err for m in markers):
                # Also requeue absents with empty error (older runs).
                if err.strip():
                    continue
            rec = dict(rec)
            rec["status"] = STATUS_RETRYABLE
            rec["next_retry"] = ""
            rec["last_outcome"] = "requeued_false_absent"
            rec["last_error"] = "requeued for selector refresh"
            self.transcripts[key] = rec
            count += 1
        if count:
            self.save()
        return count

    def requeue_pre_transcript(self) -> int:
        """Re-queue downloaded notes saved before the transcript-append layout.

        Records whose content_version is below CONTENT_VERSION are flipped to
        retryable (due now) so they get re-opened once and regenerated with the
        raw transcript appended. Reprocessing overwrites the same deterministic
        filename, so no duplicate files are created.
        """
        count = 0
        for key, rec in list(self.transcripts.items()):
            if rec.get("status") != STATUS_DOWNLOADED:
                continue
            if int(rec.get("content_version") or 1) >= CONTENT_VERSION:
                continue
            rec = dict(rec)
            rec["status"] = STATUS_RETRYABLE
            rec["next_retry"] = ""
            rec["last_outcome"] = "requeued_pre_transcript"
            rec["last_error"] = "requeued to regenerate in the current note layout"
            self.transcripts[key] = rec
            count += 1
        if count:
            self.save()
        return count

    def should_process(self, note_id: str, *, now: datetime = None) -> bool:
        """True if this note should be opened/checked on this run."""
        now = now or _now()
        rec = self.get(note_id)
        if rec is None:
            return True
        status = rec.get("status")
        if status == STATUS_DOWNLOADED:
            file_rel = rec.get("file") or ""
            if file_rel:
                # Caller may still reconcile; treat as skip if marked downloaded.
                return False
            return True
        if status == STATUS_MISSING_FILE:
            return True
        if status == STATUS_RETRYABLE:
            return self._is_due(rec, now)
        if status == STATUS_NO_TRANSCRIPT:
            return self._is_due(rec, now)
        return True

    def _is_due(self, rec: Dict[str, Any], now: datetime) -> bool:
        nxt = _parse_iso(str(rec.get("next_retry") or ""))
        if nxt is None:
            return True
        # Compare timezone-aware when possible.
        if nxt.tzinfo is None:
            nxt = nxt.replace(tzinfo=now.tzinfo)
        return now >= nxt

    def _backoff_delta(self, attempts: int) -> timedelta:
        hours = list(self.backoff_hours) or [6, 24, 72, 168]
        idx = max(0, min(attempts - 1, len(hours) - 1))
        if attempts <= 0:
            idx = 0
        return timedelta(hours=int(hours[idx]))

    def add(
        self,
        note_id: str,
        *,
        title: str,
        status: str,
        source_url: str = "",
        host: str = "",
        meeting_date: str = "",
        file: str = "",
        aliases: Optional[Iterable[str]] = None,
        size: Optional[int] = None,
        sha256: str = "",
        last_outcome: str = "",
        last_error: str = "",
        content_version: Optional[int] = None,
        has_transcript: Optional[bool] = None,
    ) -> None:
        existing_key = self.resolve_id(note_id)
        key = existing_key or note_id
        prev = dict(self.transcripts.get(key) or {})

        alias_set = set(prev.get("aliases") or [])
        if aliases:
            alias_set.update(a for a in aliases if a and a != key)
        if existing_key and note_id != existing_key:
            alias_set.add(note_id)
        if status == STATUS_DOWNLOADED:
            # A note that failed under one id (e.g. its h_ metadata id) and now
            # succeeds under another must not keep a stale record that re-queues it.
            for alias in list(alias_set):
                stale = self.transcripts.pop(alias, None) if alias != key else None
                if stale:
                    alias_set.update(a for a in stale.get("aliases") or [] if a and a != key)

        attempts = int(prev.get("attempts") or 0)
        if status in (STATUS_NO_TRANSCRIPT, STATUS_RETRYABLE, STATUS_MISSING_FILE):
            attempts += 1
        elif status == STATUS_DOWNLOADED:
            attempts = int(prev.get("attempts") or 0)

        now = _now()
        next_retry = ""
        if status in (STATUS_NO_TRANSCRIPT, STATUS_RETRYABLE, STATUS_MISSING_FILE):
            next_retry = (now + self._backoff_delta(max(attempts, 1))).isoformat(timespec="seconds")

        if file:
            file_val = file
        elif status == STATUS_DOWNLOADED:
            file_val = prev.get("file") or ""
        else:
            file_val = ""

        rec = {
            "id": key,
            "title": title or prev.get("title") or "",
            "host": host if host != "" else prev.get("host") or "",
            "meeting_date": meeting_date if meeting_date != "" else prev.get("meeting_date") or "",
            "source_url": source_url if source_url != "" else prev.get("source_url") or "",
            "status": status,
            "file": file_val,
            "recorded_at": prev.get("recorded_at") or _now_iso(),
            "updated_at": _now_iso(),
            "attempts": attempts,
            "last_checked": _now_iso(),
            "next_retry": next_retry,
            "last_outcome": last_outcome or status,
            "last_error": last_error,
            "aliases": sorted(alias_set),
        }
        if size is not None:
            rec["size"] = size
        elif "size" in prev:
            rec["size"] = prev["size"]
        if sha256:
            rec["sha256"] = sha256
        elif prev.get("sha256"):
            rec["sha256"] = prev["sha256"]

        if content_version is not None:
            rec["content_version"] = int(content_version)
        elif "content_version" in prev:
            rec["content_version"] = prev["content_version"]
        if has_transcript is not None:
            rec["has_transcript"] = bool(has_transcript)
        elif "has_transcript" in prev:
            rec["has_transcript"] = prev["has_transcript"]

        if status == STATUS_DOWNLOADED:
            rec["next_retry"] = ""
            if file:
                rec["file"] = file

        self.transcripts[key] = rec
        self.save()

    def add_alias(self, canonical_id: str, alias: str) -> None:
        if not alias or alias == canonical_id:
            return
        key = self.resolve_id(canonical_id) or canonical_id
        rec = self.transcripts.get(key)
        if not rec:
            return
        aliases = set(rec.get("aliases") or [])
        aliases.add(alias)
        rec["aliases"] = sorted(aliases)
        self.save()

    def mark_scan(self, *, scope: str = "", **fields: Any) -> None:
        """Record scan progress. scope="" is the My Notes list (original layout);
        other lists (e.g. "shared:Meeting summaries") keep their own state under
        scan["sources"][scope] so one list's watermark never stops another's scan.
        """
        scan = self._data.setdefault("scan", {})
        if not isinstance(scan, dict):
            scan = {}
            self._data["scan"] = scan
        if scope:
            sources = scan.setdefault("sources", {})
            if not isinstance(sources, dict):
                sources = {}
                scan["sources"] = sources
            target = sources.setdefault(scope, {})
            if not isinstance(target, dict):
                target = {}
                sources[scope] = target
            target.update(fields)
            target["updated_at"] = _now_iso()
            self.save()
            return
        scan.update(fields)
        scan["updated_at"] = _now_iso()
        self.save()

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._data["version"] = max(int(self._data.get("version") or 1), INDEX_VERSION)
        # Rolling backup of previous good file.
        if self.path.exists():
            bak = self.path.with_suffix(self.path.suffix + ".bak")
            try:
                shutil.copy2(self.path, bak)
            except OSError:
                pass
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        tmp.write_text(json.dumps(self._data, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def reconcile_files(self, base_dir: Path) -> List[str]:
        """Mark downloaded records whose files are missing/empty. Returns ids."""
        changed: List[str] = []
        for key, rec in list(self.transcripts.items()):
            if rec.get("status") != STATUS_DOWNLOADED:
                continue
            rel = rec.get("file") or ""
            if not rel:
                rec["status"] = STATUS_MISSING_FILE
                rec["next_retry"] = _now_iso()
                rec["last_outcome"] = "missing_file"
                rec["updated_at"] = _now_iso()
                changed.append(key)
                continue
            path = (base_dir / rel).resolve() if not Path(rel).is_absolute() else Path(rel)
            try:
                ok = path.is_file() and path.stat().st_size > 0
            except OSError:
                ok = False
            if not ok:
                rec["status"] = STATUS_MISSING_FILE
                rec["next_retry"] = _now_iso()
                rec["last_outcome"] = "missing_file"
                rec["updated_at"] = _now_iso()
                changed.append(key)
        if changed:
            self.save()
        return changed

    def find_orphan_files(self, transcripts_dir: Path, base_dir: Path) -> List[str]:
        """Return transcript paths on disk not referenced by any index record.

        Walks month subfolders under transcripts_dir. Returns paths relative to
        transcripts_dir when possible (e.g. '2026-07/foo.md'). Never deletes;
        caller logs only.
        """
        if not transcripts_dir.is_dir():
            return []
        referenced: set[str] = set()
        for rec in self.transcripts.values():
            rel = rec.get("file") or ""
            if not rel:
                continue
            try:
                path = (base_dir / rel).resolve() if not Path(rel).is_absolute() else Path(rel).resolve()
                referenced.add(path.name.lower())
            except OSError:
                referenced.add(Path(rel).name.lower())
        orphans: List[str] = []
        root = transcripts_dir.resolve()
        try:
            for pattern in ("*.md", "*.txt"):
                for path in transcripts_dir.rglob(pattern):
                    if not path.is_file():
                        continue
                    if path.name.endswith(".part"):
                        continue
                    if path.name.lower() in referenced:
                        continue
                    try:
                        orphans.append(str(path.resolve().relative_to(root)).replace("\\\\", "/"))
                    except ValueError:
                        orphans.append(path.name)
        except OSError:
            return []
        return sorted(set(orphans))

    def get_scan(self, scope: str = "") -> Dict[str, Any]:
        scan = self._data.get("scan") or {}
        if not isinstance(scan, dict):
            return {}
        if scope:
            sources = scan.get("sources") or {}
            sub = sources.get(scope) if isinstance(sources, dict) else None
            return sub if isinstance(sub, dict) else {}
        return scan

    def watermark_ids(self, scope: str = "") -> List[str]:
        scan = self.get_scan(scope)
        ids = scan.get("watermark_ids") or []
        return [str(x) for x in ids] if isinstance(ids, list) else []

    @property
    def count(self) -> int:
        return len(self.transcripts)

    def status_counts(self) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        for rec in self.transcripts.values():
            st = str(rec.get("status") or "unknown")
            counts[st] = counts.get(st, 0) + 1
        return counts
`,
  "lockfile.py": '"""Atomic process lock with ownership token and heartbeat.\n\nUses O_CREAT|O_EXCL so two processes cannot both create the lock. The lock\npayload stores a random token, PID, and heartbeat timestamp. Release only\nsucceeds when the token still matches. Stale locks are reclaimed only when the\nheartbeat is old AND the owning PID is not alive (or not the original process).\n"""\n\nfrom __future__ import annotations\n\nimport json\nimport os\nimport time\nimport uuid\nfrom dataclasses import dataclass\nfrom datetime import datetime, timezone\nfrom pathlib import Path\nfrom typing import Any, Dict, Optional  # noqa: F401 \u2014 Dict used in helpers\n\n\ndef _now_iso() -> str:\n    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")\n\n\ndef _pid_alive(pid: int) -> bool:\n    if pid <= 0:\n        return False\n    if os.name == "nt":\n        try:\n            import ctypes\n\n            PROCESS_QUERY_LIMITED_INFORMATION = 0x1000\n            STILL_ACTIVE = 259\n            handle = ctypes.windll.kernel32.OpenProcess(\n                PROCESS_QUERY_LIMITED_INFORMATION, False, pid\n            )\n            if not handle:\n                return False\n            try:\n                exit_code = ctypes.c_ulong()\n                if ctypes.windll.kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code)) == 0:\n                    return False\n                return exit_code.value == STILL_ACTIVE\n            finally:\n                ctypes.windll.kernel32.CloseHandle(handle)\n        except Exception:\n            return False\n    # POSIX\n    try:\n        os.kill(pid, 0)\n    except ProcessLookupError:\n        return False\n    except PermissionError:\n        return True\n    except OSError:\n        return False\n    return True\n\n\n@dataclass\nclass LockHandle:\n    path: Path\n    token: str\n    pid: int\n\n    def heartbeat(self) -> None:\n        data = _read(self.path)\n        if not data or data.get("token") != self.token:\n            return\n        data["heartbeat_at"] = _now_iso()\n        data["heartbeat_epoch"] = time.time()\n        _write_replace(self.path, data)\n\n    def release(self) -> bool:\n        data = _read(self.path)\n        if not data:\n            return False\n        if data.get("token") != self.token:\n            return False\n        try:\n            self.path.unlink(missing_ok=True)\n            return True\n        except OSError:\n            return False\n\n\ndef _read(path: Path) -> Optional[Dict[str, Any]]:\n    try:\n        if not path.exists():\n            return None\n        raw = path.read_text(encoding="utf-8")\n        data = json.loads(raw)\n        return data if isinstance(data, dict) else None\n    except (OSError, json.JSONDecodeError, UnicodeError):\n        return None\n\n\ndef _write_replace(path: Path, data: Dict[str, Any]) -> None:\n    tmp = path.with_suffix(path.suffix + ".tmp")\n    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")\n    tmp.replace(path)\n\n\ndef acquire(path: Path, stale_minutes: float = 25.0) -> Optional[LockHandle]:\n    """Try to acquire the lock. Returns a handle or None if held by a healthy peer."""\n    path.parent.mkdir(parents=True, exist_ok=True)\n    token = uuid.uuid4().hex\n    pid = os.getpid()\n    payload = {\n        "token": token,\n        "pid": pid,\n        "started_at": _now_iso(),\n        "heartbeat_at": _now_iso(),\n        "heartbeat_epoch": time.time(),\n    }\n\n    # Fast path: exclusive create.\n    try:\n        fd = os.open(str(path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)\n        try:\n            os.write(fd, json.dumps(payload, indent=2).encode("utf-8"))\n        finally:\n            os.close(fd)\n        return LockHandle(path=path, token=token, pid=pid)\n    except FileExistsError:\n        pass\n    except OSError:\n        return None\n\n    existing = _read(path)\n    if existing is None:\n        # Unreadable or empty; try reclaim by unlink + recreate.\n        try:\n            path.unlink(missing_ok=True)\n        except OSError:\n            return None\n        return acquire(path, stale_minutes=stale_minutes)\n\n    # Legacy plain-PID lock (old format was just a pid string).\n    if "token" not in existing:\n        try:\n            age_min = (time.time() - path.stat().st_mtime) / 60.0\n        except OSError:\n            age_min = stale_minutes + 1\n        legacy_pid = None\n        try:\n            legacy_pid = int(path.read_text(encoding="utf-8").strip())\n        except Exception:\n            legacy_pid = existing.get("pid")\n        if age_min < stale_minutes and legacy_pid and _pid_alive(int(legacy_pid)):\n            return None\n        try:\n            path.unlink(missing_ok=True)\n        except OSError:\n            return None\n        return acquire(path, stale_minutes=stale_minutes)\n\n    owner_pid = int(existing.get("pid") or 0)\n    heartbeat_epoch = existing.get("heartbeat_epoch")\n    if isinstance(heartbeat_epoch, (int, float)):\n        stale = (time.time() - float(heartbeat_epoch)) > (stale_minutes * 60.0)\n    else:\n        try:\n            stale = (time.time() - path.stat().st_mtime) > (stale_minutes * 60.0)\n        except OSError:\n            stale = True\n\n    if not stale and _pid_alive(owner_pid):\n        return None\n\n    # Stale or dead owner: reclaim.\n    try:\n        path.unlink(missing_ok=True)\n    except OSError:\n        return None\n    return acquire(path, stale_minutes=stale_minutes)\n',
  "procs.py": '"""Process helpers for Playwright browser lifecycle on Windows.\n\nHeadless Edge can hang on graceful close. Cleanup is scoped to a unique run\ntoken embedded in the browser launch user-data-dir / env so unrelated Edge or\nPlaywright sessions are never killed.\n"""\n\nfrom __future__ import annotations\n\nimport os\nimport subprocess\nimport threading\nfrom typing import Sequence\n\n_CREATE_NO_WINDOW = 0x08000000\n\n\ndef kill_process_tree(pid: int, timeout: float = 30.0) -> None:\n    """Force-kill a process and its descendants (Windows taskkill /F /T)."""\n    if not pid or pid <= 0:\n        return\n    try:\n        if os.name == "nt":\n            subprocess.run(\n                ["taskkill", "/PID", str(pid), "/T", "/F"],\n                capture_output=True,\n                timeout=timeout,\n                creationflags=_CREATE_NO_WINDOW,\n            )\n        else:\n            # Best-effort POSIX: kill process group if possible.\n            try:\n                os.killpg(pid, 9)\n            except Exception:\n                subprocess.run(["kill", "-9", str(pid)], capture_output=True, timeout=timeout)\n    except Exception:\n        pass\n\n\ndef kill_by_command_token(\n    token: str,\n    process_names: Sequence[str],\n    timeout: float = 40.0,\n) -> None:\n    """Force-kill processes whose command line contains `token`.\n\n    `token` must be unique to this run (e.g. a UUID path segment). Never pass a\n    generic Playwright signature alone.\n    """\n    if not token or len(token) < 8:\n        return\n    names = [n for n in process_names if n]\n    if not names:\n        return\n\n    if os.name == "nt":\n        name_clauses = " -or ".join(f"$_.Name -eq \'{n}\'" for n in names)\n        safe_token = token.replace("\'", "\'\'")\n        ps = (\n            f"Get-CimInstance Win32_Process | Where-Object {{ "\n            f"({name_clauses}) -and ($_.CommandLine -like \'*{safe_token}*\') "\n            f"}} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force "\n            f"-ErrorAction SilentlyContinue }}"\n        )\n        try:\n            subprocess.run(\n                ["powershell", "-NoProfile", "-Command", ps],\n                capture_output=True,\n                timeout=timeout,\n                creationflags=_CREATE_NO_WINDOW,\n            )\n        except Exception:\n            pass\n        return\n\n    # macOS / Linux: pkill by token in the full command line (scoped).\n    try:\n        subprocess.run(\n            ["pkill", "-f", token],\n            capture_output=True,\n            timeout=timeout,\n        )\n    except Exception:\n        pass\n\n\ndef _bounded(fn, timeout: float, on_timeout=None) -> None:\n    """Run ``fn`` on the *calling* thread; fire ``on_timeout`` if it overruns.\n\n    Playwright\'s sync API is bound to the thread (greenlet) that started it, so\n    close()/stop() must not be called from a helper thread: there they raise\n    and the browser/driver is never shut down, which then breaks the next\n    ``sync_playwright().start()`` in this process (e.g. re-login). The watchdog\n    keeps the old hang protection: ``on_timeout`` (typically a scoped kill of\n    this run\'s browser processes) unblocks a hung close.\n    """\n    timer = None\n    if on_timeout is not None and timeout and timeout > 0:\n        timer = threading.Timer(timeout, on_timeout)\n        timer.daemon = True\n        timer.start()\n    try:\n        fn()\n    except Exception:\n        pass\n    finally:\n        if timer is not None:\n            timer.cancel()\n\n\ndef stop_playwright(playwright, timeout: float = 10.0, on_timeout=None) -> None:\n    """Stop the Playwright driver. Call after browsers are closed/killed."""\n    if playwright is None:\n        return\n    _bounded(playwright.stop, timeout, on_timeout)\n\n\ndef close_context(context, timeout: float = 5.0, on_timeout=None) -> None:\n    if context is None:\n        return\n    _bounded(context.close, timeout, on_timeout)\n\n\ndef close_browser(browser, timeout: float = 5.0, on_timeout=None) -> None:\n    if browser is None:\n        return\n    _bounded(browser.close, timeout, on_timeout)\n\n\nclass BrowserSession:\n    """Owns one Playwright driver + browser + context for a single run phase."""\n\n    def __init__(\n        self,\n        *,\n        headless: bool,\n        run_token: str,\n        process_names: Sequence[str],\n        launch_kwargs: dict,\n        new_context_fn,\n        use_saved_state: bool = True,\n    ):\n        self.headless = headless\n        self.run_token = run_token\n        self.process_names = list(process_names)\n        self._launch_kwargs = dict(launch_kwargs)\n        self._new_context_fn = new_context_fn\n        self.use_saved_state = use_saved_state\n        self.playwright = None\n        self.browser = None\n        self.context = None\n        self.page = None\n\n    def start(self):\n        from playwright.sync_api import sync_playwright\n\n        # Unique marker so cleanup only targets this session\'s processes.\n        # Playwright puts the user data dir on the command line for the channel.\n        os.environ["ZOOM_SYNC_RUN_TOKEN"] = self.run_token\n        self.playwright = sync_playwright().start()\n        kwargs = dict(self._launch_kwargs)\n        # args marker appears on the process command line for scoped kill.\n        args = list(kwargs.get("args") or [])\n        args.append(f"--zoom-sync-run-token={self.run_token}")\n        kwargs["args"] = args\n        try:\n            self.browser = self.playwright.chromium.launch(**kwargs)\n        except Exception:\n            # macOS without Chrome installed: fall back to bundled Chromium.\n            if kwargs.get("channel"):\n                fallback = dict(kwargs)\n                fallback.pop("channel", None)\n                self.browser = self.playwright.chromium.launch(**fallback)\n            else:\n                raise\n        self.context = self._new_context_fn(self.browser, use_saved_state=self.use_saved_state)\n        self.page = self.context.pages[0] if self.context.pages else self.context.new_page()\n        return self\n\n    def _force_kill(self) -> None:\n        # Scoped force-kill for hung Edge/Chrome children from this run only.\n        kill_by_command_token(self.run_token, self.process_names, timeout=30.0)\n\n    def stop(self) -> None:\n        close_context(self.context, timeout=4.0, on_timeout=self._force_kill)\n        close_browser(self.browser, timeout=4.0, on_timeout=self._force_kill)\n        self._force_kill()\n        stop_playwright(self.playwright, timeout=8.0, on_timeout=self._force_kill)\n        self.page = None\n        self.context = None\n        self.browser = None\n        self.playwright = None\n',
  "security.py": `"""Optional Windows ACL hardening for sensitive runtime paths."""

from __future__ import annotations

import logging
import os
import subprocess
from pathlib import Path
from typing import Iterable

log = logging.getLogger("zoom_sync")

_CREATE_NO_WINDOW = 0x08000000


def apply_user_only_acls(paths: Iterable[Path]) -> None:
    """Best-effort: restrict paths to current user, SYSTEM, and Administrators.

    Failures are logged and ignored so sync still works in restricted environments.
    """
    if os.name != "nt":
        return
    user = os.environ.get("USERNAME") or os.environ.get("USER") or ""
    if not user:
        return
    for path in paths:
        try:
            if not path.exists():
                continue
            # Remove inheritance, then grant explicit rights.
            commands = [
                ["icacls", str(path), "/inheritance:r"],
                [
                    "icacls",
                    str(path),
                    "/grant:r",
                    f"{user}:(OI)(CI)F",
                    "SYSTEM:(OI)(CI)F",
                    "Administrators:(OI)(CI)F",
                ],
            ]
            # Files don't need (OI)(CI)
            if path.is_file():
                commands = [
                    ["icacls", str(path), "/inheritance:r"],
                    [
                        "icacls",
                        str(path),
                        "/grant:r",
                        f"{user}:F",
                        "SYSTEM:F",
                        "Administrators:F",
                    ],
                ]
            for cmd in commands:
                result = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=30,
                    creationflags=_CREATE_NO_WINDOW,
                )
                if result.returncode != 0:
                    log.warning(
                        "ACL command failed for %s: %s",
                        path,
                        (result.stderr or result.stdout or "").strip()[:200],
                    )
                    break
        except Exception as exc:  # noqa: BLE001
            log.warning("Could not apply ACLs to %s: %s", path, exc)
`,
  "requirements.txt": "playwright==1.65.2\n",
  "scripts/register-task.ps1": '# Register the Zoom Notes sync scheduled task (every 30 minutes, logged-on only).\n# Run from an elevated or same-user PowerShell session:\n#   powershell -NoProfile -File .\\scripts\\register-task.ps1\n\n$ErrorActionPreference = "Stop"\n\n$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)\n# The Obsidian plugin (schedule.ts) generates the runner as run-sync.ps1.\n# Accept the legacy name run.ps1 as a fallback for older deployments.\n$RunPs1 = Join-Path $Root "run-sync.ps1"\nif (-not (Test-Path -LiteralPath $RunPs1)) {\n    $Legacy = Join-Path $Root "run.ps1"\n    if (Test-Path -LiteralPath $Legacy) {\n        $RunPs1 = $Legacy\n    } else {\n        throw "runner not found at $RunPs1 (or run.ps1)"\n    }\n}\n\n$TaskName = if ($env:ZOOM_TASK_NAME) { $env:ZOOM_TASK_NAME } else { "ZoomNotesSync" }\n$PsExe = Join-Path $env:SystemRoot "System32\\WindowsPowerShell\\v1.0\\powershell.exe"\n$Arg = "-NoProfile -ExecutionPolicy Bypass -File `"$RunPs1`""\n\n$Action = New-ScheduledTaskAction -Execute $PsExe -Argument $Arg -WorkingDirectory $Root\n$Trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(1) `\n    -RepetitionInterval (New-TimeSpan -Minutes 30) `\n    -RepetitionDuration (New-TimeSpan -Days 3650)\n$Settings = New-ScheduledTaskSettingsSet `\n    -MultipleInstances IgnoreNew `\n    -ExecutionTimeLimit (New-TimeSpan -Minutes 30) `\n    -StartWhenAvailable `\n    -AllowStartIfOnBatteries `\n    -DontStopIfGoingOnBatteries\n# Interactive / logged-on user required for SSO re-auth UI.\n$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited\n\nRegister-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger `\n    -Settings $Settings -Principal $Principal -Force | Out-Null\n\nWrite-Host "Registered task \'$TaskName\'."\nWrite-Host "  Action: $PsExe $Arg"\nWrite-Host "  Manage: Get-ScheduledTask -TaskName $TaskName"\nWrite-Host "  Run now: Start-ScheduledTask -TaskName $TaskName"\nWrite-Host "  Remove: Unregister-ScheduledTask -TaskName $TaskName -Confirm:`$false"\n',
  "scripts/check.ps1": '# Local quality gate: unit tests (+ ruff if installed).\n$ErrorActionPreference = "Stop"\n$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)\nSet-Location -LiteralPath $Root\n\n$Py = Join-Path $Root ".venv\\Scripts\\python.exe"\nif (-not (Test-Path -LiteralPath $Py)) { $Py = "python" }\n\nWrite-Host "== pytest =="\n& $Py -m pytest\nif ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }\n\n$Ruff = Join-Path $Root ".venv\\Scripts\\ruff.exe"\nif (Test-Path -LiteralPath $Ruff) {\n    Write-Host "== ruff check =="\n    & $Ruff check .\n    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }\n} else {\n    Write-Host "ruff not installed (optional): pip install ruff"\n}\n\nWrite-Host "OK"\nexit 0\n'
};

// src/runner.ts
var import_child_process = require("child_process");
var fs2 = __toESM(require("fs"));
var path3 = __toESM(require("path"));
var active = null;
function isRunning() {
  return active !== null;
}
function cancelActive() {
  if (!active) return false;
  const child = active;
  const pid = child.pid;
  try {
    if (hostPlatform() === "win32" && pid) {
      (0, import_child_process.spawn)("taskkill", ["/pid", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore"
      });
    } else if (pid) {
      child.kill("SIGTERM");
      window.setTimeout(() => {
        try {
          if (!child.killed) child.kill("SIGKILL");
        } catch {
        }
      }, 3e3);
    }
  } catch {
  }
  active = null;
  return true;
}
var INTERNAL_ZOOM_VARS = /* @__PURE__ */ new Set(["ZOOM_SYNC_RUN_TOKEN", "ZOOM_SYNC_WORKER"]);
function baseChildEnv() {
  const keys = [
    "PATH",
    "Path",
    "PATHEXT",
    "SystemRoot",
    "SYSTEMROOT",
    "windir",
    "TEMP",
    "TMP",
    "TMPDIR",
    // Real user home is required on macOS for Chrome/Chromium (fonts, keychain).
    "HOME",
    "USERPROFILE",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "DISPLAY",
    "WAYLAND_DISPLAY",
    "XAUTHORITY",
    "SSL_CERT_FILE",
    "REQUESTS_CA_BUNDLE",
    "PLAYWRIGHT_BROWSERS_PATH",
    "PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD",
    "ZOOM_BROWSER_CHANNEL",
    "ComSpec",
    "COMSPEC",
    "ProgramFiles",
    "ProgramFiles(x86)",
    "ProgramW6432",
    "DYLD_LIBRARY_PATH",
    "LD_LIBRARY_PATH"
  ];
  const env = {};
  for (const k of keys) {
    const v = process.env[k];
    if (v !== void 0) env[k] = v;
  }
  for (const [k, v] of Object.entries(process.env)) {
    if (v === void 0) continue;
    if (!/^ZOOM_/i.test(k)) continue;
    if (INTERNAL_ZOOM_VARS.has(k.toUpperCase())) continue;
    env[k.toUpperCase()] = v;
  }
  return env;
}
function buildEnv(settings, vaultPath, extra) {
  const transcripts = resolveTranscriptsDir(settings, vaultPath);
  const root = resolveSyncRoot(settings);
  const channel = defaultBrowserChannel();
  const env = {
    ...baseChildEnv(),
    ZOOM_TRANSCRIPTS_DIR: transcripts,
    ZOOM_HEADLESS: settings.headless ? "1" : "0",
    ZOOM_LOG_TITLES: settings.logTitles ? "1" : "0",
    ZOOM_INCLUDE_SHARED: settings.includeShared ? "1" : "0",
    PYTHONUNBUFFERED: "1"
  };
  if (channel && !env.ZOOM_BROWSER_CHANNEL) env.ZOOM_BROWSER_CHANNEL = channel;
  if (root) {
    env.PLAYWRIGHT_BROWSERS_PATH = path3.join(root, ".playwright");
    if (hostPlatform() === "win32") {
      const sandbox = path3.join(root, ".runtime-home");
      env.USERPROFILE = sandbox;
      env.HOME = sandbox;
      env.APPDATA = path3.join(sandbox, "AppData", "Roaming");
      env.LOCALAPPDATA = path3.join(sandbox, "AppData", "Local");
    }
  }
  return { ...env, ...extra };
}
function toError(err) {
  return err instanceof Error ? err : new Error(String(err));
}
async function runProcess(opts) {
  if (active) {
    throw new Error("Another Zoom sync process is already running");
  }
  const root = resolveSyncRoot(opts.settings);
  const cwd = opts.cwd || root || process.cwd();
  const command = opts.command || resolvePython(opts.settings);
  const args = opts.args ?? [];
  const env = buildEnv(opts.settings, opts.vaultPath, opts.env);
  const started = Date.now();
  const cmdLabel = `${command} ${args.join(" ")}`.trim();
  return new Promise((resolve2, reject) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer = null;
    let child;
    try {
      child = (0, import_child_process.spawn)(command, args, {
        cwd,
        env,
        windowsHide: true,
        shell: false
      });
    } catch (e) {
      reject(toError(e));
      return;
    }
    active = child;
    const finish = (code, signal) => {
      if (settled) return;
      settled = true;
      if (timer !== null) window.clearTimeout(timer);
      if (active === child) active = null;
      resolve2({
        kind: opts.kind,
        code,
        signal,
        stdout,
        stderr,
        durationMs: Date.now() - started,
        command: cmdLabel
      });
    };
    if (opts.timeoutMs && opts.timeoutMs > 0) {
      timer = window.setTimeout(() => {
        cancelActive();
        finish(null, "SIGTERM");
      }, opts.timeoutMs);
    }
    const feed = (chunk, stream) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      if (stream === "stdout") stdout += text;
      else stderr += text;
      if (opts.onLine) {
        for (const line of text.split(/\r?\n/)) {
          if (line) opts.onLine(line, stream);
        }
      }
      if (stdout.length > 2e5) stdout = stdout.slice(-15e4);
      if (stderr.length > 2e5) stderr = stderr.slice(-15e4);
    };
    const onStdout = (chunk) => feed(chunk, "stdout");
    const onStderr = (chunk) => feed(chunk, "stderr");
    child.stdout.on("data", onStdout);
    child.stderr.on("data", onStderr);
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      if (timer !== null) window.clearTimeout(timer);
      if (active === child) active = null;
      reject(toError(err));
    });
    child.on("close", (code, signal) => finish(code, signal));
  });
}
async function runSync(settings, vaultPath, onLine, opts = {}) {
  const root = resolveSyncRoot(settings);
  if (!looksLikeSyncRoot(root)) {
    throw new Error(`Invalid sync root (need sync.py): ${root || "(empty)"}`);
  }
  const py = resolvePython(settings);
  const args = [path3.join(root, "sync.py")];
  if (opts.backfill) args.push("--backfill");
  return runProcess({
    kind: "sync",
    settings,
    vaultPath,
    command: py,
    args,
    cwd: root,
    // Backfill worker may run up to 60 min (ZOOM_WORKER_TIMEOUT_SECONDS default).
    timeoutMs: (opts.backfill ? 65 : 25) * 60 * 1e3,
    onLine
  });
}
async function runLogin(settings, vaultPath, onLine) {
  const root = resolveSyncRoot(settings);
  if (!looksLikeSyncRoot(root)) {
    throw new Error(`Invalid sync root (need login.py): ${root || "(empty)"}`);
  }
  const py = resolvePython(settings);
  return runProcess({
    kind: "login",
    settings,
    vaultPath,
    command: py,
    args: [path3.join(root, "login.py")],
    cwd: root,
    env: { ZOOM_HEADLESS: "0" },
    timeoutMs: 15 * 60 * 1e3,
    onLine
  });
}
async function runSetupVenv(settings, vaultPath, systemPython, onLine) {
  const root = resolveSyncRoot(settings);
  if (!looksLikeSyncRoot(root)) {
    throw new Error(`Invalid sync root: ${root || "(empty)"}`);
  }
  const venvDir = path3.join(root, ".venv");
  return runProcess({
    kind: "setup-venv",
    settings,
    vaultPath,
    command: systemPython,
    args: ["-m", "venv", venvDir],
    cwd: root,
    timeoutMs: 5 * 60 * 1e3,
    onLine
  });
}
async function runPipInstall(settings, vaultPath, onLine) {
  const root = resolveSyncRoot(settings);
  const py = resolvePython(settings);
  const req = path3.join(root, "requirements.txt");
  if (!fs2.existsSync(req)) throw new Error(`Missing ${req}`);
  return runProcess({
    kind: "pip-install",
    settings,
    vaultPath,
    command: py,
    args: ["-m", "pip", "install", "-r", req],
    cwd: root,
    timeoutMs: 15 * 60 * 1e3,
    onLine
  });
}
function exitLabel(code) {
  if (code === null) return "killed";
  if (code === 0) return "ok";
  if (code === 1) return "hard fail";
  if (code === 2) return "degraded";
  if (code === 3) return "locked";
  return `exit ${code}`;
}

// src/provision.ts
function defaultBackendRoot(vaultPath, configDir) {
  return path4.join(vaultPath, configDir, "zoom-mynotes-backend");
}
function writeBundledBackend(destRoot) {
  const written = [];
  fs3.mkdirSync(destRoot, { recursive: true });
  for (const [rel, content] of Object.entries(BACKEND_FILES)) {
    const full = path4.join(destRoot, ...rel.split("/"));
    fs3.mkdirSync(path4.dirname(full), { recursive: true });
    fs3.writeFileSync(full, content, "utf8");
    written.push(rel);
  }
  return written;
}
function ensureBundledBackend(vaultPath, configDir, settings) {
  const preferred = settings.syncRoot && looksLikeSyncRoot(settings.syncRoot) ? settings.syncRoot : defaultBackendRoot(vaultPath, configDir);
  const wrote = writeBundledBackend(preferred);
  settings.syncRoot = preferred;
  return {
    root: preferred,
    wrote,
    reused: looksLikeSyncRoot(preferred)
  };
}
function emptySettings() {
  return {
    syncRoot: "",
    pythonPath: "",
    outputFolder: "mynotes",
    autoSyncMinutes: 0,
    headless: true,
    logTitles: false,
    includeShared: false,
    taskName: "ZoomNotesSync",
    lastSyncAt: "",
    lastExitCode: null,
    lastStatus: ""
  };
}
async function tryPythonCmd(cmd, onLog) {
  try {
    const result = await runProcess({
      kind: "custom",
      settings: emptySettings(),
      vaultPath: process.cwd(),
      command: cmd,
      args: ["-c", "import sys; print(sys.executable)"],
      cwd: process.cwd(),
      timeoutMs: 15e3,
      onLine: onLog ? (l) => onLog(l) : void 0
    });
    const line = (result.stdout || "").trim().split(/\r?\n/).filter(Boolean).pop();
    if (result.code === 0 && line) return line;
  } catch {
  }
  return null;
}
async function findSystemPython(onLog) {
  const candidates = hostPlatform() === "win32" ? ["py", "python", "python3"] : [
    "python3",
    "python",
    "/opt/homebrew/bin/python3",
    "/usr/local/bin/python3",
    "/usr/bin/python3"
  ];
  for (const cmd of candidates) {
    const found = await tryPythonCmd(cmd, onLog);
    if (found) return found;
  }
  return null;
}
function portablePythonBinary(pythonRoot) {
  const candidates = hostPlatform() === "win32" ? [
    path4.join(pythonRoot, "python.exe"),
    path4.join(pythonRoot, "python", "python.exe")
  ] : [
    path4.join(pythonRoot, "bin", "python3"),
    path4.join(pythonRoot, "python", "bin", "python3"),
    path4.join(pythonRoot, "bin", "python")
  ];
  for (const c of candidates) {
    if (isFile(c) || pathExists(c)) return c;
  }
  return null;
}
function portablePythonAsset() {
  const tag = "20260718";
  const ver = "3.12.13";
  const plat = hostPlatform();
  const arch = process.arch;
  let triple = null;
  if (plat === "darwin" && arch === "arm64") {
    triple = "aarch64-apple-darwin";
  } else if (plat === "darwin" && arch === "x64") {
    triple = "x86_64-apple-darwin";
  } else if (plat === "linux" && arch === "arm64") {
    triple = "aarch64-unknown-linux-gnu";
  } else if (plat === "linux" && arch === "x64") {
    triple = "x86_64-unknown-linux-gnu";
  } else if (plat === "win32" && arch === "arm64") {
    triple = "aarch64-pc-windows-msvc";
  } else if (plat === "win32" && (arch === "x64" || arch === "ia32")) {
    triple = "x86_64-pc-windows-msvc";
  }
  if (!triple) return null;
  const name = `cpython-${ver}+${tag}-${triple}-install_only.tar.gz`;
  const url = `https://github.com/astral-sh/python-build-standalone/releases/download/${tag}/${name}`;
  return { tag, name, url };
}
function downloadToFile(url, dest) {
  return new Promise((resolve2, reject) => {
    const maxRedirects = 5;
    const go = (current, left) => {
      const lib = current.startsWith("http://") ? http : https;
      const req = lib.get(current, (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location && left > 0) {
          res.resume();
          go(res.headers.location, left - 1);
          return;
        }
        if (code !== 200) {
          res.resume();
          reject(new Error(`Download failed HTTP ${code} for ${current}`));
          return;
        }
        fs3.mkdirSync(path4.dirname(dest), { recursive: true });
        const out = fs3.createWriteStream(dest);
        res.pipe(out);
        out.on("finish", () => out.close(() => resolve2()));
        out.on("error", reject);
      });
      req.on("error", reject);
    };
    go(url, maxRedirects);
  });
}
async function extractTarGz(archive, destDir, settings, vaultPath, onLog) {
  fs3.mkdirSync(destDir, { recursive: true });
  const tar = hostPlatform() === "win32" ? "tar.exe" : "tar";
  const result = await runProcess({
    kind: "custom",
    settings,
    vaultPath,
    command: tar,
    args: ["-xzf", archive, "-C", destDir],
    cwd: destDir,
    timeoutMs: 5 * 60 * 1e3,
    onLine: onLog ? (l) => onLog(l) : void 0
  });
  if (result.code !== 0) {
    throw new Error(
      `Failed to extract Python archive (exit ${result.code}): ${result.stderr || result.stdout}`
    );
  }
}
async function ensurePython(backendRoot, settings, vaultPath, onLog) {
  for (const c of venvPythonCandidates(backendRoot)) {
    if (isFile(c) || pathExists(c)) {
      return { python: c, source: "venv" };
    }
  }
  if (settings.pythonPath && pathExists(settings.pythonPath)) {
    return { python: settings.pythonPath, source: "system" };
  }
  const system = await findSystemPython(onLog);
  if (system) return { python: system, source: "system" };
  const portableRoot = path4.join(backendRoot, ".python");
  const existing = portablePythonBinary(portableRoot);
  if (existing) return { python: existing, source: "portable" };
  const asset = portablePythonAsset();
  if (!asset) {
    throw new Error(
      `No system Python found and no portable build for ${process.platform}/${process.arch}. Install Python 3.11+ and retry.`
    );
  }
  onLog?.(`Downloading portable Python: ${asset.name}`);
  const archive = path4.join(backendRoot, ".cache", asset.name);
  await downloadToFile(asset.url, archive);
  onLog?.("Extracting portable Python\u2026");
  fs3.rmSync(portableRoot, { recursive: true, force: true });
  fs3.mkdirSync(portableRoot, { recursive: true });
  await extractTarGz(archive, portableRoot, settings, vaultPath, onLog);
  const bin = portablePythonBinary(portableRoot);
  if (!bin) {
    throw new Error(
      `Portable Python extracted but interpreter not found under ${portableRoot}`
    );
  }
  return { python: bin, source: "portable" };
}

// src/schedule.ts
var fs4 = __toESM(require("fs"));
var path5 = __toESM(require("path"));
var CRON_BEGIN = "# BEGIN zoom-mynotes-sync";
var CRON_END = "# END zoom-mynotes-sync";
function writeLocalEnvFiles(settings, vaultPath) {
  const root = resolveSyncRoot(settings);
  const out = resolveTranscriptsDir(settings, vaultPath);
  const py = resolvePython(settings);
  const channel = defaultBrowserChannel();
  const syncPy = path5.join(root, "sync.py");
  const envSh = path5.join(root, "local-env.sh");
  const envPs1 = path5.join(root, "local-env.ps1");
  const runSh = path5.join(root, "run-sync.sh");
  const runPs1 = path5.join(root, "run-sync.ps1");
  const shBody = `# Generated by Zoom MyNotes Sync Obsidian plugin \u2014 do not commit secrets.
export ZOOM_TRANSCRIPTS_DIR=${shellQuotePosix(out)}
export ZOOM_HEADLESS=\${ZOOM_HEADLESS:-1}
export ZOOM_LOG_TITLES=\${ZOOM_LOG_TITLES:-0}
export ZOOM_INCLUDE_SHARED=${settings.includeShared ? "1" : "0"}
export ZOOM_BROWSER_CHANNEL=\${ZOOM_BROWSER_CHANNEL:-${channel}}
export PYTHONUNBUFFERED=1
`;
  const psBody = `# Generated by Zoom MyNotes Sync Obsidian plugin \u2014 do not commit secrets.
$env:ZOOM_TRANSCRIPTS_DIR = ${shellQuotePowerShell(out)}
if (-not $env:ZOOM_HEADLESS) { $env:ZOOM_HEADLESS = '1' }
if (-not $env:ZOOM_LOG_TITLES) { $env:ZOOM_LOG_TITLES = '0' }
$env:ZOOM_INCLUDE_SHARED = '${settings.includeShared ? "1" : "0"}'
if (-not $env:ZOOM_BROWSER_CHANNEL) { $env:ZOOM_BROWSER_CHANNEL = '${channel}' }
$env:PYTHONUNBUFFERED = '1'
`;
  const runShBody = `#!/usr/bin/env bash
set -euo pipefail
ROOT=${shellQuotePosix(root)}
cd "$ROOT"
# shellcheck disable=SC1091
source "$ROOT/local-env.sh"
exec ${shellQuotePosix(py)} ${shellQuotePosix(syncPy)}
`;
  const runPsBody = `$ErrorActionPreference = 'Stop'
$Root = ${shellQuotePowerShell(root)}
Set-Location -LiteralPath $Root
. (Join-Path $Root 'local-env.ps1')
& ${shellQuotePowerShell(py)} ${shellQuotePowerShell(syncPy)}
exit $LASTEXITCODE
`;
  fs4.writeFileSync(envSh, shBody, "utf8");
  fs4.writeFileSync(envPs1, psBody, "utf8");
  fs4.writeFileSync(runSh, runShBody, { encoding: "utf8", mode: 493 });
  fs4.writeFileSync(runPs1, runPsBody, "utf8");
  try {
    fs4.chmodSync(runSh, 493);
    fs4.chmodSync(envSh, 420);
  } catch {
  }
  return { envSh, envPs1, runSh, runPs1 };
}
async function registerWindows(ctx, runPs1) {
  const root = resolveSyncRoot(ctx.settings);
  const script = path5.join(root, "scripts", "register-task.ps1");
  const ps = "powershell.exe";
  if (isFile(script)) {
    return runProcess({
      kind: "register-task",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: ps,
      args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script],
      cwd: root,
      env: {
        ZOOM_TASK_NAME: ctx.settings.taskName || "ZoomNotesSync"
      },
      timeoutMs: 2 * 60 * 1e3,
      onLine: ctx.onLine
    });
  }
  const name = sanitizeJobName(ctx.settings.taskName);
  const tr = `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${runPs1}"`;
  return runProcess({
    kind: "register-task",
    settings: ctx.settings,
    vaultPath: ctx.vaultPath,
    command: "schtasks",
    args: [
      "/Create",
      "/F",
      "/TN",
      name,
      "/SC",
      "MINUTE",
      "/MO",
      "30",
      "/TR",
      tr,
      "/RL",
      "LIMITED"
    ],
    cwd: root,
    timeoutMs: 2 * 60 * 1e3,
    onLine: ctx.onLine
  });
}
async function registerDarwin(ctx, runSh) {
  const name = sanitizeJobName(ctx.settings.taskName);
  const label = `com.zoom-mynotes-sync.${name}`;
  const root = resolveSyncRoot(ctx.settings);
  const agentsDir = path5.join(root, "launchd");
  fs4.mkdirSync(agentsDir, { recursive: true });
  const plistPath = path5.join(agentsDir, `${label}.plist`);
  const logOut = path5.join(root, "logs", "launchd-stdout.log");
  const logErr = path5.join(root, "logs", "launchd-stderr.log");
  fs4.mkdirSync(path5.join(root, "logs"), { recursive: true });
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${escapeXml(runSh)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${escapeXml(root)}</string>
  <key>StartInterval</key>
  <integer>1800</integer>
  <key>RunAtLoad</key>
  <false/>
  <key>StandardOutPath</key>
  <string>${escapeXml(logOut)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(logErr)}</string>
  <key>ProcessType</key>
  <string>Background</string>
</dict>
</plist>
`;
  fs4.writeFileSync(plistPath, plist, "utf8");
  await runProcess({
    kind: "register-task",
    settings: ctx.settings,
    vaultPath: ctx.vaultPath,
    command: "launchctl",
    args: ["unload", plistPath],
    cwd: root,
    timeoutMs: 3e4,
    onLine: ctx.onLine
  }).catch(() => void 0);
  return runProcess({
    kind: "register-task",
    settings: ctx.settings,
    vaultPath: ctx.vaultPath,
    command: "launchctl",
    args: ["load", plistPath],
    cwd: root,
    timeoutMs: 3e4,
    onLine: ctx.onLine
  });
}
async function registerLinux(ctx, runSh) {
  const root = resolveSyncRoot(ctx.settings);
  const name = sanitizeJobName(ctx.settings.taskName);
  const begin = `${CRON_BEGIN} ${name}`;
  const end = `${CRON_END} ${name}`;
  const line = `*/30 * * * * /bin/bash ${shellQuotePosix(runSh)} >> ${shellQuotePosix(
    path5.join(root, "logs", "cron-sync.log")
  )} 2>&1`;
  fs4.mkdirSync(path5.join(root, "logs"), { recursive: true });
  let existing = "";
  try {
    const r = await runProcess({
      kind: "custom",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: "crontab",
      args: ["-l"],
      cwd: root,
      timeoutMs: 15e3,
      onLine: ctx.onLine
    });
    if (r.code === 0) existing = r.stdout || "";
  } catch {
    existing = "";
  }
  const stripped = stripCronBlock(existing, begin, end);
  const next = (stripped.trimEnd() ? stripped.trimEnd() + "\n" : "") + `${begin}
${line}
${end}
`;
  const tmp = path5.join(root, ".zoom-mynotes-crontab.tmp");
  fs4.writeFileSync(tmp, next, "utf8");
  try {
    const r = await runProcess({
      kind: "register-task",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: "crontab",
      args: [tmp],
      cwd: root,
      timeoutMs: 15e3,
      onLine: ctx.onLine
    });
    return r;
  } finally {
    try {
      fs4.unlinkSync(tmp);
    } catch {
    }
  }
}
function stripCronBlock(src, begin, end) {
  const lines = src.split(/\r?\n/);
  const out = [];
  let skipping = false;
  for (const line of lines) {
    if (line.trim() === begin) {
      skipping = true;
      continue;
    }
    if (line.trim() === end) {
      skipping = false;
      continue;
    }
    if (!skipping) out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n") + (out.length ? "\n" : "");
}
function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
async function runRegisterSchedule(ctx) {
  const files = writeLocalEnvFiles(ctx.settings, ctx.vaultPath);
  const platform = hostPlatform();
  const label = schedulerLabel();
  if (platform === "win32") {
    const result = await registerWindows(ctx, files.runPs1);
    return {
      result,
      detail: result.code === 0 ? `${label} job '${sanitizeJobName(ctx.settings.taskName)}' every 30 min` : `Failed to register ${label}`
    };
  }
  if (platform === "darwin") {
    const result = await registerDarwin(ctx, files.runSh);
    return {
      result,
      detail: result.code === 0 ? `${label}: com.zoom-mynotes-sync.${sanitizeJobName(
        ctx.settings.taskName
      )} every 30 min` : `Failed to load LaunchAgent`
    };
  }
  if (platform === "linux") {
    const result = await registerLinux(ctx, files.runSh);
    return {
      result,
      detail: result.code === 0 ? `${label} entry every 30 min (user crontab)` : `Failed to install crontab entry (is cron available?)`
    };
  }
  return {
    result: {
      kind: "register-task",
      code: 0,
      signal: null,
      stdout: "",
      stderr: "",
      durationMs: 0,
      command: "(skip)"
    },
    detail: `Background scheduling not automated on ${process.platform}. Use Obsidian auto-sync or run ${files.runSh} manually.`
  };
}

// src/deploy.ts
function step(id, title, status = "pending", detail = "") {
  return { id, title, status, detail };
}
function initialSteps() {
  return [
    step("root", "Install Python backend"),
    step("python", "Locate or download Python"),
    step("venv", "Create .venv"),
    step("deps", "Install Python packages"),
    step("playwright", `Install Playwright browser (${platformLabel()})`),
    step("output", "Prepare transcripts folder"),
    step("auth", "Check Zoom login state"),
    step("task", `Register ${schedulerLabel()} job`),
    step("plugin", "Install plugin into this vault")
  ];
}
function summarizeResult(r) {
  const out = (r.stdout || r.stderr || "").trim();
  const tail = out.slice(-400);
  return `exit=${r.code} ${tail}`.trim();
}
function resolveVenvPython(root) {
  for (const c of venvPythonCandidates(root)) {
    if (isFile(c) || pathExists(c)) return c;
  }
  return null;
}
async function runFullDeploy(ctx) {
  const steps = initialSteps();
  const set = (id, status, detail) => {
    const s = steps.find((x) => x.id === id);
    if (s) {
      s.status = status;
      s.detail = detail;
    }
    ctx.onUpdate([...steps]);
  };
  const log = (line) => ctx.onLog?.(line);
  const configDir = (ctx.configDir || "").trim();
  if (!configDir) {
    set(
      "root",
      "fail",
      "Missing vault config directory (Vault.configDir is empty)."
    );
    return steps;
  }
  set("root", "running", "Writing bundled backend\u2026");
  let root = "";
  try {
    const provisioned = ensureBundledBackend(
      ctx.vaultPath,
      configDir,
      ctx.settings
    );
    root = provisioned.root;
    if (!looksLikeSyncRoot(root)) {
      set(
        "root",
        "fail",
        `Backend incomplete at ${root} (need sync.py, config.py, requirements.txt)`
      );
      return steps;
    }
    set(
      "root",
      "ok",
      provisioned.reused ? `Using existing backend:
${root}` : `Installed backend (${provisioned.wrote.length} files):
${root}`
    );
  } catch (e) {
    set("root", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  set("python", "running", "Searching for Python (download if missing)\u2026");
  let bootstrapPy = "";
  try {
    const found = await ensurePython(root, ctx.settings, ctx.vaultPath, log);
    bootstrapPy = found.python;
    set(
      "python",
      "ok",
      `${found.source}: ${bootstrapPy}`
    );
  } catch (e) {
    set("python", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  set("venv", "running", "Creating .venv if needed\u2026");
  let venvPy = resolveVenvPython(root);
  if (venvPy) {
    set("venv", "ok", `Exists: ${venvPy}`);
  } else {
    try {
      const r = await runSetupVenv(
        ctx.settings,
        ctx.vaultPath,
        bootstrapPy,
        log
      );
      venvPy = resolveVenvPython(root);
      if (r.code !== 0 || !venvPy) {
        set("venv", "fail", summarizeResult(r));
        return steps;
      }
      set("venv", "ok", venvPy);
    } catch (e) {
      set("venv", "fail", e instanceof Error ? e.message : String(e));
      return steps;
    }
  }
  ctx.settings.pythonPath = venvPy;
  ctx.settings.syncRoot = root;
  set("deps", "running", "pip install -r requirements.txt\u2026");
  try {
    const r = await runPipInstall(ctx.settings, ctx.vaultPath, log);
    if (r.code !== 0) {
      set("deps", "fail", summarizeResult(r));
      return steps;
    }
    set("deps", "ok", "requirements installed");
  } catch (e) {
    set("deps", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  const channel = defaultBrowserChannel();
  set("playwright", "running", `import playwright + ensure ${channel || "chromium"}\u2026`);
  try {
    const py = resolvePython(ctx.settings);
    const r = await runProcess({
      kind: "custom",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: py,
      args: ["-c", "import playwright; print('playwright ok')"],
      cwd: root,
      timeoutMs: 3e4,
      onLine: log
    });
    if (r.code !== 0) {
      set("playwright", "fail", summarizeResult(r));
      return steps;
    }
    const installTargets = channel === "msedge" ? ["msedge"] : channel === "chrome" ? ["chrome", "chromium"] : ["chromium"];
    let lastCode = 0;
    for (const target of installTargets) {
      const ir = await runProcess({
        kind: "custom",
        settings: ctx.settings,
        vaultPath: ctx.vaultPath,
        command: py,
        args: ["-m", "playwright", "install", target],
        cwd: root,
        timeoutMs: 15 * 60 * 1e3,
        onLine: log
      });
      lastCode = ir.code ?? 1;
      if (ir.code === 0) break;
    }
    const smoke = await runProcess({
      kind: "custom",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: py,
      args: [
        "-c",
        "from playwright.sync_api import sync_playwright\nimport os\nch=(os.environ.get('ZOOM_BROWSER_CHANNEL') or '').strip()\np=sync_playwright().start()\ntry:\n  kw={'headless':True}\n  if ch: kw['channel']=ch\n  b=p.chromium.launch(**kw); b.close(); print('launch ok', ch or 'chromium')\nexcept Exception as e:\n  if ch:\n    b=p.chromium.launch(headless=True); b.close(); print('fallback chromium ok', type(e).__name__)\n  else:\n    raise\nfinally:\n  p.stop()\n"
      ],
      cwd: root,
      timeoutMs: 12e4,
      onLine: log
    });
    if (smoke.code !== 0) {
      set(
        "playwright",
        "fail",
        `Browser launch failed (channel=${channel || "chromium"}). On macOS install Google Chrome, or re-run deploy. ${summarizeResult(smoke)}`
      );
      return steps;
    }
    set(
      "playwright",
      "ok",
      `${(smoke.stdout || "").trim() || "ok"}; install_exit=${lastCode} (${platformLabel()})`
    );
  } catch (e) {
    set("playwright", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  set("output", "running", "Creating transcripts folder\u2026");
  try {
    const out = resolveTranscriptsDir(ctx.settings, ctx.vaultPath);
    fs5.mkdirSync(out, { recursive: true });
    const files = writeLocalEnvFiles(ctx.settings, ctx.vaultPath);
    set(
      "output",
      "ok",
      `${out}
(wrote ${path6.basename(files.envSh)}, ${path6.basename(
        files.envPs1
      )}, ${path6.basename(files.runSh)}, ${path6.basename(files.runPs1)})`
    );
  } catch (e) {
    set("output", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  set("auth", "running", "Checking storage_state.json\u2026");
  const state = path6.join(root, "storage_state.json");
  if (isFile(state)) {
    set("auth", "ok", `Session present: ${state}`);
  } else {
    set(
      "auth",
      "skip",
      "No login yet \u2014 run command \u201CLogin (interactive SSO)\u201D once after deploy."
    );
  }
  set("task", "running", `Registering ${schedulerLabel()}\u2026`);
  try {
    const { result, detail } = await runRegisterSchedule({
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      onLine: log
    });
    if (hostPlatform() === "other") {
      set("task", "skip", detail);
    } else if (result.code !== 0) {
      set("task", "fail", `${detail}
${summarizeResult(result)}`);
    } else {
      set("task", "ok", detail);
    }
  } catch (e) {
    set("task", "fail", e instanceof Error ? e.message : String(e));
  }
  set("plugin", "running", `Copying plugin into ${configDir}/plugins\u2026`);
  try {
    const dest = path6.join(
      ctx.vaultPath,
      configDir,
      "plugins",
      "zoom-mynotes-sync"
    );
    fs5.mkdirSync(dest, { recursive: true });
    const files = ["main.js", "manifest.json", "styles.css"];
    const srcDir = ctx.pluginDir;
    const copied = [];
    for (const f of files) {
      const from = path6.join(srcDir, f);
      if (!pathExists(from)) {
        if (pathExists(path6.join(dest, f))) {
          copied.push(`${f} (present)`);
          continue;
        }
        throw new Error(`Missing build artifact: ${from}`);
      }
      fs5.copyFileSync(from, path6.join(dest, f));
      copied.push(f);
    }
    const community = path6.join(
      ctx.vaultPath,
      configDir,
      "community-plugins.json"
    );
    let list = [];
    if (isFile(community)) {
      try {
        list = JSON.parse(fs5.readFileSync(community, "utf8"));
        if (!Array.isArray(list)) list = [];
      } catch {
        list = [];
      }
    }
    if (!list.includes("zoom-mynotes-sync")) {
      list.push("zoom-mynotes-sync");
      fs5.writeFileSync(community, JSON.stringify(list, null, 2) + "\n", "utf8");
    }
    set(
      "plugin",
      "ok",
      `Plugin ready at ${dest} (${copied.join(", ")}).`
    );
  } catch (e) {
    set("plugin", "fail", e instanceof Error ? e.message : String(e));
  }
  return steps;
}
function detectDefaultSyncRoot(pluginDir) {
  const candidates = [
    path6.resolve(pluginDir, ".."),
    path6.resolve(pluginDir, "..", ".."),
    path6.resolve(pluginDir, "..", "..", "..")
  ];
  for (const c of candidates) {
    if (looksLikeSyncRoot(c)) return c;
  }
  return "";
}
function deploySummary(steps) {
  const fail = steps.filter((s) => s.status === "fail");
  const ok = steps.filter((s) => s.status === "ok");
  const skip = steps.filter((s) => s.status === "skip");
  if (fail.length)
    return `Deploy incomplete: ${fail.map((f) => f.id).join(", ")} failed`;
  return `Deploy OK (${ok.length} ok, ${skip.length} skipped)`;
}

// src/settings.ts
var DEFAULT_SETTINGS = {
  syncRoot: "",
  pythonPath: "",
  outputFolder: "mynotes",
  autoSyncMinutes: 0,
  headless: true,
  logTitles: false,
  includeShared: false,
  taskName: "ZoomNotesSync",
  lastSyncAt: "",
  lastExitCode: null,
  lastStatus: ""
};

// src/main.ts
var ZoomMyNotesSyncPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.settings = { ...DEFAULT_SETTINGS };
    this.statusEl = null;
    this.autoTimer = null;
    this.running = false;
  }
  async onload() {
    await this.loadSettings();
    if (!this.settings.syncRoot) {
      const guessed = detectDefaultSyncRoot(this.manifest.dir || "");
      if (guessed) {
        this.settings.syncRoot = guessed;
        await this.saveSettings();
      }
    }
    this.statusEl = this.addStatusBarItem();
    this.statusEl.addClass("zoom-sync-status");
    this.refreshStatusBar();
    this.addRibbonIcon("audio-file", "Zoom MyNotes Sync", () => {
      void this.commandSync();
    });
    this.addCommand({
      id: "zoom-sync-now",
      name: "Sync now",
      callback: () => void this.commandSync()
    });
    this.addCommand({
      id: "zoom-sync-backfill",
      name: "Full backfill sync (walk entire notes list)",
      callback: () => void this.commandSync(false, true)
    });
    this.addCommand({
      id: "zoom-sync-login",
      name: "Login (interactive SSO)",
      callback: () => void this.commandLogin()
    });
    this.addCommand({
      id: "zoom-sync-deploy",
      name: "Open deploy wizard",
      callback: () => new DeployModal(this.app, this).open()
    });
    this.addCommand({
      id: "zoom-sync-cancel",
      name: "Cancel running job",
      callback: () => {
        if (cancelActive()) {
          new import_obsidian.Notice("Zoom sync: cancelled");
          this.setRunning(false, "cancelled");
        } else {
          new import_obsidian.Notice("Zoom sync: nothing running");
        }
      }
    });
    this.addCommand({
      id: "zoom-sync-open-folder",
      name: "Open transcripts folder",
      callback: () => void this.openTranscriptsFolder()
    });
    this.addCommand({
      id: "zoom-sync-show-log",
      name: "Show latest sync log",
      callback: () => new LogModal(this.app, this).open()
    });
    this.addSettingTab(new ZoomSyncSettingTab(this.app, this));
    this.rescheduleAutoSync();
  }
  onunload() {
    if (this.autoTimer !== null) {
      window.clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
    cancelActive();
  }
  async loadSettings() {
    const data = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.rescheduleAutoSync();
    this.refreshStatusBar();
  }
  /**
   * Rewrite the background job's env scripts after a setting it reads changes,
   * so the scheduled sync matches "Sync now". Only when deploy already wrote them.
   */
  refreshScheduledEnv() {
    try {
      const root = resolveSyncRoot(this.settings);
      if (!root || !looksLikeSyncRoot(root)) return;
      const envSh = path7.join(root, "local-env.sh");
      const envPs1 = path7.join(root, "local-env.ps1");
      if (!isFile(envSh) && !isFile(envPs1)) return;
      writeLocalEnvFiles(this.settings, this.vaultPath());
    } catch (e) {
      console.warn("Zoom MyNotes Sync: could not update background job settings", e);
    }
  }
  vaultPath() {
    const adapter = this.app.vault.adapter;
    if (typeof adapter.getBasePath === "function") {
      return adapter.getBasePath();
    }
    throw new Error("Vault base path unavailable (desktop only)");
  }
  configDir() {
    return this.app.vault.configDir;
  }
  pluginSourceDir() {
    const dir = this.manifest.dir;
    if (dir) {
      const abs = path7.join(this.vaultPath(), dir);
      if (isFile(path7.join(abs, "main.js"))) return abs;
    }
    const root = resolveSyncRoot(this.settings);
    if (root) {
      const dev = path7.join(root, "Zoom-MyNotes-Obsidian-plugin");
      if (isFile(path7.join(dev, "main.js"))) return dev;
    }
    return dir ? path7.join(this.vaultPath(), dir) : "";
  }
  rescheduleAutoSync() {
    if (this.autoTimer !== null) {
      window.clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
    const mins = Number(this.settings.autoSyncMinutes) || 0;
    if (mins <= 0) return;
    this.autoTimer = window.setInterval(() => {
      if (!this.running && !isRunning()) void this.commandSync(true);
    }, mins * 60 * 1e3);
  }
  setRunning(running, status) {
    this.running = running;
    if (status !== void 0) this.settings.lastStatus = status;
    this.refreshStatusBar();
  }
  refreshStatusBar() {
    if (!this.statusEl) return;
    this.statusEl.removeClass("is-running");
    this.statusEl.removeClass("is-error");
    this.statusEl.removeClass("is-ok");
    if (this.running) {
      this.statusEl.addClass("is-running");
      this.statusEl.setText("Zoom sync: running\u2026");
      return;
    }
    const code = this.settings.lastExitCode;
    const label = this.settings.lastStatus || (code === null || code === void 0 ? "idle" : `last ${exitLabel(code)}`);
    if (code === 0) this.statusEl.addClass("is-ok");
    else if (code !== null && code !== void 0 && code !== 0) {
      this.statusEl.addClass("is-error");
    }
    this.statusEl.setText(`Zoom sync: ${label}`);
  }
  assertReady() {
    const root = resolveSyncRoot(this.settings);
    if (!looksLikeSyncRoot(root)) {
      throw new Error(
        "Set Settings \u2192 Zoom MyNotes Sync \u2192 Sync repo path (folder with sync.py)"
      );
    }
    const py = resolvePython(this.settings);
    if (!py) throw new Error("Python not found \u2014 run Deploy wizard");
  }
  async commandSync(quiet = false, backfill = false) {
    if (this.running || isRunning()) {
      if (!quiet) new import_obsidian.Notice("Zoom sync already running");
      return;
    }
    try {
      this.assertReady();
    } catch (e) {
      new import_obsidian.Notice(e instanceof Error ? e.message : String(e));
      return;
    }
    this.setRunning(true, backfill ? "backfilling\u2026" : "syncing\u2026");
    if (!quiet) {
      new import_obsidian.Notice(
        backfill ? "Zoom full backfill started (may take a while; see Show log)" : "Zoom sync started"
      );
    }
    try {
      const result = await runSync(this.settings, this.vaultPath(), void 0, { backfill });
      await this.recordResult(result);
      const msg = `Zoom sync ${exitLabel(result.code)} (${Math.round(result.durationMs / 1e3)}s)`;
      new import_obsidian.Notice(msg);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.settings.lastExitCode = 1;
      this.settings.lastStatus = msg.slice(0, 120);
      await this.saveSettings();
      new import_obsidian.Notice(`Zoom sync failed: ${msg}`);
    } finally {
      this.setRunning(false);
    }
  }
  async commandLogin() {
    if (this.running || isRunning()) {
      new import_obsidian.Notice("Zoom sync already running");
      return;
    }
    try {
      this.assertReady();
    } catch (e) {
      new import_obsidian.Notice(e instanceof Error ? e.message : String(e));
      return;
    }
    this.setRunning(true, "login\u2026");
    new import_obsidian.Notice("Zoom login: complete SSO in the browser window");
    try {
      const settings = { ...this.settings, headless: false };
      const result = await runLogin(settings, this.vaultPath());
      await this.recordResult(result);
      new import_obsidian.Notice(
        result.code === 0 ? "Zoom login saved" : `Zoom login ${exitLabel(result.code)}`
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      new import_obsidian.Notice(`Zoom login failed: ${msg}`);
      this.settings.lastStatus = msg.slice(0, 120);
      await this.saveSettings();
    } finally {
      this.setRunning(false);
    }
  }
  async recordResult(result) {
    this.settings.lastExitCode = result.code;
    this.settings.lastStatus = exitLabel(result.code);
    if (result.code === 0) {
      this.settings.lastSyncAt = (/* @__PURE__ */ new Date()).toISOString();
    }
    await this.saveSettings();
  }
  async openTranscriptsFolder() {
    try {
      const rel = (0, import_obsidian.normalizePath)(this.settings.outputFolder || "mynotes");
      if (!this.app.vault.getAbstractFileByPath(rel)) {
        await this.app.vault.createFolder(rel);
      }
      const abs = resolveTranscriptsDir(this.settings, this.vaultPath());
      new import_obsidian.Notice(`Transcripts folder: ${rel} (${abs})`);
    } catch (e) {
      new import_obsidian.Notice(e instanceof Error ? e.message : String(e));
    }
  }
};
var SHARED_DESC = "Also sync Zoom's Home > Shared with me list: meeting summaries and My Notes other people shared with you. Summaries shared by a host usually have no transcript, so only the summary is saved for those.";
var ZoomSyncSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  getSettingDefinitions() {
    const pathPlaceholder = process.platform === "win32" ? "C:\\Users\\\u2026\\zoom-mynotes-sync" : "/Users/\u2026/zoom-mynotes-sync";
    return [
      {
        type: "group",
        items: [
          {
            name: "About",
            desc: "Controls the Python + Playwright backend that downloads Zoom AI notes transcripts into this vault. Desktop only; runs a local Python process you configure."
          },
          {
            name: "Sync backend path",
            desc: "Filled automatically by Deploy wizard (under your vault config folder). Override only if you maintain your own backend.",
            aliases: ["sync root", "python repo", "sync repo path"],
            control: {
              type: "text",
              key: "syncRoot",
              placeholder: pathPlaceholder
            }
          },
          {
            name: "Python path",
            desc: "Filled automatically by Deploy wizard (.venv or portable Python). Leave empty for auto.",
            control: {
              type: "text",
              key: "pythonPath",
              placeholder: "(auto)"
            }
          },
          {
            name: "Transcripts folder",
            desc: "Vault-relative folder for .md transcripts (month subfolders inside).",
            control: {
              type: "folder",
              key: "outputFolder",
              placeholder: "mynotes",
              includeRoot: false
            }
          },
          {
            name: "Headless sync",
            desc: "Run browser without a visible window (login always opens a window).",
            control: {
              type: "toggle",
              key: "headless"
            }
          },
          {
            name: "Log meeting titles",
            desc: "Include titles in sync logs (off by default for privacy).",
            control: {
              type: "toggle",
              key: "logTitles"
            }
          },
          {
            name: "Include notes shared with me",
            desc: SHARED_DESC,
            aliases: ["shared with me", "meeting summaries"],
            control: {
              type: "toggle",
              key: "includeShared"
            }
          },
          {
            name: "Auto-sync while Obsidian is open",
            desc: "Minutes between syncs (0 = disabled). OS background job still covers when Obsidian is closed.",
            aliases: ["interval"],
            control: {
              type: "number",
              key: "autoSyncMinutes",
              placeholder: "0",
              min: 0,
              step: 1
            }
          },
          {
            name: "Background job name",
            desc: "Name used by the deploy wizard: Windows Task Scheduler, macOS LaunchAgent, or Linux cron marker.",
            control: {
              type: "text",
              key: "taskName",
              placeholder: "ZoomNotesSync"
            }
          },
          {
            name: "Open deploy wizard",
            desc: "Create venv, install deps, register OS background job, install plugin into vault.",
            action: () => {
              new DeployModal(this.app, this.plugin).open();
            }
          },
          {
            name: "Sync now",
            desc: "Run the Python sync backend once.",
            action: () => {
              void this.plugin.commandSync();
            }
          },
          {
            name: "Full backfill sync",
            desc: "Walk the entire My Notes list (clicking load-more) and download every note not yet saved.",
            action: () => {
              void this.plugin.commandSync(false, true);
            }
          },
          {
            name: "Login",
            desc: "Interactive Zoom SSO (opens a browser window).",
            action: () => {
              void this.plugin.commandLogin();
            }
          },
          {
            name: "Show log",
            desc: "Open the latest sync log from the backend repo.",
            action: () => {
              new LogModal(this.app, this.plugin).open();
            }
          },
          {
            name: "Resolved paths",
            desc: "Current paths used by the plugin.",
            searchable: true,
            render: (setting) => {
              const root = resolveSyncRoot(this.plugin.settings);
              const lines = [
                `repo: ${root || "(not set)"}`,
                `python: ${resolvePython(this.plugin.settings)}`,
                `transcripts: ${resolveTranscriptsDir(this.plugin.settings, this.plugin.vaultPath())}`,
                `configDir: ${this.plugin.configDir()}`,
                `last: ${this.plugin.settings.lastSyncAt || "never"} (${this.plugin.settings.lastStatus || "\u2014"})`
              ];
              setting.setDesc(lines.join("\n"));
              setting.descEl.addClass("zoom-deploy-detail");
            }
          }
        ]
      }
    ];
  }
  async setControlValue(key, value) {
    const k = key;
    switch (k) {
      case "syncRoot":
      case "pythonPath":
        this.plugin.settings[k] = String(value ?? "").trim();
        break;
      case "outputFolder": {
        const folder = String(value ?? "").trim() || "mynotes";
        this.plugin.settings.outputFolder = (0, import_obsidian.normalizePath)(folder);
        break;
      }
      case "taskName":
        this.plugin.settings.taskName = String(value ?? "").trim() || "ZoomNotesSync";
        break;
      case "headless":
      case "logTitles":
        this.plugin.settings[k] = Boolean(value);
        break;
      case "includeShared":
        this.plugin.settings.includeShared = Boolean(value);
        await this.plugin.saveSettings();
        this.plugin.refreshScheduledEnv();
        return;
      case "autoSyncMinutes": {
        const n = typeof value === "number" ? value : parseInt(String(value), 10);
        this.plugin.settings.autoSyncMinutes = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
        break;
      }
      default:
        break;
    }
    await this.plugin.saveSettings();
  }
  /**
   * Fallback for Obsidian &lt; 1.13 when getSettingDefinitions is unavailable.
   */
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("p", {
      text: "Controls the Python + Playwright backend that downloads Zoom AI notes transcripts into this vault."
    });
    new import_obsidian.Setting(containerEl).setName("Sync repo path").setDesc(
      "Absolute path to the zoom-mynotes-sync repository (contains sync.py)."
    ).addText(
      (t) => t.setPlaceholder(
        process.platform === "win32" ? "C:\\Users\\\u2026\\zoom-mynotes-sync" : "/Users/\u2026/zoom-mynotes-sync"
      ).setValue(this.plugin.settings.syncRoot).onChange(async (v) => {
        await this.setControlValue("syncRoot", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Python path").setDesc(
      "Optional. Leave empty to use .venv (Windows: Scripts/python.exe, macOS/Linux: bin/python3)."
    ).addText(
      (t) => t.setPlaceholder("(auto)").setValue(this.plugin.settings.pythonPath).onChange(async (v) => {
        await this.setControlValue("pythonPath", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Transcripts folder").setDesc(
      "Vault-relative folder for .md transcripts (month subfolders inside)."
    ).addText(
      (t) => t.setPlaceholder("mynotes").setValue(this.plugin.settings.outputFolder).onChange(async (v) => {
        await this.setControlValue("outputFolder", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Headless sync").setDesc(
      "Run browser without a visible window (login always opens a window)."
    ).addToggle(
      (t) => t.setValue(this.plugin.settings.headless).onChange(async (v) => {
        await this.setControlValue("headless", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Log meeting titles").setDesc("Include titles in sync logs (off by default for privacy).").addToggle(
      (t) => t.setValue(this.plugin.settings.logTitles).onChange(async (v) => {
        await this.setControlValue("logTitles", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Include notes shared with me").setDesc(SHARED_DESC).addToggle(
      (t) => t.setValue(this.plugin.settings.includeShared).onChange(async (v) => {
        await this.setControlValue("includeShared", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Auto-sync while Obsidian is open").setDesc(
      "Minutes between syncs (0 = disabled). OS background job still covers when Obsidian is closed."
    ).addText(
      (t) => t.setPlaceholder("0").setValue(String(this.plugin.settings.autoSyncMinutes || 0)).onChange(async (v) => {
        await this.setControlValue("autoSyncMinutes", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Background job name").setDesc(
      "Name used by the deploy wizard: Windows Task Scheduler, macOS LaunchAgent, or Linux cron marker."
    ).addText(
      (t) => t.setPlaceholder("ZoomNotesSync").setValue(this.plugin.settings.taskName).onChange(async (v) => {
        await this.setControlValue("taskName", v);
      })
    );
    new import_obsidian.Setting(containerEl).setName("Deploy wizard").setDesc(
      "Create venv, install deps, register OS background job, install plugin into vault."
    ).addButton(
      (b) => b.setButtonText("Open deploy wizard").setCta().onClick(() => {
        new DeployModal(this.app, this.plugin).open();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Actions").addButton(
      (b) => b.setButtonText("Sync now").onClick(() => void this.plugin.commandSync())
    ).addButton(
      (b) => b.setButtonText("Full backfill").setTooltip("Walk the entire My Notes list and download older notes").onClick(() => void this.plugin.commandSync(false, true))
    ).addButton(
      (b) => b.setButtonText("Login").onClick(() => void this.plugin.commandLogin())
    ).addButton(
      (b) => b.setButtonText("Show log").onClick(() => new LogModal(this.app, this.plugin).open())
    );
    const root = resolveSyncRoot(this.plugin.settings);
    const info = containerEl.createDiv({ cls: "zoom-deploy-step" });
    new import_obsidian.Setting(info).setName("Resolved paths").setHeading();
    const lines = [
      `repo: ${root || "(not set)"}`,
      `python: ${resolvePython(this.plugin.settings)}`,
      `transcripts: ${resolveTranscriptsDir(this.plugin.settings, this.plugin.vaultPath())}`,
      `configDir: ${this.plugin.configDir()}`,
      `last: ${this.plugin.settings.lastSyncAt || "never"} (${this.plugin.settings.lastStatus || "\u2014"})`
    ];
    info.createDiv({ cls: "zoom-deploy-detail", text: lines.join("\n") });
  }
};
var DeployModal = class extends import_obsidian.Modal {
  constructor(app, plugin) {
    super(app);
    this.stepsEl = null;
    this.logEl = null;
    this.busy = false;
    this.plugin = plugin;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("zoom-deploy-modal");
    new import_obsidian.Setting(contentEl).setName("Deploy wizard").setHeading();
    contentEl.createEl("p", {
      text: "One click installs everything automatically: Python backend, Python runtime (if needed), packages, Playwright browser, transcripts folder, and a background sync job. No manual downloads required."
    });
    this.stepsEl = contentEl.createDiv();
    this.renderSteps([]);
    this.logEl = contentEl.createDiv({ cls: "zoom-log-tail" });
    this.logEl.setText("Ready. Click Run full deploy.");
    new import_obsidian.Setting(contentEl).addButton(
      (b) => b.setButtonText("Run full deploy").setCta().onClick(() => void this.run())
    ).addButton((b) => b.setButtonText("Close").onClick(() => this.close()));
  }
  onClose() {
    this.contentEl.empty();
  }
  renderSteps(steps) {
    if (!this.stepsEl) return;
    this.stepsEl.empty();
    if (!steps.length) {
      this.stepsEl.createEl("p", {
        text: "Click Run full deploy to start. Safe to re-run anytime."
      });
      return;
    }
    for (const s of steps) {
      const statusClass = s.status === "ok" ? "is-ok" : s.status === "fail" ? "is-fail" : s.status === "running" ? "is-running" : "";
      const el = this.stepsEl.createDiv({
        cls: `zoom-deploy-step ${statusClass}`.trim()
      });
      new import_obsidian.Setting(el).setName(`${statusGlyph(s.status)} ${s.title}`).setHeading();
      if (s.detail) {
        el.createDiv({ cls: "zoom-deploy-detail", text: s.detail });
      }
    }
  }
  appendLog(line) {
    if (!this.logEl) return;
    const prev = this.logEl.getText();
    const next = (prev.startsWith("Ready") ? "" : prev + "\n") + line;
    this.logEl.setText(next.slice(-4e3));
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }
  async run() {
    if (this.busy || isRunning()) {
      new import_obsidian.Notice("A job is already running");
      return;
    }
    this.busy = true;
    try {
      const steps = await runFullDeploy({
        settings: this.plugin.settings,
        vaultPath: this.plugin.vaultPath(),
        configDir: this.plugin.configDir(),
        pluginDir: this.plugin.pluginSourceDir(),
        onUpdate: (s) => this.renderSteps(s),
        onLog: (line) => this.appendLog(line)
      });
      await this.plugin.saveSettings();
      const summary = deploySummary(steps);
      this.appendLog(summary);
      new import_obsidian.Notice(summary);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.appendLog(msg);
      new import_obsidian.Notice(`Deploy failed: ${msg}`);
    } finally {
      this.busy = false;
    }
  }
};
var LogModal = class extends import_obsidian.Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    new import_obsidian.Setting(contentEl).setName("Latest sync log").setHeading();
    const root = resolveSyncRoot(this.plugin.settings);
    const logPath = latestLogPath(root);
    if (!logPath) {
      contentEl.createEl("p", { text: "No logs/sync-*.log found yet." });
      return;
    }
    contentEl.createEl("p", { text: logPath });
    contentEl.createDiv({
      cls: "zoom-log-tail",
      text: readTail(logPath)
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
function statusGlyph(s) {
  switch (s) {
    case "ok":
      return "[ok]";
    case "fail":
      return "[fail]";
    case "running":
      return "[\u2026]";
    case "skip":
      return "[skip]";
    default:
      return "[ ]";
  }
}
