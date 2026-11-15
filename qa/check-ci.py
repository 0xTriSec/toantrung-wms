"""Kiem tra trang thai CI workflow cho mot branch (doc lap API)."""

from __future__ import annotations

import json
import subprocess
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BRANCH = sys.argv[1] if len(sys.argv) > 1 else "feature/data-import-phase4"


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
            return line.split("=", 1)[1].strip()
    raise RuntimeError("Khong lay duoc token")


def fetch(url: str, token: str) -> dict:
    req = urllib.request.Request(url)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("User-Agent", "cursor-agent")
    with urllib.request.urlopen(req) as resp:
        return json.load(resp)


def main() -> int:
    token = get_token()
    url = (
        "https://api.github.com/repos/0xTriSec/toantrung-wms/actions/runs?branch="
        + BRANCH
        + "&per_page=10"
    )
    data = fetch(url, token)
    runs = data.get("workflow_runs", [])
    print("branch:", BRANCH, "| total runs:", len(runs))
    for run in runs:
        print(
            "-",
            run["name"],
            "| status:",
            run["status"],
            "| conclusion:",
            run["conclusion"],
            "| sha:",
            run["head_sha"][:7],
            "|",
            run["html_url"],
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
