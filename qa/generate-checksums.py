"""Sinh file CHECKSUMS.txt (SHA-256) cho du lieu Excel trong thu muc import-data.

Cong cuu nhap dung file nay de kiem tra toan ven du lieu truoc khi doc.
Chay:  python qa/generate-checksums.py --dir database/import-data/2026-09-24
"""

from __future__ import annotations

import argparse
import hashlib
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

REPO_ROOT = Path(__file__).resolve().parent.parent
BLOCK = 1024 * 1024


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(BLOCK):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True, help="Thu muc chua file Excel")
    ap.add_argument("--out", default="", help="File output (mac dinh CHECKSUMS.txt trong thu muc)")
    ap.add_argument("--check", action="store_true",
                    help="Chi kiem tra, khong ghi lai")
    args = ap.parse_args()

    data_dir = Path(args.dir)
    if not data_dir.is_absolute():
        data_dir = REPO_ROOT / data_dir
    if not data_dir.is_dir():
        print(f"Khong tim thay thu muc: {data_dir}")
        return 1

    files = sorted(p for p in data_dir.iterdir()
                   if p.is_file() and p.suffix.lower() in {".xlsx", ".xls"})
    if not files:
        print(f"Khong co file Excel nao trong {data_dir}")
        return 1

    out_path = Path(args.out) if args.out else data_dir / "CHECKSUMS.txt"

    if args.check:
        expected = {}
        if out_path.is_file():
            for line in out_path.read_text(encoding="utf-8").splitlines():
                if not line.strip() or line.startswith("#"):
                    continue
                digest, _, name = line.partition("  ")
                expected[name.strip()] = digest.strip()
        bad = 0
        for f in files:
            actual = sha256(f)
            want = expected.get(f.name)
            if want is None:
                print(f"  THIEU trong CHECKSUMS : {f.name}")
                bad += 1
            elif want.lower() != actual:
                print(f"  SAI HASH              : {f.name}")
                print(f"    expected {want}")
                print(f"    actual   {actual}")
                bad += 1
            else:
                print(f"  OK                    : {f.name}")
        print()
        print("KET QUA:", "TAT CA KHOP" if bad == 0 else f"{bad} FILE KHONG KHOP")
        return 0 if bad == 0 else 1

    lines = [
        "# SHA-256 cua du lieu Excel goc cua BA (import-data/2026-09-24)",
        "# Cong cuu nhap kiem tra file nay truoc khi doc.",
        "# File goc khong sua doi; doi ten file se lam hash khong khop.",
        "",
    ]
    total = 0
    for f in files:
        digest = sha256(f)
        size = f.stat().st_size
        total += size
        lines.append(f"{digest}  {f.name}")
        print(f"  {digest[:16]}...  {size:>9,}  {f.name}")

    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print()
    print(f"Da ghi: {out_path}")
    print(f"Tong so file: {len(files)} | Tong dung luong: {total:,} bytes "
          f"({total / 1024 / 1024:.2f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
