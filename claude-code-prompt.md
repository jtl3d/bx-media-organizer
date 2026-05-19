# Claude Code prompt — Phone/PC Photo Dedupe Desktop App (BoxLang)

Copy everything below the `---` and paste it as your first message in Claude Code, from an empty project directory.

---

I want to build a desktop application that helps me deduplicate photos and videos between my Android phone and my Windows PC, and transfer phone media that isn't already on my PC. Build it as a BoxLang desktop app using the [boxlang-desktop template](https://github.com/coldbox-templates/boxlang-desktop) (ColdBox + BoxLang MiniServer + Electron + Alpine.js + Bootstrap). My phone exposes its filesystem via an FTP server app over LAN Wi-Fi.

## Reference material

In this directory (or wherever I put them — ask if you don't see them) are two files from a working Python prototype that already implements the dedupe algorithm:

- `phone_pc_dedupe.py` — the script. The algorithm to port is: SHA1-index the PC into SQLite (incremental via size+mtime), walk the phone over FTP, only hash phone files whose size collides with a PC file, cache phone hashes too. Read the docstring and the `index_pc`, `ftp_walk`, `hash_phone_file`, and `main` functions carefully. The CLI argument set (`--dry-run`, `--skip-pc-index`, `--max-file-mb`) maps to features the GUI should expose as toggles/inputs.
- `phone_pc_dedupe_README.md` — the user-facing docs. The Troubleshooting section is especially worth reading since those edge cases (MLSD vs LIST, chroot'd FTP roots, UTF-8 filenames, timeouts) need to be handled in the app too.

**Port the algorithm, don't shell out to Python.** The whole point of the BoxLang app is that it's self-contained. Use BoxLang's built-in FTP support (the `bx:ftp` tag or equivalent — research the current BoxLang docs for the exact syntax) and a Java SQLite driver via JDBC for the DB.

**Use a fresh SQLite database** — do not try to read the Python script's DB. The schema can be similar but is yours to design.

## Setup

1. Clone or scaffold from `https://github.com/coldbox-templates/boxlang-desktop`. Read its README and follow the setup steps (npm install, BoxLang MiniServer install, `npm run start` for dev). Get the empty template running and showing its default window on Windows before writing any of my features. This proves the toolchain works.
2. Once the template runs, plan the feature work and check in with me before building. I want to see a short proposed breakdown (2–6 phases) and confirm direction before you go heads-down.

## What the app must do

**Settings page** — persisted to a JSON config file in the app's user-data directory (Electron's `app.getPath('userData')`). Includes:
- FTP host, port, username, password, plus the list of root paths on the phone to scan (e.g. `/storage/emulated/0/DCIM/Camera`). Multiple roots, editable as a list.
- List of PC folders to scan (multiple, editable, with a folder-picker button).
- "Transfer destination" folder on the PC — where non-duplicate phone files get copied to.
- A max-file-size threshold (in MB) for skipping huge videos during phone hashing.
- The FTP password should be stored using Electron's `safeStorage` API (or equivalent OS-keychain wrapper), not plaintext in the JSON.

**Main dashboard** — shows current state at a glance: when PC was last scanned, how many files are indexed, when the phone was last walked, how many duplicates were found, how many phone files are pending transfer. Has the two big action buttons: **Rescan PC** and **Rescan Phone**.

**Rescan PC** — kicks off the SQLite-cached PC indexing in a background worker. The UI must stay responsive. Show a live progress indicator (files scanned / files hashed / time elapsed) and stream log lines. Cancellable.

**Rescan Phone** — kicks off the FTP walk + hash-on-size-collision routine in a background worker. Same live progress + cancellable. Must handle FTP disconnects gracefully (reconnect once, then surface the error).

**Duplicates view** — a table of all confirmed phone-vs-PC duplicates, sortable by size, date, folder, etc. Each row has a checkbox. The table also shows the matched PC path(s) — clickable to reveal in Explorer. A "select all in folder" affordance, plus filters (by folder, by size > N MB, etc.). At the top: bulk action buttons:
- **Delete selected from phone** — confirmation modal listing what's about to be deleted; on confirm, runs FTP DELE for each over a background worker with progress.
- **Mark selected as 'keep on phone'** — adds them to a per-file ignore list so they don't show up in the duplicates view next run, even if still technically duplicates.

**Transfer view** — a table of all phone files that have **no** matching PC file (the "unique to phone" set). Same UX as Duplicates view — checkboxes, filters, bulk select. Bulk action:
- **Transfer selected to PC** — downloads each from FTP to the configured transfer destination, organized into `YYYY/MM/` subfolders based on the file's EXIF date (or FTP modified time if no EXIF). After successful transfer, the file is re-hashed against the PC index, and if it now appears in the PC index it's moved from the Transfer view to the Duplicates view automatically. **Important:** transfer never deletes from the phone — deletion is always a separate, explicit action by me on the Duplicates view.

**Activity log** — a scrollable panel showing the last N operations (scans, deletes, transfers) with timestamps and outcomes. Persisted to disk in a rolling log file.

## Architectural requirements

The Electron main process owns the BoxLang MiniServer lifecycle (start on launch, stop on quit) as the template already does. Don't change that.

Long-running operations (PC scan, phone walk, batch delete, batch transfer) **must not block the BoxLang request thread**. Use BoxLang's `thread` construct (or Java executors via interop) to background them, and expose a polling endpoint or Server-Sent Events the Alpine.js frontend can subscribe to for live progress. Pick one transport mechanism and use it consistently.

SQLite via JDBC. Indexes on `(size)` and `(sha1)` for the PC files table. Separate table for phone-file hash cache. Separate table for the "keep on phone" ignore list. Separate table for transfer history.

The FTP code path needs to handle: MLSD with LIST fallback (the Python script has both — port the logic), UTF-8 filename negotiation, binary transfer mode, timeouts with one auto-reconnect, and clean connection teardown.

## UX and safety

Destructive actions (phone deletes) always require a confirmation modal that shows count and total size of what's being deleted.

Long operations always show progress and are always cancellable. Cancellation should leave the DB in a consistent state — a partial scan should mark indexed files as indexed, not roll back.

Errors during batch operations don't abort the whole batch. Per-file failures are logged and shown at the end as a summary; successful ones still complete.

After any background operation completes, the affected view auto-refreshes (e.g., after a Rescan Phone, the Duplicates and Transfer views repopulate).

## Quality bar

The BoxLang services (PC indexer, FTP client, dedupe matcher) should be unit-testable. Use whatever the template's test convention is (likely TestBox). At least cover: SQLite cache hit/miss logic, MLSD parser, LIST parser, size-collision matching, and the transfer destination path resolver (EXIF-date-based).

No secrets in the repo. The FTP password lives in OS keychain via Electron `safeStorage`. Config defaults shipped in the repo should use placeholders.

The README should explain: prerequisites, how to run in dev, how to package a Windows installer with Electron Forge (the template supports this — use it), and a short user guide mirroring the Python README's structure.

## How to work with me

1. After getting the template running, propose a 2–6 phase breakdown and pause for my OK.
2. Within each phase, work end-to-end on one feature at a time (e.g. "Rescan PC fully working with progress and persistence") before moving on. Don't build all the scaffolding for every feature first.
3. Ask before adding any heavy dependency I haven't mentioned.
4. When you hit something where the BoxLang docs are thin (likely for things like JDBC integration or threading patterns), tell me what you're trying to do and ask whether to push through with experimentation or pivot.
5. At the end of each phase, summarize what works, what doesn't, and what's next.

Start by confirming you can read the two reference files from the Python prototype, then scaffold from the template and report back.
