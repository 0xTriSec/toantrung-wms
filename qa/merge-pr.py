"""Merge mot pull request bang GitHub API (squash hoac merge commit)."""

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
    ap.add_argument("--repo", required=True, help="owner/repo")
    ap.add_argument("--pr", required=True, type=int)
    ap.add_argument(
        "--method",
        default="merge",
        choices=["merge", "squash", "rebase"],
        help="Cach merge (mac dinh: merge commit)",
    )
    ap.add_argument("--message", default=None, help="Tieu de cho squash/merge commit")
    args = ap.parse_args()

    token = get_token()
    base = f"https://api.github.com/repos/{args.repo}"

    pr = api("GET", f"{base}/pulls/{args.pr}", token)
    print(f"PR #{pr['number']} [{pr['state']}] {pr['title']}")
    print(f"  {pr['head']['ref']} -> {pr['base']['ref']}")
    print(f"  mergeable: {pr.get('mergeable')} / {pr.get('mergeable_state')}")
    print(f"  commits: {pr.get('commits')} | files: {pr.get('changed_files')}")

    if pr["state"] != "open":
        print("PR da dong, khong can merge.")
        return 0

    if pr.get("mergeable") is False:
        print("PR chua mergeable, dung lai.")
        return 1

    payload: dict = {"merge_method": args.method}
    if args.method == "squash":
        payload["commit_title"] = args.message or pr["title"]
        payload["commit_message"] = args.message or f"Merge pull request #{pr['number']}"

    result = api("PUT", f"{base}/pulls/{args.pr}/merge", token, payload)
    merged = result.get("merged", False)
    print(f"\nmerged: {merged}")
    if result.get("sha"):
        print(f"sha: {result['sha']}")
    if result.get("message"):
        print(f"message: {result['message']}")
    return 0 if merged else 1


if __name__ == "__main__":
    raise SystemExit(main())
