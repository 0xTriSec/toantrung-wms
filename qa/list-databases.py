"""Liet ke cac database co tren may chu PostgreSQL local (read-only)."""

from __future__ import annotations

import os
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

NODE_SCRIPT = r"""
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({ datasources: { db: { url: process.env.SOURCE_DATABASE_URL } } });
prisma.$queryRawUnsafe(`SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname;`)
  .then((rows) => { console.log(rows.map((r) => r.datname).join('\n')); })
  .catch((e) => { console.error(e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
"""


def load_database_url() -> str:
    from_env = os.environ.get("DATABASE_URL")
    if from_env:
        return from_env
    env_file = os.path.join("backend", ".env")
    with open(env_file, encoding="utf-8") as handle:
        for line in handle:
            if line.startswith("DATABASE_URL="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("Khong tim thay DATABASE_URL")


def main() -> int:
    env = {**os.environ, "SOURCE_DATABASE_URL": load_database_url()}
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
