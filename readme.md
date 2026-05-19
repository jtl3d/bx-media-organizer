# BX Media Organizer

A Windows desktop app that finds the photos and videos on your Android phone
that you **already have on your PC**, so you can safely delete them from the
phone — and copies the ones you *don't* have across.

It talks to the phone over an FTP server app on the same Wi-Fi network, hashes
files with SHA-1 to confirm true duplicates (never just by name or size), and
keeps a local SQLite index so re-runs are fast.

Built with **BoxLang + ColdBox** (the application server), **Electron** (the
desktop shell), and **Alpine.js + Bootstrap** (the UI). It is a self-contained
port of the `phone_pc_dedupe.py` prototype — no Python required.

---

## How it works

1. **Rescan PC** — walks your configured PC folders, computes a SHA-1 for every
   photo/video, and stores `(path, size, mtime, sha1)` in a local SQLite
   database. Re-runs only re-hash files whose size or mtime changed.
2. **Rescan Phone** — walks the phone over FTP. For every phone file whose size
   matches at least one PC file, it streams the file down once, computes its
   SHA-1, and compares. Phone files whose size matches nothing are never
   downloaded. Phone hashes are cached too.
3. **Duplicates** — phone files confirmed (by hash) to already be on the PC.
   Delete them from the phone, or mark them "keep on phone".
4. **Transfer** — phone files unique to the phone. Copy them to the PC, filed
   into `YYYY/MM` folders by capture date. Transferring never deletes anything
   from the phone.

---

## Prerequisites

| Requirement | Notes |
|---|---|
| **Windows 10/11** | The app targets Windows. |
| **Node.js 20 LTS** | For the Electron toolchain. *Packaging the Windows installer requires Node 20* — a `cross-zip` dependency breaks on Node 22+. |
| **Java 21+** | The BoxLang MiniServer needs it. This project uses a **project-local JDK** at `./.jdk21` (see Setup) so nothing is installed system-wide. |
| **CommandBox** | Installs the BoxLang/ColdBox dependencies. |
| An **FTP server app on the phone** | e.g. *Primitive FTPd* or *WiFi FTP Server* (Play Store / F-Droid). |

## Setup

```bash
# 1. Install ColdBox / TestBox / the bx-sqlite & bx-image modules
box install

# 2. Install the Electron toolchain
npm install

# 3. Provide a project-local JDK 21 (not committed — see .gitignore)
#    Download the Temurin JDK 21 .zip for Windows x64 and extract it so that
#    java.exe lives at ./.jdk21/bin/java.exe
#    https://adoptium.net/temurin/releases/?version=21

# 4. Provide the BoxLang MiniServer runtime under ./runtime
#    (downloads the version pinned in .bvmrc into runtime/bin + runtime/lib)
npm run package:miniserver
```

`.jdk21/`, `runtime/bin`, `runtime/lib` and `node_modules/` are intentionally
**not** committed; the steps above recreate them.

## Run in development

```bash
npm run dev
```

This starts Vite, the BoxLang MiniServer, and the Electron window. Edit
`.bx`/`.bxm` files for an immediate reload; edit `resources/assets/**` for hot
module replacement.

## Package a Windows installer

The app is packaged with **Electron Forge**.

```bash
npm run package:win
```

This builds the Vite assets and produces, under `dist/electron/`:

- a **Squirrel `.exe`** installer (`BX Media Organizer Setup.exe`)
- a `.zip` archive

The packaged app bundles the BoxLang MiniServer runtime *and* the project-local
JDK (`./.jdk21`), so the installed app is self-contained and needs nothing
pre-installed on the target machine.

> **Use Node 20 LTS to package.** Electron Forge's `cross-zip` dependency fails
> on Node 22+. `nvm use 20` before `npm run package:win`.

## Running the tests

The BoxLang services have TestBox unit specs (MLSD/LIST parsers, the
size-collision matcher, the SQLite cache hit/miss logic, and the EXIF transfer
path resolver). With the dev server running:

```
http://127.0.0.1:59700/tests/runner.bxm
```

---

# User guide

### What you need

- Your PC and phone on the **same Wi-Fi network** (not guest Wi-Fi). It will
  not work over cellular.
- An **FTP server app running on the phone**. Open it and start the server — it
  shows a host/IP, port, and username/password. Leave it running.

### 1. Settings

Open the **Settings** page and fill in:

- **Phone FTP server** — host/IP, port, username, password, exactly as the
  phone's FTP app displays them. The password is stored in the Windows
  credential store (via Electron `safeStorage`) — never in plain text.
- **Phone folders to scan** — e.g. `/storage/emulated/0/DCIM/Camera`. Add more
  for Screenshots, WhatsApp, Movies, etc. If a path is rejected, some FTP apps
  chroot to `/storage/emulated/0` — try `/DCIM/Camera` instead.
- **PC folders to scan** — every folder where phone media might already live:
  your Pictures folder, OneDrive, old backup folders. Use the folder picker.
- **Transfer destination** — where unique phone files get copied.
- **Max file size to hash** — optionally skip huge videos during phone hashing.

### 2. Rescan PC

On the **Dashboard**, click **Rescan PC**. The first run hashes every
photo/video (roughly ~10 minutes per 100 GB); later runs are much faster
because unchanged files are skipped. Progress streams live and the scan is
cancellable — cancelling leaves the index consistent.

### 3. Rescan Phone

Click **Rescan Phone**. It walks the phone over FTP and, for each file whose
size matches something on the PC, downloads it once to verify by hash. Files
with no size match are never downloaded. A dropped connection is retried once.

### 4. Duplicates

The **Duplicates** view lists phone files confirmed to be on your PC. Sort and
filter, tick the ones you want, then:

- **Delete from phone** — shows a confirmation with the count and total size,
  then deletes each over FTP.
- **Keep on phone** — adds them to an ignore list so they stop showing here.

Matched PC paths are clickable to reveal the file in Explorer.

### 5. Transfer

The **Transfer** view lists phone files with no PC match. Select and
**Transfer to PC** — each is downloaded into `<destination>/YYYY/MM/` by EXIF
capture date (or the file's modified time if there is no EXIF). After a
successful transfer the file is added to the PC index and moves to the
Duplicates view. **Transferring never deletes from the phone** — deletion is
always a separate, explicit action.

### 6. Activity Log

The **Activity Log** shows recent scans, deletes, and transfers, and is
persisted to a rolling log file in the app's user-data directory.

## Troubleshooting

**"Cannot reach FTP server" / timeouts** — the phone's FTP server isn't
running, the IP/port is wrong, or the PC and phone are on different networks.
Confirm the URL the phone app shows; try connecting with a regular FTP client
(FileZilla, WinSCP) first.

**FTP error 550 (permission denied)** — some FTP apps chroot to
`/storage/emulated/0`. Use phone roots like `/DCIM/Camera` instead of
`/storage/emulated/0/DCIM/Camera`.

**MLSD vs LIST** — harmless. The app detects MLSD support and falls back to
parsing `LIST` output, which works on virtually all servers.

**Filenames with unusual characters** — the app negotiates UTF-8; some servers
ignore it. Hash comparison is path-independent, so duplicate detection still
works correctly.

**Re-runs are as slow as the first** — the SQLite cache makes re-runs fast;
make sure the app's user-data directory is writable.

## What this does NOT do

- It does not find *near*-duplicates (resized/recompressed copies) — only exact,
  hash-identical files.
- It does not upload anything to the cloud.

---

## Project layout

```
app/
  config/        ColdBox configuration & routes
  electron/      Electron main process, preload bridge, MiniServer lifecycle
  handlers/      ColdBox handlers (Api = JSON endpoints; page handlers)
  models/        BoxLang services (Database, scanners, FTP client, jobs, …)
  views/         .bxm view templates
lib/java/        Apache Commons Net (FTP) — committed
runtime/         BoxLang MiniServer runtime (downloaded)
resources/assets Vite-built front end (Alpine components, SCSS)
tests/specs/     TestBox specs
```

Long operations run on background threads via a `JobManager`; the front end
polls `/api/jobStatus` for live progress.
