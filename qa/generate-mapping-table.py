#!/usr/bin/env python3
"""Sinh bảng ánh xạ mã ưu tiên cho BA (quyết định A1-A).

Theo A1-A:
- BA lập bảng ánh xạ. Chỉ map mã có phát sinh giao dịch.
- Ưu tiên trước **156 mã** có trong biên bản kiểm kho 24/09, phần còn lại map sau.

Script này sinh 2 file cho BA điền:
1. `mapping-priority-156.csv` — 156 mã trong biên bản kiểm kho (điền trước).
2. `mapping-rest.csv` — phần còn lại (điền sau).

Mỗi dòng kèm số liệu giao dịch để BA tra cứu nhanh:
số lượng nhập, số lượng xuất, tồn cuối theo biên bản kiểm kho, tên vật tư.

Chỉ đọc dữ liệu — chưa ghi gì vào database.
"""

from __future__ import annotations

import argparse
import csv
import os
import shutil
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")

REPO_ROOT = Path(__file__).resolve().parent.parent

FILE_NAMES = {
    "inbound": "BẢNG KÊ NHẬP.xlsx",
    "outbound": "BẢNG KÊ XUẤT.xlsx",
    "catalog": "DANH MỤC VẬT TƯ.xlsx",
    "stocktake": "BÁO CÁO KIỂM KHO_24.09 (HẰNG) (1).xlsx",
}

CSV_HEADER = [
    "ledger_code",
    "catalog_code",
    "priority",
    "ten_vat_tu_bang_ke",
    "so_luong_nhap",
    "so_luong_xuat",
    "ton_dau_bien_ban",
    "ton_cuoi_bien_ban",
    "thuc_kiem",
    "co_giao_dich",
    "can_map",
    "note",
]


def _load_module():
    """Nạp `build-import-plan.py` (tên file có dấu gạch ngang)."""
    import importlib.util

    path = REPO_ROOT / "qa" / "build-import-plan.py"
    spec = importlib.util.spec_from_file_location("build_import_plan", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules["build_import_plan"] = module
    spec.loader.exec_module(module)
    return module


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=os.environ.get("BA_IMPORT_DATA_DIR", ""), help="Thư mục chứa file Excel")
    ap.add_argument("--out-dir", default="qa/reports/mapping", help="Thư mục xuất bảng ánh xạ")
    args = ap.parse_args()

    bip = _load_module()
    data_dir = Path(args.data_dir) if args.data_dir else REPO_ROOT

    files = {k: data_dir / v for k, v in FILE_NAMES.items()}
    for key, path in files.items():
        if not path.exists():
            print(f"[ERROR] Không thấy file: {path}")
            return 2

    print("Đọc danh mục vật tư ...")
    catalog = bip.read_catalog(files["catalog"])
    print(f"  -> {len(catalog)} mã")

    print("Đọc bảng kê nhập ...")
    in_lines, _ = bip.read_ledger(files["inbound"], "INBOUND")
    print(f"  -> {len(in_lines)} dòng")

    print("Đọc bảng kê xuất ...")
    out_lines, _ = bip.read_ledger(files["outbound"], "OUTBOUND")
    print(f"  -> {len(out_lines)} dòng")

    print("Đọc biên bản kiểm kho ...")
    openings = bip.read_opening_balances(files["stocktake"])
    print(f"  -> {len(openings)} dòng")

    # --- Gom số liệu giao dịch theo mã bảng kê ---
    in_qty: dict[str, float] = defaultdict(float)
    out_qty: dict[str, float] = defaultdict(float)
    names: dict[str, str] = {}
    for line in in_lines:
        in_qty[line.material_code] += line.quantity
        if line.material_name and line.material_code not in names:
            names[line.material_code] = line.material_name
    for line in out_lines:
        out_qty[line.material_code] += line.quantity
        if line.material_name and line.material_code not in names:
            names[line.material_code] = line.material_name

    # --- Biên bản kiểm kho: ưu tiên mã có trong KCTY ---
    # Bỏ dòng tiêu đề nhóm (vd 'BỘ XỬ LÝ') — không phải mã vật tư.
    # Đây là mã không có dòng chi tiết nào (không tên, tồn = 0, thực kiểm rỗng).
    def is_group_header(item: bip.OpeningBalance) -> bool:
        return (
            not item.name
            and item.opening in (None, 0.0)
            and item.closing == 0.0
            and item.actual is None
        )

    stocktake: dict[str, bip.OpeningBalance] = {}
    group_headers: list[bip.OpeningBalance] = []
    for item in openings:
        if item.warehouse != "KCTY":
            continue
        if is_group_header(item):
            group_headers.append(item)
            continue
        stocktake[item.code] = item

    if group_headers:
        print(f"  (bỏ {len(group_headers)} dòng tiêu đề nhóm: {', '.join(g.code for g in group_headers)})")

    # --- Mã chỉ có giao dịch, không có trong biên bản ---
    transaction_codes = set(in_qty) | set(out_qty)
    rest_codes = sorted(transaction_codes - set(stocktake))

    priority_codes = sorted(stocktake)

    print()
    print(f"  Ưu tiên (có trong biên bản kiểm kho KCTY): {len(priority_codes)} mã")
    print(f"  Còn lại (chỉ có giao dịch)                   : {len(rest_codes)} mã")

    out_dir = Path(args.out_dir)
    if not out_dir.is_absolute():
        out_dir = REPO_ROOT / out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    # --- File ưu tiên 156 mã ---
    priority_path = out_dir / "mapping-priority-stocktake.csv"
    with priority_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(CSV_HEADER)
        for code in priority_codes:
            item = stocktake[code]
            has_tx = code in transaction_codes
            writer.writerow(
                [
                    code,
                    "",
                    "1",
                    names.get(code, item.name),
                    f"{in_qty.get(code, 0.0):g}",
                    f"{out_qty.get(code, 0.0):g}",
                    "" if item.opening is None else f"{item.opening:g}",
                    f"{item.closing:g}",
                    "" if item.actual is None else f"{item.actual:g}",
                    "co" if has_tx else "khong",
                    "bat_buoc" if has_tx else "uu_tien",
                    item.note,
                ]
            )
    print(f"Đã ghi: {priority_path}")

    # Bản cho BA điền — commit trong git để BA làm việc trên nhánh chung.
    ba_priority = REPO_ROOT / "qa" / "data" / "mapping-priority-stocktake.csv"
    ba_priority.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(priority_path, ba_priority)
    print(f"Đã ghi: {ba_priority} (BA điền file này)")

    # --- File phần còn lại ---
    rest_path = out_dir / "mapping-rest.csv"
    with rest_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(CSV_HEADER)
        for code in rest_codes:
            writer.writerow(
                [
                    code,
                    "",
                    "2",
                    names.get(code, ""),
                    f"{in_qty.get(code, 0.0):g}",
                    f"{out_qty.get(code, 0.0):g}",
                    "",
                    "",
                    "",
                    "co",
                    "bat_buoc",
                    "Không có trong biên bản kiểm kho 24/09",
                ]
            )
    print(f"Đã ghi: {rest_path}")

    ba_rest = REPO_ROOT / "qa" / "data" / "mapping-rest.csv"
    shutil.copyfile(rest_path, ba_rest)
    print(f"Đã ghi: {ba_rest} (BA điền file này)")

    # --- Danh mục để tra cứu ---
    catalog_path = out_dir / "catalog-lookup.csv"
    with catalog_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["catalog_code", "ten_vat_tu", "loai_vat_tu"])
        for item in sorted(catalog, key=lambda x: x["code"]):
            writer.writerow([item["code"], item["name"], item["category"]])
    print(f"Đã ghi: {catalog_path} ({len(catalog)} mã danh mục)")

    ba_catalog = REPO_ROOT / "qa" / "data" / "catalog-lookup.csv"
    shutil.copyfile(catalog_path, ba_catalog)
    print(f"Đã ghi: {ba_catalog} (BA tra cứu file này)")

    # --- Bảng tổng hợp cho BA ---
    md_path = out_dir / "mapping-instructions.md"
    lines: list[str] = []
    lines.append("# Bảng ánh xạ mã vật tư — Giai đoạn 2 (quyết định A1-A)")
    lines.append("")
    lines.append("> **Cách trả lời:** điền cột `catalog_code` bằng **mã trong danh mục vật tư**.")
    lines.append("> Mỗi mã bảng kê chỉ map tới **một** mã danh mục.")
    lines.append("> Nếu hai mã bảng kê là cùng một vật tư thì cả hai dòng map về cùng một mã danh mục.")
    lines.append("")
    lines.append("## File cần điền")
    lines.append("")
    lines.append(
        f"1. **`mapping-priority-stocktake.csv`** — {len(priority_codes)} mã có trong biên bản "
        "kiểm kho 24/09. **Điền trước** (A1-A: ưu tiên 156 mã này)."
    )
    lines.append(
        f"2. **`mapping-rest.csv`** — {len(rest_codes)} mã chỉ có giao dịch, không có trong biên bản. "
        "Điền sau."
    )
    lines.append(
        "3. **`catalog-lookup.csv`** — danh mục vật tư để tra cứu (mã, tên, loại)."
    )
    lines.append("")
    lines.append("## Cột trong file cần điền")
    lines.append("")
    lines.append("| Cột | Ý nghĩa |")
    lines.append("|---|---|")
    lines.append("| `ledger_code` | Mã trong bảng kê nhập/xuất — **giữ nguyên** |")
    lines.append("| `catalog_code` | **Điền mã trong danh mục** (xem `catalog-lookup.csv`) |")
    lines.append("| `note` | Ghi chú nếu cần (VD: gộp mã trùng `TOLE1MM` ↔ `TOL1MM_1`) |")
    lines.append("")
    lines.append("## Cột tham khảo (không cần điền)")
    lines.append("")
    lines.append("| Cột | Ý nghĩa |")
    lines.append("|---|---|")
    lines.append("| `ten_vat_tu_bang_ke` | Tên vật tư trên bảng kê — giúp nhận diện nhanh |")
    lines.append("| `so_lượng_nhap` / `so_luong_xuat` | Tổng số lượng phát sinh trong năm 2026 |")
    lines.append("| `ton_dau_bien_ban` | Tồn đầu theo biên bản kiểm kho (trống = cần đối chiếu) |")
    lines.append("| `ton_cuoi_bien_ban` | Tồn cuối theo biên bản kiểm kho |")
    lines.append("| `thuc_kiem` | Số thực kiểm tại kho ngày 24/09/2026 |")
    lines.append("")
    lines.append("## Sau khi BA điền xong")
    lines.append("")
    lines.append("Lưu file đã điền vào `qa/data/mapping.csv`, rồi chạy:")
    lines.append("")
    lines.append("```bash")
    lines.append("python qa/build-import-plan.py --mapping qa/data/mapping.csv")
    lines.append("```")
    lines.append("")
    lines.append("> **DỪNG** — chưa ghi gì vào database.")
    lines.append("")
    md_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Đã ghi: {md_path}")

    print()
    print("DỪNG — chưa ghi gì vào database.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
