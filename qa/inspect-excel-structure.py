#!/usr/bin/env python3
"""GIAI ĐOẠN 1 - Khám phá cấu trúc 5 file Excel của BA (chỉ đọc).

Không ghi DB, không ghi file kết quả. Chỉ in ra console để thiết kế
bộ đo chất lượng dữ liệu ở Giai đoạn 1.

Cách dùng (PowerShell):
    python qa/inspect-excel-structure.py --dir <thu-muc-chua-5-file.xlsx>
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import openpyxl

# Windows console mac dinh cp1252 => that loi khi in ten file co dau tieng Viet.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


def humanize(value: object, limit: int = 40) -> str:
    text = "" if value is None else str(value)
    text = text.replace("\n", "\\n").replace("\r", "")
    if len(text) > limit:
        text = text[: limit - 1] + "…"
    return text


def dump_sheet(ws: openpyxl.worksheet.worksheet.Worksheet, max_rows: int = 12) -> None:
    dims = getattr(ws, "dimensions", "n/a")
    print(f"\n--- SHEET: {ws.title!r} dims={dims} max_row={ws.max_row} max_col={ws.max_column}")
    for row_idx, row in enumerate(ws.iter_rows(min_row=1, max_row=min(ws.max_row, max_rows), values_only=True), start=1):
        cells = [humanize(v) for v in row]
        while cells and cells[-1] == "":
            cells.pop()
        print(f"  r{row_idx:>4}: {cells}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", required=True, help="Thư mục chứa 5 file .xlsx của BA")
    parser.add_argument("--rows", type=int, default=12, help="Số dòng đầu để in ra mỗi sheet")
    args = parser.parse_args()

    folder = Path(args.dir).resolve()
    if not folder.is_dir():
        print(f"KHONG tim thay thu muc: {folder}", file=sys.stderr)
        return 2

    files = sorted(p for p in folder.glob("*.xlsx") if not p.name.startswith("~$"))
    if not files:
        print(f"KHONG co file .xlsx trong {folder}", file=sys.stderr)
        return 2

    for path in files:
        print("=" * 100)
        print(f"FILE: {path.name}  ({path.stat().st_size} bytes)")
        try:
            wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
        except Exception as exc:  # noqa: BLE001
            print(f"  LOI DOC FILE: {exc}")
            continue
        for ws in wb.worksheets:
            dump_sheet(ws, max_rows=args.rows)
        wb.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
