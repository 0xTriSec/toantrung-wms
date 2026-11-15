"""Kiem tra truc tiep tren GitHub API: commit message va trang thai PR."""

from __future__ import annotations

import json
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8")


def token() -> str:
    cred = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        capture_output=True,
        text=True,
    ).stdout
    return [line[9:].strip() for line in cred.splitlines() if line.startswith("password=")][0]


AUTH = token()
BASE = "https://api.github.com/repos/0xTriSec/toantrung-wms"


def api(path: str):
    proc = subprocess.run(
        ["curl", "-s", "-H", f"Authorization: Bearer {AUTH}", "-H",
         "Accept: application/vnd.github+json", f"{BASE}{path}"],
        capture_output=True,
    )
    return json.loads(proc.stdout.decode("utf-8", errors="replace"))


BRANCHES = ["develop", "feature/data-import", "feature/data-import-phase2"]

for br in BRANCHES:
    cursor_hits = 0
    total = 0
    authors: set[str] = set()
    for page in range(1, 6):
        batch = api(f"/commits?sha={br}&per_page=100&page={page}")
        if not isinstance(batch, list) or not batch:
            break
        for c in batch:
            total += 1
            msg = c["commit"]["message"]
            if "Cursor" in msg or "cursoragent" in msg:
                cursor_hits += 1
                print(f"   ! {c['sha'][:7]} | {msg.splitlines()[0]}")
            authors.add(c["commit"]["author"]["name"])
            if c["commit"]["author"].get("email") == "cursoragent@cursor.com":
                print(f"   ! author email cursor: {c['sha'][:7]}")
    print(f"[{br}] {total} commit | Cursor trong message: {cursor_hits}")
    print(f"    tac gia: {sorted(authors)}")
    print()

print("=" * 60)
prs = api("/pulls?state=all&per_page=50")
for p in prs:
    if p["head"]["ref"] in BRANCHES:
        merged = "merged" if p.get("merged_at") else p["state"]
        print(f"PR #{p['number']} [{merged}] {p['head']['ref']} -> {p['base']['ref']}")
        print(f"    {p['title']}")
