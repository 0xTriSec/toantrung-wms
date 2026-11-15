"""Chup trang thai ton kho va movement de doi chieu truoc/sau rollback."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from urllib.parse import quote, urlsplit, urlunsplit

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

DATABASE = sys.argv[1] if len(sys.argv) > 1 else "toantrung_wms_import_test"

NODE_SCRIPT = r"""
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({ datasources: { db: { url: process.env.TARGET_DATABASE_URL } } });
(async () => {
  const movements = await prisma.$queryRawUnsafe(`
    SELECT COUNT(*)::int AS total,
           COUNT(DISTINCT source_id)::int AS sources,
           COALESCE(SUM(quantity) FILTER (WHERE transaction_type = 'IN'), 0)::text AS qty_in,
           COALESCE(SUM(quantity) FILTER (WHERE transaction_type = 'OUT'), 0)::text AS qty_out
    FROM inventory_transactions;`);

  const balances = await prisma.$queryRawUnsafe(`
    SELECT COUNT(*)::int AS rows,
           COALESCE(SUM(closing_stock), 0)::text AS total_closing,
           COUNT(*) FILTER (WHERE closing_stock < 0)::int AS negative_rows
    FROM inventories;`);

  console.log(JSON.stringify({ movements: movements[0], balances: balances[0] }, null, 2));
})().catch((e) => { console.error(e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
"""


def load_database_url() -> str:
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
    parsed = urlsplit(base_url)
    netloc = parsed.netloc
    if "@" in netloc:
        userinfo, host = netloc.rsplit("@", 1)
        user, _, password = userinfo.partition(":")
        netloc = f"{quote(user, safe='')}:{quote(password, safe='')}@{host}"
    return urlunsplit((parsed.scheme, netloc, f"/{database}", parsed.query, parsed.fragment))


def main() -> int:
    env = {**os.environ, "TARGET_DATABASE_URL": build_target_url(load_database_url(), DATABASE)}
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
