"""Kiem tra nhanh du lieu import trong database thu nghiem (read-only)."""

from __future__ import annotations

import os
import subprocess
import sys
from urllib.parse import quote, urlsplit, urlunsplit

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

DATABASE = sys.argv[1] if len(sys.argv) > 1 else "toantrung_wms_import_test"

NODE_SCRIPT = r"""
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({ datasources: { db: { url: process.env.TARGET_DATABASE_URL } } });
prisma.$queryRawUnsafe(`
  SELECT
    COUNT(*)::int AS total_movements,
    COUNT(DISTINCT source_id)::int AS distinct_sources,
    COUNT(*) FILTER (WHERE source_id LIKE 'IN:%')::int AS inbound,
    COUNT(*) FILTER (WHERE source_id LIKE 'OUT:%')::int AS outbound,
    COUNT(*) FILTER (WHERE source_id LIKE 'OPENING_BALANCE:%')::int AS opening
  FROM inventory_transactions;
`)
  .then((rows) => { console.log(JSON.stringify(rows[0], null, 2)); })
  .catch((e) => { console.error(e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
"""


def load_database_url() -> str:
    """Doc DATABASE_URL tu .env goc (docker-compose) hoac backend/.env.

    File `.env` goc chua credentials that cua container PostgreSQL;
    `backend/.env` co the chua placeholder cho moi truong local.
    """
    for env_file in (".env", os.path.join("backend", ".env")):
        if not os.path.exists(env_file):
            continue
        with open(env_file, encoding="utf-8") as handle:
            for line in handle:
                if line.startswith("DATABASE_URL="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    from_env = os.environ.get("DATABASE_URL")
    if from_env:
        return from_env
    raise SystemExit("Khong tim thay DATABASE_URL")


def build_target_url(base_url: str, database: str) -> str:
    """Thay ten database trong URL, giu nguyen user/password."""
    parsed = urlsplit(base_url)
    netloc = parsed.netloc
    if "@" in netloc:
        userinfo, host = netloc.rsplit("@", 1)
        # Mot so ky tu trong mat khau (`!`, `#`, `@`) phai duoc encode lai.
        user, _, password = userinfo.partition(":")
        user = quote(user, safe="")
        password = quote(password, safe="")
        netloc = f"{user}:{password}@{host}" if password else f"{user}@{host}"
    return urlunsplit((parsed.scheme, netloc, f"/{database}", parsed.query, parsed.fragment))


def main() -> int:
    base_url = load_database_url()
    target_url = build_target_url(base_url, DATABASE)

    env = {**os.environ, "TARGET_DATABASE_URL": target_url}
    result = subprocess.run(
        ["node", "-e", NODE_SCRIPT],
        cwd="backend",
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
    )
    print(result.stdout or result.stderr)
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
