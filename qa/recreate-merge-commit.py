"""Tao lai merge commit khi mot commit trong nhanh bi ghi lai (doi SHA).

Sau khi viet lai commit (vd bo trailer Cursor), merge commit cu tro toi SHA cu
va khong con hieu luc. Script nay tao merge commit moi tro toi SHA moi, giu
nguyen ten merge convention cua repo.

Cach dung:
    python qa/recreate-merge-commit.py --branch develop \\
        --commit <sha-moi> --first-parent <sha> --message "Merge pull request #N from owner/branch"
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
    ap.add_argument("--branch", default="develop", help="Ref se duoc gan lai")
    ap.add_argument("--commit", required=True, help="Commit thu hai cua merge")
    ap.add_argument("--first-parent", required=True, help="Commit thu nhat cua merge")
    ap.add_argument("-m", "--message", required=True, help="Tieu de merge commit")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    branch_head = git("rev-parse", args.branch).strip()
    commit = git("rev-parse", args.commit).strip()
    first_parent = git("rev-parse", args.first_parent).strip()

    tree = git("rev-parse", f"{commit}^{{tree}}").strip()

    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": os.environ.get("GIT_AUTHOR_NAME", DEFAULT_NAME),
        "GIT_AUTHOR_EMAIL": os.environ.get("GIT_AUTHOR_EMAIL", DEFAULT_EMAIL),
        "GIT_COMMITTER_NAME": os.environ.get("GIT_COMMITTER_NAME", DEFAULT_NAME),
        "GIT_COMMITTER_EMAIL": os.environ.get("GIT_COMMITTER_EMAIL", DEFAULT_EMAIL),
    }

    new_commit = subprocess.run(
        ["git", "commit-tree", tree, "-p", first_parent, "-p", commit, "-m", args.message],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
    ).stdout.strip()

    print(f"Merge commit moi: {new_commit}")
    print(f"  parent 1: {first_parent[:7]}")
    print(f"  parent 2: {commit[:7]}")

    if args.dry_run:
        print("[dry-run] Khong ghi lai.")
        return 0

    git("update-ref", f"refs/heads/{args.branch}", new_commit, branch_head)
    print(f"\nDa gan refs/heads/{args.branch} -> {new_commit[:7]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
