# Changelog

## 1.8.0

**The sync now reads notes from Zoom's My Notes data API instead of scraping the page.** See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it works and why.

### Changed
- **Syncs from the new Zoom My Notes site.** Zoom moved My Notes from `docs.zoom.us/notes` to `mynotes.zoom.us`, which broke syncing (0 notes found). The sync now uses the site's own JSON endpoints through the signed-in browser session, read-only.
- Note files are named by the **real meeting date** and keyed by Zoom's note ID (`…__z_<id>.md`), so meetings with the same title no longer collide.
- "Full backfill sync" pages through the whole history via the API.

### Added
- **YAML frontmatter**: `title`, `date`, `start`, `end`, `meeting_topic`, `meeting_number`, `host`, `participants`, `invited_not_joined`, `participant_count`, `has_transcript`, `has_recording`, `zoom_note_id`, `zoom_url`.
- **Zoom tags as Obsidian tags** (`zoom/<tag>`), plus `zoom-notes` on every note and the original names in `zoom_tags`.
- **Speaker-attributed transcripts** with timestamps (`**Name** [hh:mm:ss]`).
- The note body as Markdown (headings, bullets, numbered lists, bold, dividers).
- Notes edited in Zoom are re-synced automatically. Recent meetings without a transcript yet are rechecked with backoff.

### Fixed
- **Interactive sign-in never finished** after SSO: the login loop's `time.sleep` stopped Playwright from processing the post-login navigation, so it waited on a stale Okta URL until the timeout.
- **Deploy failed on macOS 12** ("Chrome did not launch and bundled Chromium did not either"): Playwright 1.65+ ships a driver that can't run on Monterey, so 1.64.1 is now installed there.

### Compatibility
- `ZOOM_LEGACY_UI=1` restores the pre-1.8 page scraper.
- Files from 1.7.x are left in place. Run **Deploy** once after updating.
