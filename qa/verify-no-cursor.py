"""Kiem tra trailer `Co-authored-by: Cursor` tren cac nhanh da ghi lai lich su."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

REPO_ROOT = Path(__file__).resolve().parent.parent


def git(*args: str) -> str:
    return subprocess.run(
        ["git", *args],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    ).stdout


BRANCHES = [
    ("develop", "backup/pre-cursor-strip-20261115"),
    ("feature/data-import", "backup/pre-cursor-strip-data-import"),
    ("feature/data-import-phase2", "backup/pre-cursor-strip-phase2"),
]

all_clean = True
for branch, backup in BRANCHES:
    commits = [c for c in git("rev-list", branch).split() if c]
    cursor_hits = []
    human_trailers = []
    for c in commits:
        msg = git("log", "-1", "--format=%B", c)
        for line in msg.splitlines():
            low = line.strip().lower()
            if low.startswith("co-authored-by:"):
                if "cursor" in low:
                    cursor_hits.append((c, line.strip()))
                else:
                    human_trailers.append((c, line.strip()))

    diff = git("diff", backup, branch)
    status = "OK" if not cursor_hits and not diff else "FAIL"
    if status == "FAIL":
        all_clean = False

    print(f"[{status}] {branch}")
    print(f"    so commit       : {len(commits)}")
    print(f"    trailer Cursor  : {len(cursor_hits)}")
    print(f"    trailer nguoi that: {len(human_trailers)}")
    print(f"    noi dung file   : {'IDENTICAL' if not diff else 'DA THAY DOI'}")
    if cursor_hits:
        for c, line in cursor_hits:
            print(f"      ! {c[:7]} | {line}")
    print()

print("KET QUA:", "TAT CA SAN" if all_clean else "CO VAN DE")
