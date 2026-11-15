"""Tao lai merge commit tren develop voi parent thu hai dung nhanh goc.

Merge commit cu `3806999` tro parent thu hai ve `c6d5ad4` (feature/data-import)
thay vi `367280a` (feature/data-import-phase2). Noi dung file da dung, chi sai
quan he parent nen git khong cong nhan nhanh phase2 da duoc merge.

Script nay tao lai merge commit giu nguyen:
- tree (noi dung file khong doi mot byte),
- message, author, committer, ngay,
va chi thay doi parent thu hai tro ve dinh danh cua nhanh can merge.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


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
    ap.add_argument("--branch", default="develop")
    ap.add_argument("--second-parent", required=True,
                    help="SHA/ref can lam parent thu hai cua merge commit")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    head = git("rev-parse", args.branch).strip()
    tree = git("rev-parse", f"{args.branch}^{{tree}}").strip()
    parents = git("rev-list", "--parents", "-n", "1", args.branch).split()[1:]
    first_parent = parents[0]
    second_parent = git("rev-parse", args.second_parent).strip()

    print(f"Nhanh          : {args.branch}")
    print(f"Merge commit cu: {head[:7]}")
    print(f"  parent 1     : {first_parent[:7]} (giai doan truoc)")
    print(f"  parent 2 cu  : {parents[1][:7]}  -> doi thanh {second_parent[:7]}")
    print(f"Tree (noi dung): {tree[:7]}")
    print()

    if second_parent == parents[1]:
        print("Parent thu hai da dung. Khong can sua.")
        return 0

    # Lay metadata cua merge commit cu de giu nguyen author/ngay/message.
    fmt = "%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI"
    parts = git("log", "-1", f"--format={fmt}", head).split("\0")
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": parts[0],
        "GIT_AUTHOR_EMAIL": parts[1],
        "GIT_AUTHOR_DATE": parts[2],
        "GIT_COMMITTER_NAME": parts[3],
        "GIT_COMMITTER_EMAIL": parts[4],
        "GIT_COMMITTER_DATE": parts[5],
    }
    message = git("log", "-1", "--format=%B", head)

    new_commit = subprocess.run(
        ["git", "commit-tree", tree, "-p", first_parent, "-p", second_parent,
         "-F", "-"],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        input=message,
        env=env,
    ).stdout.strip()

    print(f"Merge commit moi: {new_commit[:7]}")
    new_tree = git("rev-parse", f"{new_commit}^{{tree}}").strip()
    print(f"Tree moi       : {new_tree[:7]} ({'GIONG' if new_tree == tree else 'KHAC'})")
    print()

    if args.dry_run:
        print("[dry-run] Khong ghi.")
        return 0

    git("update-ref", f"refs/heads/{args.branch}", new_commit, head)
    print(f"Da ghi lai {args.branch}: {head[:7]} -> {new_commit[:7]}")
    print(f"Khoi phuc: git reset --hard {head}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
