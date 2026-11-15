"""Ghi lai mot commit cho san commit message moi (bo trailer, doi noi dung).

Dung khi tao commit bang `git commit` ma IDE tu chen trailer
`Co-authored-by: Cursor <cursoragent@cursor.com>` vao message.

Khong dung `git commit` de tranh bi IDE khai them trailer. Script tao commit moi
bang `git commit-tree`, giu nguyen author/email/ngay va cay nội dung cua commit
goc, roi gan ref bang `git update-ref`.

Cach dung:
    python qa/rewrite-commit-message.py --branch develop --commit <sha> -F <file>
    python qa/rewrite-commit-message.py --branch develop --commit <sha> -m "subject"

Luu y: doi SHA cua commit, nen commit con lai (merge, cherry-pick) phai duoc
viet lai theo. Script in ra danh sach cac commit con can xu ly.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_NAME = "0xTriSec"
DEFAULT_EMAIL = "ntri91726@gmail.com"

TRAILER_PATTERN = "co-authored-by:"
CURSOR_MARKER = "cursor"


def git(*args: str, stdin: str | None = None) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=REPO_ROOT,
        input=stdin,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {proc.stderr.strip()}")
    return proc.stdout


def strip_cursor_trailers(message: str) -> tuple[str, list[str]]:
    """Bo dong trailer Cursor, giu nguyen moi trailer khac."""
    lines = message.split("\n")
    removed: list[str] = []
    kept: list[str] = []
    for line in lines:
        lowered = line.strip().lower()
        if TRAILER_PATTERN in lowered and CURSOR_MARKER in lowered:
            removed.append(line)
            continue
        kept.append(line)
    while kept and kept[-1].strip() == "":
        kept.pop()
    return "\n".join(kept) + "\n", removed


def commit_metadata(commit: str) -> dict[str, str]:
    raw = git("log", "-1", "--format=%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI", commit)
    parts = raw.split("\0")
    return {
        "GIT_AUTHOR_NAME": parts[0],
        "GIT_AUTHOR_EMAIL": parts[1],
        "GIT_AUTHOR_DATE": parts[2],
        "GIT_COMMITTER_NAME": parts[3],
        "GIT_COMMITTER_EMAIL": parts[4],
        "GIT_COMMITTER_DATE": parts[5],
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--branch", default="develop", help="Ref se duoc gan lai")
    ap.add_argument("--commit", required=True, help="Commit can ghi lai")
    ap.add_argument("-m", "--message", action="append", default=[])
    ap.add_argument("-F", "--message-file")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    target = git("rev-parse", args.commit).strip()
    branch_head = git("rev-parse", args.branch).strip()

    if not args.message and not args.message_file:
        ap.error("Can -m hoac -F.")
        return 2

    if args.message_file:
        message = Path(args.message_file).read_text(encoding="utf-8").strip()
    else:
        message = "\n\n".join(args.message)
    message, removed = strip_cursor_trailers(message + "\n")

    parents = git("rev-list", "--parents", "-n", "1", target).split()[1:]
    tree = git("rev-parse", f"{target}^{{tree}}").strip()

    parent_args: list[str] = []
    for parent in parents:
        parent_args += ["-p", parent]

    env = {
        **os.environ,
        **commit_metadata(target),
        "GIT_COMMITTER_NAME": os.environ.get("GIT_COMMITTER_NAME", DEFAULT_NAME),
        "GIT_COMMITTER_EMAIL": os.environ.get("GIT_COMMITTER_EMAIL", DEFAULT_EMAIL),
    }

    new_commit = subprocess.run(
        ["git", "commit-tree", tree, *parent_args, "-F", "-"],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        input=message,
        env=env,
    ).stdout.strip()

    print(f"Commit cu : {target}")
    print(f"Commit moi: {new_commit}")
    if removed:
        for trailer in removed:
            print(f"  go trailer: {trailer.strip()}")
    else:
        print("  (khong co trailer Cursor trong commit goc)")

    if args.dry_run:
        print("[dry-run] Khong ghi lai.")
        return 0

    # Gan commit moi vao nhanh, dong thoi tro parent cho cac commit con.
    git("update-ref", f"refs/heads/{args.branch}", new_commit, branch_head)

    # Cac commit con tro toi commit cu -> can tro lai.
    children = git("rev-list", "--all", "--children").splitlines()
    affected: list[tuple[str, str]] = []
    for line in children:
        parts = line.split()
        if len(parts) < 2:
            continue
        child, *parents_of_child = parts
        if target in parents_of_child:
            affected.append((child, new_commit))

    print(f"\nDa gan refs/heads/{args.branch} -> {new_commit[:7]}")
    if affected:
        print(f"\n{len(affected)} commit con dang tro toi commit cu, can viet lai:")
        for child, new_parent in affected:
            subject = git("log", "-1", "--format=%s", child).strip()
            print(f"  {child[:7]} | parent {target[:7]} -> {new_parent[:7]} | {subject}")
    else:
        print("\nKhong co commit con nao can viet lai.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
