"""Tao commit mot cach truc tiep, khong dung `git commit`.

Dung khi can mot commit voi parent xac dinh (chay lai chuoi commit) va
khong muon Cursor IDE chen trailer `Co-authored-by: Cursor` vao message.

Cach dung:
    python qa/commit-on.py --tree <tree> --parent <sha> -F <file-message>
    python qa/commit-on.py --tree <tree> --parent <sha> -m "subject"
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
    ap.add_argument("--tree", required=True, help="Cay file (git write-tree)")
    ap.add_argument("--parent", required=True, help="Parent cua commit moi")
    ap.add_argument("-m", "--message", action="append", default=[])
    ap.add_argument("-F", "--message-file")
    ap.add_argument("--branch", default=None, help="Ref de gan commit moi")
    args = ap.parse_args()

    if args.message_file:
        message = Path(args.message_file).read_text(encoding="utf-8").strip()
    elif args.message:
        message = "\n\n".join(args.message)
    else:
        ap.error("Can -m hoac -F.")
        return 2

    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": os.environ.get("GIT_AUTHOR_NAME", DEFAULT_NAME),
        "GIT_AUTHOR_EMAIL": os.environ.get("GIT_AUTHOR_EMAIL", DEFAULT_EMAIL),
        "GIT_COMMITTER_NAME": os.environ.get("GIT_COMMITTER_NAME", DEFAULT_NAME),
        "GIT_COMMITTER_EMAIL": os.environ.get("GIT_COMMITTER_EMAIL", DEFAULT_EMAIL),
    }

    new_commit = subprocess.run(
        ["git", "commit-tree", args.tree, "-p", args.parent, "-F", "-"],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        input=message,
        env=env,
    ).stdout.strip()

    print(f"Commit moi: {new_commit}")
    print(f"  parent: {args.parent[:7]}")
    print(f"  tree  : {args.tree[:7]}")

    if args.branch:
        git("update-ref", f"refs/heads/{args.branch}", new_commit, args.parent)
        print(f"  gan refs/heads/{args.branch} -> {new_commit[:7]}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
