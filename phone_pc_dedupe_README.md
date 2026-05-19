# phone_pc_dedupe — README

Find files on your phone (via FTP) that you already have on your PC, so you can confidently delete them from the phone.

The script never deletes anything. It produces a CSV report.

## What you need

Python 3.9 or newer on your PC. Check with `python --version` in PowerShell or Command Prompt. If you don't have it, install from [python.org](https://www.python.org/downloads/) — accept the default options and check "Add python.exe to PATH" during install.

An FTP server app running on your Android phone. Common choices: **Primitive FTPd** (open source, on F-Droid and Play Store) or **WiFi FTP Server**. Open the app and start the server. It will display a URL like `ftp://192.168.1.42:2121` and a username/password. Leave the app running.

Your PC and phone on the same Wi-Fi network. The script will not work over cellular.

## One-time setup

Open `phone_pc_dedupe.py` in a text editor (Notepad is fine). Find the `CONFIG` block near the top — it's clearly marked. Fill in:

`FTP_HOST`, `FTP_PORT`, `FTP_USER`, `FTP_PASS` — straight from what your phone's FTP app shows.

`FTP_ROOTS` — the folder(s) on your phone to scan. Default is `/storage/emulated/0/DCIM/Camera`, which covers the standard camera roll on most Android devices. Add more entries (Screenshots, WhatsApp, Movies, etc.) if you want.

`PC_SCAN_ROOTS` — every folder on your PC where phone-originated photos might already live. Include old transfer folders, your `Pictures` folder, OneDrive folders, anywhere you might have already copied phone media. The script needs to know about them or it'll think the phone files are unique.

`DB_PATH` and `REPORT_PATH` — fine as defaults, change if you want them somewhere else.

Save the file.

## Recommended first run: dry run

Open PowerShell or Command Prompt, navigate to the folder with the script, and run:

```
python phone_pc_dedupe.py --dry-run
```

This will: index your PC (slow the first time — it computes SHA1 of every photo/video, so figure ~10 minutes per 100 GB), then walk the phone over FTP and tell you, for each phone file, whether its size matches anything on the PC. **No phone files are downloaded** in dry-run mode.

The summary at the end will tell you something like:

```
Phone files with size-collision: 1247
Phone files unique to phone (no size match): 83
```

The "size-collision" number is roughly how many phone files the full run will download to SHA1-verify. Multiply that by the average file size to estimate how much data the full run will pull over Wi-Fi. (Phone files with no size match are skipped — no download.)

## Full run

```
python phone_pc_dedupe.py
```

This does everything the dry run does, plus: for each phone file with a size collision, it downloads the file once over FTP, computes its SHA1, and compares against the PC index. Confirmed duplicates are written to the CSV.

Re-runs are much faster because:
- PC files whose size and mtime haven't changed are not re-hashed (cached in SQLite).
- Phone files already hashed in a previous run are not re-downloaded (cached in SQLite).

If your phone library is big and you want to limit bandwidth, skip large videos with:

```
python phone_pc_dedupe.py --max-file-mb 500
```

If you've already indexed the PC and just want to redo the phone walk:

```
python phone_pc_dedupe.py --skip-pc-index
```

You can press Ctrl+C at any time — progress is saved to the SQLite DB, and the next run picks up where you left off.

## Reading the report

The CSV has one row per confirmed duplicate:

| Column | Meaning |
|---|---|
| `phone_path` | Where the file is on the phone (FTP path). |
| `size_bytes` | File size. |
| `sha1` | The verified SHA1 hash — same on phone and PC. |
| `pc_match_count` | How many PC files match (usually 1, but you may have duplicates within the PC archive too). |
| `pc_paths` | The PC file path(s), pipe-separated if multiple. |

Open the CSV in Excel. Sort by size to delete the biggest space-wasters first, or by `phone_path` to delete a whole folder at a time. Use your phone's file manager (or the FTP app, or `adb`) to do the actual deletion from the phone — the script does not touch the phone.

## Output lines while running

You'll see one of these per phone file:

- `[DUP]  /phone/path  ->  D:\PC\path` — confirmed duplicate, written to report.
- `[DIFF] /phone/path matches a PC file by size only (different content)` — same size, different hash. Interesting (could be a near-duplicate or coincidence), but **not** a duplicate.
- *(silent)* — no size match, skipped without downloading.

Plus periodic progress lines from the PC indexer and FTP walker.

## Troubleshooting

**`socket.timeout` or "connection refused"** — Phone's FTP server isn't running, or the IP/port is wrong, or your PC is on a different network (e.g., guest Wi-Fi). Open the FTP app on the phone and confirm the URL it displays. Try connecting from a regular FTP client (FileZilla, WinSCP) first to confirm credentials work.

**`error_perm: 550`** — Permission denied for a path. Some Android FTP apps don't expose `/storage/emulated/0` directly; they chroot to it. Try `FTP_ROOTS = ["/DCIM/Camera"]` instead.

**MLSD warning** — Harmless. The script automatically falls back to parsing `LIST` output, which works on virtually all FTP servers.

**Filenames with unusual characters show as `?`** — Your FTP server isn't sending UTF-8. The script tries to negotiate this but some servers ignore it. The hash comparison still works correctly because it's path-independent.

**Re-running takes as long as the first run** — Check that `DB_PATH` is writable and pointing to a real location. The SQLite cache is what makes re-runs fast.

## What this does NOT do

- It does not delete anything. You delete manually from the phone after reviewing the CSV.
- It does not find near-duplicates (resized copies, recompressed versions). Those need a perceptual-hash tool like Czkawka's "Similar Images" mode running on the PC after you've pulled everything over.
- It does not upload anything to the cloud. That's the job of Google Photos and Google Drive for Desktop from the main backup plan.
