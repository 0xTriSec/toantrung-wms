#!/usr/bin/env python3
"""Gỡ bỏ trailer `Co-authored-by: Cursor` khỏi lịch sử git.

Yêu cầu của chủ repo: commit chỉ có một người đóng góp, không ghi kèm Cursor.
Trailer của đồng nghiệp thật (VD `Nguyen Thi Thuy Van`) được GIỮ NGUYÊN.

Cách dùng:
    python qa/strip-cursor-coauthor.py --ref develop
    python qa/strip-cursor-coauthor.py --ref develop --dry-run

Ghi lại lịch sử luôn đổi SHA các commit, nên script:
- chỉ xóa đúng dòng chứa `co-authored-by:` và `cursor` (không đụng trailer khác),
- giữ nguyên author, email, ngày và cây nội dung,
- in ra danh sách commit đã thay đổi để đối chiếu.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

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


def is_cursor_trailer(line: str) -> bool:
    lowered = line.strip().lower()
    return TRAILER_PATTERN in lowered and CURSOR_MARKER in lowered


def strip_message(message: str) -> tuple[str, list[str]]:
    """Bỏ dòng trailer Cursor, giữ nguyên mọi trailer khác."""
    lines = message.split("\n")
    removed = [line for line in lines if is_cursor_trailer(line)]
    kept = [line for line in lines if not is_cursor_trailer(line)]
    # Bỏ dòng trống dư ở cuối do trailer bị xóa.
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


def rewrite(ref: str) -> tuple[list[tuple[str, str, str]], str]:
    """Viết lại lịch sử của `ref`, trả về (danh sách thay đổi, SHA mới)."""
    head = git("rev-parse", ref).strip()
    commits = [c for c in git("rev-list", "--topo-order", "--reverse", ref).split() if c]
    changes: list[tuple[str, str, str]] = []
    # SHA moi -> SHA cu: dung de noi parent cua cac commit phia tren.
    remap: dict[str, str] = {}

    for commit in commits:
        message = git("log", "-1", "--format=%B", commit)
        cleaned, removed = strip_message(message)
        parents = git("rev-list", "--parents", "-n", "1", commit).split()[1:]
        # Parent da bi doi SHA (vi commit cha da duoc ghi lai) -> commit nay
        # cung phai duoc tao lai de noi dung chuoi moi.
        parents_changed = any(remap.get(p, p) != p for p in parents)
        if not removed and not parents_changed:
            remap[commit] = commit
            continue

        tree = git("rev-parse", f"{commit}^{{tree}}").strip()
        parent_args: list[str] = []
        for parent in parents:
            parent_args += ["-p", remap.get(parent, parent)]

        env = {**os.environ, **commit_metadata(commit)}
        new_commit = subprocess.run(
            ["git", "commit-tree", tree, *parent_args, "-F", "-"],
            cwd=REPO_ROOT,
            check=True,
            capture_output=True,
            text=True,
            encoding="utf-8",
            input=cleaned,
            env=env,
        ).stdout.strip()

        remap[commit] = new_commit
        if removed:
            changes.append((commit, new_commit, removed[0].strip()))

    new_head = remap.get(head, head)
    return changes, new_head


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", required=True, help="Ref cần viết lại (VD: develop)")
    ap.add_argument("--dry-run", action="store_true", help="Chỉ báo cáo, không ghi lại")
    args = ap.parse_args()

    original = git("rev-parse", args.ref).strip()
    print(f"Ref: {args.ref}")
    print(f"SHA goc: {original}")
    print()

    changes, new_head = rewrite(args.ref)
    if not changes:
        print("Khong co trailer Cursor nao trong lich su nay.")
        return 0

    print(f"Se ghi lai {len(changes)} commit:")
    for old, new, trailer in changes:
        subject = git("log", "-1", "--format=%s", old).strip()
        print(f"  {old[:7]} -> {new[:7]} | {subject}")
        print(f"      go: {trailer}")
    print()

    if args.dry_run:
        print("[dry-run] Khong ghi lai.")
        return 0

    # Di chuyển ref. Dung `git update-ref` de giu nguyen reflog.
    subprocess.run(
        ["git", "update-ref", f"refs/heads/{args.ref}", new_head, original],
        cwd=REPO_ROOT,
        check=True,
    )
    print(f"Da ghi lai {args.ref}: {original[:7]} -> {new_head[:7]}")
    print(f"Khoi phuc: git reset --hard {original}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
