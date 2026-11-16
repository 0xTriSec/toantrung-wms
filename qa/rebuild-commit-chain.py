"""Dung lai chuoi commit tu cac commit anh em cung parent.

Helper `commit-safe.py` ga parent sai (lay parent cua commit dinh thay vi
chinh commit dinh), nen cac commit duoc tao thanh nhanh anh em. Script nay
dung lai chuoi dung: moi commit giu nguyen tree, message, author va ngay,
chi sua parent thanh commit truoc do.

Cach dung:
    python qa/rebuild-commit-chain.py --base <sha> <commit> [<commit> ...]
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def git(*args: str) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=REPO_ROOT,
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
    ap.add_argument("--base", required=True, help="Commit dau tien trong chuoi moi")
    ap.add_argument("--branch", default=None, help="Ref de gan chuoi moi")
    ap.add_argument("commits", nargs="+", help="Cac commit can noi lai, theo thu tu")
    args = ap.parse_args()

    parent = args.base
    rebuilt: list[str] = []

    for old in args.commits:
        tree = git("rev-parse", f"{old}^{{tree}}").strip()
        message = subprocess.run(
            ["git", "log", "-1", "--format=%B", old],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout
        meta = git("log", "-1", "--format=%an%n%ae%n%aI%n%cn%n%ce%n%cI", old).splitlines()

        env = {
            "GIT_AUTHOR_NAME": meta[0],
            "GIT_AUTHOR_EMAIL": meta[1],
            "GIT_AUTHOR_DATE": meta[2],
            "GIT_COMMITTER_NAME": meta[3],
            "GIT_COMMITTER_EMAIL": meta[4],
            "GIT_COMMITTER_DATE": meta[5],
            "PATH": "/usr/bin:/bin:/usr/local/bin",
            "HOME": str(Path.home()),
        }

        new = subprocess.run(
            ["git", "commit-tree", tree, "-p", parent, "-F", "-"],
            cwd=REPO_ROOT,
            input=message,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        if new.returncode != 0:
            print(new.stderr, file=sys.stderr)
            return 1

        sha = new.stdout.strip()
        rebuilt.append(sha)
        print(f"{old[:7]} -> {sha[:7]}  parent={parent[:7]}")
        parent = sha

    if args.branch:
        git("update-ref", f"refs/heads/{args.branch}", parent)
        print(f"refs/heads/{args.branch} -> {parent[:7]}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
