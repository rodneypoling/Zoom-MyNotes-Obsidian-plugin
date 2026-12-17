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
var path8 = __toESM(require("path"));

// src/deploy.ts
var fs6 = __toESM(require("fs"));
var path7 = __toESM(require("path"));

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
function playwrightInstallTargets(channel) {
  if (channel === "chrome" || channel === "msedge") return ["chromium", channel];
  return ["chromium"];
}
function portableDownloadPlan(platform) {
  return platform === "darwin" ? ["node", "curl"] : ["node"];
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
var import_child_process2 = require("child_process");
var fs4 = __toESM(require("fs"));
var http = __toESM(require("http"));
var https = __toESM(require("https"));
var os = __toESM(require("os"));
var path5 = __toESM(require("path"));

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
import api_sync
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


def _parse_meeting_date(
    note: zoom_notes.NoteRef, *, today: datetime | None = None
) -> datetime:
    """Best-effort calendar day for path/filename (date part only; time ignored).

    Prefer ISO yyyy-mm-dd in the title (Zoom often embeds it), then the list-row
    date text (e.g. 'Monday Jul 20, 13:58-14:51'), else today.
    """
    now = (today or datetime.now()).date()
    for text in (note.title or "", note.date or ""):
        m = re.search(r"(20\\d{2})-(\\d{2})-(\\d{2})", text)
        if m:
            try:
                return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            except ValueError:
                pass

    raw = note.date or ""
    m = re.search(
        r"\\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\s+"
        r"(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+"
        r"(\\d{1,2})\\b",
        raw,
        re.IGNORECASE,
    )
    if m:
        month = _MONTH_ABBR[m.group(1)[:3].lower()]
        day = int(m.group(2))
        year = now.year
        try:
            candidate = datetime(year, month, day).date()
        except ValueError:
            candidate = None
        if candidate is not None:
            # UI omits year; if the day is far in the future, it was last year.
            if (candidate - now).days > 180:
                try:
                    candidate = datetime(year - 1, month, day).date()
                except ValueError:
                    candidate = None
            if candidate is not None:
                return datetime(candidate.year, candidate.month, candidate.day)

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
    notes: list[zoom_notes.NoteRef], index: IndexStore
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
    marks = set(index.watermark_ids())
    if marks and known:
        cut = None
        for i, note in enumerate(known):
            if note.metadata_id() in marks or note.stable_id() in marks:
                cut = i
                break
        if cut is not None and cut > 0:
            known = known[cut:] + known[:cut]
    return due + known


def process_notes(page, index: IndexStore, lock: lockfile.LockHandle | None, stats: RunStats) -> int:
    """Scan and download. Returns EXIT_OK or EXIT_DEGRADED."""
    notes = zoom_notes.collect_notes(page, config.MAX_ITEMS, config.MAX_SCROLL_STEPS)
    notes = _order_notes_for_processing(notes, index)
    stats.scanned = len(notes)
    due_count = sum(1 for n in notes if _is_due(n, index))
    log.info("Found %d note(s) after scan/scroll (%d due).", len(notes), due_count)
    if not notes:
        if zoom_notes.has_session(page):
            log.warning(
                "No meeting notes parsed while signed in at %s. "
                "Selectors may need updating (see zoom_notes.SELECTORS).",
                config.redact_url(page.url),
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
            zoom_notes.open_note(page, note)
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
                meeting_date=note.date,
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
                meeting_date=note.date,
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
                meeting_date=note.date,
                aliases=aliases,
                last_outcome="error",
                last_error=str(exc)[:300],
            )
            continue

        if result.outcome == DownloadOutcome.DOWNLOADED:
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
                meeting_date=note.date,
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
                meeting_date=note.date,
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
                meeting_date=note.date,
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
                meeting_date=note.date,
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
        last_run_at=datetime.now().isoformat(timespec="seconds"),
        watermark_ids=last_processed_ids or top_ids,
        last_top_ids=top_ids,
        reached_end=reached_end and consecutive_known >= config.STOP_AFTER_KNOWN,
        last_scanned_count=stats.scanned,
        last_downloaded=stats.downloaded,
    )
    return EXIT_DEGRADED if degraded else EXIT_OK


def _read_auth(page) -> str:
    """Return notes, app, signin, or unknown from the current page."""
    if zoom_notes.needs_signin(page):
        return "signin"
    if zoom_notes.is_logged_in(page):
        return "notes"
    if config.classify_auth_url(page.url or "") == "app":
        return "app"
    return "unknown"


def _open_notes(page) -> None:
    try:
        page.goto(config.NOTES_URL, wait_until="domcontentloaded")
    except Exception as exc:  # noqa: BLE001
        log.warning("Navigation to notes URL failed: %s", exc)


def _try_reach_notes_list(page) -> bool:
    """From a signed-in docs page, try to land on the My Notes shell. Headless."""
    if zoom_notes.is_logged_in(page):
        return True
    bare = config.validate_notes_url(config.NOTES_URL).split("?", 1)[0]
    current = (page.url or "").split("?", 1)[0].rstrip("/")
    if bare and bare.rstrip("/") != current:
        try:
            page.goto(bare, wait_until="domcontentloaded")
            page.wait_for_timeout(2000)
        except Exception as exc:  # noqa: BLE001
            log.info("Notes URL without query did not open: %s", exc)
        if zoom_notes.is_logged_in(page):
            return True
    for sel in (
        'a[href*="/notes"]',
        'a:has-text("My Notes")',
        '[role="link"]:has-text("My Notes")',
        'button:has-text("My Notes")',
    ):
        try:
            loc = page.locator(sel)
            if loc.count() <= 0 or not loc.first.is_visible():
                continue
            loc.first.click(timeout=5000)
            page.wait_for_timeout(2000)
            if zoom_notes.is_logged_in(page):
                return True
        except Exception:  # noqa: BLE001
            continue
    return zoom_notes.is_logged_in(page)


def ensure_authenticated(session: procs.BrowserSession) -> procs.BrowserSession:
    """Ensure session is authenticated. May stop and replace the session.

    A visible browser is opened only when Zoom actually redirects to a sign-in
    page. Landing on docs.zoom.us/recent means the session is present; that
    page is not a reason to pop a login window.
    """
    page = session.page
    _open_notes(page)
    # Zoom Docs is a SPA: /notes often redirects to /recent while still signed in.
    # A sign-in URL has to stay up for a few seconds so a transient SSO redirect
    # does not open a visible window.
    deadline = time.time() + 15
    state = "unknown"
    signin_since = None
    while time.time() < deadline:
        state = _read_auth(page)
        if state == "notes":
            return session
        if state == "signin":
            if signin_since is None:
                signin_since = time.time()
            elif time.time() - signin_since >= 5:
                break
        else:
            signin_since = None
        try:
            page.wait_for_timeout(500)
        except Exception:  # noqa: BLE001
            time.sleep(0.5)
    else:
        state = _read_auth(page)

    if state == "notes":
        return session

    if state == "app":
        url = config.redact_url(page.url)
        log.info(
            "Zoom session is active at %s. The My Notes list is not showing, "
            "so this is not a missing session. Staying headless.",
            url,
        )
        if _try_reach_notes_list(page):
            log.info("Opened the My Notes list without a visible login window.")
        else:
            log.warning(
                "Still signed in at %s, but the My Notes shell never appeared. "
                "Continuing headless.",
                config.redact_url(page.url),
            )
        return session

    url = config.redact_url(page.url)
    if state == "unknown" and config.STORAGE_STATE.exists():
        log.warning(
            "Could not confirm the Zoom session (page is %s). Not opening a browser window.",
            url or "blank",
        )
        raise RuntimeError(
            f"Zoom page did not load an authenticated docs session ({url or 'blank'})."
        )

    log.warning(
        "Session expired or missing (redirected to %s). "
        "Opening a browser window for sign-in only.",
        url or "a sign-in page",
    )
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
    _open_notes(page)
    deadline = time.time() + 15
    state = "unknown"
    while time.time() < deadline:
        state = _read_auth(page)
        if state in ("signin", "notes", "app"):
            break
        try:
            page.wait_for_timeout(500)
        except Exception:  # noqa: BLE001
            time.sleep(0.5)
    if state == "signin" or not zoom_notes.has_session(page):
        raise RuntimeError("Still not authenticated after interactive login.")
    if state != "notes":
        _try_reach_notes_list(page)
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
            "Re-queued %d already-downloaded note(s) to append the raw transcript.",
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
        if os.environ.get("ZOOM_LEGACY_UI") == "1":
            code = process_notes(session.page, index, lock, stats)
        else:
            code = api_sync.process(session.page, index, lock, stats)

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
  "login.py": '"""Interactive login for Zoom Notes.\n\nRun this once (or whenever the session expires) to open a real browser window,\nlog in manually, and persist the authenticated session to `storage_state.json`.\n\n    python login.py\n\nIt is also imported by `sync.py` to drive the auto re-auth flow when a\nscheduled run detects an expired session.\n"""\n\nfrom __future__ import annotations\n\nimport sys\nimport time\nimport uuid\n\nfrom playwright.sync_api import Error as PWError\n\nimport config\nimport procs\nimport zoom_notes\n\n\ndef _logged_in_page(context):\n    """Return the first open tab that has a Zoom Docs session, else None.\n\n    Success is a signed-in docs page (including /recent), not only the My Notes\n    shell. The window can close as soon as sign-in finishes.\n    """\n    for pg in list(context.pages):\n        try:\n            if zoom_notes.has_session(pg):\n                return pg\n        except PWError:\n            continue\n    return None\n\n\ndef _pump(context, ms: int) -> None:\n    """Wait while letting Playwright process browser events.\n\n    The sync API only handles navigation/new-tab events during Playwright calls;\n    time.sleep() would leave page.url stuck on the SSO page forever.\n    """\n    for pg in list(context.pages):\n        try:\n            pg.wait_for_timeout(ms)\n            return\n        except PWError:\n            continue\n    time.sleep(ms / 1000)\n\n\ndef interactive_login(wait_seconds: int = None) -> bool:\n    """Open a visible browser, let the user sign in, and save the session.\n\n    Returns True if login succeeded and the session was saved. Owns its browser\n    lifecycle completely; callers must not hold another Playwright Edge session\n    open while this runs.\n    """\n    wait_seconds = wait_seconds if wait_seconds is not None else config.LOGIN_WAIT_SECONDS\n    config.ensure_dirs()\n    config.validate_config()\n\n    run_token = f"zoom-login-{uuid.uuid4().hex}"\n    session = procs.BrowserSession(\n        headless=False,\n        run_token=run_token,\n        process_names=config.browser_process_names(),\n        launch_kwargs=config.launch_kwargs(headless=False),\n        new_context_fn=config.new_context,\n        use_saved_state=True,\n    )\n\n    try:\n        session.start()\n        context = session.context\n        page = session.page\n\n        print(f"Opening {config.redact_url(config.NOTES_URL)} ...", flush=True)\n        try:\n            page.goto(config.NOTES_URL, wait_until="domcontentloaded")\n        except PWError as exc:\n            print(f"Initial navigation warning: {exc}", flush=True)\n\n        print("Please complete the sign-in in the browser window.", flush=True)\n        print(\n            f"Waiting up to {wait_seconds}s for Zoom Docs to finish signing in...",\n            flush=True,\n        )\n\n        # Let redirects settle before auth checks.\n        time.sleep(5)\n\n        deadline = time.time() + wait_seconds\n        authed_page = None\n        last_report = 0.0\n        while time.time() < deadline:\n            if not context.pages:\n                print("  [info] no tabs open; reopening notes page...", flush=True)\n                try:\n                    newp = context.new_page()\n                    newp.goto(config.NOTES_URL, wait_until="domcontentloaded")\n                except PWError as exc:\n                    print(f"  [info] reopen failed: {exc}", flush=True)\n                    time.sleep(2)\n                    continue\n\n            authed_page = _logged_in_page(context)\n            if authed_page is not None:\n                break\n\n            now = time.time()\n            if now - last_report > 10:\n                urls = []\n                for pg in list(context.pages):\n                    try:\n                        urls.append(config.redact_url(pg.url))\n                    except PWError:\n                        pass\n                print(f"  [waiting] open tabs: {urls}", flush=True)\n                last_report = now\n            _pump(context, 2000)\n\n        logged_in = authed_page is not None\n        if logged_in:\n            time.sleep(2)\n            try:\n                config.save_storage_state(context)\n                print(\n                    f"Login successful (url: {config.redact_url(authed_page.url)}). "\n                    f"Session saved to {config.STORAGE_STATE}",\n                    flush=True,\n                )\n            except PWError as exc:\n                logged_in = False\n                print(f"Session save failed: {exc}", flush=True)\n        else:\n            print("Timed out / no authenticated tab. Session NOT saved.", flush=True)\n\n        return logged_in\n    finally:\n        session.stop()\n\n\nif __name__ == "__main__":\n    try:\n        ok = interactive_login()\n    except Exception as exc:  # noqa: BLE001\n        print(f"Login failed: {exc}", flush=True)\n        ok = False\n    sys.exit(0 if ok else 1)\n',
  "config.py": '"""Central configuration for the Zoom Notes transcript sync.\n\nAll tunables live here so the rest of the code stays declarative. Paths are\nresolved relative to this file so the scripts work regardless of the current\nworking directory (important when launched from Task Scheduler).\n"""\n\nfrom __future__ import annotations\n\nimport os\nimport re\nimport sys\nfrom pathlib import Path\nfrom typing import List\nfrom urllib.parse import urlparse\n\nBASE_DIR = Path(__file__).resolve().parent\n\n# --- Target ---------------------------------------------------------------\n# Zoom moved My Notes to its own site in late 2026 (docs.zoom.us/notes now redirects to /recent).\n_DEFAULT_NOTES_URL = "https://mynotes.zoom.us/home"\nNOTES_URL = os.environ.get("ZOOM_NOTES_URL", _DEFAULT_NOTES_URL)\n\n# Hostnames allowed for automated navigation (authenticated browser).\n_DEFAULT_ALLOWED_HOSTS = ("mynotes.zoom.us", "docs.zoom.us")\nALLOWED_HOSTS = tuple(\n    h.strip().lower()\n    for h in os.environ.get("ZOOM_ALLOWED_HOSTS", ",".join(_DEFAULT_ALLOWED_HOSTS)).split(",")\n    if h.strip()\n)\n\n# Substring that indicates we were bounced to a sign-in page (not logged in).\nSIGNIN_URL_MARKERS = ("/signin", "zoom.us/signin", "/oauth", "/saml")\n\n# Authenticated Zoom Docs routes. /notes often redirects here while the session\n# is still valid; this is not a sign-in page.\n_APP_PATH_PREFIXES = (\n    "/recent",\n    "/notes",\n    "/home",\n    "/allnotes",\n    "/starred",\n    "/shared",\n    "/doc",\n    "/document",\n)\n\n# --- Filesystem -----------------------------------------------------------\nSTORAGE_STATE = BASE_DIR / "storage_state.json"\nDATA_DIR = Path(os.environ.get("ZOOM_DATA_DIR", str(BASE_DIR / "data")))\n# Transcript destination (may live outside the repo, e.g. an Obsidian vault).\n# Override with ZOOM_TRANSCRIPTS_DIR. Index/backoff stay under DATA_DIR.\n_DEFAULT_TRANSCRIPTS_DIR = str(BASE_DIR / "mynotes")\nTRANSCRIPTS_DIR = Path(\n    os.environ.get("ZOOM_TRANSCRIPTS_DIR", _DEFAULT_TRANSCRIPTS_DIR)\n)\nINDEX_FILE = DATA_DIR / "index.json"\nLOGS_DIR = Path(os.environ.get("ZOOM_LOGS_DIR", str(BASE_DIR / "logs")))\nDIAGNOSTICS_DIR = LOGS_DIR / "diagnostics"\nLOCK_FILE = BASE_DIR / "sync.lock"\n\n# --- Browser --------------------------------------------------------------\n# Use an installed, IT-approved browser instead of Playwright\'s bundled\n# Chromium (which may be blocked by security policy). Valid channels:\n# "msedge", "chrome", "chrome-beta", "msedge-beta", etc. Set to "" (empty)\n# to fall back to Playwright\'s bundled Chromium (requires `playwright install`).\n# Prefer real desktop browsers: Edge (Windows), Chrome (macOS), Chromium (Linux).\nif os.name == "nt":\n    _DEFAULT_CHANNEL = "msedge"\nelif sys.platform == "darwin":\n    _DEFAULT_CHANNEL = "chrome"\nelse:\n    _DEFAULT_CHANNEL = ""\n# Empty env var must fall through to default (os.environ.get("", default) returns "").\n_raw_channel = os.environ.get("ZOOM_BROWSER_CHANNEL")\nBROWSER_CHANNEL = _DEFAULT_CHANNEL if _raw_channel is None or _raw_channel.strip() == "" else _raw_channel.strip()\n\n\ndef _env_bool(name: str, default: bool) -> bool:\n    raw = os.environ.get(name)\n    if raw is None:\n        return default\n    return raw.strip().lower() in ("1", "true", "t", "yes", "y", "on")\n\n\ndef _env_int(name: str, default: int, *, minimum: int | None = None, maximum: int | None = None) -> int:\n    raw = os.environ.get(name)\n    if raw is None or raw.strip() == "":\n        value = default\n    else:\n        try:\n            value = int(raw.strip())\n        except ValueError as exc:\n            raise ValueError(f"{name} must be an integer, got {raw!r}") from exc\n    if minimum is not None and value < minimum:\n        raise ValueError(f"{name} must be >= {minimum}, got {value}")\n    if maximum is not None and value > maximum:\n        raise ValueError(f"{name} must be <= {maximum}, got {value}")\n    return value\n\n\ndef launch_kwargs(headless: bool) -> dict:\n    """Build chromium.launch kwargs, honoring the configured browser channel."""\n    kwargs: dict = {"headless": headless}\n    if BROWSER_CHANNEL:\n        kwargs["channel"] = BROWSER_CHANNEL\n    args = [\n        "--disable-dev-shm-usage",\n        "--no-default-browser-check",\n        "--disable-blink-features=AutomationControlled",\n    ]\n    # macOS: avoid background throttling that stalls Zoom\u2019s SPA in automation.\n    if sys.platform == "darwin":\n        args.extend(\n            [\n                "--disable-background-timer-throttling",\n                "--disable-backgrounding-occluded-windows",\n                "--disable-renderer-backgrounding",\n            ]\n        )\n    kwargs["args"] = args\n    return kwargs\n\n\ndef new_context(browser, use_saved_state: bool = True):\n    """Create a non-persistent context, loading the saved session if present.\n\n    Non-persistent contexts use a throwaway profile, avoiding the profile-lock\n    problems that plague persistent contexts on Windows. The authenticated\n    session is carried via STORAGE_STATE instead.\n    """\n    # Note: downloads_path is only valid on launch_persistent_context, not new_context.\n    # File downloads are saved via page.expect_download() + download.save_as(...).\n    kwargs: dict = {\n        "accept_downloads": True,\n        "viewport": {"width": 1400, "height": 900},\n        "locale": "en-US",\n        # Required for Zoom "Copy page content" \u2192 clipboard workflow.\n        "permissions": ["clipboard-read", "clipboard-write"],\n    }\n    if use_saved_state and STORAGE_STATE.exists():\n        kwargs["storage_state"] = str(STORAGE_STATE)\n    ctx = browser.new_context(**kwargs)\n    ctx.set_default_navigation_timeout(NAV_TIMEOUT_MS)\n    ctx.set_default_timeout(ACTION_TIMEOUT_MS)\n    try:\n        ctx.grant_permissions(\n            ["clipboard-read", "clipboard-write"],\n            origin="https://docs.zoom.us",\n        )\n    except Exception:\n        pass\n    return ctx\n\n\ndef save_storage_state(context) -> None:\n    """Atomically persist the browser storage state."""\n    STORAGE_STATE.parent.mkdir(parents=True, exist_ok=True)\n    tmp = STORAGE_STATE.with_suffix(STORAGE_STATE.suffix + ".tmp")\n    bak = STORAGE_STATE.with_suffix(STORAGE_STATE.suffix + ".bak")\n    context.storage_state(path=str(tmp))\n    if STORAGE_STATE.exists():\n        try:\n            if bak.exists():\n                bak.unlink()\n            STORAGE_STATE.replace(bak)\n        except OSError:\n            pass\n    tmp.replace(STORAGE_STATE)\n\n\ndef validate_notes_url(url: str = None) -> str:\n    """Validate NOTES_URL is https and on an allowed Zoom host. Returns the URL."""\n    candidate = (url if url is not None else NOTES_URL).strip()\n    parsed = urlparse(candidate)\n    if parsed.scheme.lower() != "https":\n        raise ValueError(f"ZOOM_NOTES_URL must be https, got scheme={parsed.scheme!r}")\n    host = (parsed.hostname or "").lower()\n    if host not in ALLOWED_HOSTS:\n        raise ValueError(\n            f"ZOOM_NOTES_URL host {host!r} is not allowed; allowed={list(ALLOWED_HOSTS)}"\n        )\n    return candidate\n\n\ndef browser_process_names() -> List[str]:\n    """Process image names used by the configured channel (for scoped cleanup)."""\n    channel = (BROWSER_CHANNEL or "").lower()\n    if os.name == "nt":\n        if channel.startswith("msedge"):\n            return ["msedge.exe"]\n        if channel.startswith("chrome"):\n            return ["chrome.exe"]\n        return ["chrome.exe", "chromium.exe"]\n    # macOS / Linux process names (for pgrep/pkill token cleanup)\n    if channel.startswith("msedge") or channel.startswith("edge"):\n        return ["Microsoft Edge", "msedge"]\n    if channel.startswith("chrome"):\n        return ["Google Chrome", "chrome"]\n    return ["Chromium", "chrome", "chromium"]\n\n\n# --- Behaviour ------------------------------------------------------------\n# Run headless during scheduled syncs. Re-auth temporarily forces a headed\n# window regardless of this value.\nHEADLESS = _env_bool("ZOOM_HEADLESS", True)\n\n# Backfill mode (ZOOM_BACKFILL=1 or `sync.py --backfill`): walk the whole notes\n# list, clicking the list\'s load-more control, and raise the per-run budgets.\n# Explicit ZOOM_* values below still win over these backfill defaults.\nBACKFILL = _env_bool("ZOOM_BACKFILL", False)\n\n# Max note open/download attempts per run (work budget, not visibility ceiling).\nMAX_ITEMS = _env_int("ZOOM_MAX_ITEMS", 100 if BACKFILL else 25, minimum=1, maximum=500)\n\n# Also sync notes other people shared with you (My Notes -> Shared with me).\nINCLUDE_SHARED = _env_bool("ZOOM_INCLUDE_SHARED", False)\n\n# Stop scanning after this many consecutive already-known notes once the list\n# end has been reached (or scroll produces no new rows).\nSTOP_AFTER_KNOWN = _env_int(\n    "ZOOM_STOP_AFTER_KNOWN", 100 if BACKFILL else 3, minimum=1, maximum=100\n)\n\n# Max scroll / load-more steps while collecting/scanning the notes list.\nMAX_SCROLL_STEPS = _env_int(\n    "ZOOM_MAX_SCROLL_STEPS", 200 if BACKFILL else 30, minimum=0, maximum=500\n)\n\n# Hard ceiling on list rows read per scan (safety valve, not a page size).\nMAX_LIST_ROWS = _env_int("ZOOM_MAX_LIST_ROWS", 2000, minimum=50, maximum=20000)\n\n# Optional CSS/Playwright selector for the notes list\'s "load more" control,\n# tried before the built-in candidates (e.g. \'button[aria-label="Load more"]\').\nLOAD_MORE_SELECTOR = (os.environ.get("ZOOM_LOAD_MORE_SELECTOR") or "").strip()\n\n# Timeouts (milliseconds).\nNAV_TIMEOUT_MS = _env_int("ZOOM_NAV_TIMEOUT_MS", 45000, minimum=1000)\nACTION_TIMEOUT_MS = _env_int("ZOOM_ACTION_TIMEOUT_MS", 20000, minimum=1000)\nDOWNLOAD_TIMEOUT_MS = _env_int("ZOOM_DOWNLOAD_TIMEOUT_MS", 60000, minimum=1000)\n\n# How long (seconds) to wait for the human to finish logging in during the\n# interactive re-auth flow.\nLOGIN_WAIT_SECONDS = _env_int("ZOOM_LOGIN_WAIT_SECONDS", 300, minimum=30, maximum=3600)\n\n# Treat a lock file older than this many minutes (by heartbeat) as stale.\nLOCK_STALE_MINUTES = _env_int("ZOOM_LOCK_STALE_MINUTES", 25, minimum=1, maximum=240)\n\n# Log retention and privacy.\nLOG_RETENTION_DAYS = _env_int("ZOOM_LOG_RETENTION_DAYS", 30, minimum=1, maximum=3650)\nLOG_TITLES = _env_bool("ZOOM_LOG_TITLES", False)\nAPPLY_ACLS = _env_bool("ZOOM_APPLY_ACLS", True)\n# New downloads only: omit title from filename (date prefix + id only; existing untouched).\nPRIVACY_FILENAMES = _env_bool("ZOOM_PRIVACY_FILENAMES", False)\n# Require opened-note title to match before downloading (hard fail on clear mismatch).\nSTRICT_OPEN_VERIFY = _env_bool("ZOOM_STRICT_OPEN_VERIFY", True)\n# Run Playwright work in a child process so hung Edge can be killed as a tree.\nWORKER_ISOLATION = _env_bool("ZOOM_WORKER_ISOLATION", True)\n# Max seconds the parent waits for the browser worker (includes login wait headroom).\nWORKER_TIMEOUT_SECONDS = _env_int(\n    "ZOOM_WORKER_TIMEOUT_SECONDS", 3600 if BACKFILL else 1200, minimum=60, maximum=7200\n)\n\n# Absent-transcript backoff schedule in hours (comma-separated).\n_DEFAULT_BACKOFF_HOURS = "6,24,72,168"\n\n\ndef absent_backoff_hours() -> List[int]:\n    raw = os.environ.get("ZOOM_ABSENT_BACKOFF_HOURS", _DEFAULT_BACKOFF_HOURS)\n    hours: List[int] = []\n    for part in raw.split(","):\n        part = part.strip()\n        if not part:\n            continue\n        value = int(part)\n        if value < 1:\n            raise ValueError("ZOOM_ABSENT_BACKOFF_HOURS values must be >= 1")\n        hours.append(value)\n    if not hours:\n        hours = [6, 24, 72, 168]\n    return hours\n\n\ndef ensure_dirs() -> None:\n    """Create the runtime directories if they don\'t exist yet."""\n    TRANSCRIPTS_DIR.mkdir(parents=True, exist_ok=True)\n    LOGS_DIR.mkdir(parents=True, exist_ok=True)\n    DIAGNOSTICS_DIR.mkdir(parents=True, exist_ok=True)\n\n\ndef classify_auth_url(url: str) -> str:\n    """Classify a browser URL as ``signin``, ``app``, or ``other``.\n\n    ``app`` is an authenticated Zoom Docs route (for example ``/recent`` or\n    ``/notes``). It does not mean the My Notes list is on screen. ``signin``\n    means Zoom bounced the browser to a login, OAuth, or SAML page.\n    """\n    raw = url or ""\n    lower = raw.lower()\n    if any(marker in lower for marker in SIGNIN_URL_MARKERS):\n        return "signin"\n    try:\n        parsed = urlparse(raw)\n    except Exception:\n        return "other"\n    host = (parsed.hostname or "").lower()\n    if host not in ALLOWED_HOSTS:\n        return "other"\n    path = (parsed.path or "/").lower().rstrip("/") or "/"\n    for prefix in _APP_PATH_PREFIXES:\n        if path == prefix or path.startswith(prefix + "/"):\n            return "app"\n    return "other"\n\n\ndef redact_url(url: str) -> str:\n    """Strip query string and fragment from a URL for safe logging."""\n    if not url:\n        return ""\n    try:\n        parsed = urlparse(url)\n        host = parsed.netloc or ""\n        path = parsed.path or ""\n        return f"{parsed.scheme}://{host}{path}" if parsed.scheme else f"{host}{path}"\n    except Exception:\n        return re.sub(r"[?#].*$", "", url)\n\n\ndef note_label(note_id: str, title: str = "") -> str:\n    """Human-readable log label; titles are opt-in via ZOOM_LOG_TITLES."""\n    if LOG_TITLES and title:\n        return f"{note_id} ({title})"\n    return note_id\n\n\ndef validate_config() -> None:\n    """Validate configuration early; raise ValueError on bad values."""\n    validate_notes_url(NOTES_URL)\n    # Touch validated ints already parsed at import; re-check backoff.\n    absent_backoff_hours()\n    if not ALLOWED_HOSTS:\n        raise ValueError("ZOOM_ALLOWED_HOSTS must list at least one host")\n\n\ndef prune_old_logs(directory: Path = None, retention_days: int = None) -> int:\n    """Delete dated log files older than retention. Returns number removed."""\n    import time\n\n    directory = directory or LOGS_DIR\n    retention_days = LOG_RETENTION_DAYS if retention_days is None else retention_days\n    if not directory.exists():\n        return 0\n    cutoff = time.time() - (retention_days * 86400)\n    removed = 0\n    patterns = ("sync-*.log", "run-*.log")\n    for pattern in patterns:\n        for path in directory.glob(pattern):\n            try:\n                if path.is_file() and path.stat().st_mtime < cutoff:\n                    path.unlink(missing_ok=True)\n                    removed += 1\n            except OSError:\n                continue\n    # Cap diagnostics to newest 20 files.\n    try:\n        diags = sorted(\n            DIAGNOSTICS_DIR.glob("*"),\n            key=lambda p: p.stat().st_mtime if p.exists() else 0,\n            reverse=True,\n        )\n        for stale in diags[20:]:\n            try:\n                stale.unlink(missing_ok=True)\n            except OSError:\n                pass\n    except OSError:\n        pass\n    return removed\n',
  "api_sync.py": `"""API-based sync for the 2026 Zoom My Notes site (mynotes.zoom.us).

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
_ZWSP = "\u200B"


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
                lines.append("\\n---\\n")
            elif kind.startswith("HEADING") and text:
                level = int(kind[-1]) if kind[-1].isdigit() else 2
                lines.append(f"\\n{'#' * min(level + 1, 6)} {text}\\n")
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
                lines.append(f"\`\`\`\\n{text}\\n\`\`\`")
            elif text:
                lines.append(f"\\n{pad}{text}\\n")
            emit(blk.get("id"), depth + 1)

    emit(page_id, 0)
    md = "\\n".join(lines)
    return re.sub(r"\\n{3,}", "\\n\\n", md).strip()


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
            out.append(f"**{cur}** [{start}]\\n{' '.join(buf)}\\n")
            buf = []
        if not buf:
            cur, start = who, str(it.get("startTime") or "").split(".")[0]
        txt = str(it.get("text") or "").strip()
        if txt:
            buf.append(txt)
    if buf:
        out.append(f"**{cur}** [{start}]\\n{' '.join(buf)}\\n")
    return "\\n".join(out).strip()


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
    parts = ["\\n".join(fm), f"# {meta['title']}", body_md or "_No notes content._"]
    if transcript_md:
        parts += ["## Transcript", transcript_md]
    return "\\n\\n".join(parts).rstrip() + "\\n"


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
`,
  "zoom_notes.py": `"""Playwright page helpers for the Zoom Notes (docs.zoom.us/notes) UI.

Workflow:
  1. Open My Notes list at docs.zoom.us/notes
  2. Open each note
  3. Top-right \u22EE menu \u2192 "Copy page content" (the note summary)
  4. Top-right \u22EE menu \u2192 "Download transcript" (the raw transcript, when available)
  5. Save one .md file: summary on top, raw transcript appended at the bottom

Selectors are centralized and role/text based where possible.
"""

from __future__ import annotations

import hashlib
import logging
import re
import uuid
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import List, Optional, Sequence, Set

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
    r"/notes/([A-Za-z0-9_\\-]{6,})|[?&](?:doc|docId|noteId|id)=([A-Za-z0-9_\\-]{6,})"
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


@dataclass
class NoteRef:
    index: int
    title: str
    host: str = ""
    date: str = ""
    note_id: str = ""
    url: str = ""
    raw_text: str = ""

    def stable_id(self) -> str:
        """Stable dedup key: prefer real note id, else hash of metadata."""
        if self.note_id:
            return self.note_id
        seed = f"{self.title}|{self.host}|{self.date}".encode("utf-8")
        return "h_" + hashlib.sha1(seed).hexdigest()[:16]

    def metadata_id(self) -> str:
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
    """True only when the My Notes shell is visible.

    A false result does not mean the Zoom session is missing. Signed-in Zoom
    Docs often sits on \`\`/recent\`\`, which has no "My Notes" / Import / Shared
    folders chrome. Use \`\`has_session\`\` for that.
    """
    for sel in SELECTORS["app_ready"]:
        try:
            loc = page.locator(sel)
            if loc.count() > 0 and loc.first.is_visible():
                return True
        except PWError:
            continue
    return False


def needs_signin(page: Page) -> bool:
    """True when the page is a Zoom sign-in, OAuth, or SAML URL."""
    return config.classify_auth_url(page.url or "") == "signin"


def has_session(page: Page) -> bool:
    """True when Zoom Docs is signed in, even if My Notes is not showing."""
    if needs_signin(page):
        return False
    if is_logged_in(page):
        return True
    return config.classify_auth_url(page.url or "") == "app"


def _note_id_from_url(url: str) -> str:
    m = _ID_FROM_URL.search(url or "")
    if not m:
        return ""
    return m.group(1) or m.group(2) or ""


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

    target.click(timeout=config.ACTION_TIMEOUT_MS)
    # Client-side view swap; wait for note body/title (not just shell chrome).
    page.wait_for_timeout(2500)
    _wait_opened(page, note)
    note.url = page.url
    note.note_id = _note_id_from_url(page.url)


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
    """Summary on top; raw transcript appended under a heading when present."""
    body = (summary or "").strip()
    tx = (transcript or "").strip()
    if tx:
        body = f"{body}\\n\\n---\\n\\n## Raw transcript\\n\\n{tx}"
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


def download_transcript(page: Page, dest: Path) -> DownloadResult:
    """Capture a note as one .md: summary (Copy page content) + raw transcript.

    Kept name for sync.py compatibility. The summary is captured first, then the
    raw transcript via the 'Download transcript' menu item (when available) is
    appended at the bottom under a heading.
    """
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
# are re-queued once so they are regenerated with the newest layout (e.g. the
# raw transcript appended at the bottom).
CONTENT_VERSION = 2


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
            rec["last_error"] = "requeued to append raw transcript"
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
        # If we previously knew this under another hash only, keep it.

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

    def mark_scan(self, **fields: Any) -> None:
        scan = self._data.setdefault("scan", {})
        if not isinstance(scan, dict):
            scan = {}
            self._data["scan"] = scan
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

    def get_scan(self) -> Dict[str, Any]:
        scan = self._data.get("scan") or {}
        return scan if isinstance(scan, dict) else {}

    def watermark_ids(self) -> List[str]:
        scan = self.get_scan()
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

// src/venvHealth.ts
var fs2 = __toESM(require("fs"));
var path3 = __toESM(require("path"));
var nodeVenvFs = {
  exists: (p) => {
    try {
      return !!p && fs2.existsSync(p);
    } catch {
      return false;
    }
  },
  rename: (from, to) => fs2.renameSync(from, to),
  removeDir: (p) => fs2.rmSync(p, { recursive: true, force: true })
};
var VenvPipError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "VenvPipError";
  }
};
var PROBE_TIMEOUT_MS = 6e4;
var ENSUREPIP_TIMEOUT_MS = 5 * 6e4;
var VENV_TIMEOUT_MS = 5 * 6e4;
var UPGRADE_TIMEOUT_MS = 3 * 6e4;
function osPath(os2) {
  return os2 === "win32" ? path3.win32 : path3.posix;
}
function venvDirFor(root, os2) {
  return osPath(os2).join(root, ".venv");
}
function venvPythonPathsFor(venvDir, os2) {
  const p = osPath(os2);
  return os2 === "win32" ? [p.join(venvDir, "Scripts", "python.exe")] : [p.join(venvDir, "bin", "python3"), p.join(venvDir, "bin", "python")];
}
function findVenvPython(venvDir, os2, vfs = nodeVenvFs) {
  for (const c of venvPythonPathsFor(venvDir, os2)) {
    if (vfs.exists(c)) return c;
  }
  return null;
}
function backupStamp(d) {
  const z = (n, w = 2) => String(n).padStart(w, "0");
  return `${z(d.getFullYear(), 4)}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
}
var MIN_PYTHON_MAJOR = 3;
var MIN_PYTHON_MINOR = 10;
var MAX_PYTHON_MINOR = 13;
function pythonParts(version) {
  const m = /^(\d+)\.(\d+)/.exec((version || "").trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]) };
}
function pythonIsSupported(version) {
  const parts = pythonParts(version);
  if (!parts || parts.major !== MIN_PYTHON_MAJOR) return false;
  return parts.minor >= MIN_PYTHON_MINOR && parts.minor <= MAX_PYTHON_MINOR;
}
function pythonFromPipStdout(stdout) {
  const m = /\(python\s+(\d+\.\d+)/i.exec(stdout || "");
  return m ? m[1] : null;
}
function pythonFromPipIsTooOld(stdout) {
  const version = pythonFromPipStdout(stdout);
  if (!version) return false;
  return !pythonIsSupported(version);
}
function pipFixHint(os2) {
  switch (os2) {
    case "win32":
      return "Install Python from https://www.python.org/downloads/windows/ with the official installer (it includes pip; keep \u201Cpip\u201D ticked under Optional Features), then run Deploy again.";
    case "darwin":
      return "Install Python 3.10 or newer from https://www.python.org/downloads/macos/ or with `brew install python` (macOS's built-in python3 is often 3.9, which cannot install Playwright), then run Deploy again.";
    case "linux":
      return "Debian/Ubuntu: `sudo apt install python3-venv python3-pip` (for a versioned Python use e.g. python3.12-venv). Fedora/RHEL: `sudo dnf install python3-pip`. Then run Deploy again.";
    default:
      return "Install a Python 3.11+ build that includes pip and the venv module, then run Deploy again.";
  }
}
function tail(r, max = 300) {
  const t = (r.stderr || r.stdout || "").trim();
  return t.length > max ? t.slice(-max) : t;
}
async function safeRun(run, command, args, opts) {
  try {
    return await run(command, args, opts);
  } catch (e) {
    return {
      code: null,
      stdout: "",
      stderr: e instanceof Error ? e.message : String(e)
    };
  }
}
async function ensureVenvPip(o) {
  const vfs = o.fs ?? nodeVenvFs;
  const log = o.log ?? (() => {
  });
  const status = o.onStatus ?? (() => {
  });
  const venvDir = venvDirFor(o.root, o.os);
  const cwd = o.root;
  const probe = async (py) => safeRun(o.run, py, ["-m", "pip", "--version"], {
    cwd,
    timeoutMs: PROBE_TIMEOUT_MS
  });
  const existing = findVenvPython(venvDir, o.os, vfs);
  if (existing) {
    status("Checking pip in .venv\u2026");
    const first = await probe(existing);
    if (first.code === 0 && !pythonFromPipIsTooOld(first.stdout)) {
      return {
        outcome: "ok",
        venvPython: existing,
        detail: `pip OK: ${first.stdout.trim().split(/\r?\n/)[0] ?? ""}`.trim()
      };
    }
    if (first.code === 0) {
      const pyVer = pythonFromPipStdout(first.stdout) ?? "unknown";
      log(
        `Python ${pyVer} cannot run Playwright 1.65.2 (need ${MIN_PYTHON_MAJOR}.${MIN_PYTHON_MINOR}\u2013${MIN_PYTHON_MAJOR}.${MAX_PYTHON_MINOR}). Recreating .venv.`
      );
      status(
        `Python ${pyVer} cannot run Playwright \u2014 recreating .venv\u2026`
      );
    } else {
      log(`pip probe failed (${tail(first) || `exit ${first.code}`})`);
      status("pip missing in .venv \u2014 running ensurepip\u2026");
      const ep = await safeRun(
        o.run,
        existing,
        ["-m", "ensurepip", "--upgrade"],
        { cwd, timeoutMs: ENSUREPIP_TIMEOUT_MS }
      );
      if (ep.code === 0) {
        const again = await probe(existing);
        if (again.code === 0) {
          const up2 = await upgradePip(o, existing, cwd);
          return {
            outcome: "repaired",
            venvPython: existing,
            detail: `Repaired existing .venv with ensurepip. ${up2}`.trim()
          };
        }
        log(`pip still missing after ensurepip (${tail(again)})`);
      } else {
        log(`ensurepip failed (${tail(ep) || `exit ${ep.code}`})`);
      }
    }
  } else {
    log("No interpreter found in .venv; building a fresh one.");
  }
  status("Recreating .venv with system Python\u2026");
  let base;
  try {
    base = await o.getBasePython();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const tls = /certificate|issuer|CERT_|SSL|TLS/i.test(msg);
    throw new VenvPipError(
      tls ? `Could not download a portable Python because TLS certificate verification failed (${msg}). Install Python 3.10\u20133.13 and run Deploy again. ${pipFixHint(o.os)}` : `.venv has no working pip and no base Python was found to rebuild it (${msg}). ${pipFixHint(o.os)}`
    );
  }
  let backupDir;
  if (vfs.exists(venvDir)) {
    backupDir = `${venvDir}.bak-${backupStamp((o.now ?? (() => /* @__PURE__ */ new Date()))())}`;
    try {
      vfs.rename(venvDir, backupDir);
    } catch (e) {
      throw new VenvPipError(
        `Could not move the broken .venv aside (${e instanceof Error ? e.message : String(e)}). Close anything using ${venvDir} and run Deploy again.`
      );
    }
    log(`Moved old .venv to ${backupDir}`);
  }
  const restore = () => {
    try {
      if (vfs.exists(venvDir)) vfs.removeDir(venvDir);
      if (backupDir) vfs.rename(backupDir, venvDir);
      return backupDir ? " The previous .venv was restored." : "";
    } catch (e) {
      return ` Could not restore the previous .venv from ${backupDir}: ${e instanceof Error ? e.message : String(e)}.`;
    }
  };
  const created = await safeRun(o.run, base, ["-m", "venv", venvDir], {
    cwd,
    timeoutMs: VENV_TIMEOUT_MS
  });
  const newPy = created.code === 0 ? findVenvPython(venvDir, o.os, vfs) : null;
  if (!newPy) {
    const why = created.code === 0 ? `venv created but no interpreter found inside ${venvDir}` : `\`${base} -m venv\` failed: ${tail(created) || `exit ${created.code}`}`;
    throw new VenvPipError(
      `Could not rebuild .venv. ${why}. ${pipFixHint(o.os)}${restore()}`
    );
  }
  let check = await probe(newPy);
  if (check.code !== 0) {
    status("New .venv has no pip \u2014 running ensurepip\u2026");
    await safeRun(o.run, newPy, ["-m", "ensurepip", "--upgrade"], {
      cwd,
      timeoutMs: ENSUREPIP_TIMEOUT_MS
    });
    check = await probe(newPy);
  }
  if (check.code !== 0) {
    throw new VenvPipError(
      `A rebuilt .venv still has no pip (${tail(check) || `exit ${check.code}`}). ${pipFixHint(o.os)}${restore()}`
    );
  }
  const up = await upgradePip(o, newPy, cwd);
  const rebuilt = await probe(newPy);
  if (pythonFromPipIsTooOld(rebuilt.stdout)) {
    const pyVer = pythonFromPipStdout(rebuilt.stdout) ?? "unknown";
    throw new VenvPipError(
      `Playwright 1.65.2 needs Python ${MIN_PYTHON_MAJOR}.${MIN_PYTHON_MINOR}\u2013${MIN_PYTHON_MAJOR}.${MAX_PYTHON_MINOR}, but the rebuilt .venv is still Python ${pyVer}. ${pipFixHint(o.os)}${restore()}`
    );
  }
  return {
    outcome: "recreated",
    venvPython: newPy,
    backupDir,
    detail: `Recreated .venv with ${base}.` + (backupDir ? ` Old venv kept at ${backupDir}.` : "") + ` ${up}`
  };
}
async function upgradePip(o, py, cwd) {
  o.onStatus?.("Upgrading pip\u2026");
  const r = await safeRun(
    o.run,
    py,
    ["-m", "pip", "install", "--upgrade", "pip"],
    { cwd, timeoutMs: UPGRADE_TIMEOUT_MS }
  );
  if (r.code === 0) return "pip upgraded.";
  o.log?.(`pip self-upgrade skipped (${tail(r) || `exit ${r.code}`})`);
  return "pip upgrade skipped (continuing).";
}

// src/runner.ts
var import_child_process = require("child_process");
var fs3 = __toESM(require("fs"));
var path4 = __toESM(require("path"));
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
    env.PLAYWRIGHT_BROWSERS_PATH = path4.join(root, ".playwright");
    if (hostPlatform() === "win32") {
      const sandbox = path4.join(root, ".runtime-home");
      env.USERPROFILE = sandbox;
      env.HOME = sandbox;
      env.APPDATA = path4.join(sandbox, "AppData", "Roaming");
      env.LOCALAPPDATA = path4.join(sandbox, "AppData", "Local");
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
  return new Promise((resolve3, reject) => {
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
      resolve3({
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
  const args = [path4.join(root, "sync.py")];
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
    args: [path4.join(root, "login.py")],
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
  const venvDir = path4.join(root, ".venv");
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
  const req = path4.join(root, "requirements.txt");
  if (!fs3.existsSync(req)) throw new Error(`Missing ${req}`);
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
  return path5.join(vaultPath, configDir, "zoom-mynotes-backend");
}
var MACOS12_PLAYWRIGHT = "playwright==1.64.1";
function bundledFileContent(rel, content, platform = process.platform, release2 = os.release()) {
  if (rel === "requirements.txt" && platform === "darwin" && parseInt(release2, 10) < 22) {
    return content.replace(/^playwright==.*$/m, MACOS12_PLAYWRIGHT);
  }
  return content;
}
function writeBundledBackend(destRoot) {
  const written = [];
  fs4.mkdirSync(destRoot, { recursive: true });
  for (const [rel, content] of Object.entries(BACKEND_FILES)) {
    const full = path5.join(destRoot, ...rel.split("/"));
    fs4.mkdirSync(path5.dirname(full), { recursive: true });
    fs4.writeFileSync(full, bundledFileContent(rel, content), "utf8");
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
      args: [
        "-c",
        "import sys; print('%d.%d' % sys.version_info[:2]); print(sys.executable)"
      ],
      cwd: process.cwd(),
      timeoutMs: 15e3,
      onLine: onLog ? (l) => onLog(l) : void 0
    });
    const lines = (result.stdout || "").trim().split(/\r?\n/).filter(Boolean);
    if (result.code !== 0 || lines.length < 2) return null;
    const version = lines[0];
    const exe = lines[lines.length - 1];
    if (!pythonIsSupported(version)) {
      onLog?.(
        `Skipping ${exe} (Python ${version}; Playwright 1.65.2 needs Python 3.10\u20133.13).`
      );
      return null;
    }
    return exe;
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
function isInsideDir(child, dir) {
  const rel = path5.relative(path5.resolve(dir), path5.resolve(child));
  return rel !== "" && !rel.startsWith("..") && !path5.isAbsolute(rel);
}
function portablePythonBinary(pythonRoot) {
  const candidates = hostPlatform() === "win32" ? [
    path5.join(pythonRoot, "python.exe"),
    path5.join(pythonRoot, "python", "python.exe")
  ] : [
    path5.join(pythonRoot, "bin", "python3"),
    path5.join(pythonRoot, "python", "bin", "python3"),
    path5.join(pythonRoot, "bin", "python")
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
function curlBinary() {
  if (hostPlatform() === "darwin" && fs4.existsSync("/usr/bin/curl")) {
    return "/usr/bin/curl";
  }
  return hostPlatform() === "win32" ? "curl.exe" : "curl";
}
function downloadWithCurl(url, dest) {
  fs4.mkdirSync(path5.dirname(dest), { recursive: true });
  return new Promise((resolve3, reject) => {
    const child = (0, import_child_process2.spawn)(
      curlBinary(),
      ["-fsSL", "--retry", "3", "--retry-delay", "1", "-o", dest, url],
      { windowsHide: true }
    );
    let err = "";
    child.stderr?.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve3();
      else reject(new Error((err || `curl exit ${code}`).trim()));
    });
  });
}
function downloadWithNode(url, dest) {
  return new Promise((resolve3, reject) => {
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
        fs4.mkdirSync(path5.dirname(dest), { recursive: true });
        const out = fs4.createWriteStream(dest);
        res.pipe(out);
        out.on("finish", () => out.close(() => resolve3()));
        out.on("error", reject);
      });
      req.on("error", reject);
    };
    go(url, maxRedirects);
  });
}
async function downloadToFile(url, dest, onLog) {
  const plan = portableDownloadPlan(hostPlatform());
  let nodeErr;
  for (const method of plan) {
    try {
      if (method === "curl") {
        onLog?.(
          "Node could not download portable Python on macOS. Retrying with /usr/bin/curl\u2026"
        );
        await downloadWithCurl(url, dest);
      } else {
        await downloadWithNode(url, dest);
      }
      return;
    } catch (e) {
      try {
        fs4.rmSync(dest, { force: true });
      } catch {
      }
      if (method === "node") {
        nodeErr = e;
        continue;
      }
      const nodeMsg2 = nodeErr instanceof Error ? nodeErr.message : String(nodeErr);
      const curlMsg = e instanceof Error ? e.message : String(e);
      throw new Error(
        `Could not download portable Python. node: ${nodeMsg2}. curl: ${curlMsg}`
      );
    }
  }
  const nodeMsg = nodeErr instanceof Error ? nodeErr.message : String(nodeErr);
  throw new Error(nodeMsg || "Could not download portable Python");
}
async function extractTarGz(archive, destDir, settings, vaultPath, onLog) {
  fs4.mkdirSync(destDir, { recursive: true });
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
async function ensurePython(backendRoot, settings, vaultPath, onLog, opts = {}) {
  if (!opts.skipVenv) {
    for (const c of venvPythonCandidates(backendRoot)) {
      if (isFile(c) || pathExists(c)) {
        return { python: c, source: "venv" };
      }
    }
  }
  if (settings.pythonPath && pathExists(settings.pythonPath) && !(opts.skipVenv && isInsideDir(settings.pythonPath, path5.join(backendRoot, ".venv")))) {
    return { python: settings.pythonPath, source: "system" };
  }
  const system = await findSystemPython(onLog);
  if (system) return { python: system, source: "system" };
  const portableRoot = path5.join(backendRoot, ".python");
  const existing = portablePythonBinary(portableRoot);
  if (existing) return { python: existing, source: "portable" };
  const asset = portablePythonAsset();
  if (!asset) {
    throw new Error(
      `No system Python found and no portable build for ${process.platform}/${process.arch}. Install Python 3.11+ and retry.`
    );
  }
  onLog?.(`Downloading portable Python: ${asset.name}`);
  const archive = path5.join(backendRoot, ".cache", asset.name);
  await downloadToFile(asset.url, archive, onLog);
  onLog?.("Extracting portable Python\u2026");
  fs4.rmSync(portableRoot, { recursive: true, force: true });
  fs4.mkdirSync(portableRoot, { recursive: true });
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
var fs5 = __toESM(require("fs"));
var path6 = __toESM(require("path"));
var CRON_BEGIN = "# BEGIN zoom-mynotes-sync";
var CRON_END = "# END zoom-mynotes-sync";
function writeLocalEnvFiles(settings, vaultPath) {
  const root = resolveSyncRoot(settings);
  const out = resolveTranscriptsDir(settings, vaultPath);
  const py = resolvePython(settings);
  const channel = defaultBrowserChannel();
  const syncPy = path6.join(root, "sync.py");
  const envSh = path6.join(root, "local-env.sh");
  const envPs1 = path6.join(root, "local-env.ps1");
  const runSh = path6.join(root, "run-sync.sh");
  const runPs1 = path6.join(root, "run-sync.ps1");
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
  fs5.writeFileSync(envSh, shBody, "utf8");
  fs5.writeFileSync(envPs1, psBody, "utf8");
  fs5.writeFileSync(runSh, runShBody, { encoding: "utf8", mode: 493 });
  fs5.writeFileSync(runPs1, runPsBody, "utf8");
  try {
    fs5.chmodSync(runSh, 493);
    fs5.chmodSync(envSh, 420);
  } catch {
  }
  return { envSh, envPs1, runSh, runPs1 };
}
async function registerWindows(ctx, runPs1) {
  const root = resolveSyncRoot(ctx.settings);
  const script = path6.join(root, "scripts", "register-task.ps1");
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
  const agentsDir = path6.join(root, "launchd");
  fs5.mkdirSync(agentsDir, { recursive: true });
  const plistPath = path6.join(agentsDir, `${label}.plist`);
  const logOut = path6.join(root, "logs", "launchd-stdout.log");
  const logErr = path6.join(root, "logs", "launchd-stderr.log");
  fs5.mkdirSync(path6.join(root, "logs"), { recursive: true });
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
  fs5.writeFileSync(plistPath, plist, "utf8");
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
    path6.join(root, "logs", "cron-sync.log")
  )} 2>&1`;
  fs5.mkdirSync(path6.join(root, "logs"), { recursive: true });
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
  const tmp = path6.join(root, ".zoom-mynotes-crontab.tmp");
  fs5.writeFileSync(tmp, next, "utf8");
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
      fs5.unlinkSync(tmp);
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
    step("pip", "Check pip in .venv (repair if missing)"),
    step("deps", "Install Python packages"),
    step("playwright", `Install Playwright browser (${platformLabel()})`),
    step("output", "Prepare transcripts folder"),
    step("auth", "Check Zoom login state"),
    step("task", `Register ${schedulerLabel()} job`),
    step("plugin", "Install plugin into this vault")
  ];
}
function summarizeResult(r) {
  const combined = [r.stderr, r.stdout].filter(Boolean).join("\n").trim();
  const line = combined.split(/\r?\n/).map((l) => l.trim()).find((l) => /Error|Exception|Executable|failed|Traceback/i.test(l));
  const tail2 = combined.slice(-240);
  const detail = line && !tail2.includes(line) ? `${line} ${tail2}` : tail2;
  return `exit=${r.code} ${detail}`.trim();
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
        const why = summarizeResult(r);
        set(
          "venv",
          "fail",
          /ensurepip|python3-venv/i.test(`${r.stdout}
${r.stderr}`) ? `${why}
${pipFixHint(hostPlatform())}` : why
        );
        return steps;
      }
      set("venv", "ok", venvPy);
    } catch (e) {
      set("venv", "fail", e instanceof Error ? e.message : String(e));
      return steps;
    }
  }
  ctx.settings.syncRoot = root;
  set("pip", "running", "Checking pip in .venv\u2026");
  try {
    const health = await ensureVenvPip({
      root,
      os: hostPlatform(),
      log,
      onStatus: (text) => set("pip", "running", text),
      getBasePython: async () => (await ensurePython(root, ctx.settings, ctx.vaultPath, log, {
        skipVenv: true
      })).python,
      run: async (command, args, opts) => {
        const r = await runProcess({
          kind: "custom",
          settings: ctx.settings,
          vaultPath: ctx.vaultPath,
          command,
          args,
          cwd: opts.cwd,
          timeoutMs: opts.timeoutMs,
          onLine: log
        });
        return { code: r.code, stdout: r.stdout, stderr: r.stderr };
      }
    });
    venvPy = health.venvPython;
    set("pip", "ok", health.detail);
  } catch (e) {
    set("pip", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  ctx.settings.pythonPath = venvPy;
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
    const installTargets = playwrightInstallTargets(channel);
    const installNotes = [];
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
      installNotes.push(`${target}=${ir.code ?? 1}`);
    }
    const smoke = await runProcess({
      kind: "custom",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: py,
      args: [
        "-c",
        "from playwright.sync_api import sync_playwright\nimport os, sys\nch=(os.environ.get('ZOOM_BROWSER_CHANNEL') or '').strip()\ndef launch(channel):\n    p=sync_playwright().start()\n    try:\n        kw={'headless':True}\n        if channel: kw['channel']=channel\n        b=p.chromium.launch(**kw); b.close()\n    finally:\n        p.stop()\ntry:\n    launch(ch)\n    print('launch ok', ch or 'chromium')\nexcept Exception as e:\n    print('channel failed:', type(e).__name__, e, file=sys.stderr)\n    if not ch:\n        raise\n    try:\n        launch('')\n        print('fallback chromium ok')\n    except Exception as e2:\n        print('fallback chromium failed:', type(e2).__name__, e2, file=sys.stderr)\n        raise\n"
      ],
      cwd: root,
      timeoutMs: 12e4,
      onLine: log
    });
    if (smoke.code !== 0) {
      const hint = channel === "chrome" ? "Google Chrome did not launch and bundled Chromium did not either. Install Google Chrome or re-run deploy." : "Re-run deploy.";
      set(
        "playwright",
        "fail",
        `Browser launch failed (channel=${channel || "chromium"}). ${hint} ${summarizeResult(smoke)}`
      );
      return steps;
    }
    const smokeOut = (smoke.stdout || "").trim();
    const usedFallback = /fallback chromium ok/.test(smokeOut);
    set(
      "playwright",
      "ok",
      usedFallback ? `Google Chrome did not launch; bundled Chromium is ready. install ${installNotes.join(", ")} (${platformLabel()})` : `${smokeOut || "ok"}; install ${installNotes.join(", ")} (${platformLabel()})`
    );
  } catch (e) {
    set("playwright", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  set("output", "running", "Creating transcripts folder\u2026");
  try {
    const out = resolveTranscriptsDir(ctx.settings, ctx.vaultPath);
    fs6.mkdirSync(out, { recursive: true });
    const files = writeLocalEnvFiles(ctx.settings, ctx.vaultPath);
    set(
      "output",
      "ok",
      `${out}
(wrote ${path7.basename(files.envSh)}, ${path7.basename(
        files.envPs1
      )}, ${path7.basename(files.runSh)}, ${path7.basename(files.runPs1)})`
    );
  } catch (e) {
    set("output", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }
  set("auth", "running", "Checking storage_state.json\u2026");
  const state = path7.join(root, "storage_state.json");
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
    const dest = path7.join(
      ctx.vaultPath,
      configDir,
      "plugins",
      "zoom-mynotes-sync"
    );
    fs6.mkdirSync(dest, { recursive: true });
    const files = ["main.js", "manifest.json", "styles.css"];
    const srcDir = ctx.pluginDir;
    const copied = [];
    for (const f of files) {
      const from = path7.join(srcDir, f);
      if (!pathExists(from)) {
        if (pathExists(path7.join(dest, f))) {
          copied.push(`${f} (present)`);
          continue;
        }
        throw new Error(`Missing build artifact: ${from}`);
      }
      fs6.copyFileSync(from, path7.join(dest, f));
      copied.push(f);
    }
    const community = path7.join(
      ctx.vaultPath,
      configDir,
      "community-plugins.json"
    );
    let list = [];
    if (isFile(community)) {
      try {
        list = JSON.parse(fs6.readFileSync(community, "utf8"));
        if (!Array.isArray(list)) list = [];
      } catch {
        list = [];
      }
    }
    if (!list.includes("zoom-mynotes-sync")) {
      list.push("zoom-mynotes-sync");
      fs6.writeFileSync(community, JSON.stringify(list, null, 2) + "\n", "utf8");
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
    path7.resolve(pluginDir, ".."),
    path7.resolve(pluginDir, "..", ".."),
    path7.resolve(pluginDir, "..", "..", "..")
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
      const envSh = path8.join(root, "local-env.sh");
      const envPs1 = path8.join(root, "local-env.ps1");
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
      const abs = path8.join(this.vaultPath(), dir);
      if (isFile(path8.join(abs, "main.js"))) return abs;
    }
    const root = resolveSyncRoot(this.settings);
    if (root) {
      const dev = path8.join(root, "Zoom-MyNotes-Obsidian-plugin");
      if (isFile(path8.join(dev, "main.js"))) return dev;
    }
    return dir ? path8.join(this.vaultPath(), dir) : "";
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
var SHARED_DESC = "Also sync My Notes other people shared with you (My Notes > Shared with me). If the sharer doesn't allow the transcript, only the note is saved.";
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
            aliases: ["shared with me"],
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
            desc: "Fetch your entire My Notes history (via the My Notes API) and save every note not yet synced.",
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
