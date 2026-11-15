#!/usr/bin/env python3
"""GIAI ĐOẠN 1 - In chi tiết dòng mẫu + sheet ĐỀ XUẤT (chỉ đọc)."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import openpyxl

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


def show(path: Path, sheet: str, rows: list[int], cols: int = 25) -> None:
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb[sheet]
    print("=" * 110)
    print(f"FILE {path.name} / SHEET {sheet!r}  max_row={ws.max_row}")
    target = set(rows)
    for idx, row in enumerate(ws.iter_rows(min_row=1, max_row=ws.max_row, max_col=cols, values_only=True), start=1):
        if idx not in target:
            continue
        cells = ["" if v is None else str(v).replace("\n", "\\n") for v in row]
        while cells and cells[-1] == "":
            cells.pop()
        print(f"  r{idx:>5}: {cells}")
    wb.close()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    args = ap.parse_args()
    folder = Path(args.dir).resolve()

    report = next(folder.glob("BÁO CÁO*.xlsx"))
    clsf = next(folder.glob("PHAN_LOAI*.xlsx"))
    inbound = next(folder.glob("BẢNG KÊ NHẬP*.xlsx"))
    outbound = next(folder.glob("BẢNG KÊ XUẤT*.xlsx"))
    catalog = next(folder.glob("DANH MỤC*.xlsx"))

    # Bao cao kiem kho: dong tieu de + du lieu
    show(report, "Kho cty", [7, 8, 9, 10, 11, 12, 20, 50, 100, 165, 166, 167, 168, 169, 170])
    show(report, "Kho thu hồi", [6, 7, 8, 9, 10, 11, 12, 28, 29, 30, 31, 32])
    show(report, "ĐỀ XUẤT", list(range(1, 9)))
    show(clsf, "ĐỀ XUẤT", list(range(1, 17)))
    show(clsf, "Kho thu hồi", [7, 8, 9, 10, 30, 31, 32])
    show(inbound, "Sheet1", [8, 9, 10, 11, 12, 100, 1370, 1371, 1372, 1373, 1374, 1375, 1376])
    show(outbound, "Sheet1", [8, 9, 10, 11, 12, 100, 5266, 5267, 5268, 5269, 5270, 5271, 5272])
    show(catalog, "Main", [5, 6, 7, 100, 285, 286, 287, 288, 289, 290, 291, 292])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
