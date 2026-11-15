"""Đo mức độ chặn của các mã chưa map: bao nhiêu dòng giao dịch bị mất."""

from __future__ import annotations

import csv
import sys
from collections import defaultdict
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(r"E:\toantrung-wms")
QA_DATA = ROOT / "qa" / "data"

proposal: dict[str, dict[str, str]] = {}
with (QA_DATA / "mapping-proposal.csv").open(encoding="utf-8-sig", errors="replace") as fh:
    for row in csv.DictReader(fh):
        proposal[row["ledger_code"].strip().upper()] = row

blocked_lines = 0
blocked_in = 0
blocked_out = 0
mapped_lines = 0
mapped_in = 0
mapped_out = 0
blocked_codes: set[str] = set()
mapped_codes: set[str] = set()

for name in ("mapping-priority-stocktake.csv", "mapping-rest.csv"):
    with (QA_DATA / name).open(encoding="utf-8-sig", errors="replace") as fh:
        for row in csv.DictReader(fh):
            code = (row.get("ledger_code") or "").strip().upper()
            if not code:
                continue
            qty_in = float(row.get("so_luong_nhap") or 0 or 0)
            qty_out = float(row.get("so_luong_xuat") or 0 or 0)
            status = proposal.get(code, {}).get("trang_thai", "khong_co_ma")

            if status == "de_xuat":
                mapped_codes.add(code)
                mapped_lines += 1
                mapped_in += 1 if qty_in else 0
                mapped_out += 1 if qty_out else 0
            elif status in ("hop_dong_bao_gia",):
                continue
            else:
                blocked_codes.add(code)
                blocked_lines += 1
                blocked_in += 1 if qty_in else 0
                blocked_out += 1 if qty_out else 0

total = mapped_lines + blocked_lines
print("=== MUC DO CHAN ===")
print(f"  Ma co de xuat : {len(mapped_codes):>4} ma / {mapped_lines:>4} dong co giao dich")
print(f"  Ma bi chan    : {len(blocked_codes):>4} ma / {blocked_lines:>4} dong co giao dich")
print(f"  Hop dong/bg   : {164:>4} ma (khong phai ma vat tu)")
print(f"  Tong          : {total:>4} dong")
print()
if total:
    print(f"  Ty le ghi duoc : {mapped_lines / total * 100:.1f}%")
    print(f"  Ty le bi chan  : {blocked_lines / total * 100:.1f}%")
print()
print("  15 ma bi chan nhieu nhat:")
top = sorted(blocked_codes, key=lambda c: -sum(
    1 for r in csv.DictReader((QA_DATA / 'mapping-rest.csv').open(encoding='utf-8-sig', errors='replace'))
    if (r.get('ledger_code') or '').strip().upper() == c
))[:15]
for code in top:
    row = proposal.get(code, {})
    print(f"    {code[:36]:<38} {row.get('ly_do', '')[:44]}")
