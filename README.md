# Zoom MyNotes Sync

**Obsidian desktop plugin** that deploys and controls a Python backend to sync Zoom AI Companion / My Notes (summaries, participants, tags and speaker-attributed transcripts) into your vault.

> **1.8.0: API-based sync.** The backend now reads notes from Zoom's **My Notes data API** (`mynotes.zoom.us`) using your signed-in browser session, instead of scraping the web page. Zoom's late-2026 move of My Notes to a new site broke the page scraper (0 notes found). The API also provides what scraping couldn't reliably get: real meeting dates, stable note IDs, participants, tags and speaker names. See [How it works](#how-it-works) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

| | |
| --- | --- |
| **Plugin ID** | `zoom-mynotes-sync` |
| **Platform** | Obsidian **desktop** on Windows, macOS, and Linux (`isDesktopOnly`) |
| **Repo** | [script-repo/Zoom-MyNotes-Obsidian-plugin](https://github.com/script-repo/Zoom-MyNotes-Obsidian-plugin) |
| **Latest release** | [GitHub Releases](https://github.com/script-repo/Zoom-MyNotes-Obsidian-plugin/releases) |

## What it does

- **Deploy wizard** — creates a Python `.venv`, installs dependencies, prepares the transcripts folder, registers a background job every 30 minutes, and ensures the plugin files are in the vault
- **Background jobs by OS**
  - **Windows** — Task Scheduler (or the backend’s `scripts/register-task.ps1` when present)
  - **macOS** — user LaunchAgent (`launchd`)
  - **Linux** — user `crontab` entry
- **Sync now** / **Login** commands and a ribbon button
- **Settings** — path to the Python sync repo, transcripts folder, headless browser mode, auto-sync interval
- Sets `ZOOM_TRANSCRIPTS_DIR` to `<vault>/<output folder>` on every run so notes land in your vault
- Reads notes from the My Notes site (`mynotes.zoom.us`) through its data API, using the signed-in browser session (since 1.8.0)
- Each note is saved as Markdown with **YAML frontmatter** (`date`, `start`, `end`, `host`, `participants`, `invited_not_joined`, `participant_count`, `meeting_number`, `shared_by` (shared notes only), `has_transcript`, `has_recording`, `zoom_note_id`, `zoom_url`), **Zoom tags as Obsidian tags** (`zoom/<tag>` plus `zoom-notes`), the note body, and a **speaker-attributed transcript** (`**Name** [hh:mm:ss]`)
- Sets `ZOOM_BROWSER_CHANNEL` to `msedge` on Windows and `chrome` on macOS; Linux uses Playwright's bundled Chromium (overridable)

The Python sync backend is **bundled inside the plugin**. Deploy wizard installs it automatically under your vault config folder — no separate clone or path setup.

## How it works

```
Obsidian plugin ──► sync.py ──► headless browser, signed in to mynotes.zoom.us
                                 │  (copies the web app's own auth headers)
                                 ▼
                    My Notes data API (read-only, called from inside the page)
                      • notes list   + meeting, participants, tags
                      • note body    → Markdown
                      • transcript   → speaker-attributed Markdown
                                 ▼
                    <vault>/<output folder>/YYYY-MM/YYYY-MM-DD-<title>__z_<id>.md
```

- **The browser is still used to sign in.** Zoom sign-in usually goes through your organization's SSO (Okta, SAML), which needs a real browser and you. After that, a headless page keeps the session alive, and the sync borrows the credentials the My Notes app itself uses.
- **The data comes from the API, not from the screen.** Earlier versions clicked through the notes list, opened each note's ⋮ menu and copied text via the clipboard. When Zoom moved and redesigned My Notes, that found nothing, couldn't tell dates, and mixed up meetings with the same title. The data API returns structured notes with permanent IDs, exact start and end times, participants, tags and per-speaker transcript lines, independent of page layout. It's also much faster (about 2 s per note).
- **Read-only.** The sync only reads endpoints the My Notes site uses to display your own notes and the notes shared with you; it never edits, deletes or shares anything. Requests are spaced out and retried politely.
- **Fallback.** These are Zoom's internal, undocumented endpoints and could change. If they do, `ZOOM_LEGACY_UI=1` switches back to the old page scraper until a fix ships.

Details, including the endpoints, the update and recheck rules, and the design trade-offs, are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Release notes are in [CHANGELOG.md](CHANGELOG.md).

## Requirements

- [Obsidian](https://obsidian.md) **desktop** (Windows, macOS, or Linux)
- Network access on first deploy (downloads portable Python if needed, plus Playwright browser bits)
- Browser:
  - **Windows:** Microsoft Edge preferred
  - **macOS:** Google Chrome (on macOS 12 Monterey, Chrome 150, the last version for Monterey)
  - **Linux:** Chromium (installed by deploy)

## Install in Obsidian

### Option A — Community plugins (after approval)

Once this plugin is listed in the [Obsidian community plugin directory](https://obsidian.md/plugins):

1. Open **Settings → Community plugins**.
2. If needed, turn off **Restricted mode**.
3. Click **Browse**.
4. Search for **Zoom MyNotes Sync**.
5. Click **Install**, then **Enable**.
6. Continue with [First-time setup](#first-time-setup) below.

### Option B — BRAT (recommended while waiting for community review)

[BRAT](https://github.com/TfTHacker/obsidian42-brat) installs plugins directly from GitHub releases.

1. Install **BRAT** from Community plugins (`obsidian42-brat`).
2. Open **Settings → BRAT → Add beta plugin**.
3. Paste:

   ```text
   https://github.com/script-repo/Zoom-MyNotes-Obsidian-plugin
   ```

4. Choose the latest release version when prompted.
5. Enable **Zoom MyNotes Sync** under **Settings → Community plugins**.
6. Continue with [First-time setup](#first-time-setup).

### Option C — Manual install from a GitHub release

1. Open the [latest release](https://github.com/script-repo/Zoom-MyNotes-Obsidian-plugin/releases/latest).
2. Download these three files (do **not** download source zip only):
   - `main.js`
   - `manifest.json`
   - `styles.css`
3. In your vault, create this folder (create `.obsidian` / `plugins` if missing):

   ```text
   <YourVault>/.obsidian/plugins/zoom-mynotes-sync/
   ```

   The folder name **must** match the plugin id: `zoom-mynotes-sync`.

4. Copy the three files into that folder. You should have:

   ```text
   <YourVault>/.obsidian/plugins/zoom-mynotes-sync/main.js
   <YourVault>/.obsidian/plugins/zoom-mynotes-sync/manifest.json
   <YourVault>/.obsidian/plugins/zoom-mynotes-sync/styles.css
   ```

5. In Obsidian: **Settings → Community plugins** — turn off **Restricted mode** if it is on.
6. Click **Reload plugins** (or restart Obsidian).
7. Find **Zoom MyNotes Sync** in the installed list and toggle it **on**.
8. Continue with [First-time setup](#first-time-setup).

### Option D — Build from source (developers)

```bash
git clone https://github.com/script-repo/Zoom-MyNotes-Obsidian-plugin.git
cd Zoom-MyNotes-Obsidian-plugin
npm install
npm run build
```

Copy `main.js`, `manifest.json`, and `styles.css` into:

```text
<YourVault>/.obsidian/plugins/zoom-mynotes-sync/
```

Or install straight into a vault:

```bash
# macOS / Linux
npm run install-vault -- "/path/to/your/vault"

# Windows (PowerShell)
npm run install-vault -- "D:\path\to\your\vault"
```

Then enable the plugin in Obsidian and reload.

## First-time setup

1. Enable the plugin, then run **Open deploy wizard** (command palette or settings).
2. Click **Run full deploy**. This automatically:
   - installs the bundled Python backend under `<vault>/<configDir>/zoom-mynotes-backend`
   - uses system Python if present, otherwise downloads a portable CPython
   - creates `.venv`, `pip install`s dependencies
   - checks that `.venv` has a working pip (also on upgrades): runs `ensurepip` if it is missing, and if that fails moves the old venv to `.venv.bak-<timestamp>` and rebuilds it. On Debian/Ubuntu this may need `sudo apt install python3-venv`
   - installs Playwright browser bits (Edge on Windows, Chromium on macOS/Linux)
   - creates the vault transcripts folder (default `mynotes`)
   - registers a background job every 30 minutes (Task Scheduler / launchd / cron)
3. Run **Login (interactive SSO)** once and complete Zoom sign-in in the browser.
4. Run **Sync now** (ribbon or command palette).

Transcripts appear under the configured vault folder (default `mynotes/`), often with month subfolders.

The only interactive step after deploy is **Zoom login** (SSO cannot be automated without your credentials).

## Commands

| Command | Action |
| --- | --- |
| Sync now | Run `sync.py` |
| Full backfill sync (walk entire notes list) | Run `sync.py --backfill`: pages through your whole My Notes history via the API and saves every note not yet synced (up to 100 per run) |
| Login (interactive SSO) | Run `login.py` (visible browser) |
| Open deploy wizard | Full backend + vault setup |
| Show latest sync log | Tail `logs/sync-*.log` from the sync repo |
| Open transcripts folder | Focus the vault output folder |
| Cancel running job | Kill the active child process |

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| Sync repo path | (empty / auto) | Absolute path to folder with `sync.py` |
| Python path | (auto) | `.venv/Scripts/python.exe` (Windows) or `.venv/bin/python3` (macOS/Linux) |
| Transcripts folder | `mynotes` | Vault-relative |
| Headless sync | on | Login always opens a window |
| Include notes shared with me | off | Also sync My Notes → **Shared with me** (see [Notes shared with me](#notes-shared-with-me)) |
| Auto-sync (minutes) | `0` (off) | While Obsidian is open; OS job covers background |
| Background job name | `ZoomNotesSync` | Task Scheduler / LaunchAgent / cron marker |

### Backend environment variables

Any `ZOOM_*` variable in Obsidian's environment is passed to the backend (Windows: set it as a user environment variable, then **fully quit and reopen Obsidian** — running apps keep the environment they started with). The plugin's own settings (transcripts folder, headless, log titles) take precedence over the same-named variables.

| Variable | Default (backfill) | Notes |
| --- | --- | --- |
| `ZOOM_MAX_ITEMS` | `25` (`100`) | Notes opened per run; older notes are picked up over successive runs |
| `ZOOM_MAX_SCROLL_STEPS` | `30` (`200`) | Scroll / load-more steps while scanning the list |
| `ZOOM_STOP_AFTER_KNOWN` | `3` (`100`) | Consecutive already-saved notes before stopping |
| `ZOOM_MAX_LIST_ROWS` | `2000` | Safety ceiling on list rows scanned |
| `ZOOM_LOAD_MORE_SELECTOR` | (built-in) | Selector for the list's load-more control, if auto-detection misses it |
| `ZOOM_BACKFILL` | `0` | Same as `sync.py --backfill` |
| `ZOOM_NOTES_URL` | `https://mynotes.zoom.us/home` | My Notes start page |
| `ZOOM_INCLUDE_SHARED` | `0` | `1` = also sync notes shared with you (the plugin setting sets this) |
| `ZOOM_LEGACY_UI` | `0` | `1` = use the pre-1.8 page scraper instead of the API (the scroll/load-more variables above apply only to it) |

## Notes shared with me

Turn on **Include notes shared with me** to also sync the My Notes other people
shared with you (My Notes → **Shared with me**), such as notes from a call someone
else hosted. After your own notes, each sync reads the shared list through the same
API and saves each note the same way, with a `shared_by` field naming who shared it.

- A note you own that also appears in the shared list is saved once.
- If the sharer doesn't allow the transcript, only the note is saved (`has_transcript: false`).
- AI Companion meeting summaries shared from `docs.zoom.us` are not in this list and are not synced.
- Not available with `ZOOM_LEGACY_UI=1`.
- Changing the setting also updates the background job, if it has been deployed.

## Privacy

- Meeting titles are **not** written to logs unless you enable **Log meeting titles**.
- Auth state is stored by the Python/Playwright backend on disk under the sync repo, not in Obsidian cloud sync by this plugin.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| Plugin missing after copy | Folder must be named `zoom-mynotes-sync`; enable under Community plugins; reload Obsidian |
| “Set … Sync repo path” | Point settings at the folder that contains `sync.py` |
| “Python not found” | Install Python 3.11+ (`python3` on macOS/Linux), then re-run Deploy wizard |
| Login / sync browser fails | Re-run deploy (installs Chromium on macOS/Linux; Edge on Windows). Override with env `ZOOM_BROWSER_CHANNEL` if needed |
| macOS LaunchAgent failed | Check `~/Library/LaunchAgents/com.zoom-mynotes-sync.*.plist` and `logs/launchd-*.log` in the sync repo |
| Linux cron failed | Ensure `crontab` is available; inspect `crontab -l` and `logs/cron-sync.log` |
| Linux: “Playwright does not support chromium on …” during deploy | Update the plugin and re-run the Deploy wizard (v1.7.0 pins Playwright 1.65.2, which supports Ubuntu 26.04) |
| Older notes never sync | Run **Full backfill sync**: it pages through the whole My Notes history via the API. (Legacy scraper only, `ZOOM_LEGACY_UI=1`: if the log never shows "Clicked notes-list load-more control", set `ZOOM_LOAD_MORE_SELECTOR`.) |
| No notes in vault | Confirm **Transcripts folder** and that sync exited successfully (Show latest sync log) |
| Log says “My Notes shell never appeared” at `docs.zoom.us/recent` | You are on a pre-1.8 build: Zoom moved My Notes to `mynotes.zoom.us`. Update to 1.8.0+ and re-run Deploy |
| Login window stays open after a successful SSO sign-in | Fixed in 1.8.0 (the wait loop never saw the post-login navigation). Update and re-run Deploy |
| macOS 12 Monterey: “Chrome did not launch and bundled Chromium did not either” | Playwright 1.65+ cannot run on macOS 12; 1.8.0 installs 1.64.1 there. Keep Google Chrome at 150 (the last Monterey release) |
| macOS: `launchd-stderr.log` shows “Operation not permitted” | macOS blocks background jobs from reading `~/Documents`. Use **Auto-sync (minutes)** in settings instead, or grant `/bin/bash` Full Disk Access |

## Development

```bash
npm install
npm run dev      # watch build → main.js
npm run build    # production build
```

### Release checklist (maintainers)

1. Bump `version` in `manifest.json` and `package.json` (same value, no `v` prefix).
2. Add `"<version>": "<minAppVersion>"` to `versions.json`.
3. Commit and push to `main`.
4. Tag and push the version (triggers [`.github/workflows/release.yml`](.github/workflows/release.yml)):

   ```powershell
   git tag 1.0.0
   git push origin 1.0.0
   ```

5. Confirm the GitHub Release attaches `main.js`, `manifest.json`, and `styles.css`.
6. Add the release notes to [CHANGELOG.md](CHANGELOG.md).

Obsidian loads community installs **from GitHub release assets**, not from the git tree alone. The `manifest.json` at the repo root must match the latest release tag.

## Community plugin directory

To list this plugin in Obsidian’s **Community plugins** browser, a pull request is opened against [obsidianmd/obsidian-releases](https://github.com/obsidianmd/obsidian-releases) adding an entry to `community-plugins.json`:

```json
{
  "id": "zoom-mynotes-sync",
  "name": "Zoom MyNotes Sync",
  "author": "DaemonBehr",
  "description": "Deploy and run Zoom Notes transcript sync into this vault (Python + Playwright backend).",
  "repo": "script-repo/Zoom-MyNotes-Obsidian-plugin"
}
```

Requirements before/during review:

- Public GitHub repo with a clear README
- At least one [GitHub Release](https://github.com/script-repo/Zoom-MyNotes-Obsidian-plugin/releases) whose tag equals `manifest.json` → `version`, with `main.js`, `manifest.json`, and `styles.css` attached
- `id` never changes after publish (`zoom-mynotes-sync`)
- Desktop-only and process-spawning plugins receive stricter review

Until the PR is merged, use **BRAT** or **manual install** above.

## License

MIT — see [LICENSE](LICENSE).
