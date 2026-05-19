#!/usr/bin/env python3
"""
phone_pc_dedupe.py
==================

Find phone files (over FTP) that are already on your PC, so you can safely
delete them from the phone.

How it works:
  1. Indexes your PC photo/video folders. For every file it stores
     (path, size, mtime, sha1) in a local SQLite database. On re-runs only
     files whose size or mtime changed are re-hashed.
  2. Walks your phone over FTP and lists every file.
  3. For each phone file whose size matches at least one PC file, downloads
     it once over FTP, computes SHA1, and compares against the PC index.
     Phone files whose size matches nothing on the PC are not downloaded.
  4. Writes a CSV report of confirmed duplicates. Nothing on the phone or
     PC is deleted; this script is read-only on both sides.

Usage:
  python phone_pc_dedupe.py            # full run
  python phone_pc_dedupe.py --dry-run  # walk phone, print size-collisions, no downloads
  python phone_pc_dedupe.py --skip-pc-index  # skip PC re-scan (use cached DB)
  python phone_pc_dedupe.py --max-file-mb 500  # don't download phone files larger than 500 MB

Requires: Python 3.9+. Uses only the standard library.
"""

# ============================================================
# CONFIG  --  edit these values for your setup
# ============================================================

# Your phone's FTP server. Most Android FTP-server apps show the host:port
# and credentials on their main screen when the server is running.
FTP_HOST = "192.168.1.123"      # phone's LAN IP, e.g. 192.168.1.x
FTP_PORT = 2121                 # 2121 is common for Android FTP apps; 21 is the FTP default
FTP_USER = "anonymous"          # set to whatever the phone app shows
FTP_PASS = ""                   # leave empty for anonymous

# Where on the phone to scan. Common Android paths:
#   /storage/emulated/0/DCIM/Camera        camera roll
#   /storage/emulated/0/DCIM               all DCIM (Camera + others)
#   /storage/emulated/0/Pictures           screenshots, app-saved images
#   /                                      everything (slow; only if you know what you want)
# Some FTP apps already chroot to /storage/emulated/0, in which case use
# "/DCIM/Camera" etc. Try the path in an FTP client first if unsure.
FTP_ROOTS = [
    "/storage/emulated/0/DCIM/Camera",
    # "/storage/emulated/0/Pictures/Screenshots",
    # "/storage/emulated/0/Movies",
]

# Folders on your PC to consider as "I already have this file" sources.
# Add every folder where phone-originated media might live, including old
# backup folders. Indexing is recursive.
PC_SCAN_ROOTS = [
    r"D:\PhotoArchive",
    r"C:\Users\jtl3d\Pictures",
    # r"C:\Users\jtl3d\OneDrive\Pictures",
    # r"E:\OldPhoneBackup_2023",
]

# Where to store the SQLite cache and the CSV report.
DB_PATH     = r"C:\Users\jtl3d\phone_dedupe.sqlite"
REPORT_PATH = r"C:\Users\jtl3d\phone_dedupe_report.csv"

# File extensions to consider (lowercased, with the dot). Anything else is
# ignored on both the PC and the phone.
EXTS = {
    ".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp", ".gif", ".bmp",
    ".dng", ".raw", ".cr2", ".nef", ".arw",
    ".mp4", ".mov", ".3gp", ".mkv", ".avi", ".m4v",
}

# ============================================================
# End of config -- no need to edit below
# ============================================================

import argparse
import csv
import ftplib
import hashlib
import os
import re
import sqlite3
import sys
import time
from pathlib import Path

CHUNK = 1024 * 1024  # 1 MB

# ---------- PC indexing ----------

def sha1_of_local_file(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(CHUNK), b""):
            h.update(chunk)
    return h.hexdigest()


def init_db(db_path):
    con = sqlite3.connect(db_path)
    con.execute("""
        CREATE TABLE IF NOT EXISTS pc_files (
            path  TEXT PRIMARY KEY,
            size  INTEGER NOT NULL,
            mtime REAL    NOT NULL,
            sha1  TEXT    NOT NULL
        )
    """)
    con.execute("CREATE INDEX IF NOT EXISTS idx_pc_size ON pc_files(size)")
    con.execute("CREATE INDEX IF NOT EXISTS idx_pc_sha1 ON pc_files(sha1)")
    # Cache of phone files we've already hashed so we don't re-download
    # on repeat runs.
    con.execute("""
        CREATE TABLE IF NOT EXISTS phone_files (
            path TEXT PRIMARY KEY,
            size INTEGER NOT NULL,
            sha1 TEXT NOT NULL,
            seen_at REAL NOT NULL
        )
    """)
    con.commit()
    return con


def index_pc(con, roots):
    print(f"[PC] Indexing {len(roots)} root(s)...")
    existing = {row[0]: (row[1], row[2])
                for row in con.execute("SELECT path, size, mtime FROM pc_files")}
    seen = set()
    added = updated = unchanged = errors = 0
    started = time.time()

    for root in roots:
        root_path = Path(root)
        if not root_path.exists():
            print(f"[PC] WARNING: {root!r} does not exist, skipping")
            continue
        print(f"[PC]   scanning {root}")
        for p in root_path.rglob("*"):
            try:
                if not p.is_file():
                    continue
            except OSError:
                continue
            if p.suffix.lower() not in EXTS:
                continue
            full_path = str(p)
            seen.add(full_path)
            try:
                st = p.stat()
            except OSError as e:
                print(f"[PC]   stat error on {full_path}: {e}")
                errors += 1
                continue

            cached = existing.get(full_path)
            if cached is not None and cached[0] == st.st_size and abs(cached[1] - st.st_mtime) < 1:
                unchanged += 1
                continue

            try:
                h = sha1_of_local_file(p)
            except OSError as e:
                print(f"[PC]   read error on {full_path}: {e}")
                errors += 1
                continue

            con.execute(
                "INSERT OR REPLACE INTO pc_files (path, size, mtime, sha1) VALUES (?, ?, ?, ?)",
                (full_path, st.st_size, st.st_mtime, h),
            )
            if cached is None:
                added += 1
            else:
                updated += 1
            if (added + updated) % 200 == 0:
                con.commit()
                elapsed = time.time() - started
                print(f"[PC]   ...indexed {added+updated} new/changed so far "
                      f"({unchanged} unchanged) in {elapsed:.0f}s")

    # Drop entries for files that no longer exist
    stale = set(existing.keys()) - seen
    for s in stale:
        con.execute("DELETE FROM pc_files WHERE path = ?", (s,))

    con.commit()
    elapsed = time.time() - started
    print(f"[PC] Done in {elapsed:.0f}s. "
          f"added={added} updated={updated} unchanged={unchanged} "
          f"removed={len(stale)} errors={errors}")


# ---------- FTP walking ----------

def ftp_connect():
    print(f"[FTP] Connecting to {FTP_HOST}:{FTP_PORT} as {FTP_USER!r}")
    ftp = ftplib.FTP()
    ftp.connect(FTP_HOST, FTP_PORT, timeout=60)
    ftp.login(FTP_USER, FTP_PASS)
    # Best-effort UTF-8 for filenames with unicode
    try:
        ftp.sendcmd("OPTS UTF8 ON")
    except ftplib.error_perm:
        pass
    ftp.encoding = "utf-8"
    return ftp


def _parse_mlsd_line(line):
    """MLSD line: 'fact1=v1;fact2=v2;...; filename'."""
    if " " not in line:
        return None, None
    facts_str, name = line.split(" ", 1)
    facts = {}
    for f in facts_str.split(";"):
        if "=" in f:
            k, v = f.split("=", 1)
            facts[k.lower()] = v
    return facts, name


_LIST_RE = re.compile(
    r"^([-d])\S+\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+\s+(.+)$"
)


def _parse_list_line(line):
    """Unix-style 'ls -l' parser used as a fallback when MLSD is unavailable."""
    m = _LIST_RE.match(line)
    if not m:
        return None
    kind, size, name = m.groups()
    return {"type": "dir" if kind == "d" else "file", "size": size}, name


def ftp_walk(ftp, root):
    """Yield (path, size) for every regular file under `root`."""
    # Pick MLSD vs LIST once.
    use_mlsd = True
    try:
        ftp.cwd(root)
        probe = []
        ftp.retrlines("MLSD", probe.append)
    except ftplib.error_perm:
        use_mlsd = False
        print("[FTP] MLSD not supported, falling back to LIST")

    queue = [root]
    visited_dirs = 0
    yielded_files = 0
    while queue:
        dir_path = queue.pop()
        try:
            ftp.cwd(dir_path)
        except ftplib.error_perm as e:
            print(f"[FTP]   cannot enter {dir_path}: {e}")
            continue
        visited_dirs += 1

        entries = []
        try:
            if use_mlsd:
                ftp.retrlines("MLSD", entries.append)
            else:
                ftp.retrlines("LIST", entries.append)
        except ftplib.error_perm as e:
            print(f"[FTP]   listing failed in {dir_path}: {e}")
            continue

        for entry in entries:
            facts, name = (_parse_mlsd_line(entry) if use_mlsd
                           else _parse_list_line(entry))
            if facts is None or name in (None, ".", ".."):
                continue
            kind = facts.get("type", "")
            if kind not in ("dir", "file"):
                continue
            full_path = dir_path.rstrip("/") + "/" + name
            if kind == "dir":
                queue.append(full_path)
            else:
                try:
                    size = int(facts.get("size", "0") or "0")
                except ValueError:
                    size = 0
                yielded_files += 1
                yield full_path, size

        if visited_dirs % 20 == 0:
            print(f"[FTP]   ...{visited_dirs} dirs walked, {yielded_files} files seen")

    print(f"[FTP] Walk complete: {visited_dirs} dirs, {yielded_files} files")


# ---------- Phone file hashing ----------

def hash_phone_file(ftp, path):
    """Stream the file over FTP and return its SHA1 hex digest."""
    h = hashlib.sha1()
    ftp.voidcmd("TYPE I")
    with ftp.transfercmd(f"RETR {path}") as conn:
        while True:
            data = conn.recv(CHUNK)
            if not data:
                break
            h.update(data)
    ftp.voidresp()
    return h.hexdigest()


# ---------- Main ----------

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true",
                    help="Walk the phone and print size-collisions without downloading.")
    ap.add_argument("--skip-pc-index", action="store_true",
                    help="Skip PC re-scan and use the cached SQLite DB as-is.")
    ap.add_argument("--max-file-mb", type=int, default=0,
                    help="Skip phone files larger than this many MB (0 = no limit).")
    args = ap.parse_args()

    con = init_db(DB_PATH)
    if not args.skip_pc_index:
        index_pc(con, PC_SCAN_ROOTS)
    else:
        n = con.execute("SELECT COUNT(*) FROM pc_files").fetchone()[0]
        print(f"[PC] Using cached index with {n} files (--skip-pc-index)")

    # size -> list[(pc_path, sha1)]
    size_index = {}
    for path, size, sha1 in con.execute("SELECT path, size, sha1 FROM pc_files"):
        size_index.setdefault(size, []).append((path, sha1))

    # Already-hashed phone files (avoid re-downloading on repeat runs)
    phone_cache = {
        path: (size, sha1)
        for path, size, sha1 in con.execute("SELECT path, size, sha1 FROM phone_files")
    }

    ftp = ftp_connect()
    max_bytes = args.max_file_mb * 1024 * 1024 if args.max_file_mb else 0

    matches = []          # (phone_path, size, sha1, [pc_paths])
    size_collisions = 0   # phone files whose size matches >=1 PC file
    no_match = 0          # phone files with no size match (unique)
    skipped_ext = 0
    skipped_size = 0
    download_bytes = 0
    started = time.time()

    for root in FTP_ROOTS:
        print(f"\n[FTP] Walking {root}")
        for phone_path, phone_size in ftp_walk(ftp, root):
            ext = os.path.splitext(phone_path)[1].lower()
            if ext not in EXTS:
                skipped_ext += 1
                continue

            candidates = size_index.get(phone_size, [])
            if not candidates:
                no_match += 1
                continue

            size_collisions += 1
            if args.dry_run:
                print(f"[DRY]  size-collision: {phone_path} ({phone_size} bytes) "
                      f"vs {len(candidates)} PC file(s)")
                continue

            if max_bytes and phone_size > max_bytes:
                print(f"[SKIP] {phone_path} ({phone_size/1e6:.0f} MB) exceeds --max-file-mb")
                skipped_size += 1
                continue

            # Cache hit?
            cached = phone_cache.get(phone_path)
            if cached is not None and cached[0] == phone_size:
                phone_sha1 = cached[1]
            else:
                try:
                    phone_sha1 = hash_phone_file(ftp, phone_path)
                except (ftplib.all_errors, OSError) as e:
                    print(f"[FTP] ERROR downloading {phone_path}: {e}")
                    # Try to reconnect once
                    try:
                        ftp.close()
                    except Exception:
                        pass
                    time.sleep(2)
                    ftp = ftp_connect()
                    continue
                download_bytes += phone_size
                con.execute(
                    "INSERT OR REPLACE INTO phone_files (path, size, sha1, seen_at) VALUES (?, ?, ?, ?)",
                    (phone_path, phone_size, phone_sha1, time.time()),
                )
                con.commit()

            confirmed = [pc_path for pc_path, pc_sha1 in candidates if pc_sha1 == phone_sha1]
            if confirmed:
                arrow = confirmed[0]
                extra = f" (+{len(confirmed)-1} more)" if len(confirmed) > 1 else ""
                print(f"[DUP]  {phone_path}  ->  {arrow}{extra}")
                matches.append((phone_path, phone_size, phone_sha1, confirmed))
            else:
                # Same size, different content. Interesting but not a duplicate.
                print(f"[DIFF] {phone_path} matches a PC file by size only (different content)")

    try:
        ftp.quit()
    except Exception:
        pass

    elapsed = time.time() - started

    # Write report
    with open(REPORT_PATH, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["phone_path", "size_bytes", "sha1", "pc_match_count", "pc_paths"])
        for phone_path, size, sha1, pc_paths in matches:
            w.writerow([phone_path, size, sha1, len(pc_paths), " | ".join(pc_paths)])

    print("\n" + "=" * 60)
    print(f"Elapsed: {elapsed:.0f}s")
    print(f"Phone files with size-collision: {size_collisions}")
    if args.dry_run:
        print("(dry run: no downloads performed)")
    else:
        print(f"Confirmed duplicates: {len(matches)}")
        print(f"Downloaded for hashing: {download_bytes/1e9:.2f} GB")
        if skipped_size:
            print(f"Skipped (too large): {skipped_size}")
    print(f"Phone files unique to phone (no size match): {no_match}")
    print(f"Report: {REPORT_PATH}")
    print("=" * 60)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n[!] Interrupted. Progress is saved to the SQLite DB; re-run to resume.")
        sys.exit(130)
