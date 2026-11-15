"""Kiem tra trang thai PR va CI cho mot pull request."""

from __future__ import annotations

import json
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

REPO = "0xTriSec/toantrung-wms"


def token() -> str:
    cred = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        capture_output=True,
        text=True,
    ).stdout
    return [line[9:].strip() for line in cred.splitlines() if line.startswith("password=")][0]


AUTH = token()
BASE = f"https://api.github.com/repos/{REPO}"


def api(path: str):
    proc = subprocess.run(
        ["curl", "-s", "-H", f"Authorization: Bearer {AUTH}", "-H",
         "Accept: application/vnd.github+json", f"{BASE}{path}"],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError:
        return {"raw": proc.stdout[:500]}


def main() -> int:
    pr_number = sys.argv[1] if len(sys.argv) > 1 else "73"
    pr = api(f"/pulls/{pr_number}")
    if "number" not in pr:
        print(f"Khong doc duoc PR #{pr_number}: {pr}")
        return 1

    print(f"PR #{pr['number']} [{pr['state']}] {pr['title']}")
    print(f"  {pr['head']['ref']} -> {pr['base']['ref']}")
    print(f"  URL: {pr['html_url']}")
    print(f"  mergeable: {pr.get('mergeable')} / {pr.get('mergeable_state')}")
    print(f"  commits: {pr.get('commits')} | +{pr.get('additions')} -{pr.get('deletions')} "
          f"| files: {pr.get('changed_files')}")

    print("\n--- Files ---")
    for f in api(f"/pulls/{pr_number}/files"):
        print(f"  {f['status']:9} {f['filename']} (+{f['additions']}/-{f['deletions']})")

    print("\n--- CI checks ---")
    checks = api(f"/commits/{pr['head']['sha']}/check-runs")
    runs = checks.get("check_runs", [])
    if not runs:
        print("  (khong co check-run)")
    for run in runs:
        print(f"  [{run.get('status')}/{run.get('conclusion')}] {run.get('name')}")

    statuses = api(f"/commits/{pr['head']['sha']}/status")
    for s in statuses.get("statuses", []):
        print(f"  [status {s.get('state')}] {s.get('context')} - {s.get('description')}")

    print("\n--- Commits ---")
    for c in api(f"/pulls/{pr_number}/commits"):
        msg = c["commit"]["message"].splitlines()[0]
        author = c["commit"]["author"]["name"]
        print(f"  {c['sha'][:8]} {author}: {msg}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
