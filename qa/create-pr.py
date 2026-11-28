"""Tao pull request tren GitHub qua API (khong can gh CLI)."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

REPO_ROOT = Path(__file__).resolve().parent.parent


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
            token = line[len("password="):].strip()
            if token:
                return token
    raise RuntimeError("Khong lay duoc token tu Git Credential Manager")


def api(method: str, url: str, token: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "wms-agent")
    if data is not None:
        req.add_header("Content-Type", "application/json; charset=utf-8")
    try:
        with urllib.request.urlopen(req) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"GitHub API {exc.code}: {detail}") from exc


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True, help="owner/repo")
    ap.add_argument("--head", required=True, help="Nhanh nguon")
    ap.add_argument("--base", required=True, help="Nhanh dich")
    ap.add_argument("--title", required=True)
    ap.add_argument("--body-file")
    ap.add_argument("--draft", action="store_true")
    args = ap.parse_args()

    token = get_token()
    base = f"https://api.github.com/repos/{args.repo}"

    body = ""
    if args.body_file:
        body = Path(args.body_file).read_text(encoding="utf-8")

    payload = {
        "title": args.title,
        "head": args.head,
        "base": args.base,
        "body": body,
        "draft": args.draft,
    }
    pr = api("POST", f"{base}/pulls", token, payload)
    print(f"PR #{pr.get('number')}: {pr.get('title')}")
    print(f"  {pr.get('head', {}).get('ref')} -> {pr.get('base', {}).get('ref')}")
    print(f"  URL: {pr.get('html_url')}")
    print(f"  state: {pr.get('state')} | mergeable: {pr.get('mergeable')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
