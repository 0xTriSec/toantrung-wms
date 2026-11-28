"""Xem log cua mot workflow run tren GitHub Actions."""

from __future__ import annotations

import json
import subprocess
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def token() -> str:
    cred = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        capture_output=True,
        text=True,
        encoding="utf-8",
    ).stdout
    for line in cred.splitlines():
        if line.startswith("password="):
            return line[len("password="):].strip()
    raise RuntimeError("Khong lay duoc token")


AUTH = token()
REPO = "0xTriSec/toantrung-wms"


def api(path: str):
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}{path}")
    req.add_header("Authorization", f"Bearer {AUTH}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("User-Agent", "wms-agent")
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> int:
    branch = sys.argv[1] if len(sys.argv) > 1 else "feature/outbound-director-reject-confirm"
    runs = api(f"/actions/runs?branch={branch}")["workflow_runs"]
    if not runs:
        print("Khong co workflow run.")
        return 1
    for run in runs[:3]:
        print(f"run {run['id']} | {run['name']} | {run['status']}/{run['conclusion']} | {run['head_sha'][:8]}")
    run = runs[0]
    jobs = api(f"/actions/runs/{run['id']}/jobs")["jobs"]
    for job in jobs:
        print(f"\n=== job: {job['name']} | {job['status']}/{job['conclusion']} ===")
        for step in job.get("steps", []):
            print(f"  [{step['conclusion']}] {step['name']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
