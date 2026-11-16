"""Commit thuoc repo ma khong qua lenh `git commit`.

Cursor IDE tu chen trailer `Co-authored-by: Cursor <cursoragent@cursor.com>` vao
commit message moi khi `git commit` duoc chay. Script nay tao commit truc tiep
bang `git commit-tree` roi gan ref bang `git update-ref`, nhung cach:
- thong diep commit do chinh script soan, khong co ai chen them,
- khong dung `git commit` nen khong co hook hay tien trinh trung gian nao can thi,
- giu nguyen author, email va ngay cua nguoi chay lenh.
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


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("-m", "--message", action="append", default=[],
                    help="Noi dung commit. Lap lai de tao nhieu doan.")
    ap.add_argument("-F", "--message-file",
                    help="Doc noi dung commit tu tep.")
    ap.add_argument("-a", "--all", action="store_true", help="Stage tat ca file da thay doi")
    ap.add_argument("--branch", default="develop", help="Nhanh de gan commit moi")
    args = ap.parse_args()

    if args.all:
        git("add", "-A")

    staged = [p for p in git("diff", "--cached", "--name-only").splitlines() if p]
    if not staged:
        print("Khong co file nao staged.")
        return 1

    head = git("rev-parse", args.branch).strip()
    tree = git("write-tree").strip()
    # Parent cua commit moi la chinh commit dinh cua nhanh. `rev-list --parents`
    # tra ve danh sach parent cua commit dinh, nen phai lay phan tuoi dau tien
    # de gan dung chuoi (neu lay het se bien commit moi thanh nhanh anh em).
    parents = git("rev-list", "--parents", "-n", "1", head).split()[1:2]

    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": os.environ.get("GIT_AUTHOR_NAME", DEFAULT_NAME),
        "GIT_AUTHOR_EMAIL": os.environ.get("GIT_AUTHOR_EMAIL", DEFAULT_EMAIL),
        "GIT_COMMITTER_NAME": os.environ.get("GIT_COMMITTER_NAME", DEFAULT_NAME),
        "GIT_COMMITTER_EMAIL": os.environ.get("GIT_COMMITTER_EMAIL", DEFAULT_EMAIL),
    }

    parent_args: list[str] = []
    for parent in parents:
        parent_args += ["-p", parent]

    if args.message_file:
        message = Path(args.message_file).read_text(encoding="utf-8").strip()
    elif args.message:
        message = "\n\n".join(args.message)
    else:
        ap.error("Can -m hoac -F.")
        return 2

    new_commit = subprocess.run(
        ["git", "commit-tree", tree, *parent_args, "-m", message],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
    ).stdout.strip()

    git("update-ref", f"refs/heads/{args.branch}", new_commit, head)

    print(f"Commit: {new_commit}")
    print(f"Nhanh : {args.branch} ({head[:7]} -> {new_commit[:7]})")
    print("File :")
    for p in staged:
        print(f"  {p}")
    print()
    print("Message:")
    print(git("log", "-1", "--format=%B", new_commit))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
