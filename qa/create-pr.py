"""Tao pull request qua GitHub API (khong can `gh` CLI)."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import urllib.error
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")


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
    req.add_header("User-Agent", "cursor-agent")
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
    ap.add_argument("--title", required=True)
    ap.add_argument("--body-file", required=True)
    ap.add_argument("--base", default="develop")
    ap.add_argument("--head", required=True)
    args = ap.parse_args()

    token = get_token()
    with open(args.body_file, encoding="utf-8") as handle:
        body = handle.read()

    result = api(
        "POST",
        "https://api.github.com/repos/0xTriSec/toantrung-wms/pulls",
        token,
        {
            "title": args.title,
            "body": body,
            "base": args.base,
            "head": args.head,
            "draft": False,
        },
    )
    print(f"PR #{result.get('number')}: {result.get('html_url')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
