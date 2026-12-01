"""Playwright page helpers for the Zoom Notes (docs.zoom.us/notes) UI.

Workflow:
  1. Open My Notes list at docs.zoom.us/notes
  2. Open each note
  3. Top-right ⋮ menu → Export → "Markdown (.md)" (the note as Markdown);
     falls back to ⋮ → "Copy page content" (plain text) if the export fails
  4. Top-right ⋮ menu → "Download transcript" (the raw transcript, when available)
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
        'text=/copy\\s+page\\s+content/i',
        'button:has-text("Copy page content")',
    ],
    "download_transcript": [
        '[role="menuitem"]:has-text("Download transcript")',
        '[role="menuitem"]:has-text("Download Transcript")',
        'text="Download transcript"',
        'text=/download\\s+transcript/i',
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
    r"/(?:notes|doc)/([A-Za-z0-9_\-]{6,})|[?&](?:doc|docId|noteId|id)=([A-Za-z0-9_\-]{6,})"
    r"|//mynotes\.[^/]+/([A-Za-z0-9_\-]{6,})"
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
    return re.sub(r"\s+", " ", (text or "")).strip()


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
        # Selector/geometry only — never note titles.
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

    ``max_items`` is the per-run *work* budget and no longer caps how many list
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
    return re.sub(r"\s+", " ", (s or "")).strip().lower()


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
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const lastLine = (s) => {
    const ls = (s || '').split('\n').map(x => x.trim()).filter(Boolean);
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
  const sel = `[role=row][aria-rowindex="${idx}"]`;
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
    r"\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\s+"
    r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}"
    r"(?:,?\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})?",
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
    combo = page.get_by_role("combobox", name=re.compile(r"file\s*type", re.I)).first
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
    """Return distinct visible ⋮ / More buttons; top-right preferred."""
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
    data = (body + "\n").encode("utf-8")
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
        re.compile(r"copy\s+page\s+content", re.I),
        re.compile(r"copy\s+content", re.I),
        re.compile(r"copy\s+page", re.I),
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
        loc = page.get_by_text(re.compile(r"copy\s+page\s+content", re.I))
        if loc.count() > 0 and loc.first.is_visible():
            return loc.first
    except PWError:
        pass
    return None


def _capture_summary_text(page: Page) -> tuple[str, str, str]:
    """⋮ → Copy page content → clipboard.

    Returns (text, status, detail). status is one of:
      "ok"              text captured
      "selector_broken" page options (⋮) never found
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
        return "", "selector_broken", "page options (⋮) not found"

    menu_labels_seen: List[str] = []
    last_error = "Copy page content menu item missing"

    for kebab in kebabs[:6]:
        _dismiss_menu(page)
        _clear_clipboard(page)

        err = _safe_click(kebab)
        if err:
            last_error = f"⋮ click failed: {err}"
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
    text = (text or "").lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    lines = [ln.rstrip() for ln in text.split("\n")]
    out: List[str] = []
    for ln in lines:
        if not ln and out and not out[-1]:
            continue
        out.append(ln)
    return "\n".join(out).strip()


def _capture_markdown_export(page: Page) -> tuple[str, str, str]:
    """⋮ → Export → Markdown (.md) → downloaded file text.

    Returns (text, status, detail). status is one of:
      "ok"      Markdown captured
      "absent"  no Export / Markdown menu item (caller falls back to copy)
      "failed"  the item was there but the download failed
    """
    kebabs = _all_kebabs(page)
    if not kebabs:
        return "", "absent", "page options (⋮) not found"

    last_error = "Export > Markdown menu item missing"
    saw_item = False
    for kebab in kebabs[:6]:
        _dismiss_menu(page)
        if _safe_click(kebab):
            continue
        page.wait_for_timeout(700)
        export = _menuitem_named(page, re.compile(r"^\s*export\s*$", re.I))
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
    r"^\s*(\d{1,2}:\d{2}(?::\d{2})?)(?:[.,]\d+)?\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?"
)
_SPEAKER = re.compile(r"^([^:\n]{1,80}?):\s+(.*)$", re.S)


_CLOCK_ONLY = re.compile(r"^\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*$")
_CLOCK = re.compile(r"\b(\d{1,2}):(\d{2}):(\d{2})\b")
_COPY_HEADER = re.compile(r"^(\S.{0,79}?)\s+(\d{1,2}:\d{2}:\d{2})$")


def _to_local_times(raw: str, local_text: str) -> str:
    """Shift a downloaded transcript's cue times to the viewer's local times.

    The viewer's Download is in the note owner's time zone with no marker, while
    the on-screen transcript (local_text) is in ours. The offset between the
    first cue and the first on-screen time is rounded to 15 minutes, as zones are.
    """
    lines = raw.split("\n")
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

    return "\n".join(_CLOCK.sub(shift, ln) if _CUE_TIME.match(ln) else ln for ln in lines)
_INITIALS = re.compile(r"^[A-Z]{1,3}$")


def _format_viewer_transcript(text: str) -> str:
    """The My Notes viewer's transcript: speaker name, a time line, then text.

        AS
        Alec Schweikert
        11:53:53
        I've been pretty nice to you this trip.
    """
    lines: List[str] = []
    for ln in (x.strip() for x in text.split("\n")):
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
    return "\n\n".join(turns)


def format_transcript(raw: str) -> str:
    """Turn Zoom's downloaded transcript into one Markdown line per turn.

        15:29:37 --> 15:29:40
        rodney: Yes, good afternoon.
    becomes
        **rodney** (15:29:37): Yes, good afternoon.

    Returns "" when raw has no recognizable cues (caller keeps it verbatim).
    """
    text = (raw or "").lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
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

    if not any(_CUE_TIME.match(ln) for ln in text.split("\n")):
        return _format_viewer_transcript(text)

    for line in text.split("\n"):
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
    return "\n\n".join(turns)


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
    item = _menuitem_by_name(page, re.compile(r"download\s+transcript", re.I))
    if item is not None:
        return item
    return _first_usable(page, SELECTORS["download_transcript"])


def _capture_raw_transcript(page: Page) -> tuple[str, str, str]:
    """⋮ → Download transcript → captured download file text.

    Returns (text, status, detail). status is one of:
      "ok"        transcript text captured
      "absent"    the menu item is missing or greyed out (no transcript)
      "retryable" the item was present but the download failed
    """
    kebabs = _all_kebabs(page)
    if not kebabs:
        return "", "absent", "page options (⋮) not found"

    last_error = "Download transcript menu item missing"
    saw_item = False

    for kebab in kebabs[:6]:
        _dismiss_menu(page)

        err = _safe_click(kebab)
        if err:
            last_error = f"⋮ click failed: {err}"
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
            body = f"{body}\n\n## Transcript\n\n{tidy}"
        else:
            body = f"{body}\n\n## Transcript\n\n```text\n{tx}\n```"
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
