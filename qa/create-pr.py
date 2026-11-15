#!/usr/bin/env python3
"""Tao PR tren GitHub qua REST API (dung khi khong co `gh` CLI).

Lay token tu Git Credential Manager bang `git credential fill`, roi POST
https://api.github.com/repos/<owner>/<repo>/pulls.

Usage:
    python qa/create-pr.py --repo 0xTriSec/toantrung-wms --head feature/data-import --base develop --title "..." --body-file qa/pr-body.md
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


def get_token() -> str:
    proc = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    for line in proc.stdout.splitlines():
        if line.startswith("password="):
            token = line[len("password=") :].strip()
            if token:
                return token
    raise RuntimeError("Khong lay duoc token tu Git Credential Manager")


def api(method: str, url: str, token: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "cursor-agent")
    if data is not None:
        req.add_header("Content-Type", "application/json; charset=utf-8")
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"GitHub API {exc.code}: {detail}") from exc


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True, help="owner/repo")
    ap.add_argument("--head", required=True)
    ap.add_argument("--base", required=True)
    ap.add_argument("--title", required=True)
    ap.add_argument("--body-file", required=True)
    ap.add_argument(
        "--update",
        action="store_true",
        help="Cap nhat title/body cua PR da ton tai thay vi tao PR moi",
    )
    args = ap.parse_args()

    token = get_token()
    api_url = f"https://api.github.com/repos/{args.repo}"

    # Neu PR da ton tai, chi can in ra URL
    existing = api("GET", f"{api_url}/pulls?head={args.repo.split('/')[0]}:{args.head}&state=all", token)
    if existing:
        pr0 = existing[0]
        if args.update:
            body = Path(args.body_file).read_text(encoding="utf-8")
            updated = api(
                "PATCH",
                f"{api_url}/pulls/{pr0['number']}",
                token,
                {"title": args.title, "body": body},
            )
            print(f"PR da cap nhat: {updated['html_url']}")
            return 0
        print(f"PR da ton tai: {pr0['html_url']}")
        return 0

    body = Path(args.body_file).read_text(encoding="utf-8")
    pr = api(
        "POST",
        f"{api_url}/pulls",
        token,
        {
            "title": args.title,
            "head": args.head,
            "base": args.base,
            "body": body,
            "maintainer_can_modify": True,
        },
    )
    print(f"PR URL: {pr['html_url']}")
    print(f"PR number: {pr['number']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
