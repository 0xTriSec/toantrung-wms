"""Tai log cua mot job GitHub Actions va in phan loi."""

from __future__ import annotations

import io
import json
import subprocess
import sys
import urllib.request
import zipfile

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


def api_bytes(path: str) -> bytes:
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}{path}")
    req.add_header("Authorization", f"Bearer {AUTH}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("User-Agent", "wms-agent")
    with urllib.request.urlopen(req) as resp:
        return resp.read()


def api(path: str):
    return json.loads(api_bytes(path).decode("utf-8"))


def main() -> int:
    branch = sys.argv[1] if len(sys.argv) > 1 else "feature/outbound-director-reject-confirm"
    grep = sys.argv[2] if len(sys.argv) > 2 else None
    runs = api(f"/actions/runs?branch={branch}")["workflow_runs"]
    if not runs:
        print("Khong co workflow run.")
        return 1
    run = runs[0]
    jobs = api(f"/actions/runs/{run['id']}/jobs")["jobs"]
    for job in jobs:
        data = api_bytes(f"/actions/jobs/{job['id']}/logs")
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for name in zf.namelist():
                text = zf.read(name).decode("utf-8", errors="replace")
                lines = text.splitlines()
                print(f"===== {name} ({len(lines)} dong) =====")
                if grep:
                    for i, line in enumerate(lines):
                        if grep.lower() in line.lower():
                            lo = max(0, i - 4)
                            hi = min(len(lines), i + 8)
                            print("\n".join(lines[lo:hi]))
                            print("-" * 60)
                else:
                    print("\n".join(lines[-120:]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
