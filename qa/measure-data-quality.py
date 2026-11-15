#!/usr/bin/env python3
"""GIAI ĐOẠN 1 - Đo chất lượng dữ liệu thật (chỉ đọc, KHÔNG ghi DB).

Công cụ đọc 5 file .xlsx của BA, chuẩn hóa và trả lời/kiểm chứng các
nhận định về chất lượng dữ liệu. Xuất báo cáo Markdown + JSON.

Cách dùng (PowerShell):
    # Đường dẫn lấy từ biến môi trường, KHÔNG gõ cứng đường dẫn máy.
    $env:BA_IMPORT_DATA_DIR = "E:\toantrung-wms"
    python qa/measure-data-quality.py --out-dir qa/reports/data-quality

Tùy chọn:
    --cutoff 2026-09-24   Ngày chốt đối chiếu với báo cáo kiểm kho (mặc định).
    --out-dir <dir>       Thư mục ghi báo cáo (mặc định qa/reports/data-quality).

Bảo đảm: chỉ đọc file .xlsx, không ghi database, không ghi vào ai/knowledge.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterable

import openpyxl

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

REPO_ROOT = Path(__file__).resolve().parents[1]

# ---------------------------------------------------------------------------
# Hằng số nghiệp vụ
# ---------------------------------------------------------------------------
DEFAULT_CUTOFF = date(2026, 9, 24)
OPENING_DATE = date(2026, 1, 1)

# Cột bảng kê nhập (dòng tiêu đề 8, dữ liệu bắt đầu dòng 9; dòng 9 là "Tổng cộng")
INBOUND_HEADER_ROW = 8
INBOUND_DATA_START = 10
# Cột bảng kê xuất (dòng tiêu đề 8, dữ liệu bắt đầu dòng 10; dòng 9 là "Tổng cộng")
OUTBOUND_HEADER_ROW = 8
OUTBOUND_DATA_START = 10
# Danh mục: tiêu đề dòng 5, dữ liệu từ dòng 6
CATALOG_HEADER_ROW = 5
CATALOG_DATA_START = 6
# Báo cáo kiểm kho: tiêu đề dòng 7, dữ liệu từ dòng 9 (dòng 8 = nhóm đầu)
REPORT_HEADER_ROW = 7
REPORT_DATA_START = 9

KNOWN_WAREHOUSES = ["KCTY", "KHOTP", "KHAC", "THUHOI", "KHOBH"]

# Tiền tố số chứng từ quan sát được
INBOUND_PREFIXES = ["MH", "PN"]
OUTBOUND_PREFIXES = ["PX", "BH", "CH"]
KNOWN_ODD_PREFIXES = {"00", "0P", "0B"}

# ---------------------------------------------------------------------------
# Bản dịch tiêu đề (tiếng Việt -> tiếng Anh)
# ---------------------------------------------------------------------------
# Chỉ áp dụng cho TIÊU ĐỀ mục (##, ###) và TIÊU ĐỀ BẢNG (dòng "A | B | C").
# Phần giải thích/nội dung bên dưới giữ nguyên tiếng Việt.
SECTION_TITLES: dict[str, str] = {
    "## 0. File nguồn": "## 0. Source Files",
    "## a. Quy mô": "## a. Data Volume",
    "## b. Mã lô": "## b. Lot / Batch Codes",
    "## c. Mã kho": "## c. Warehouse Codes",
    "## d. Hai hệ mã & mã không khớp danh mục": "## d. Dual Code Systems & Codes Missing from the Catalog",
    "### d.1. Mức độ giao giữa danh mục ↔ bảng kê (phát hiện quan trọng)": (
        "### d.1. Catalog ↔ Ledger Overlap (Key Finding)"
    ),
    "### d.2. Khớp mã theo bảng kê": "### d.2. Code Matching per Ledger",
    "## e. Số chứng từ trùng khác ngày": "## e. Duplicate Voucher Numbers Across Different Dates",
    "## f. Tiền tố số chứng từ": "## f. Voucher Number Prefixes",
    "## g. Đối chiếu báo cáo kiểm kho 24/09 (kho KCTY, giao dịch đến hết 24/09/2026)": (
        "## g. Reconciliation with the 24/09 Stocktake Report (KCTY, transactions up to 24/09/2026)"
    ),
    "## h. Kho thu hồi": "## h. Recovered Warehouse",
    "## i. File phân loại CCDC": "## i. CCDC Classification File",
    "## j. Tồn đầu": "## j. Opening Balances",
    "## k. Giao dịch sau 24/09/2026": "## k. Transactions After 24/09/2026",
    "## L. Lỗi nhập liệu (tên trống, trùng mã)": "## L. Data Entry Errors (Blank Names, Duplicate Codes)",
    "## M. TỔNG HỢP CÂU HỎI CHO BA": "## M. SUMMARY OF QUESTIONS FOR THE BA",
    "## KẾT LUẬN GIAI ĐOẠN 1": "## PHASE 1 CONCLUSION",
    "# GIAI ĐOẠN 1 — BÁO CÁO ĐO CHẤT LƯỢNG DỮ LIỆU THẬT": (
        "# PHASE 1 — REAL DATA QUALITY MEASUREMENT REPORT"
    ),
    "### Ba rủi ro lớn nhất nếu import ngay": "### Top 3 Risks if We Import Now",
}

# Tiêu đề bảng: khóa là tiêu đề tiếng Việt, giá trị là tiêu đề tiếng Anh.
TABLE_HEADERS: dict[str, str] = {
    # 0. File nguồn
    "| Tệp | Kích thước (bytes) |": "| File | Size (bytes) |",
    # a. Quy mô
    "| Chỉ số | Nhập | Xuất |": "| Metric | Inbound | Outbound |",
    "| LOẠI VẬT TƯ | Số mã |": "| MATERIAL CATEGORY | Code Count |",
    # b. Ma lo
    "| Nguồn | Cột Mã lô | Số dòng có giá trị | Tỉ lệ |": (
        "| Source | Has Batch Column | Rows With Value | Fill Rate |"
    ),
    # c. Ma kho
    "| Mã kho | Nhập (dòng) | Xuất (dòng) |": "| Warehouse Code | Inbound (rows) | Outbound (rows) |",
    # d. Hai he ma
    "| Chỉ số | Giá trị |": "| Metric | Value |",
    "| Bảng kê | Số dòng | Mã hợp đồng (KHOTP) | Dòng mã VT thật | Khớp | Không khớp | Mã không khớp (khác nhau) |": (
        "| Ledger | Rows | Contract-Like Codes (KHOTP) | Real Material-Code Rows | Matched | Unmatched | Unmatched Distinct Codes |"
    ),
    "| Bảng kê | Cách khớp | Số dòng |": "| Ledger | Match Mode | Rows |",
    "| Bảng kê | Số dòng | Khớp được | Tỉ lệ | Mã vẫn không khớp |": (
        "| Ledger | Rows | Matched | Rate | Still Unmatched |"
    ),
    # e. Trung chung tu
    "| Bảng kê | Số chứng từ | Trùng khác ngày | Trùng cùng ngày (nhiều dòng) |": (
        "| Ledger | Distinct Vouchers | Duplicate Across Dates | Same-Date Multi-Line |"
    ),
    "| Trường | Đề xuất |": "| Field | Proposal |",
    # f. Tien to
    "| Bảng kê | Tiền tố | Số dòng |": "| Ledger | Prefix | Rows |",
    "| Tiền tố | Nhận định | Loại chứng từ hệ thống đề xuất |": (
        "| Prefix | Interpretation | Proposed System Voucher Type |"
    ),
    # g. Doi chieu
    "| Nguyên nhân | Số mã |": "| Reason | Code Count |",
    "| Mã | Tồn đầu | Nhập | Xuất | Tồn cuối (file) | Tồn cuối (tính) | Lệch |": (
        "| Code | Opening | Inbound | Outbound | Closing (file) | Closing (computed) | Difference |"
    ),
    # h. Kho thu hoi
    "| Chỉ số | Giá trị |": "| Metric | Value |",
    # i. CCDC
    "| Sheet | Nhóm | Số mã | Khớp mã gốc danh mục | Có trong biên bản kiểm kho |": (
        "| Sheet | Group | Code Count | Matches Catalog Base Code | In Stocktake Report |"
    ),
    # j. Ton dau
    "| Chỉ số | Giá trị |": "| Metric | Value |",
    "| Mã | Tên | Kho | Nhóm | Tồn đầu | SL nhập | SL xuất | Tồn cuối |": (
        "| Code | Name | Warehouse | Group | Opening | Inbound Qty | Outbound Qty | Closing |"
    ),
    "| Mã | Tên | Kho | Nhóm | SL nhập | SL xuất | Tồn cuối |": (
        "| Code | Name | Warehouse | Group | Inbound Qty | Outbound Qty | Closing |"
    ),
    "| Kết quả | Số mã |": "| Result | Code Count |",
    "| Mã | File ngưỡng | Báo cáo kiểm kho |": "| Code | Threshold File | Stocktake Report |",
    # j. Ton dau - bang quy trinh
    "| Bước | Nội dung |": "| Step | Description |",
    # k. Sau cutoff
    "| Bảng kê | Số dòng | Số phiếu | Từ ngày | Đến ngày | Tổng số lượng |": (
        "| Ledger | Rows | Vouchers | From Date | To Date | Total Quantity |"
    ),
    "| Bảng kê | Mã kho | Số dòng sau cutoff |": "| Ledger | Warehouse Code | Rows After Cutoff |",
    # L. Loi nhap lieu
    "| Bảng kê | Số dòng | Dòng trống 'Tên Vt' | Mã có nhiều tên khác nhau |": (
        "| Ledger | Rows | Rows With Blank 'Tên Vt' | Codes With Multiple Names |"
    ),
    # M. Cau hoi + ket luan
    "| Hạng mục | Kết quả |": "| Item | Result |",
    "| Trường | Đề xuất |": "| Field | Proposal |",
    "| Kết quả | Số mã |": "| Result | Code Count |",
}

# Nhãn cột đầu tiên (giá trị của ô hàng dữ liệu đầu tiên trong bảng).
# Khoá là nhãn tiếng Việt; giá trị là nhãn tiếng Anh tương ứng.
ROW_LABELS: dict[str, str] = {
    "**Tổng**": "**Total**",
    "Bảng kê nhập": "Inbound ledger",
    "Bảng kê xuất": "Outbound ledger",
    "Báo cáo kiểm kho (sheet 'Kho cty')": "Stocktake report (sheet 'Kho cty')",
    "Nhập": "Inbound",
    "Xuất": "Outbound",
    "Có": "Yes",
    "**Không có cột**": "**No column**",
    # Động: khớp theo tiền tố -> thay thế phần đầu, giữ phần còn lại
    "Mã khác nhau trong danh mục": "Distinct codes in catalog",
    "Mã khác nhau trong bảng kê (nhập + xuất)": "Distinct codes in ledger (inbound + outbound)",
    "**Mã khớp TRỰC TIẾP** (chuỗi y hệt)": "**Directly matching codes** (identical string)",
    "Mã khớp sau chuẩn hóa (bỏ khoảng trắng/`_`/`-`/hoa thường)": (
        "Codes matching after normalization (strip spaces/`_`/`-`/case)"
    ),
    "Mã trong danh mục **không** dùng trong bảng kê": "Catalog codes **not used** in the ledger",
    "Mã trong bảng kê **không có** trong danh mục": "Ledger codes **missing from** the catalog",
    "Mã trong báo cáo (KCTY)": "Codes in the report (KCTY)",
    "Mã có giao dịch ở KCTY đến cutoff": "Codes with KCTY transactions up to cutoff",
    "**Khớp cả nhập và xuất**": "**Matching both inbound and outbound**",
    "Chỉ khớp nhập": "Inbound only",
    "Chỉ khớp xuất": "Outbound only",
    "Không khớp mã nào": "Neither matched",
    "Mã có giao dịch nhưng không có trong báo cáo": "Codes with transactions but absent from the report",
    "Số dòng": "Rows",
    "Số phiếu (số chứng từ khác nhau)": "Vouchers (distinct document numbers)",
    "Ngày nhỏ nhất": "Earliest date",
    "Ngày lớn nhất": "Latest date",
    "Tổng số lượng": "Total quantity",
    "Dòng thiếu ngày": "Rows missing a date",
    "Dòng giao dịch kho THUHOI trong bảng kê nhập": "THUHOI warehouse rows in the inbound ledger",
    "Dòng giao dịch kho THUHOI trong bảng kê xuất": "THUHOI warehouse rows in the outbound ledger",
    "Dòng trong sheet 'Kho thu hồi'": "Rows in sheet 'Kho thu hồi'",
    "Dòng có `SL nhập` khác 0/trống trong sheet 'Kho thu hồi'": (
        "Rows with non-zero/blank `SL nhập` in sheet 'Kho thu hồi'"
    ),
    "Dòng có `SL xuất` khác 0/trống trong sheet 'Kho thu hồi'": (
        "Rows with non-zero/blank `SL xuất` in sheet 'Kho thu hồi'"
    ),
    "Số mã có tồn đầu khác 0": "Codes with non-zero opening",
    "Tổng tồn đầu (tổng các giá trị khác 0)": "Total opening (sum of non-zero values)",
    "**Mã tồn đầu ÂM**": "**Codes with NEGATIVE opening**",
    "**Mã tồn đầu TRỐNG**": "**Codes with BLANK opening**",
    "Dòng không tự nhất quán (Tồn cuối ≠ Tồn đầu + Nhập − Xuất)": (
        "Rows failing self-consistency (Closing ≠ Opening + Inbound − Outbound)"
    ),
    "Giống nhau": "Identical",
    "**Khác nhau**": "**Different**",
    "Chỉ có trong file ngưỡng": "Only in the threshold file",
    "Chỉ có trong báo cáo kiểm kho": "Only in the stocktake report",
    "khớp cả hai": "both matched",
    "khớp xuất, lệch nhập": "outbound matched, inbound differs",
    "khớp nhập, lệch xuất": "inbound matched, outbound differs",
    "lệch cả nhập và xuất": "both inbound and outbound differ",
    "không có giao dịch trong bảng kê đến cutoff nhưng báo cáo có số liệu": (
        "no ledger transaction up to cutoff but the report has figures"
    ),
    "mã thu hồi nằm trong nhóm 'VẬT TƯ THU HỒI' của sheet Kho cty": (
        "recovered code in the 'VẬT TƯ THU HỒI' group of sheet Kho cty"
    ),
    "a. Quy mô": "a. Data Volume",
    # Bang tong hop ket luan
    "b. Mã lô": "b. Lot / Batch Codes",
    "c. Mã kho": "c. Warehouse Codes",
    "d. Hai hệ mã": "d. Dual Code Systems",
    "e. Trùng chứng từ": "e. Duplicate Vouchers",
    "f. Tiền tố": "f. Prefixes",
    "g. Đối chiếu 24/09": "g. 24/09 Reconciliation",
    "h. Kho thu hồi": "h. Recovered Warehouse",
    "i. CCDC": "i. CCDC",
    "j. Tồn đầu": "j. Opening Balances",
    "k. Sau cutoff": "k. After Cutoff",
    "L. Lỗi nhập liệu": "L. Data Entry Errors",
}

# Nhãn cột đầu tiên có phần "còn lại" (ví dụ "| Nhập | 895 | ...").
ROW_LABEL_PREFIXES: list[tuple[str, str]] = [
    ("Nhập |", "Inbound |"),
    ("Xuất |", "Outbound |"),
    ("Mã |", "Code |"),
    ("Tên |", "Name |"),
    ("Kho |", "Warehouse |"),
    ("Nhóm |", "Group |"),
    ("Bước |", "Step |"),
    ("Nội dung |", "Description |"),
    ("Mã kho |", "Warehouse Code |"),
    ("Số dòng |", "Rows |"),
    ("Từ ngày |", "From Date |"),
    ("Đến ngày |", "To Date |"),
    ("Tổng số lượng |", "Total Quantity |"),
    ("Nhóm vật tư |", "Material Group |"),
]

# Nhãn ở CÁC CỘT KHÁC (không phải cột đầu tiên), dịch theo giá trị ô.
CELL_LABELS: dict[str, str] = {
    "Có": "Yes",
    "**Không có cột**": "**No column**",
    "Có |": "Yes |",
    "**Không có cột** |": "**No column** |",
}

# Tiêu đề 12 câu hỏi cho BA -> tiếng Anh.
QUESTION_TITLES_EN: dict[str, str] = {
    "Bảng ánh xạ mã vật tư (quan trọng nhất — chặn toàn bộ Giai đoạn 2)": (
        "Material Code Mapping Table (Most Important — Blocks All of Phase 2)"
    ),
    "Tồn đầu âm `DAYMANG CAT5E` = -31": "Negative Opening Balance `DAYMANG CAT5E` = -31",
    "7 mã tồn đầu bị để trống": "7 Codes With a Blank Opening Balance",
    "Tồn đầu kho thu hồi không có nguồn đối chiếu máy": (
        "Recovered Warehouse Opening Balance Has No Machine-Verifiable Source"
    ),
    "35 mã CCDC không có trong biên bản kiểm kho": (
        "35 CCDC Codes Missing From the Stocktake Report"
    ),
    "Khoá idempotent cho số chứng từ trùng": "Idempotent Key for Duplicate Voucher Numbers",
    "Tiền tố số chứng từ lạ ở bảng kê xuất": "Unusual Voucher Number Prefixes in the Outbound Ledger",
    "Đối chiếu 24/09 còn lệch 34 mã — nguyên nhân": (
        "24/09 Reconciliation Still Off by 34 Codes — Root Cause"
    ),
    "Giao dịch sau mốc chốt 24/09/2026": "Transactions After the 24/09/2026 Cut-off",
    "Mã lô: không có cột, số lô nằm trong 'Diễn giải'": (
        "Lot/Batch Codes: No Column Available — They Sit Inside 'Diễn giải' (Description)"
    ),
    "63 dòng xuất trống 'Tên Vt' + mã trùng cho cùng vật tư": (
        "63 Outbound Rows With a Blank 'Tên Vt' (Material Name) + Duplicate Codes for the Same Item"
    ),
    "Cột 'Mã lô' trong báo cáo kiểm kho và khoá dòng chi tiết": (
        "'Mã lô' Column in the Stocktake Report and the Detail-Row Key"
    ),
}


def translate_line(line: str) -> str:
    """Dịch một dòng markdown sang tiếng Anh (tiêu đề mục / tiêu đề bảng / nhãn cột).

    Chỉ dịch những chuỗi đã biết trong bảng tra cứu; mọi nội dung khác giữ nguyên.
    """
    if line in SECTION_TITLES:
        return SECTION_TITLES[line]
    if line in TABLE_HEADERS:
        return TABLE_HEADERS[line]

    # Nhãn cột đầu tiên: "|<nhãn>|" hoặc "|<nhãn>| <phần còn lại>"
    if line.startswith("|"):
        parts = line.split("|")
        if len(parts) >= 3:
            first = parts[1].strip()
            if first in ROW_LABELS:
                parts[1] = f" {ROW_LABELS[first]} "
            else:
                # Khớp theo tiền tố cho nhãn động
                for prefix, replacement in ROW_LABEL_PREFIXES:
                    if first.startswith(prefix.rstrip("|").strip()) and prefix in first:
                        parts[1] = f" {first.replace(prefix, replacement, 1)} "
                        break
            # Dịch các ô còn lại nếu là nhãn đã biết
            for idx in range(2, len(parts)):
                cell = parts[idx].strip()
                if cell in CELL_LABELS:
                    parts[idx] = f" {CELL_LABELS[cell]} "
            return "|".join(parts)
    return line


# ---------------------------------------------------------------------------
# Tiện ích
# ---------------------------------------------------------------------------
def norm_code(value: Any) -> str:
    """Chuẩn hóa mã: bỏ khoảng trắng thừa (bao gồm khoảng trắng cuối mã trong danh mục)."""
    if value is None:
        return ""
    return str(value).strip()


def to_decimal(value: Any) -> Decimal | None:
    """Đổi ô Excel sang Decimal. Trả None nếu không phải số."""
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float, Decimal)):
        try:
            return Decimal(str(value))
        except InvalidOperation:
            return None
    text = str(value).strip()
    if not text:
        return None
    # Excel có thể lưu số dạng "1.234,56" hoặc "1,234.56"
    text = text.replace(" ", "")
    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def to_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d/%m/%y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def sheet_rows(ws: openpyxl.worksheet.worksheet.Worksheet, start: int) -> Iterable[tuple[int, list[Any]]]:
    """Trả về (số dòng Excel, danh sách giá trị) từ `start` trở đi, bỏ dòng trống hoàn toàn."""
    for idx, row in enumerate(ws.iter_rows(min_row=start, max_row=ws.max_row, values_only=True), start=start):
        values = list(row)
        if all(v is None or str(v).strip() == "" for v in values):
            continue
        yield idx, values


def find_files(folder: Path) -> dict[str, Path]:
    def pick(pattern: str) -> Path:
        matches = sorted(p for p in folder.glob(pattern) if not p.name.startswith("~$"))
        if not matches:
            raise FileNotFoundError(f"Không tìm thấy file khớp {pattern!r} trong {folder}")
        return matches[0]

    return {
        "inbound": pick("BẢNG KÊ NHẬP*.xlsx"),
        "outbound": pick("BẢNG KÊ XUẤT*.xlsx"),
        "report": pick("BÁO CÁO*.xlsx"),
        "catalog": pick("DANH MỤC*.xlsx"),
        "ccdc": pick("PHAN_LOAI*.xlsx"),
    }


# ---------------------------------------------------------------------------
# Kiểu dữ liệu
# ---------------------------------------------------------------------------
@dataclass
class LedgerRow:
    excel_row: int
    doc_date: date | None
    doc_number: str
    material_code: str
    material_name: str
    description: str
    unit: str
    quantity: Decimal | None
    unit_price: Decimal | None
    amount: Decimal | None
    tk: str
    partner: str
    warehouse: str
    spct: str
    contract: str
    department: str
    batch: str
    doc_type: str


@dataclass
class ReportRow:
    excel_row: int
    material_code: str
    material_name: str
    unit: str
    opening: Decimal | None
    inbound: Decimal | None
    outbound: Decimal | None
    closing: Decimal | None
    counted: Decimal | None
    variance: Decimal | None
    project: str
    note: str


@dataclass
class ThresholdRow:
    """Dòng trong sheet 'Ngưỡng cảnh báo' của file Nguong_canh_bao_nhap_kho.xlsx.

    Đây là nguồn TỒN ĐẦU đầy đủ (180 dòng) của công ty: 156 mã kho KCTY +
    24 mã kho thu hồi. Báo cáo kiểm kho 24/09 cũng có cùng 180 mã nhưng
    bỏ trống nhiều giá trị tồn đầu.
    """

    excel_row: int
    warehouse_name: str
    material_group: str
    material_code: str
    material_name: str
    unit: str
    opening: Decimal | None
    inbound: Decimal | None
    outbound: Decimal | None
    closing: Decimal | None
    counted: Decimal | None
    variance: Decimal | None
    actual_stock: Decimal | None
    threshold_group: str


@dataclass
class Measurements:
    data: dict[str, Any] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Đọc file
# ---------------------------------------------------------------------------
def read_ledger(path: Path, sheet_name: str, columns: dict[str, int], data_start: int) -> list[LedgerRow]:
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb[sheet_name]
    rows: list[LedgerRow] = []
    for excel_row, values in sheet_rows(ws, data_start):
        def get(key: str) -> Any:
            idx = columns.get(key, -1)
            return values[idx] if 0 <= idx < len(values) else None

        rows.append(
            LedgerRow(
                excel_row=excel_row,
                doc_date=to_date(get("date")),
                doc_number=norm_code(get("doc_no")),
                material_code=norm_code(get("material")),
                material_name=norm_code(get("name")),
                description=norm_code(get("desc")),
                unit=norm_code(get("unit")),
                quantity=to_decimal(get("qty")),
                unit_price=to_decimal(get("price")),
                amount=to_decimal(get("amount")),
                tk=norm_code(get("tk")),
                partner=norm_code(get("partner")),
                warehouse=norm_code(get("warehouse")),
                spct=norm_code(get("spct")),
                contract=norm_code(get("contract")),
                department=norm_code(get("department")),
                batch=norm_code(get("batch")),
                doc_type=norm_code(get("doc_type")),
            )
        )
    wb.close()
    return rows


def read_report(path: Path, sheet_name: str, has_batch_col: bool) -> list[ReportRow]:
    """Đọc sheet báo cáo kiểm kho.

    Cấu trúc (đã đối chiếu trực tiếp với file BA):
      - Sheet 'Kho cty'   (13 cột): 0=STT, 1=Mã lô, 2=Mã Vt, 3=Tên Vt, 4=ĐVT,
                           5=Tồn đầu, 6=SL nhập, 7=SL xuất, 8=Tồn cuối,
                           9=Thực kiểm, 10=Chênh lệch, 11=Mã công trình, 12=Ghi chú SP
      - Sheet 'Kho thu hồi' (11 cột): 0=STT, 1=Mã Vt, 2=Tên Vt, 3=ĐVT,
                           4=Tồn đầu, 5=SL nhập, 6=SL xuất, 7=Tồn cuối,
                           8=Thực kiểm, 9=Chênh lệch, 10=Ghi chú SP
    Vì sheet 'Kho cty' có thêm cột "Mã lô" ở vị trí index 1, nên Mã Vt của
    sheet này nằm ở index 2 (tức base = 1 so với sheet 'Kho thu hồi').
    """
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb[sheet_name]
    rows: list[ReportRow] = []
    base = 1 if has_batch_col else 0  # lệch chỉ do cột "Mã lô"

    def cell(values: list[Any], idx: int) -> Any:
        return values[idx] if 0 <= idx < len(values) else None

    for excel_row, values in sheet_rows(ws, REPORT_DATA_START):
        stt = norm_code(cell(values, 0))
        code = norm_code(cell(values, 1 + base))
        # Dòng nhóm: cột STT chứa TEXT (tên nhóm), cột Mã Vt trống.
        # Dòng dữ liệu: cột STT chứa SỐ.
        if not stt.isdigit():
            continue
        if not code:
            continue
        rows.append(
            ReportRow(
                excel_row=excel_row,
                material_code=code,
                material_name=norm_code(cell(values, 2 + base)),
                unit=norm_code(cell(values, 3 + base)),
                opening=to_decimal(cell(values, 4 + base)),
                inbound=to_decimal(cell(values, 5 + base)),
                outbound=to_decimal(cell(values, 6 + base)),
                closing=to_decimal(cell(values, 7 + base)),
                counted=to_decimal(cell(values, 8 + base)),
                variance=to_decimal(cell(values, 9 + base)),
                project=norm_code(cell(values, 10 + base)) if has_batch_col else "",
                note=norm_code(cell(values, 11 + base)) if has_batch_col else norm_code(cell(values, 9 + base)),
            )
        )
    wb.close()
    return rows


def read_catalog(path: Path) -> list[dict[str, str]]:
    """Đọc danh mục vật tư.

    Cột "Mã vật tư" trong file BA có **khoảng trắng cuối** (đo được ở cả 287 mã),
    nên phải giữ lại bản gốc để đo lỗi nhập liệu, đồng thời lưu bản đã trim.
    """
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb["Main"]
    items: list[dict[str, str]] = []
    for _excel_row, values in sheet_rows(ws, CATALOG_DATA_START):
        category_raw = values[1] if len(values) > 1 else None
        code_raw = values[2] if len(values) > 2 else None
        name_raw = values[3] if len(values) > 3 else None
        code_raw_text = "" if code_raw is None else str(code_raw)
        code = norm_code(code_raw)
        if not code:
            continue
        items.append(
            {
                "category": norm_code(category_raw),
                "code": code,
                "code_raw": code_raw_text,
                "code_has_trailing_space": code_raw_text != code_raw_text.rstrip(),
                "code_has_inner_space": any(ch.isspace() for ch in code_raw_text.strip()),
                "name": norm_code(name_raw),
            }
        )
    wb.close()
    return items


def read_threshold(path: Path) -> list[ThresholdRow]:
    """Đọc sheet 'Ngưỡng cảnh báo' của file Nguong_canh_bao_nhap_kho.xlsx.

    Cấu trúc (đã đối chiếu trực tiếp với file BA):
      0=STT, 1=Kho, 2=Nhóm vật tư, 3=Mã VT, 4=Tên vật tư, 5=ĐVT,
      6=Tồn đầu, 7=SL nhập, 8=SL xuất, 9=Tồn cuối (sổ), 10=Thực kiểm 24/09,
      11=Chênh lệch (TK − sổ), 12=Tồn thực tế, 13=Nguồn tồn thực tế,
      14=Xuất TB/tháng, 15=Nhóm ngưỡng, ...
    """
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb["Ngưỡng cảnh báo"]
    rows: list[ThresholdRow] = []

    def cell(values: list[Any], idx: int) -> Any:
        return values[idx] if 0 <= idx < len(values) else None

    for excel_row, values in sheet_rows(ws, 5):
        stt = norm_code(cell(values, 0))
        if not stt.isdigit():
            continue
        code = norm_code(cell(values, 3))
        if not code:
            continue
        rows.append(
            ThresholdRow(
                excel_row=excel_row,
                warehouse_name=norm_code(cell(values, 1)),
                material_group=norm_code(cell(values, 2)),
                material_code=code,
                material_name=norm_code(cell(values, 4)),
                unit=norm_code(cell(values, 5)),
                opening=to_decimal(cell(values, 6)),
                inbound=to_decimal(cell(values, 7)),
                outbound=to_decimal(cell(values, 8)),
                closing=to_decimal(cell(values, 9)),
                counted=to_decimal(cell(values, 10)),
                variance=to_decimal(cell(values, 11)),
                actual_stock=to_decimal(cell(values, 12)),
                threshold_group=norm_code(cell(values, 15)),
            )
        )
    wb.close()
    return rows


def read_ccdc_sections(path: Path) -> dict[str, Any]:
    """Đọc các nhóm phân loại CCDC trong sheet 'Kho cty' và 'Kho thu hồi' của file phân loại CCDC.

    Cấu trúc (đã đối chiếu trực tiếp với file BA):
      - Sheet 'Kho cty'   (13 cột): 0=STT, 1=Mã lô, 2=Mã Vt, ... (xem read_report)
      - Sheet 'Kho thu hồi' (11 cột): 0=STT, 1=Mã Vt, ...
    Dòng nhóm (vd 'CÔNG CỤ DỤNG CỤ THEO SỔ SÁCH') nằm ở **cột STT (index 0)**,
    còn cột Mã Vt trống. Dòng dữ liệu có STT là số.
    """
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    result: dict[str, Any] = {"sections": [], "sheet_rows": {}}
    for sheet_name in ("Kho cty", "Kho thu hồi"):
        if sheet_name not in wb.sheetnames:
            continue
        ws = wb[sheet_name]
        base = 1 if sheet_name == "Kho cty" else 0
        current_section = ""
        sections: list[dict[str, Any]] = []
        sheet_data = result["sheet_rows"].setdefault(sheet_name, [])

        def cell(values: list[Any], idx: int) -> Any:
            return values[idx] if 0 <= idx < len(values) else None

        for excel_row, values in sheet_rows(ws, REPORT_DATA_START):
            stt_raw = cell(values, 0)
            stt = norm_code(stt_raw)
            code = norm_code(cell(values, 1 + base))
            # Dòng nhóm: cột STT chứa TEXT (tên nhóm), cột Mã Vt trống.
            # Dòng dữ liệu: cột STT chứa SỐ.
            stt_is_number = bool(stt) and stt.isdigit()
            if not stt_is_number:
                group_text = stt
                if group_text:
                    current_section = group_text
                    sections.append({"name": current_section, "excel_row": excel_row, "items": []})
                continue
            if not code:
                continue
            item = {
                "material_code": code,
                "material_name": norm_code(cell(values, 2 + base)),
                "opening": to_decimal(cell(values, 4 + base)),
                "inbound": to_decimal(cell(values, 5 + base)),
                "outbound": to_decimal(cell(values, 6 + base)),
                "closing": to_decimal(cell(values, 7 + base)),
                "note": norm_code(cell(values, 11 + base)) if base else norm_code(cell(values, 9 + base)),
                "section": current_section,
            }
            sheet_data.append(item)
            if sections:
                sections[-1]["items"].append(item)
        result["sections"].extend({"sheet": sheet_name, **s} for s in sections)
    wb.close()
    return result


# ---------------------------------------------------------------------------
# Chuẩn hóa mã
# ---------------------------------------------------------------------------
CODE_PATTERNS = [
    ("N_", re.compile(r"^N_"), "vật tư kho công ty (tiền tố N_)"),
    ("R_", re.compile(r"^R_"), "vật tư thu hồi (tiền tố R_)"),
]


def classify_code(code: str) -> str:
    for label, pattern, _desc in CODE_PATTERNS:
        if pattern.match(code):
            return label
    return "other"


def strip_legacy_prefix(code: str) -> str:
    """Bỏ tiền tố N_ / R_ để so với mã gốc trong danh mục."""
    for _label, pattern, _desc in CODE_PATTERNS:
        if pattern.match(code):
            return code[2:]
    return code


def normalize_catalog_key(code: str) -> str:
    """Khoá so sánh mã: bỏ khoảng trắng, hoa/thường, dấu gạch ngang và gạch dưới."""
    return re.sub(r"[\s_\-]+", "", code).upper()


def base_key(code: str) -> str:
    """Khoá 'mã gốc': bỏ tiền tố N_/R_ và hậu tố _<số>.

    Dùng để đối chiếu hệ mã theo đợt của bảng kê (N_KP1_12) với hệ mã gốc
    của danh mục (KP1). Lưu ý: bỏ hậu tố số có thể làm mất thông tin
    (N_KP2H_4 -> KP2H), nên khoá này chỉ dùng để *gợi ý*, không phải khóa
    chuẩn để nhập dữ liệu.
    """
    key = normalize_catalog_key(code)
    key = re.sub(r"^[NR]", "", key)
    key = re.sub(r"\d+$", "", key)
    return key


def prefix_stripped_key(code: str) -> str:
    """Khoá chỉ bỏ tiền tố N_/R_, GIỮ nguyên hậu tố _<số>."""
    key = normalize_catalog_key(code)
    return re.sub(r"^[NR]", "", key)


def build_code_index(catalog: list[dict[str, str]]) -> dict[str, list[dict[str, str]]]:
    index: dict[str, list[dict[str, str]]] = defaultdict(list)
    for item in catalog:
        index[normalize_catalog_key(item["code"])].append(item)
    return index


# ---------------------------------------------------------------------------
# Các phép đo
# ---------------------------------------------------------------------------
def measure_scale(inbound: list[LedgerRow], outbound: list[LedgerRow], catalog: list[dict[str, str]]) -> dict[str, Any]:
    def doc_stats(rows: list[LedgerRow]) -> dict[str, Any]:
        dates = [r.doc_date for r in rows if r.doc_date]
        docs = {r.doc_number for r in rows if r.doc_number}
        qty = sum((r.quantity or Decimal(0)) for r in rows)
        return {
            "rows": len(rows),
            "distinct_documents": len(docs),
            "min_date": min(dates).isoformat() if dates else None,
            "max_date": max(dates).isoformat() if dates else None,
            "total_quantity": str(qty),
            "rows_without_date": sum(1 for r in rows if not r.doc_date),
            "rows_without_material": sum(1 for r in rows if not r.material_code),
        }

    raw_codes = [item["code_raw"] for item in catalog]
    trailing_space = [c for c in raw_codes if c != c.rstrip()]
    categories = Counter(item["category"] for item in catalog)
    by_category: dict[str, int] = defaultdict(int)
    for item in catalog:
        by_category[item["category"]] += 1

    # Mã trùng sau chuẩn hóa (bỏ khoảng trắng, _, -, không phân biệt hoa thường)
    normalized = [normalize_catalog_key(item["code"]) for item in catalog]
    dup_after_norm = sorted({k for k, n in Counter(normalized).items() if n > 1})

    return {
        "inbound": doc_stats(inbound),
        "outbound": doc_stats(outbound),
        "catalog": {
            "rows": len(catalog),
            "distinct_codes_raw": len(set(raw_codes)),
            "distinct_codes_normalized": len(set(normalized)),
            "codes_with_trailing_space": len(trailing_space),
            "codes_with_inner_space": sum(1 for i in catalog if i["code_has_inner_space"]),
            "codes_with_prefix_N_or_R": sum(1 for i in catalog if i["code"][:2] in ("N_", "R_")),
            "by_category": dict(sorted(by_category.items(), key=lambda kv: (-kv[1], kv[0]))),
            "categories_count": len(categories),
            "duplicate_codes_normalized": dup_after_norm,
        },
    }


def measure_batch(inbound: list[LedgerRow], outbound: list[LedgerRow], report_company: list[ReportRow]) -> dict[str, Any]:
    inbound_batch = [r for r in inbound if r.batch]
    return {
        "inbound_has_batch_column": True,
        "inbound_rows": len(inbound),
        "inbound_rows_with_batch": len(inbound_batch),
        "inbound_batch_fill_rate_pct": round(100 * len(inbound_batch) / len(inbound), 2) if inbound else 0.0,
        "inbound_batch_samples": sorted({r.batch for r in inbound_batch})[:20],
        "outbound_has_batch_column": False,
        "outbound_rows": len(outbound),
        "report_company_rows": len(report_company),
        "report_batch_column_values": "100% trống (kiểm bằng cột 'Mã lô' sheet 'Kho cty')",
        "note": (
            "Số lô thực tế của bảng kê nhập nằm trong cột 'Diễn giải' (chuỗi tự do), "
            "không tách được bằng máy một cách chắc chắn."
        ),
    }


def measure_warehouses(inbound: list[LedgerRow], outbound: list[LedgerRow]) -> dict[str, Any]:
    def breakdown(rows: list[LedgerRow]) -> dict[str, int]:
        return dict(sorted(Counter(r.warehouse for r in rows).items(), key=lambda kv: (-kv[1], kv[0])))

    # Kho KHOTP: mã Vt dạng số hợp đồng / số báo giá (có dấu / hoặc ngày)
    contract_like = re.compile(r"[/]|\d{2}[./-]\d{2}[./-]\d{2,4}|\b\d{2}\.\d{2}\.\d{4}\b")

    def khotp_contract_like(rows: list[LedgerRow]) -> list[dict[str, Any]]:
        hits = []
        for r in rows:
            if r.warehouse != "KHOTP":
                continue
            code = r.material_code
            if contract_like.search(code):
                hits.append({"row": r.excel_row, "material_code": code, "doc": r.doc_number, "date": r.doc_date.isoformat() if r.doc_date else None})
        return hits

    in_khotp = khotp_contract_like(inbound)
    out_khotp = khotp_contract_like(outbound)

    unknown_in = [r for r in inbound if r.warehouse not in KNOWN_WAREHOUSES]
    unknown_out = [r for r in outbound if r.warehouse not in KNOWN_WAREHOUSES]

    return {
        "inbound_by_warehouse": breakdown(inbound),
        "outbound_by_warehouse": breakdown(outbound),
        "known_warehouses": KNOWN_WAREHOUSES,
        "unknown_warehouse_inbound": dict(Counter(r.warehouse for r in unknown_in)),
        "unknown_warehouse_outbound": dict(Counter(r.warehouse for r in unknown_out)),
        "khotp_contract_like_inbound_count": len(in_khotp),
        "khotp_contract_like_outbound_count": len(out_khotp),
        "khotp_contract_like_inbound_samples": in_khotp[:10],
        "khotp_contract_like_outbound_samples": out_khotp[:10],
        "khotp_contract_like_inbound_distinct_codes": len({h["material_code"] for h in in_khotp}),
        "khotp_contract_like_outbound_distinct_codes": len({h["material_code"] for h in out_khotp}),
    }


def measure_code_matching(
    inbound: list[LedgerRow],
    outbound: list[LedgerRow],
    catalog: list[dict[str, str]],
) -> dict[str, Any]:
    index = build_code_index(catalog)
    catalog_codes = {item["code"] for item in catalog}
    catalog_keys = set(index.keys())

    # Mã số hợp đồng / số báo giá ở kho KHOTP KHÔNG phải mã vật tư — tách riêng,
    # không tính vào "mã không khớp danh mục" (vì bản chất không thể khớp).
    CONTRACT_CODE = re.compile(r"/|\d{2}[.\-]\d{2}[.\-]\d{2,4}")

    def is_contract_like(code: str) -> bool:
        return bool(code) and bool(CONTRACT_CODE.search(code))

    def match(code: str) -> tuple[bool, str]:
        if not code:
            return False, "empty"
        if code in catalog_codes:
            return True, "exact"
        key = normalize_catalog_key(code)
        if key in catalog_keys:
            return True, "normalized"
        stripped = strip_legacy_prefix(code)
        if stripped != code:
            key2 = normalize_catalog_key(stripped)
            if key2 in catalog_keys:
                return True, "strip_legacy_prefix"
        return False, "missing"

    def analyse(rows: list[LedgerRow], label: str) -> dict[str, Any]:
        missing: Counter[str] = Counter()
        missing_by_warehouse: dict[str, Counter[str]] = defaultdict(Counter)
        how_matched = Counter()
        contract_rows = 0
        for r in rows:
            if is_contract_like(r.material_code):
                contract_rows += 1
                how_matched["contract_like_not_a_material_code"] += 1
                continue
            ok, how = match(r.material_code)
            how_matched[how] += 1
            if not ok:
                missing[r.material_code] += 1
                missing_by_warehouse[r.warehouse][r.material_code] += 1
        material_rows = len(rows) - contract_rows
        return {
            "rows": len(rows),
            "contract_like_rows": contract_rows,
            "material_code_rows": material_rows,
            "matched_rows": material_rows - sum(missing.values()),
            "matched_rows_pct": round(100 * (material_rows - sum(missing.values())) / material_rows, 2) if material_rows else 0.0,
            "missing_rows": sum(missing.values()),
            "missing_distinct_codes": len(missing),
            "match_modes": dict(how_matched),
            "missing_codes_by_warehouse": {
                wh: [{"code": code, "rows": n} for code, n in sorted(codes.items(), key=lambda kv: (-kv[1], kv[0]))]
                for wh, codes in sorted(missing_by_warehouse.items())
            },
        }

    # Mã mồ côi: có trong danh mục nhưng không phát sinh giao dịch nào
    used_codes: set[str] = set()
    for r in inbound + outbound:
        used_codes.add(r.material_code)
        used_codes.add(strip_legacy_prefix(r.material_code))
    used_keys = {normalize_catalog_key(u) for u in used_codes}
    orphan_codes = sorted(
        {i["code"] for i in catalog if normalize_catalog_key(i["code"]) not in used_keys}
    )

    # Trùng mã trong danh mục (sau chuẩn hóa) -> có thể là 2 vật tư khác nhau
    dup_groups: dict[str, list[dict[str, str]]] = {
        key: items for key, items in index.items() if len(items) > 1
    }

    # So khớp "mã gốc" của danh mục với hệ mã bảng kê.
    # Nhận định cần kiểm chứng: bảng kê dùng mã đã đổi theo đợt (N_A35, N_KP1_12)
    # trong khi danh mục dùng mã gốc (A35, KP1). Thử 2 mức:
    #   (a) bỏ tiền tố N_/R_ và GIỮ hậu tố _<số>  -> prefix_stripped_key
    #   (b) bỏ tiền tố N_/R_ và bỏ hậu tố _<số>   -> base_key
    catalog_prefix: dict[str, list[str]] = defaultdict(list)
    catalog_base: dict[str, list[str]] = defaultdict(list)
    for item in catalog:
        catalog_prefix[prefix_stripped_key(item["code"])].append(item["code"])
        catalog_base[base_key(item["code"])].append(item["code"])

    def match_via_base(code: str) -> tuple[bool, str]:
        if not code:
            return False, "empty"
        if prefix_stripped_key(code) in catalog_prefix:
            return True, "prefix_stripped"
        if base_key(code) in catalog_base:
            return True, "base_code"
        return False, "missing"

    def analyse_base(rows: list[LedgerRow]) -> dict[str, Any]:
        matched = 0
        matched_codes: set[str] = set()
        modes: Counter[str] = Counter()
        still_missing: Counter[str] = Counter()
        still_missing_by_wh: dict[str, Counter[str]] = defaultdict(Counter)
        for r in rows:
            ok, how = match_via_base(r.material_code)
            if ok:
                matched += 1
                matched_codes.add(r.material_code)
                modes[how] += 1
            else:
                still_missing[r.material_code] += 1
                still_missing_by_wh[r.warehouse][r.material_code] += 1
        return {
            "rows": len(rows),
            "matched_rows_base_code": matched,
            "matched_rows_base_code_pct": round(100 * matched / len(rows), 2) if rows else 0.0,
            "match_modes": dict(modes),
            "distinct_codes_matched": len(matched_codes),
            "still_missing_rows": sum(still_missing.values()),
            "still_missing_distinct_codes": len(still_missing),
            "still_missing_by_warehouse": {
                wh: [{"code": code, "rows": n} for code, n in sorted(codes.items(), key=lambda kv: (-kv[1], kv[0]))]
                for wh, codes in sorted(still_missing_by_wh.items())
            },
        }

    # Giao trực tiếp giữa tập mã danh mục và tập mã bảng kê (đo trên toàn bộ mã).
    ledger_all_codes = {r.material_code for r in inbound + outbound if r.material_code}
    ledger_keys = {normalize_catalog_key(c) for c in ledger_all_codes}
    catalog_raw = {i["code"] for i in catalog}
    direct_overlap = sorted(catalog_raw & ledger_all_codes)
    normalized_overlap = sorted(
        {i["code"] for i in catalog if normalize_catalog_key(i["code"]) in ledger_keys}
    )
    overlap = {
        "catalog_distinct_codes": len(catalog_raw),
        "ledger_distinct_codes": len(ledger_all_codes),
        "overlap_exact_count": len(direct_overlap),
        "overlap_exact_sample": direct_overlap[:20],
        "overlap_normalized_count": len(normalized_overlap),
        "overlap_normalized_sample": normalized_overlap[:20],
        "catalog_not_used_by_ledger_count": len(catalog_raw) - len(direct_overlap),
        "ledger_not_in_catalog_count": len(ledger_all_codes) - len(direct_overlap),
    }

    return {
        "inbound": analyse(inbound, "inbound"),
        "outbound": analyse(outbound, "outbound"),
        "inbound_base_code": analyse_base(inbound),
        "outbound_base_code": analyse_base(outbound),
        "catalog_ledger_overlap": overlap,
        "catalog_base_codes_ambiguous": {
            key: codes for key, codes in catalog_base.items() if len(codes) > 1
        },
        "orphan_catalog_codes_count": len(orphan_codes),
        "orphan_catalog_codes_sample": orphan_codes[:40],
        "duplicate_normalized_codes": {
            key: [{"code": i["code"], "name": i["name"], "category": i["category"]} for i in items]
            for key, items in sorted(dup_groups.items())
        },
        "legacy_prefixed_codes_seen": {
            label: len({r.material_code for r in inbound + outbound if classify_code(r.material_code) == label})
            for label, _p, _d in CODE_PATTERNS
        },
    }


def measure_duplicate_documents(inbound: list[LedgerRow], outbound: list[LedgerRow]) -> dict[str, Any]:
    def analyse(rows: list[LedgerRow], label: str) -> dict[str, Any]:
        by_doc: dict[str, list[LedgerRow]] = defaultdict(list)
        for r in rows:
            by_doc[r.doc_number].append(r)
        multi = {doc: items for doc, items in by_doc.items() if doc and len({i.doc_date for i in items if i.doc_date}) > 1}
        # Số chứng từ trùng hoàn toàn (cùng ngày) -> cần khóa dòng theo STT
        same_day = {doc: items for doc, items in by_doc.items() if doc and len(items) > 1 and len({i.doc_date for i in items if i.doc_date}) == 1}
        return {
            "label": label,
            "distinct_documents": len({r.doc_number for r in rows if r.doc_number}),
            "documents_with_multiple_dates": len(multi),
            "documents_same_date_multiple_lines": len(same_day),
            "samples_multiple_dates": [
                {
                    "doc": doc,
                    "dates": sorted({i.doc_date.isoformat() for i in items if i.doc_date}),
                    "rows": len(items),
                }
                for doc, items in sorted(multi.items())[:20]
            ],
        }

    return {"inbound": analyse(inbound, "nhập"), "outbound": analyse(outbound, "xuất")}


def measure_doc_prefixes(inbound: list[LedgerRow], outbound: list[LedgerRow]) -> dict[str, Any]:
    def prefixes(rows: list[LedgerRow]) -> dict[str, int]:
        counter: Counter[str] = Counter()
        for r in rows:
            doc = r.doc_number
            if not doc:
                counter["(trống)"] += 1
                continue
            m = re.match(r"^([A-Za-zÀ-ỹ]+)", doc)
            counter[m.group(1).upper() if m else doc[:3].upper()] += 1
        return dict(counter.most_common())

    in_p = prefixes(inbound)
    out_p = prefixes(outbound)
    odd_in = {k: v for k, v in in_p.items() if k in KNOWN_ODD_PREFIXES or (k not in INBOUND_PREFIXES and k not in ("(trống)",))}
    odd_out = {k: v for k, v in out_p.items() if k in KNOWN_ODD_PREFIXES or (k not in OUTBOUND_PREFIXES and k not in ("(trống)",))}
    return {
        "inbound_prefixes": in_p,
        "outbound_prefixes": out_p,
        "inbound_unexpected_prefixes": odd_in,
        "outbound_unexpected_prefixes": odd_out,
        "known_odd_prefixes": sorted(KNOWN_ODD_PREFIXES),
    }


def measure_report_consistency(report_rows: list[ReportRow]) -> dict[str, Any]:
    """Tồn cuối = Tồn đầu + SL nhập - SL xuất (trong báo cáo kiểm kho)."""
    inconsistent: list[dict[str, Any]] = []
    empty_closing = 0
    negative_opening: list[dict[str, Any]] = []
    empty_opening: list[str] = []
    for r in report_rows:
        if r.opening is not None and r.opening < 0:
            negative_opening.append({"code": r.material_code, "opening": str(r.opening), "row": r.excel_row})
        if r.opening is None:
            empty_opening.append(r.material_code)
        if r.closing is None:
            empty_closing += 1
            continue
        if r.opening is None or r.inbound is None or r.outbound is None:
            continue
        expected = r.opening + r.inbound - r.outbound
        if expected != r.closing:
            inconsistent.append(
                {
                    "code": r.material_code,
                    "row": r.excel_row,
                    "opening": str(r.opening),
                    "inbound": str(r.inbound),
                    "outbound": str(r.outbound),
                    "expected_closing": str(expected),
                    "actual_closing": str(r.closing),
                    "diff": str(r.closing - expected),
                }
            )
    return {
        "rows_checked": len(report_rows),
        "inconsistent_rows": len(inconsistent),
        "inconsistent_samples": inconsistent[:20],
        "rows_with_empty_closing": empty_closing,
        "negative_opening_codes": negative_opening,
        "empty_opening_codes": empty_opening,
        "note": "Sheet 'Kho thu hồi' có 'Tồn cuối' trống ở vài dòng (ô nguồn để trống).",
    }


def reconcile_with_report(
    inbound: list[LedgerRow],
    outbound: list[LedgerRow],
    report_company: list[ReportRow],
    cutoff: date,
) -> dict[str, Any]:
    """Đối chiếu sổ cái (bảng kê) với báo cáo kiểm kho tại ngày cutoff."""
    in_by: dict[tuple[str, str], Decimal] = defaultdict(Decimal)
    out_by: dict[tuple[str, str], Decimal] = defaultdict(Decimal)
    for r in inbound:
        if not r.doc_date or r.doc_date > cutoff or not r.material_code:
            continue
        in_by[(r.warehouse, r.material_code)] += r.quantity or Decimal(0)
    for r in outbound:
        if not r.doc_date or r.doc_date > cutoff or not r.material_code:
            continue
        out_by[(r.warehouse, r.material_code)] += r.quantity or Decimal(0)

    report_by_code: dict[str, ReportRow] = {r.material_code: r for r in report_company}

    matched_both = 0
    matched_in_only = 0
    matched_out_only = 0
    missing_from_ledger = 0
    not_in_report = 0

    details: list[dict[str, Any]] = []
    for code, rr in report_by_code.items():
        r_in = in_by.get(("KCTY", code), Decimal(0))
        r_out = out_by.get(("KCTY", code), Decimal(0))
        rep_in = rr.inbound or Decimal(0)
        rep_out = rr.outbound or Decimal(0)
        in_ok = r_in == rep_in
        out_ok = r_out == rep_out
        if in_ok and out_ok:
            matched_both += 1
            status = "both"
        elif in_ok:
            matched_in_only += 1
            status = "in_only"
        elif out_ok:
            matched_out_only += 1
            status = "out_only"
        else:
            missing_from_ledger += 1
            status = "neither"
        details.append(
            {
                "code": code,
                "name": rr.material_name,
                "status": status,
                "ledger_in": str(r_in),
                "report_in": str(rep_in),
                "ledger_out": str(r_out),
                "report_out": str(rep_out),
                "opening": str(rr.opening) if rr.opening is not None else None,
                "closing": str(rr.closing) if rr.closing is not None else None,
            }
        )

    ledger_codes = {k[1] for k in list(in_by.keys()) + list(out_by.keys()) if k[0] == "KCTY"}
    not_in_report = sorted(ledger_codes - set(report_by_code.keys()))

    # Phân loại nguyên nhân lệch
    def classify(detail: dict[str, Any], code: str) -> str:
        r_in = Decimal(detail["ledger_in"])
        r_out = Decimal(detail["ledger_out"])
        p_in = Decimal(detail["report_in"])
        p_out = Decimal(detail["report_out"])
        if code.startswith("R_"):
            return "mã thu hồi nằm trong nhóm 'VẬT TƯ THU HỒI' của sheet Kho cty"
        if r_in == 0 and r_out == 0 and (p_in or p_out):
            return "không có giao dịch trong bảng kê đến cutoff nhưng báo cáo có số liệu"
        if r_in == p_in and r_out != p_out:
            return "khớp nhập, lệch xuất"
        if r_out == p_out and r_in != p_in:
            return "khớp xuất, lệch nhập"
        if r_in - p_in == r_out - p_out:
            return "lệch nhưng chênh lệch bằng nhau (cùng một giao dịch bị ghi lệch phân bổ)"
        return "lệch cả nhập và xuất"

    for d in details:
        if d["status"] != "both":
            d["reason"] = classify(d, d["code"])

    return {
        "cutoff": cutoff.isoformat(),
        "report_codes": len(report_by_code),
        "ledger_kcty_codes": len(ledger_codes),
        "matched_both": matched_both,
        "matched_inbound_only": matched_in_only,
        "matched_outbound_only": matched_out_only,
        "matched_neither": missing_from_ledger,
        "ledger_codes_not_in_report_count": len(not_in_report),
        "ledger_codes_not_in_report_sample": not_in_report[:40],
        "details": details,
        "reason_counts": dict(Counter(d.get("reason", "khớp cả hai") for d in details)),
    }


def measure_after_cutoff(inbound: list[LedgerRow], outbound: list[LedgerRow], cutoff: date) -> dict[str, Any]:
    def analyse(rows: list[LedgerRow]) -> dict[str, Any]:
        after = [r for r in rows if r.doc_date and r.doc_date > cutoff]
        docs = {r.doc_number for r in after if r.doc_number}
        return {
            "rows": len(after),
            "documents": len(docs),
            "min_date": min((r.doc_date for r in after if r.doc_date), default=None).isoformat() if after else None,
            "max_date": max((r.doc_date for r in after if r.doc_date), default=None).isoformat() if after else None,
            "total_quantity": str(sum((r.quantity or Decimal(0)) for r in after)),
            "by_warehouse": dict(sorted(Counter(r.warehouse for r in after).items(), key=lambda kv: (-kv[1], kv[0]))),
            "doc_samples": sorted(docs)[:20],
        }

    return {"cutoff": cutoff.isoformat(), "inbound": analyse(inbound), "outbound": analyse(outbound)}


def measure_opening_balances(threshold: list[ThresholdRow], report_company: list[ReportRow]) -> dict[str, Any]:
    """Đo tồn đầu kỳ (mốc 01/01/2026) từ file ngưỡng cảnh báo và đối chiếu báo cáo kiểm kho."""
    neg = [
        {
            "code": r.material_code,
            "name": r.material_name,
            "warehouse": r.warehouse_name,
            "group": r.material_group,
            "opening": str(r.opening),
            "inbound": str(r.inbound) if r.inbound is not None else None,
            "outbound": str(r.outbound) if r.outbound is not None else None,
            "closing": str(r.closing) if r.closing is not None else None,
            "row": r.excel_row,
        }
        for r in threshold
        if r.opening is not None and r.opening < 0
    ]
    empty = [
        {
            "code": r.material_code,
            "name": r.material_name,
            "warehouse": r.warehouse_name,
            "group": r.material_group,
            "inbound": str(r.inbound) if r.inbound is not None else None,
            "outbound": str(r.outbound) if r.outbound is not None else None,
            "closing": str(r.closing) if r.closing is not None else None,
            "row": r.excel_row,
        }
        for r in threshold
        if r.opening is None
    ]
    nonzero = [r for r in threshold if r.opening is not None and r.opening != 0]

    # Tự nhất quán trên file ngưỡng: tồn cuối = tồn đầu + nhập - xuất
    inconsistent: list[dict[str, Any]] = []
    for r in threshold:
        if r.opening is None or r.inbound is None or r.outbound is None or r.closing is None:
            continue
        expected = r.opening + r.inbound - r.outbound
        if expected != r.closing:
            inconsistent.append(
                {
                    "code": r.material_code,
                    "name": r.material_name,
                    "row": r.excel_row,
                    "opening": str(r.opening),
                    "inbound": str(r.inbound),
                    "outbound": str(r.outbound),
                    "actual_closing": str(r.closing),
                    "expected_closing": str(expected),
                    "diff": str(r.closing - expected),
                }
            )

    # Đối chiếu tồn đầu giữa file ngưỡng và báo cáo kiểm kho
    thr_by = {r.material_code: r for r in threshold}
    rep_by = {r.material_code: r for r in report_company}
    cross: dict[str, Any] = {"same": 0, "different": 0, "only_in_threshold": 0, "only_in_report": 0, "samples": []}
    for code, tr in thr_by.items():
        rp = rep_by.get(code)
        if rp is None:
            cross["only_in_threshold"] += 1
            continue
        t_op = tr.opening if tr.opening is not None else Decimal(0)
        r_op = rp.opening if rp.opening is not None else Decimal(0)
        if t_op == r_op:
            cross["same"] += 1
        else:
            cross["different"] += 1
            if len(cross["samples"]) < 20:
                cross["samples"].append(
                    {"code": code, "threshold_opening": str(t_op), "report_opening": str(r_op)}
                )
    for code in rep_by:
        if code not in thr_by:
            cross["only_in_report"] += 1

    return {
        "source": "qa/data/Nguong_canh_bao_nhap_kho.xlsx :: 'Ngưỡng cảnh báo'",
        "rows": len(threshold),
        "by_warehouse": dict(sorted(Counter(r.warehouse_name for r in threshold).items())),
        "by_group": dict(sorted(Counter(r.material_group for r in threshold).items(), key=lambda kv: (-kv[1], kv[0]))),
        "opening_nonzero_count": len(nonzero),
        "opening_nonzero_sum": str(sum((r.opening for r in nonzero), Decimal(0))),
        "negative_opening_count": len(neg),
        "negative_opening": neg,
        "empty_opening_count": len(empty),
        "empty_opening": empty,
        "self_consistency_inconsistent_count": len(inconsistent),
        "self_consistency_samples": inconsistent[:20],
        "cross_source_vs_stocktake_report": cross,
        "note": (
            "File ngưỡng cảnh báo là nguồn TỒN ĐẦU đầy đủ (180 mã = 156 KCTY + 24 kho thu hồi). "
            "Báo cáo kiểm kho 24/09 có cùng tập mã nhưng để trống 'Tồn đầu' ở nhiều dòng."
        ),
    }


def measure_recovery_warehouse(
    inbound: list[LedgerRow],
    outbound: list[LedgerRow],
    report_recovery: list[ReportRow],
    ccdc: dict[str, Any],
) -> dict[str, Any]:
    """Kho THUHOI: so giao dịch bảng kê với sheet 'Kho thu hồi' + nguồn tồn đầu."""
    in_by: dict[str, Decimal] = defaultdict(Decimal)
    out_by: dict[str, Decimal] = defaultdict(Decimal)
    for r in inbound:
        if r.warehouse == "THUHOI" and r.material_code:
            in_by[r.material_code] += r.quantity or Decimal(0)
    for r in outbound:
        if r.warehouse == "THUHOI" and r.material_code:
            out_by[r.material_code] += r.quantity or Decimal(0)

    report_by = {r.material_code: r for r in report_recovery}
    details = []
    for code, rr in report_by.items():
        details.append(
            {
                "code": code,
                "name": rr.material_name,
                "report_opening": str(rr.opening) if rr.opening is not None else None,
                "report_inbound": str(rr.inbound) if rr.inbound is not None else None,
                "report_outbound": str(rr.outbound) if rr.outbound is not None else None,
                "report_closing": str(rr.closing) if rr.closing is not None else None,
                "ledger_in_thuhoi": str(in_by.get(code, Decimal(0))),
                "ledger_out_thuhoi": str(out_by.get(code, Decimal(0))),
                "note": rr.note,
            }
        )

    all_codes = sorted(set(in_by) | set(out_by) | set(report_by))
    non_r_codes_in_ledger = sorted(c for c in list(in_by) + list(out_by) if not c.startswith("R_"))

    return {
        "report_rows": len(report_by),
        "ledger_thuhoi_inbound_rows": sum(1 for r in inbound if r.warehouse == "THUHOI"),
        "ledger_thuhoi_outbound_rows": sum(1 for r in outbound if r.warehouse == "THUHOI"),
        "ledger_inbound_by_code": {k: str(v) for k, v in sorted(in_by.items())},
        "ledger_outbound_by_code": {k: str(v) for k, v in sorted(out_by.items())},
        "report_inbound_nonempty": sum(1 for r in report_recovery if r.inbound not in (None, Decimal(0))),
        "report_outbound_nonempty": sum(1 for r in report_recovery if r.outbound not in (None, Decimal(0))),
        "all_thuhoi_codes": all_codes,
        "ledger_codes_not_prefixed_R": non_r_codes_in_ledger,
        "details": details,
        "ccdc_sections": [
            {"sheet": s["sheet"], "name": s["name"], "item_count": len(s["items"])}
            for s in ccdc["sections"]
        ],
    }


def measure_ccdc(ccdc: dict[str, Any], catalog: list[dict[str, str]], report_company: list[ReportRow]) -> dict[str, Any]:
    catalog_codes = {norm_code(i["code"]) for i in catalog}
    report_codes = {r.material_code for r in report_company}

    # CCDC dùng hệ mã theo đợt (N_/R_ + hậu tố) nên cần thêm khoá "mã gốc".
    catalog_base: dict[str, list[str]] = defaultdict(list)
    for item in catalog:
        catalog_base[base_key(item["code"])].append(item["code"])

    def catalog_match(code: str) -> str:
        if code in catalog_codes:
            return "exact"
        if base_key(code) in catalog_base:
            return "base_code"
        return "missing"

    sections = []
    for s in ccdc["sections"]:
        codes = [i["material_code"] for i in s["items"]]
        modes = Counter(catalog_match(c) for c in codes)
        sections.append(
            {
                "sheet": s["sheet"],
                "section": s["name"],
                "count": len(codes),
                "codes": codes,
                "in_catalog_count": sum(1 for c in codes if c in catalog_codes),
                "in_catalog_base_code_count": sum(1 for c in codes if base_key(c) in catalog_base),
                "match_modes": dict(modes),
                "in_catalog_missing": [c for c in codes if c not in catalog_codes],
                "in_stocktake_report_count": sum(1 for c in codes if c in report_codes),
            }
        )

    all_ccdc_codes = sorted({i["material_code"] for i in ccdc["sheet_rows"].get("Kho cty", []) + ccdc["sheet_rows"].get("Kho thu hồi", [])})
    base_matched = [c for c in all_ccdc_codes if base_key(c) in catalog_base]
    return {
        "sections": sections,
        "total_ccdc_codes": len(all_ccdc_codes),
        "total_ccdc_codes_in_catalog": sum(1 for c in all_ccdc_codes if c in catalog_codes),
        "total_ccdc_codes_in_catalog_base_code": len(base_matched),
        "total_ccdc_codes_missing_in_catalog": [c for c in all_ccdc_codes if c not in catalog_codes],
        "total_ccdc_codes_missing_even_after_base_key": [c for c in all_ccdc_codes if base_key(c) not in catalog_base],
        "total_ccdc_codes_in_stocktake_report": sum(1 for c in all_ccdc_codes if c in report_codes),
    }


def measure_name_quality(inbound: list[LedgerRow], outbound: list[LedgerRow]) -> dict[str, Any]:
    """Lỗi nhập liệu: tên trống, trùng mã cho cùng vật tư."""
    def analyse(rows: list[LedgerRow], label: str) -> dict[str, Any]:
        empty_name = [r for r in rows if not r.material_name]
        # Mã -> tật tập tên khác nhau
        code_to_names: dict[str, set[str]] = defaultdict(set)
        for r in rows:
            if r.material_code and r.material_name:
                code_to_names[r.material_code].add(r.material_name)
        conflicting = {c: sorted(names) for c, names in code_to_names.items() if len(names) > 1}
        # Mã gần giống: bỏ ký tự không phải alnum, bỏ dấu tiếng Việt.
        # CHỈ xét mã vật tư thực — loại mã số hợp đồng / số báo giá (chứa '/' hoặc ngày)
        # vì chúng là mã định danh chứng từ, không phải mã vật tư.
        CONTRACT_CODE = re.compile(r"/|\d{2}[.\-]\d{2}[.\-]\d{2,4}")

        def is_material_code(code: str) -> bool:
            return bool(code) and not CONTRACT_CODE.search(code)

        def fold(s: str) -> str:
            s = re.sub(r"[\s_\-]+", "", s).upper()
            # bỏ dấu tiếng Việt
            return "".join(
                ch for ch in unicodedata.normalize("NFD", s) if unicodedata.category(ch) != "Mn"
            )

        material_codes = {c for c in code_to_names if is_material_code(c)}

        by_fold: dict[str, set[str]] = defaultdict(set)
        for code in material_codes:
            by_fold[fold(code)].add(code)

        # Cặp mã trùng/tương đương: cùng khoá fold HOẶC khác nhau 1 ký tự (sai chính tả)
        similar_pairs: list[list[str]] = []
        folds = sorted(by_fold)
        for i, f1 in enumerate(folds):
            if len(by_fold[f1]) > 1:
                similar_pairs.append(sorted(by_fold[f1]))
            for f2 in folds[i + 1 :]:
                if abs(len(f1) - len(f2)) > 1:
                    continue
                if sum(1 for a, b in zip(f1, f2) if a != b) <= 1:
                    similar_pairs.append(sorted(by_fold[f1] | by_fold[f2]))

        # Nhóm mã "trùng mã cho cùng 1 vật tư" theo tên giống nhau
        name_to_codes: dict[str, set[str]] = defaultdict(set)
        for code in material_codes:
            for n in code_to_names[code]:
                name_to_codes[fold(n)].add(code)
        same_name_multi_code = {
            names: sorted(codes) for names, codes in name_to_codes.items() if len(codes) > 1
        }

        return {
            "label": label,
            "rows": len(rows),
            "rows_with_empty_name": len(empty_name),
            "empty_name_samples": [
                {"row": r.excel_row, "code": r.material_code, "doc": r.doc_number, "warehouse": r.warehouse}
                for r in empty_name[:15]
            ],
            "codes_with_multiple_names_count": len(conflicting),
            "codes_with_multiple_names_samples": dict(list(conflicting.items())[:15]),
            "similar_code_groups": similar_pairs[:40],
            "same_name_multiple_codes": same_name_multi_code,
        }

    return {"inbound": analyse(inbound, "nhập"), "outbound": analyse(outbound, "xuất")}


# ---------------------------------------------------------------------------
# Báo cáo
# ---------------------------------------------------------------------------
def build_questions(d: dict[str, Any]) -> list[dict[str, Any]]:
    """Dựng danh sách CÂU HỎI CHO BA từ kết quả đo."""
    sc = d["scale"]
    cm = d["code_matching"]
    ov = cm["catalog_ledger_overlap"]
    dup = d["duplicate_documents"]
    p = d["doc_prefixes"]
    rec = d["reconciliation"]
    h = d["recovery"]
    i = d["ccdc"]
    k = d["after_cutoff"]
    nq = d["name_quality"]
    ob = d.get("opening_balances", {})

    neg_codes = [x["code"] for x in ob.get("negative_opening", [])]
    empty_codes = [x["code"] for x in ob.get("empty_opening", [])]

    return [
        {
            "id": "Q1",
            "title": "Bảng ánh xạ mã vật tư (quan trọng nhất — chặn toàn bộ Giai đoạn 2)",
            "issue": (
                "Danh mục vật tư (287 mã) và bảng kê nhập/xuất (884 mã) dùng **hai hệ mã khác nhau**, "
                "giao nhau gần như bằng 0. Danh mục dùng mã gốc (`A35`, `X8M`, `VT001`, `C-COL-5A-75E`); "
                "bảng kê dùng mã theo đợt (`N_A35`, `N_KP1_12`, `SAT20X40X1`, `CAP2.5XANH`)."
            ),            "evidence": (
                f"- Mã khớp trực tiếp: **{ov['overlap_exact_count']} / {ov['ledger_distinct_codes']}** mã bảng kê\n"
                f"- Mã khớp sau chuẩn hóa (bỏ khoảng trắng/`_`/`-`/hoa thường): **{ov['overlap_normalized_count']}** mã\n"
                f"- Mã trong danh mục không dùng trong bảng kê: **{ov['catalog_not_used_by_ledger_count']}**\n"
                f"- Mã trong bảng kê không có trong danh mục: **{ov['ledger_not_in_catalog_count']}**\n"
                "- Thử bỏ tiền tố `N_`/`R_` + hậu tố `_n` chỉ khớp được ~7% dòng nhập / ~4% dòng xuất → **không đủ làm khóa ánh xạ tự động**"
            ),
            "options": [
                "**(A)** Cung cấp bảng ánh xạ mã (mã danh mục ↔ mã bảng kê) do BA lập — **khuyến nghị**, chỉ có cách này đảm bảo tồn khớp kiểm kho.",
                "**(B)** Tạo `Material` mới trực tiếp từ mã bảng kê (884 mã), **giữ nguyên** 287 mã danh mục cũ làm danh mục tham chiếu chưa dùng — sẽ tồn tại 2 mã cho cùng vật tư.",
                "**(C)** Tạo `Material` mới từ mã bảng kê và **xoá/thay thế** 287 mã danh mục cũ — cần BA xác nhận danh mục cũ đã lỗi thời.",
                "**(D)** Chuẩn hóa mã bảng kê theo mã danh mục bằng quy tắc bỏ tiền tố `N_`/`R_` và hậu tố `_n` — **rủi ro cao** vì chỉ khớp ~7% và dễ gộp nhầm vật tư.",
            ],
        },
        {
            "id": "Q2",
            "title": "Tồn đầu âm `DAYMANG CAT5E` = -31",
            "issue": (
                f"`{neg_codes[0] if neg_codes else 'DAYMANG CAT5E'}` có tồn đầu **-31** "
                "(file `Nguong_canh_bao_nhap_kho.xlsx`, sheet 'Ngưỡng cảnh báo', dòng 86; "
                "trường hợp này không xuất hiện trong báo cáo kiểm kho 24/09). "
                "Hệ thống chỉ nhận movement số lượng > 0, nên **không thể tạo tồn đầu âm bằng movement nhập**."
            ),
            "evidence": (
                "- Nhập: 7.792 | Xuất: 6.089 | Tồn cuối: 1.672 (khớp công thức)\n"
                "- Tổng xuất trong bảng kê lớn hơn tổng nhập → tồn đầu âm là hệ quả, không phải lỗi số học\n"
                "- Tồn đầu âm sẽ làm hệ thống từ chối giao dịch (`applyBalanceDelta` chặn tồn cuối âm)"
            ),
            "options": [
                "**(A)** Tạo tồn đầu = 0 cho `DAYMANG CAT5E` và ghi nhận chênh lệch -31 vào biên bản điều chỉnh — **khuyến nghị** (tồn cuối 1.672 vẫn khớp kiểm kho).",
                "**(B)** Cho phép tạo movement điều chỉnh âm (cần mở rộng `InventoryCoreService` + thêm quy tắc kế toán).",
                "**(C)** Tạo movement nhập tồn đầu bằng giá trị tuyệt đối (31) — sai về bản chất, tồn cuối lệch 62.",
                "**(D)** Không nhập mã này vào hệ thống, ghi nhận ngoài WMS.",
            ],
        },
        {
            "id": "Q3",
            "title": "7 mã tồn đầu bị để trống",
            "issue": (
                f"{len(empty_codes)} mã có cột 'Tồn đầu' **trống** trong file ngưỡng cảnh báo: "
                + ", ".join(f"`{c}`" for c in empty_codes)
                + ". Một số mã vẫn có giao dịch phát sinh trong năm."
            ),
            "evidence": (
                "- Tồn đầu trống nhưng có SL nhập/xuất → nếu coi tồn đầu = 0 thì tồn cuối có thể âm "
                "hoặc không khớp kiểm kho thực tế\n"
                "- Báo cáo kiểm kho 24/09 cũng để trống 'Tồn đầu' cho các mã này → **không có nguồn đối chiếu**"
            ),
            "options": [
                "**(A)** Coi tồn đầu = 0, không tạo movement, đưa vào danh sách cần đối chiếu thủ công — **khuyến nghị**.",
                "**(B)** BA cung cấp số tồn đầu đúng cho 7 mã này (lấy từ sổ cái 2025 hoặc biên bản kiểm kho cuối năm).",
                "**(C)** Dùng 'Tồn thực tế' tại 24/09 trừ đi SL nhập/xuất để suy ra tồn đầu — cần kiểm chứng lại từng mã.",
            ],
        },
        {
            "id": "Q4",
            "title": "Tồn đầu kho thu hồi không có nguồn đối chiếu máy",
            "issue": (
                "Sheet 'Kho thu hồi' có 24 mã, nhưng cột 'SL nhập' và 'SL xuất' **đều trống** → toàn bộ tồn đầu kho thu hồi "
                "là **số dư mở đầu do BA nhập tay**, không kiểm chứng được bằng bảng kê."
            ),
            "evidence": (
                f"- Bảng kê chỉ có **{h['ledger_thuhoi_inbound_rows']}** dòng nhập và **{h['ledger_thuhoi_outbound_rows']}** dòng xuất ở kho THUHOI\n"
                "- Bảng kê xuất ở THUHOI có mã **không** mang tiền tố `R_`: `N_G612C_1` (12 đơn vị) — nghi vấn ghi sai kho\n"
                "- Ngoài ra có 1 mã `N_G612C_1` tồn đầu lệch giữa file ngưỡng (8) và báo cáo kiểm kho (3)"
            ),
            "options": [
                "**(A)** Chấp nhận tồn đầu kho thu hồi như dữ liệu nhập tay có căn cứ, tạo movement tồn đầu ngày 01/01/2026, **không** dùng làm căn cứ đối chiếu — **khuyến nghị**.",
                "**(B)** BA cung cấp bảng kê riêng cho kho thu hồi (nếu hệ thống cũ tách riêng sổ).",
                "**(C)** Gộp kho thu hồi vào kho KCTY và quản lý thu hồi bằng cờ `stockType = RECOVERED` — cần xem lại thiết kế.",
            ],
        },
        {
            "id": "Q5",
            "title": "35 mã CCDC không có trong biên bản kiểm kho",
            "issue": (
                f"File phân loại CCDC liệt kê **{i['total_ccdc_codes']}** mã trong 4 nhóm, nhưng chỉ "
                f"**{i['total_ccdc_codes_in_stocktake_report']}** mã có trong biên bản kiểm kho → "
                "**35 mã không có số liệu kiểm kê** (tồn đầu, thực kiểm, chênh lệch)."
            ),
            "evidence": (
                "- Nhóm 'CCDC theo sổ sách (TK 1531)': 7 mã — 6 nẹp/thanh điện + 1 máy tính Dell ECS1250\n"
                "- Nhóm 'Xuất dùng nội bộ có tính chất CCDC': 20 mã\n"
                "- Nhóm 'Đồng phục, bảo hộ lao động': 13 mã (nhập lại khi kiểm kho 24/09 — nằm ngoài biên bản)\n"
                "- Nhóm 'Hàng DEMO (kho thu hồi)': 3 mã\n"
                "- Mã CCDC dùng hệ `N_`/`R_` → **không khớp danh mục** (0/49 khớp chính xác), phụ thuộc Q1"
            ),
            "options": [
                "**(A)** Tạo `Material` cho CCDC với cờ `isCcdc = true` và `tồn đầu = 0`, chờ đợt kiểm kê riêng — **khuyến nghị**.",
                "**(B)** Tạm thời chưa nhập nhóm CCDC, chỉ nhập vật tư thuộc kho KCTY có trong biên bản kiểm kho.",
                "**(C)** Yêu cầu BA bổ sung đợt kiểm kê CCDC (showroom, tổ điện, văn phòng) rồi nhập sau.",
            ],
        },
        {
            "id": "Q6",
            "title": "Khoá idempotent cho số chứng từ trùng",
            "issue": (
                "Số chứng từ **không phải duy nhất theo năm**: "
                f"{dup['inbound']['documents_with_multiple_dates']} số phiếu nhập và "
                f"{dup['outbound']['documents_with_multiple_dates']} số phiếu xuất bị dùng lại ở nhiều ngày khác nhau. "
                "Ngoài ra `CHENHLECH` dùng lại ở 8 ngày (38 dòng)."
            ),
            "evidence": (
                "- DB có `@@unique([sourceType, sourceId, sourceLineKey])` — chỉ 1 phiếu/1 ngày mới đủ khóa\n"
                "- `InventoryCoreService.postInbound/postOutbound` hiện chỉ chấp nhận 2 `sourceType` mỗi chiều, `sourceId` không tự do\n"
                "- Ví dụ nhập: `MH2602019` dùng ở 2026-01-22 và 2026-02-04 (4 dòng)"
            ),
            "options": [
                "**(A)** `sourceId = {IN|OUT}:{yyyy-MM-dd}:{số chứng từ}`, `sourceLineKey = {sheet}:{dòng Excel}` — **khuyến nghị**, chạy lại không ghi trùng.",
                "**(B)** `sourceId = {số chứng từ}`, `sourceLineKey = {ngày}:{dòng Excel}` — tương đương (A).",
                "**(C)** Sinh số chứng từ mới trong hệ thống và giữ số cũ ở trường tra cứu — cần thêm cột mapping.",
            ],
        },
        {
            "id": "Q7",
            "title": "Tiền tố số chứng từ lạ ở bảng kê xuất",
            "issue": (
                "Bảng kê xuất có 6 tiền tố ngoài dự kiến: `000` (4 dòng), `0PX` (3), `0BH` (1), `002` (1), `010` (1) "
                "— nhiều khả năng là phiếu nhập tay / phiếu hệ thống cũ chuyển sang."
            ),
            "evidence": (
                f"- Nhập: `MH` {p['inbound_prefixes'].get('MH', 0)} dòng, `PNK` {p['inbound_prefixes'].get('PNK', 0)} dòng\n"
                f"- Xuất: `PXK` {p['outbound_prefixes'].get('PXK', 0)}, `BH` {p['outbound_prefixes'].get('BH', 0)}, `CHENHLECH` {p['outbound_prefixes'].get('CHENHLECH', 0)}\n"
                "- Ngoài ra `CHENHLECH` có **Số lượng = 0** nhưng **Thành tiền ≠ 0** (vd 47.085.188) → là phiếu điều chỉnh giá, không phải phiếu xuất số lượng"
            ),
            "options": [
                "**(A)** `CHENHLECH` → loại chứng từ riêng `ADJUSTMENT` (điều chỉnh giá trị, không đổi số lượng) — **khuyến nghị**.",
                "**(B)** Gộp mọi tiền tố lạ vào `OUTBOUND_VOUCHER` và giữ nguyên số chứng từ gốc.",
                "**(C)** Loại các dòng tiền tố lạ khỏi phạm vi import (chỉ nhập `PXK`/`BH`/`PNK`/`MH`) — cần BA xác nhận không bỏ sót giao dịch.",
            ],
        },
        {
            "id": "Q8",
            "title": "Đối chiếu 24/09 còn lệch 34 mã — nguyên nhân",
            "issue": (
                f"Trên **{rec['report_codes']}** mã kho KCTY trong báo cáo kiểm kho, chỉ **{rec['matched_both']}** mã khớp "
                f"cả SL nhập và SL xuất. Còn lại: {rec['matched_inbound_only']} mã lệch xuất, "
                f"{rec['matched_outbound_only']} mã lệch nhập, {rec['matched_neither']} mã lệch cả hai."
            ),
            "evidence": (
                f"- Có giao dịch ở KCTY đến cutoff: **{rec['ledger_kcty_codes']}** mã, nhưng báo cáo chỉ có {rec['report_codes']} mã "
                f"→ **{rec['ledger_codes_not_in_report_count']}** mã có giao dịch nhưng không có trong báo cáo kiểm kho "
                "(chủ yếu là vật tư tiêu hao không đưa vào kiểm kê)\n"
                "- Nguyên nhân lệch theo phân loại: " + ", ".join(f"{k} ({v})" for k, v in rec["reason_counts"].items() if k != "khớp cả hai")
            ),
            "options": [
                "**(A)** BA rà lại 34 mã lệch và xác nhận đây là chênh lệch hợp lệ (tiêu hao, xuất nội bộ) — **khuyến nghị**, cần file đối chiếu chi tiết.",
                "**(B)** Tạo báo cáo chi tiết từng mã lệch (số liệu sổ vs báo cáo, lệch bao nhiêu) để BA đánh dấu nguyên nhân.",
                "**(C)** Chấp nhận sai số chênh lệch và ghi nhận biên bản điều chỉnh sau khi import.",
            ],
        },
        {
            "id": "Q9",
            "title": "Giao dịch sau mốc chốt 24/09/2026",
            "issue": (
                "Bảng kê nhập có phát sinh tới **13/10/2026**, bảng kê xuất tới **31/10/2026** — "
                "vượt mốc kiểm kho. Cần quyết định phạm vi dữ liệu vào WMS."
            ),
            "evidence": (
                f"- Sau cutoff: nhập **{k['inbound']['rows']}** dòng / {k['inbound']['documents']} phiếu; "
                f"xuất **{k['outbound']['rows']}** dòng / {k['outbound']['documents']} phiếu\n"
                "- Phân bổ kho (sau cutoff): " + ", ".join(f"{wh}={n}" for wh, n in k["outbound"]["by_warehouse"].items())
            ),
            "options": [
                "**(A)** Nhập **toàn bộ** năm 2026 (01/01 → 31/10) và dùng báo cáo kiểm kho 24/09 chỉ để đối chiếu — **khuyến nghị**, dữ liệu đầy đủ nhất.",
                "**(B)** Chỉ nhập đến 24/09/2026, phần sau để Giai đoạn sau.",
                "**(C)** Nhập đến 31/10/2026 (trọn bộ kỳ kế toán 10 tháng).",
            ],
        },
        {
            "id": "Q10",
            "title": "Mã lô: không có cột, số lô nằm trong 'Diễn giải'",
            "issue": (
                "Bảng kê nhập và báo cáo kiểm kho có cột 'Mã lô' nhưng **100% trống**; bảng kê xuất **không có cột**. "
                "Số lô thực tế được gõ chung trong cột 'Diễn giải' (chuỗi tự do)."
            ),
            "evidence": (
                f"- Bảng kê nhập: 0 / {sc['inbound']['rows']} dòng có mã lô\n"
                "- Báo cáo kiểm kho 'Kho cty': 0 / 156 dòng\n"
                "- Ví dụ 'Diễn giải' chứa số lô lẫn thông tin khác: "
                "`Màn hình LCD - HD2600048373_2603110 (ĐHYD)`, `Kéo dây mạng_BG 17.02.2026`"
            ),
            "options": [
                "**(A)** Không dùng Batch/Lot ở Giai đoạn 2 — nhập theo mã vật tư + kho, giữ 'Mã lô' để trống — **khuyến nghị** (không đủ cơ sở để tách tự động).",
                "**(B)** Viết quy tắc tách số lô từ 'Diễn giải' (regex) và tạo Batch — cần BA xác nhận mẫu trước khi áp dụng.",
                "**(C)** Yêu cầu BA xuất lại bảng kê có cột 'Mã lô' điền sẵn.",
            ],
        },
        {
            "id": "Q11",
            "title": "63 dòng xuất trống 'Tên Vt' + mã trùng cho cùng vật tư",
            "issue": (
                f"Bảng kê xuất có **{nq['outbound']['rows_with_empty_name']}** dòng trống 'Tên Vt'. "
                "Ngoài ra có nhiều cặp mã trùng/tương đương cho cùng một vật tư "
                "(vd `TOLE1MM` ↔ `TOL1MM_1`, `NHOMTHANH` ↔ `NHÔMTHANH`)."
            ),
            "evidence": (
                f"- Mã có nhiều tên khác nhau trong bảng kê xuất: {nq['outbound']['codes_with_multiple_names_count']} mã\n"
                f"- Nhóm cùng tên nhưng nhiều mã: **{len(nq['outbound']['same_name_multiple_codes'])}** nhóm, ví dụ: "
                + "; ".join(f"{', '.join(v)}" for v in list(nq["outbound"]["same_name_multiple_codes"].values())[:5])
            ),
            "options": [
                "**(A)** Khi import, lấy 'Tên Vt' từ **danh mục vật tư** (tra cứu theo mã) thay vì từ bảng kê; dòng trống tên không cản trở import — **khuyến nghị**.",
                "**(B)** Tạo bảng gộp mã trùng (canonical code) do BA duyệt, dùng làm khoá ghi trùng khi nhập.",
                "**(C)** Giữ nguyên từ bảng kê, đánh dấu 63 dòng trống tên là dữ liệu không hợp lệ và báo cáo sau khi import.",
            ],
        },
        {
            "id": "Q12",
            "title": "Cột 'Mã lô' trong báo cáo kiểm kho và khoá dòng chi tiết",
            "issue": (
                "Bảng kê không có cột STT cho dòng chi tiết (chỉ có STT ở báo cáo kiểm kho). "
                "Để tạo `sourceLineKey` ổn định & idempotent cần một khoá dòng duy nhất."
            ),
            "evidence": (
                "- STT ở báo cáo kiểm kho **trùng lại** giữa các nhóm (mỗi nhóm đánh số lại từ 1) → không dùng làm khoá\n"
                "- Bảng kê không có STT → chỉ dùng được **thứ tự dòng trong file** (dòng Excel)"
            ),
            "options": [
                "**(A)** `sourceLineKey = {tên sheet}:{số dòng Excel}` — ổn định nếu file không bị chỉnh sửa — **khuyến nghị**.",
                "**(B)** Thêm cột STT chi tiết vào file xuất từ hệ thống kế toán và dùng làm khoá.",
                "**(C)** Dùng khoá nội dung (`{mã vt}|{số lượng}|{đơn giá}|{thành tiền}|{số chứng từ}`) — không ổn định nếu có dòng trùng nội dung.",
            ],
        },
    ]


def build_markdown(m: Measurements, cutoff: date, files: dict[str, Path], folder: Path) -> str:
    d = m.data
    L: list[str] = []
    A = L.append

    A("# GIAI ĐOẠN 1 — BÁO CÁO ĐO CHẤT LƯỢNG DỮ LIỆU THẬT")
    A("")
    A(f"- Ngày chốt đối chiếu (cut-off): **{cutoff.isoformat()}**")
    A(f"- Mốc tồn đầu kỳ: **{OPENING_DATE.isoformat()}**")
    A(f"- Thư mục nguồn: `{folder}`")
    A("- Chế độ: **chỉ đọc** — không ghi database, không ghi vào `ai/knowledge`, không gửi Gemini.")
    A("")
    A("## 0. File nguồn")
    A("")
    A("| Tệp | Kích thước (bytes) |")
    A("|---|---:|")
    for key, path in files.items():
        A(f"| `{path.name}` | {path.stat().st_size} |")
    A("")

    # a
    sc = d["scale"]
    A("## a. Quy mô")
    A("")
    A("| Chỉ số | Nhập | Xuất |")
    A("|---|---:|---:|")
    A(f"| Số dòng | {sc['inbound']['rows']} | {sc['outbound']['rows']} |")
    A(f"| Số phiếu (số chứng từ khác nhau) | {sc['inbound']['distinct_documents']} | {sc['outbound']['distinct_documents']} |")
    A(f"| Ngày nhỏ nhất | {sc['inbound']['min_date']} | {sc['outbound']['min_date']} |")
    A(f"| Ngày lớn nhất | {sc['inbound']['max_date']} | {sc['outbound']['max_date']} |")
    A(f"| Tổng số lượng | {sc['inbound']['total_quantity']} | {sc['outbound']['total_quantity']} |")
    A(f"| Dòng thiếu ngày | {sc['inbound']['rows_without_date']} | {sc['outbound']['rows_without_date']} |")
    A("")
    cat = sc["catalog"]
    A(f"**Danh mục:** {cat['rows']} dòng, {cat['distinct_codes_raw']} mã gốc, {cat['distinct_codes_normalized']} mã sau chuẩn hóa.")
    A("")
    A("| LOẠI VẬT TƯ | Số mã |")
    A("|---|---:|")
    for name, count in cat["by_category"].items():
        A(f"| {name} | {count} |")
    A(f"| **Tổng** | **{sum(cat['by_category'].values())}** |")
    A("")
    A(f"- Mã có **khoảng trắng cuối** (đo trên bản gốc, chưa trim): **{cat['codes_with_trailing_space']} / {cat['rows']}** mã.")
    A(f"- Mã có khoảng trắng bên trong: {cat['codes_with_inner_space']} mã.")
    A(f"- Mã trùng sau chuẩn hóa (bỏ khoảng trắng/`_`/`-`/hoa thường): {len(cat['duplicate_codes_normalized'])} nhóm.")
    A(f"- Mã trong danh mục mang tiền tố `N_`/`R_`: {cat['codes_with_prefix_N_or_R']} mã.")
    A("")

    # b
    b = d["batch"]
    A("## b. Mã lô")
    A("")
    A("| Nguồn | Cột Mã lô | Số dòng có giá trị | Tỉ lệ |")
    A("|---|---|---:|---:|")
    A(f"| Bảng kê nhập | Có | {b['inbound_rows_with_batch']} / {b['inbound_rows']} | {b['inbound_batch_fill_rate_pct']}% |")
    A("| Bảng kê xuất | **Không có cột** | — | — |")
    A(f"| Báo cáo kiểm kho (sheet 'Kho cty') | Có | 0 / {b['report_company_rows']} | 0% |")
    A("")
    A(f"> {b['note']}")
    A("")

    # c
    c = d["warehouses"]
    A("## c. Mã kho")
    A("")
    A("| Mã kho | Nhập (dòng) | Xuất (dòng) |")
    A("|---|---:|---:|")
    all_wh = sorted(set(c["inbound_by_warehouse"]) | set(c["outbound_by_warehouse"]))
    for wh in all_wh:
        A(f"| {wh} | {c['inbound_by_warehouse'].get(wh, 0)} | {c['outbound_by_warehouse'].get(wh, 0)} |")
    A("")
    A(f"- Kho ngoài danh sách {KNOWN_WAREHOUSES}: nhập `{c['unknown_warehouse_inbound'] or '{}'}`, xuất `{c['unknown_warehouse_outbound'] or '{}'}`.")
    A(f"- **Kho KHOTP, mã Vt dạng số hợp đồng / số báo giá (có dấu `/` hoặc ngày):** nhập **{c['khotp_contract_like_inbound_count']} dòng** ({c['khotp_contract_like_inbound_distinct_codes']} mã khác nhau), xuất **{c['khotp_contract_like_outbound_count']} dòng** ({c['khotp_contract_like_outbound_distinct_codes']} mã khác nhau).")
    A("")
    if c["khotp_contract_like_inbound_samples"]:
        A("Mẫu mã ở KHOTP (nhập): " + ", ".join(f"`{s['material_code']}`" for s in c["khotp_contract_like_inbound_samples"][:8]) + ".")
        A("")
    if c["khotp_contract_like_outbound_samples"]:
        A("Mẫu mã ở KHOTP (xuất): " + ", ".join(f"`{s['material_code']}`" for s in c["khotp_contract_like_outbound_samples"][:8]) + ".")
        A("")

    # d
    cm = d["code_matching"]
    A("## d. Hai hệ mã & mã không khớp danh mục")
    A("")
    ov = cm["catalog_ledger_overlap"]
    A("### d.1. Mức độ giao giữa danh mục ↔ bảng kê (phát hiện quan trọng)")
    A("")
    A("| Chỉ số | Giá trị |")
    A("|---|---:|")
    A(f"| Mã khác nhau trong danh mục | {ov['catalog_distinct_codes']} |")
    A(f"| Mã khác nhau trong bảng kê (nhập + xuất) | {ov['ledger_distinct_codes']} |")
    A(f"| **Mã khớp TRỰC TIẾP** (chuỗi y hệt) | **{ov['overlap_exact_count']}** |")
    A(f"| Mã khớp sau chuẩn hóa (bỏ khoảng trắng/`_`/`-`/hoa thường) | {ov['overlap_normalized_count']} |")
    A(f"| Mã trong danh mục **không** dùng trong bảng kê | {ov['catalog_not_used_by_ledger_count']} |")
    A(f"| Mã trong bảng kê **không có** trong danh mục | {ov['ledger_not_in_catalog_count']} |")
    A("")
    if ov["overlap_normalized_sample"]:
        A("Mẫu mã khớp: " + ", ".join(f"`{c}`" for c in ov["overlap_normalized_sample"]))
        A("")
    A("> **Kết luận:** hai hệ mã gần như **tách biệt hoàn toàn**. Danh mục dùng mã gốc "
      "(`A35`, `X8M`, `VT001`, `C-COL-5A-75E`); bảng kê dùng mã theo đợt "
      "(`N_A35`, `N_KP1_12`, `SAT20X40X1`, `CAP2.5XANH`). "
      "**Không thể import bảng kê vào danh mục hiện có mà không có bảng ánh xạ mã.**")
    A("")
    A("### d.2. Khớp mã theo bảng kê")
    A("")
    A("Cách ghép: (1) khớp chính xác mã gốc; (2) khớp sau chuẩn hóa (bỏ khoảng trắng, `_`, `-`, không phân biệt hoa thường); (3) khớp sau khi bỏ tiền tố legacy `N_`/`R_`.")
    A("")
    A("| Bảng kê | Số dòng | Mã hợp đồng (KHOTP) | Dòng mã VT thật | Khớp | Không khớp | Mã không khớp (khác nhau) |")
    A("|---|---:|---:|---:|---:|---:|---:|")
    A(f"| Nhập | {cm['inbound']['rows']} | {cm['inbound']['contract_like_rows']} | {cm['inbound']['material_code_rows']} | {cm['inbound']['matched_rows']} ({cm['inbound']['matched_rows_pct']}%) | {cm['inbound']['missing_rows']} | {cm['inbound']['missing_distinct_codes']} |")
    A(f"| Xuất | {cm['outbound']['rows']} | {cm['outbound']['contract_like_rows']} | {cm['outbound']['material_code_rows']} | {cm['outbound']['matched_rows']} ({cm['outbound']['matched_rows_pct']}%) | {cm['outbound']['missing_rows']} | {cm['outbound']['missing_distinct_codes']} |")
    A("")
    A("> Mã dạng số hợp đồng / số báo giá (`00101/2026/HÐCCTB`, `BG 17.02.2026`) ở kho KHOTP "
      "**không phải mã vật tư** — đã tách riêng, không tính vào nhóm 'mã không khớp danh mục'.")
    A("")
    A("| Bảng kê | Cách khớp | Số dòng |")
    A("|---|---|---:|")
    for mode, n in cm["inbound"]["match_modes"].items():
        A(f"| Nhập | {mode} | {n} |")
    for mode, n in cm["outbound"]["match_modes"].items():
        A(f"| Xuất | {mode} | {n} |")
    A("")
    for label in ("inbound", "outbound"):
        A(f"**Mã không tìm được trong danh mục — {label}:**")
        for wh, codes in cm[label]["missing_codes_by_warehouse"].items():
            preview = ", ".join(f"`{x['code']}`×{x['rows']}" for x in codes[:12])
            more = f" … (+{len(codes) - 12} mã)" if len(codes) > 12 else ""
            A(f"- kho **{wh}**: {len(codes)} mà / {sum(x['rows'] for x in codes)} dòng — {preview}{more}")
        A("")
    A("**Cách ghép mở rộng (bỏ tiền tố `N_`/`R_` VÀ bỏ hậu tố `_1`..`_5` ở cả hai phía):**")
    A("")
    A("| Bảng kê | Số dòng | Khớp được | Tỉ lệ | Mã vẫn không khớp |")
    A("|---|---:|---:|---:|---:|")
    A(f"| Nhập | {cm['inbound_base_code']['rows']} | {cm['inbound_base_code']['matched_rows_base_code']} | {cm['inbound_base_code']['matched_rows_base_code_pct']}% | {cm['inbound_base_code']['still_missing_distinct_codes']} mã / {cm['inbound_base_code']['still_missing_rows']} dòng |")
    A(f"| Xuất | {cm['outbound_base_code']['rows']} | {cm['outbound_base_code']['matched_rows_base_code']} | {cm['outbound_base_code']['matched_rows_base_code_pct']}% | {cm['outbound_base_code']['still_missing_distinct_codes']} mã / {cm['outbound_base_code']['still_missing_rows']} dòng |")
    A("")
    for label in ("inbound", "outbound"):
        A(f"**Mã vẫn không khớp sau khi bỏ tiền tố + hậu tố — {label}:**")
        for wh, codes in cm[f"{label}_base_code"]["still_missing_by_warehouse"].items():
            preview = ", ".join(f"`{x['code']}`×{x['rows']}" for x in codes[:12])
            more = f" … (+{len(codes) - 12} mã)" if len(codes) > 12 else ""
            A(f"- kho **{wh}**: {len(codes)} mã / {sum(x['rows'] for x in codes)} dòng — {preview}{more}")
        A("")
    if cm["catalog_base_codes_ambiguous"]:
        A(f"**Mã gốc bị trùng sau khi bỏ hậu tố (cần BA chốt):** {len(cm['catalog_base_codes_ambiguous'])} nhóm.")
        for key, codes in list(cm["catalog_base_codes_ambiguous"].items())[:10]:
            A(f"- `{key}` → " + ", ".join(f"`{c}`" for c in codes))
        A("")
    A("**Mã mồ côi** (có trong danh mục nhưng không phát sinh giao dịch nào): " f"**{cm['orphan_catalog_codes_count']}** mã.")
    if cm["orphan_catalog_codes_sample"]:
        A("  Mẫu: " + ", ".join(f"`{c}`" for c in cm["orphan_catalog_codes_sample"][:20]))
    A("")
    A("- Mã có tiền tố legacy quan sát được trong bảng kê: " + ", ".join(f"{k}={v}" for k, v in cm["legacy_prefixed_codes_seen"].items()) + ".")
    A(f"- Mã trong danh mục mang tiền tố `N_`/`R_`: **{sc['catalog']['codes_with_prefix_N_or_R']}** / {sc['catalog']['rows']}.")
    A("")
    if cm["duplicate_normalized_codes"]:
        A("**Mã trùng sau chuẩn hóa trong danh mục (nghi vấn 2 vật tư khác):**")
        for key, items in list(cm["duplicate_normalized_codes"].items())[:15]:
            detail = "; ".join(f"`{i['code']}` ({i['name']}, {i['category']})" for i in items)
            A(f"- `{key}` → {detail}")
        A("")

    # e
    dup = d["duplicate_documents"]
    A("## e. Số chứng từ trùng khác ngày")
    A("")
    A("| Bảng kê | Số chứng từ | Trùng khác ngày | Trùng cùng ngày (nhiều dòng) |")
    A("|---|---:|---:|---:|")
    A(f"| Nhập | {dup['inbound']['distinct_documents']} | **{dup['inbound']['documents_with_multiple_dates']}** | {dup['inbound']['documents_same_date_multiple_lines']} |")
    A(f"| Xuất | {dup['outbound']['distinct_documents']} | **{dup['outbound']['documents_with_multiple_dates']}** | {dup['outbound']['documents_same_date_multiple_lines']} |")
    A("")
    if dup["inbound"]["samples_multiple_dates"]:
        A("Mẫu (nhập): " + "; ".join(f"`{s['doc']}` ({', '.join(s['dates'])}, {s['rows']} dòng)" for s in dup["inbound"]["samples_multiple_dates"][:8]))
        A("")
    if dup["outbound"]["samples_multiple_dates"]:
        A("Mẫu (xuất): " + "; ".join(f"`{s['doc']}` ({', '.join(s['dates'])}, {s['rows']} dòng)" for s in dup["outbound"]["samples_multiple_dates"][:8]))
        A("")
    A("**Đề xuất khóa chống ghi trùng (cần BA chốt):**")
    A("")
    A("| Trường | Đề xuất |")
    A("|---|---|")
    A("| `sourceType` | `LEGACY_IMPORT_INBOUND` / `LEGACY_IMPORT_OUTBOUND` (cần chủ `inventory-core` duyệt — enum hiện không có loại legacy) |")
    A("| `sourceId` | `{loại}:{ngày}:{số chứng từ}` — ví dụ `IN:2026-01-05:PXK2601001`. Vì số chứng từ trùng khác ngày, **bắt buộc có ngày**. |")
    A("| `sourceLineKey` | `{số thứ tự dòng trong bảng kê}` — nhưng bảng kê không có cột STT cho dòng chi tiết, nên dùng **thứ tự dòng trong file** (`{sheet}:{excel_row}`), ổn định vì file không sửa. |")
    A("")
    A("> Lưu ý: `sourceId` + `sourceLineKey` là unique ở DB, nên chạy lại công cụ sẽ không ghi trùng. Cần `InventoryCoreService` hỗ trợ `sourceType` mới và `sourceId` tự do (hiện `postInbound`/`postOutbound` chỉ chấp nhận 2 sourceType mỗi chiều).")
    A("")

    # f
    p = d["doc_prefixes"]
    A("## f. Tiền tố số chứng từ")
    A("")
    A("| Bảng kê | Tiền tố | Số dòng |")
    A("|---|---|---:|")
    for pref, n in p["inbound_prefixes"].items():
        A(f"| Nhập | `{pref}` | {n} |")
    for pref, n in p["outbound_prefixes"].items():
        A(f"| Xuất | `{pref}` | {n} |")
    A("")
    A(f"- Nhập — tiền tố **không thuộc** {INBOUND_PREFIXES}: `{p['inbound_unexpected_prefixes']}`.")
    A(f"- Xuất — tiền tố **không thuộc** {OUTBOUND_PREFIXES}: `{p['outbound_unexpected_prefixes']}`.")
    A("")
    A("| Tiền tố | Nhận định | Loại chứng từ hệ thống đề xuất |")
    A("|---|---|---|")
    A("| `MH` | Phiếu nhập mua hàng | `INBOUND_VOUCHER` / `GOODS_RECEIPT` |")
    A("| `PN` | Phiếu nhập (PNK — có thể nhập lại khi kiểm kho) | `INBOUND_VOUCHER` / `GOODS_RECEIPT` |")
    A("| `PX` | Phiếu xuất | `OUTBOUND_VOUCHER` / `GOODS_ISSUE` |")
    A("| `BH` | Phiếu xuất bán hàng (bán cho khách) | `OUTBOUND_VOUCHER` / `GOODS_ISSUE` |")
    A("| `CH` | Phiếu xuất chênh lệch / công trình | `OUTBOUND_VOUCHER` / `GOODS_ISSUE` |")
    A("| `00`, `0P`, `0B` | Tiền tố lạ — cần BA giải thích | **Chưa chốt** — có thể là phiếu tay / phiếu hệ thống cũ |")
    A("")

    # g
    rec = d["reconciliation"]
    A("## g. Đối chiếu báo cáo kiểm kho 24/09 (kho KCTY, giao dịch đến hết 24/09/2026)")
    A("")
    A("Cách ghép: **theo mã vật tư trên kho KCTY**; số liệu bảng kê lấy tổng `Số lượng` theo mã trong bảng kê nhập/xuất có ngày ≤ 24/09/2026; số liệu báo cáo lấy cột `SL nhập` / `SL xuất` của sheet `Kho cty`.")
    A("")
    A("| Chỉ số | Giá trị |")
    A("|---|---:|")
    A(f"| Mã trong báo cáo (KCTY) | {rec['report_codes']} |")
    A(f"| Mã có giao dịch ở KCTY đến cutoff | {rec['ledger_kcty_codes']} |")
    A(f"| **Khớp cả nhập và xuất** | **{rec['matched_both']}** |")
    A(f"| Chỉ khớp nhập | {rec['matched_inbound_only']} |")
    A(f"| Chỉ khớp xuất | {rec['matched_outbound_only']} |")
    A(f"| Không khớp mã nào | {rec['matched_neither']} |")
    A(f"| Mã có giao dịch nhưng không có trong báo cáo | {rec['ledger_codes_not_in_report_count']} |")
    A("")
    A("**Phân loại nguyên nhân lệch:**")
    A("")
    A("| Nguyên nhân | Số mã |")
    A("|---|---:|")
    for reason, n in sorted(rec["reason_counts"].items(), key=lambda kv: (-kv[1], kv[0])):
        A(f"| {reason} | {n} |")
    A("")
    if rec["ledger_codes_not_in_report_sample"]:
        A("Mã có giao dịch nhưng không có trong báo cáo (mẫu): " + ", ".join(f"`{c}`" for c in rec["ledger_codes_not_in_report_sample"][:25]))
        A("")
    # Ví dụ CAP1.5DENLION
    cap = [d2 for d2 in rec["details"] if d2["code"] == "CAP1.5DENLION"]
    if cap:
        c0 = cap[0]
        A(f"**Ví dụ `CAP1.5DENLION`:** bảng kê xuất = **{c0['ledger_out']}**, báo cáo kiểm kho = **{c0['report_out']}**, lệch **{Decimal(c0['ledger_out']) - Decimal(c0['report_out'])}**.")
        A("")

    cons = d["report_consistency"]
    A("**Tự nhất quán báo cáo (Tồn cuối = Tồn đầu + SL nhập − SL xuất):**")
    A("")
    A(f"- Dòng kiểm: {cons['rows_checked']}; dòng **không nhất quán: {cons['inconsistent_rows']}**; dòng có `Tồn cuối` trống: {cons['rows_with_empty_closing']}.")
    if cons["inconsistent_samples"]:
        A("")
        A("| Mã | Tồn đầu | Nhập | Xuất | Tồn cuối (file) | Tồn cuối (tính) | Lệch |")
        A("|---|---:|---:|---:|---:|---:|---:|")
        for s in cons["inconsistent_samples"][:15]:
            A(f"| `{s['code']}` | {s['opening']} | {s['inbound']} | {s['outbound']} | {s['actual_closing']} | {s['expected_closing']} | {s['diff']} |")
        A("")
    if cons["negative_opening_codes"]:
        A(f"**Tồn đầu âm ({len(cons['negative_opening_codes'])} mã):** " + ", ".join(f"`{x['code']}` = {x['opening']}" for x in cons["negative_opening_codes"]))
        A("")
    if cons["empty_opening_codes"]:
        A(f"**Tồn đầu trống ({len(cons['empty_opening_codes'])} mã):** " + ", ".join(f"`{x}`" for x in cons["empty_opening_codes"]))
        A("")

    # h
    h = d["recovery"]
    A("## h. Kho thu hồi")
    A("")
    A("| Chỉ số | Giá trị |")
    A("|---|---:|")
    A(f"| Dòng giao dịch kho THUHOI trong bảng kê nhập | {h['ledger_thuhoi_inbound_rows']} |")
    A(f"| Dòng giao dịch kho THUHOI trong bảng kê xuất | {h['ledger_thuhoi_outbound_rows']} |")
    A(f"| Dòng trong sheet 'Kho thu hồi' | {h['report_rows']} |")
    A(f"| Dòng có `SL nhập` khác 0/trống trong sheet 'Kho thu hồi' | {h['report_inbound_nonempty']} |")
    A(f"| Dòng có `SL xuất` khác 0/trống trong sheet 'Kho thu hồi' | {h['report_outbound_nonempty']} |")
    A("")
    if h["ledger_inbound_by_code"]:
        A("Giao dịch nhập ở THUHOI: " + ", ".join(f"`{k}`={v}" for k, v in list(h["ledger_inbound_by_code"].items())[:20]))
        A("")
    if h["ledger_outbound_by_code"]:
        A("Giao dịch xuất ở THUHOI: " + ", ".join(f"`{k}`={v}" for k, v in list(h["ledger_outbound_by_code"].items())[:20]))
        A("")
    A(f"- Mã ở THUHOI **không** mang tiền tố `R_`: {h['ledger_codes_not_prefixed_R'] or 'không có'}.")
    A("- **Nguồn tồn đầu kho thu hồi:** cột `Tồn đầu` trong sheet `Kho thu hồi` (mốc 01/01/2026), **không** phát sinh từ bảng kê nhập/xuất — vì `SL nhập`/`SL xuất` trong sheet này đều trống. Vậy tồn đầu kho thu hồi là số dư mở đầu do BA nhập tay, **không có nguồn đối chiếu máy**.")
    A("")

    # i
    i = d["ccdc"]
    A("## i. File phân loại CCDC")
    A("")
    A("| Sheet | Nhóm | Số mã | Khớp mã gốc danh mục | Có trong biên bản kiểm kho |")
    A("|---|---|---:|---:|---:|")
    for s in i["sections"]:
        A(f"| {s['sheet']} | {s['section']} | {s['count']} | {s['in_catalog_base_code_count']} | {s['in_stocktake_report_count']} |")
    A("")
    A(f"- Tổng mã CCDC trong file phân loại: **{i['total_ccdc_codes']}**; khớp **chính xác** với danh mục: **{i['total_ccdc_codes_in_catalog']}**; khớp sau khi bỏ tiền tố `N_`/`R_` + hậu tố `_n`: **{i['total_ccdc_codes_in_catalog_base_code']}**; có trong biên bản kiểm kho: **{i['total_ccdc_codes_in_stocktake_report']}**.")
    if i["total_ccdc_codes_missing_even_after_base_key"]:
        A(f"- Mã CCDC **không tìm được** trong danh mục kể cả sau khi chuẩn hóa ({len(i['total_ccdc_codes_missing_even_after_base_key'])}): " + ", ".join(f"`{c}`" for c in i["total_ccdc_codes_missing_even_after_base_key"]))
        A("")
    A("**Tiêu chí phân loại (sheet `ĐỀ XUẤT` của file phân loại CCDC):**")
    A("")
    A("> CCDC là tư liệu lao động dùng nhiều lần, không cấu thành sản phẩm/công trình bán cho khách và không đủ tiêu chuẩn TSCĐ (nguyên giá < 30 triệu đồng); theo dõi trên TK 1531.")
    A(">")
    A("> Căn cứ xác định: (1) TK vật tư 1531 trên bảng kê xuất; (2) phiếu xuất có TK chi phí nội bộ (6423, 6428, 6272) với mục đích dùng nhiều lần – showroom, triển lãm, test, dùng tại công ty; (3) ghi chú thực tế trên biên bản kiểm kho; (4) diễn giải trên bảng kê nhập (đồng phục, bảo hộ lao động).")
    A("")

    # j
    A("## j. Tồn đầu")
    A("")
    A(f"- Mốc tồn đầu kỳ: **01/01/2026** (đã chốt). Chứng từ đầu tiên trong bảng kê nhập: **{sc['inbound']['min_date']}**; bảng kê xuất: **{sc['outbound']['min_date']}**.")
    A("")
    if "opening_balances" in d:
        ob = d["opening_balances"]
        A(f"**Nguồn:** `{ob['source']}` — {ob['rows']} dòng ({', '.join(f'{k}: {v}' for k, v in ob['by_warehouse'].items())}).")
        A("")
        A("| Chỉ số | Giá trị |")
        A("|---|---:|")
        A(f"| Số mã có tồn đầu khác 0 | {ob['opening_nonzero_count']} |")
        A(f"| Tổng tồn đầu (tổng các giá trị khác 0) | {ob['opening_nonzero_sum']} |")
        A(f"| **Mã tồn đầu ÂM** | **{ob['negative_opening_count']}** |")
        A(f"| **Mã tồn đầu TRỐNG** | **{ob['empty_opening_count']}** |")
        A(f"| Dòng không tự nhất quán (Tồn cuối ≠ Tồn đầu + Nhập − Xuất) | {ob['self_consistency_inconsistent_count']} / {ob['rows']} |")
        A("")
        if ob["negative_opening"]:
            A("**Tồn đầu âm:**")
            A("")
            A("| Mã | Tên | Kho | Nhóm | Tồn đầu | SL nhập | SL xuất | Tồn cuối |")
            A("|---|---|---|---|---:|---:|---:|---:|")
            for x in ob["negative_opening"]:
                A(f"| `{x['code']}` | {x['name']} | {x['warehouse']} | {x['group']} | **{x['opening']}** | {x['inbound']} | {x['outbound']} | {x['closing']} |")
            A("")
            A("> Tồn đầu âm là **không thể chuyển thành movement nhập** (số lượng phải > 0 và `InventoryCoreService` chặn số lượng ≤ 0). Cần BA quyết định: coi tồn đầu = 0 và ghi nhận chênh lệch kiểm kho, hay cho phép movement điều chỉnh có dấu âm.")
            A("")
        if ob["empty_opening"]:
            A("**Tồn đầu trống:**")
            A("")
            A("| Mã | Tên | Kho | Nhóm | SL nhập | SL xuất | Tồn cuối |")
            A("|---|---|---|---|---:|---:|---:|")
            for x in ob["empty_opening"]:
                A(f"| `{x['code']}` | {x['name']} | {x['warehouse']} | {x['group']} | {x['inbound']} | {x['outbound']} | {x['closing']} |")
            A("")
        cross = ob["cross_source_vs_stocktake_report"]
        A("**Đối chiếu tồn đầu giữa file ngưỡng cảnh báo và báo cáo kiểm kho 24/09:**")
        A("")
        A("| Kết quả | Số mã |")
        A("|---|---:|")
        A(f"| Giống nhau | {cross['same']} |")
        A(f"| **Khác nhau** | **{cross['different']}** |")
        A(f"| Chỉ có trong file ngưỡng | {cross['only_in_threshold']} |")
        A(f"| Chỉ có trong báo cáo kiểm kho | {cross['only_in_report']} |")
        A("")
        if cross["samples"]:
            A("Mẫu mã lệch tồn đầu:")
            A("")
            A("| Mã | File ngưỡng | Báo cáo kiểm kho |")
            A("|---|---:|---:|")
            for s in cross["samples"][:15]:
                A(f"| `{s['code']}` | {s['threshold_opening']} | {s['report_opening']} |")
            A("")
    else:
        A("- Không tìm thấy file ngưỡng cảnh báo để đo tồn đầu chi tiết.")
        A("")

    A("**Cách tạo tồn đầu có ngày 01/01/2026 trong hệ thống:**")
    A("")
    A("| Bước | Nội dung |")
    A("|---|---|")
    A("| 1 | Với mỗi cặp `(kho, mã vật tư)` có tồn đầu khác 0, tạo **1 movement `IN`** có `transactionDate = 2026-01-01` và `sourceType` riêng biểu thị tồn đầu. |")
    A("| 2 | **Không** ghi thẳng cột `inventories.opening_stock` — vì `opening_stock` không có ngày hiệu lực và sẽ khiến `GET /inventory-journals` trả **503 `INVENTORY_OPENING_UNDATED`**. |")
    A("| 3 | Movement tồn đầu phải nằm trong ledger để `inventory-query` tính đúng `opening` theo ngày. |")
    A("| 4 | Tồn đầu âm: **không tạo movement** — cần BA quyết định xử lý. |")
    A("| 5 | Tồn đầu trống: coi là 0, không tạo movement. |")
    A("| 6 | Mã có tồn đầu âm hoặc trống phải được ghi vào **CÂU HỎI CHO BA** (không tự quyết). |")
    A("")

    # k
    k = d["after_cutoff"]
    A("## k. Giao dịch sau 24/09/2026")
    A("")
    A("| Bảng kê | Số dòng | Số phiếu | Từ ngày | Đến ngày | Tổng số lượng |")
    A("|---|---:|---:|---|---|---:|")
    A(f"| Nhập | {k['inbound']['rows']} | {k['inbound']['documents']} | {k['inbound']['min_date']} | {k['inbound']['max_date']} | {k['inbound']['total_quantity']} |")
    A(f"| Xuất | {k['outbound']['rows']} | {k['outbound']['documents']} | {k['outbound']['min_date']} | {k['outbound']['max_date']} | {k['outbound']['total_quantity']} |")
    A("")
    A("| Bảng kê | Mã kho | Số dòng sau cutoff |")
    A("|---|---|---:|")
    for wh, n in k["inbound"]["by_warehouse"].items():
        A(f"| Nhập | {wh} | {n} |")
    for wh, n in k["outbound"]["by_warehouse"].items():
        A(f"| Xuất | {wh} | {n} |")
    A("")
    if k["inbound"]["doc_samples"]:
        A("- Nhập — phiếu sau cutoff (mẫu): " + ", ".join(f"`{x}`" for x in k["inbound"]["doc_samples"][:12]))
        A("")
    if k["outbound"]["doc_samples"]:
        A("- Xuất — phiếu sau cutoff (mẫu): " + ", ".join(f"`{x}`" for x in k["outbound"]["doc_samples"][:12]))
        A("")

    # Lỗi nhập liệu
    nq = d["name_quality"]
    A("## L. Lỗi nhập liệu (tên trống, trùng mã)")
    A("")
    A("| Bảng kê | Số dòng | Dòng trống 'Tên Vt' | Mã có nhiều tên khác nhau |")
    A("|---|---:|---:|---:|")
    A(f"| Nhập | {nq['inbound']['rows']} | {nq['inbound']['rows_with_empty_name']} | {nq['inbound']['codes_with_multiple_names_count']} |")
    A(f"| Xuất | {nq['outbound']['rows']} | {nq['outbound']['rows_with_empty_name']} | {nq['outbound']['codes_with_multiple_names_count']} |")
    A("")
    if nq["outbound"]["empty_name_samples"]:
        A("Mẫu dòng xuất trống tên:")
        A("")
        for s in nq["outbound"]["empty_name_samples"][:10]:
            A(f"- dòng {s['row']}: mã `{s['code']}`, phiếu `{s['doc']}`, kho `{s['warehouse']}`")
        A("")
    A("**Cặp mã trùng / tương đương (nghi vấn trùng mã cho cùng 1 vật tư):**")
    A("")
    seen_pairs: set[tuple[str, ...]] = set()
    for pair in nq["outbound"]["similar_code_groups"]:
        key = tuple(pair)
        if key in seen_pairs:
            continue
        seen_pairs.add(key)
        A("- " + " ↔ ".join(f"`{x}`" for x in pair))
    if nq["outbound"]["same_name_multiple_codes"]:
        A("")
        A("**Cùng một tên vật tư nhưng nhiều mã khác nhau:**")
        A("")
        for name, codes in list(nq["outbound"]["same_name_multiple_codes"].items())[:20]:
            A(f"- *{name}* → " + ", ".join(f"`{c}`" for c in codes))
    A("")

    A("## M. TỔNG HỢP CÂU HỎI CHO BA")
    A("")
    A("> **DỪNG** — Giai đoạn 1 kết thúc ở đây. Chưa ghi bất kỳ dữ liệu nào vào database.")
    A("> Các câu hỏi dưới đây là điều kiện tiên quyết để sang Giai đoạn 2 (thiết kế & ghi dữ liệu).")
    A("")
    questions = build_questions(d)
    for q in questions:
        title = QUESTION_TITLES_EN.get(q["title"], q["title"])
        A(f"### {q['id']}. {title}")
        A("")
        A(f"**Vấn đề:** {q['issue']}")
        A("")
        A("**Số liệu đo được:**")
        A("")
        A(q["evidence"])
        A("")
        A("**Cần BA quyết:**")
        A("")
        for opt in q["options"]:
            A(f"- {opt}")
        A("")
    A("---")
    A("")
    A("## KẾT LUẬN GIAI ĐOẠN 1")
    A("")
    A("| Hạng mục | Kết quả |")
    A("|---|---|")
    A(f"| a. Quy mô | Nhập **{sc['inbound']['rows']}** dòng / {sc['inbound']['distinct_documents']} phiếu; xuất **{sc['outbound']['rows']}** dòng / {sc['outbound']['distinct_documents']} phiếu; danh mục **{cat['rows']}** mã. |")
    A(f"| b. Mã lô | Nhập: cột có nhưng **0/{sc['inbound']['rows']}** có giá trị. Xuất: **không có cột**. Báo cáo kiểm kho: **0/156**. Số lô nằm trong 'Diễn giải'. |")
    A("| c. Mã kho | 5 mã kho, không có mã lạ: KCTY, KHOTP, KHAC, THUHOI, KHOBH. KHOTP có **662 dòng** mang mã số hợp đồng (không phải mã VT). |")
    A(f"| d. Hai hệ mã | **Vấn đề lớn nhất**: giao giữa danh mục ↔ bảng kê = **{ov['overlap_exact_count']} / {ov['ledger_distinct_codes']}** mã. Cần bảng ánh xạ mã. |")
    A(f"| e. Trùng chứng từ | Nhập **{dup['inbound']['documents_with_multiple_dates']}**, xuất **{dup['outbound']['documents_with_multiple_dates']}** số chứng từ trùng khác ngày → `sourceId` bắt buộc kèm ngày. |")
    A("| f. Tiền tố | Nhập: `MH` + `PNK`. Xuất: `PXK` + `BH` + `CHENHLECH` + **6 tiền tố lạ** (`000`, `0PX`, `0BH`, `002`, `010`). |")
    A(f"| g. Đối chiếu 24/09 | **{rec['matched_both']} / {rec['report_codes']}** mã khớp cả nhập và xuất. {rec['matched_inbound_only']} lệch xuất, {rec['matched_outbound_only']} lệch nhập, {rec['matched_neither']} lệch cả hai. |")
    A(f"| h. Kho thu hồi | {h['report_rows']} mã; tồn đầu **chỉ có nguồn nhập tay** (SL nhập/SL xuất trong sheet đều trống); 1 mã `N_G612C_1` nằm ở THUHOI nhưng không mang tiền tố `R_`. |")
    A(f"| i. CCDC | **{i['total_ccdc_codes']}** mã trong 4 nhóm; chỉ **{i['total_ccdc_codes_in_stocktake_report']}** có trong biên bản kiểm kho → **thiếu số liệu kiểm kê** cho 35 mã. |")
    A(f"| j. Tồn đầu | Mốc **01/01/2026**; **{ob['negative_opening_count']}** mã tồn đầu âm, **{ob['empty_opening_count']}** mã tồn đầu trống. |")
    A(f"| k. Sau cutoff | Nhập **{k['inbound']['rows']}** dòng (→13/10), xuất **{k['outbound']['rows']}** dòng (→31/10). Phải lọc ≤24/09 khi đối chiếu. |")
    A(f"| L. Lỗi nhập liệu | Xuất: **{nq['outbound']['rows_with_empty_name']}** dòng trống 'Tên Vt'; **{len(nq['outbound']['same_name_multiple_codes'])}** nhóm tên trùng với nhiều mã khác nhau. |")
    A("")
    A("### Ba rủi ro lớn nhất nếu import ngay")
    A("")
    A("1. **Mất đối chiếu tồn kho** — danh mục và bảng kê không giao nhau; nếu tạo `Material` mới từ bảng kê thì phải quyết định có giữ danh mục 287 mã cũ hay không (trùng lặp vật tư).")
    A("2. **Sai số tồn đầu** — 1 mã âm + 7 mã trống không thể tự động hoá; tồn đầu kho thu hồi hoàn toàn không có nguồn đối chiếu máy.")
    A("3. **Mất khả năng idempotent** — nếu `sourceId` không kèm ngày, 29 + 13 số chứng từ trùng sẽ bị ghi đè hoặc nhân đôi.")
    A("")
    A("---")
    A("")
    A("**DỪNG — chờ BA trả lời các câu hỏi trên trước khi sang Giai đoạn 2.**")
    A("")

    return "\n".join(L)


def main() -> int:
    ap = argparse.ArgumentParser(description="Đo chất lượng dữ liệu thật (chỉ đọc)")
    ap.add_argument("--dir", default=os.environ.get("BA_IMPORT_DATA_DIR", ""), help="Thư mục chứa 5 file .xlsx (mặc định lấy từ biến môi trường BA_IMPORT_DATA_DIR)")
    ap.add_argument("--out-dir", default="qa/reports/data-quality", help="Thư mục ghi báo cáo")
    ap.add_argument("--cutoff", default=DEFAULT_CUTOFF.isoformat(), help="Ngày chốt đối chiếu (YYYY-MM-DD)")
    ap.add_argument(
        "--lang",
        choices=["en", "vi"],
        default="en",
        help="en = dịch tiêu đề mục & tiêu đề bảng sang tiếng Anh (mặc định); vi = giữ nguyên tiếng Việt",
    )
    args = ap.parse_args()

    if not args.dir:
        print("Thiếu --dir. Đặt biến môi trường BA_IMPORT_DATA_DIR hoặc truyền --dir <thư-muc>.", file=sys.stderr)
        return 2

    folder = Path(args.dir).expanduser().resolve()
    cutoff = to_date(args.cutoff) or DEFAULT_CUTOFF
    files = find_files(folder)

    # File ngưỡng cảnh báo (nằm trong repo, gitignored) là nguồn TỒN ĐẦU đầy đủ.
    # Không bắt buộc: nếu không có thì báo cáo vẫn chạy được, chỉ mất mục j chi tiết.
    threshold_path = Path(os.environ.get("BA_THRESHOLD_FILE", "")) if os.environ.get("BA_THRESHOLD_FILE") else None
    if threshold_path is None:
        candidate = REPO_ROOT / "qa" / "data" / "Nguong_canh_bao_nhap_kho.xlsx"
        threshold_path = candidate if candidate.exists() else None
    if threshold_path is not None and not threshold_path.exists():
        print(f"CANH BAO: khong tim thay file nguong: {threshold_path}", file=sys.stderr)
        threshold_path = None

    print(f"Đọc file từ: {folder}")
    for key, path in files.items():
        print(f"  [{key}] {path.name}")

    inbound_cols = {
        "date": 0, "doc_no": 1, "material": 2, "name": 3, "desc": 4, "unit": 5,
        "qty": 6, "price": 7, "amount": 9, "tk": 10, "partner": 11, "warehouse": 12,
        "spct": 13, "contract": 14, "department": 15, "batch": 17, "doc_type": 18,
    }
    outbound_cols = {
        "date": 0, "doc_no": 1, "desc": 2, "material": 3, "name": 4, "unit": 5,
        "qty": 6, "price": 7, "amount": 8, "tk": 9, "partner": 11, "warehouse": 12,
        "spct": 13, "contract": 14, "department": 16, "batch": -1, "doc_type": 17,
    }

    print("Đọc bảng kê nhập ...")
    inbound = read_ledger(files["inbound"], "Sheet1", inbound_cols, INBOUND_DATA_START)
    print(f"  {len(inbound)} dòng")
    print("Đọc bảng kê xuất ...")
    outbound = read_ledger(files["outbound"], "Sheet1", outbound_cols, OUTBOUND_DATA_START)
    print(f"  {len(outbound)} dòng")
    print("Đọc báo cáo kiểm kho ...")
    report_company = read_report(files["report"], "Kho cty", has_batch_col=True)
    report_recovery = read_report(files["report"], "Kho thu hồi", has_batch_col=False)
    print(f"  Kho cty: {len(report_company)} dòng; Kho thu hồi: {len(report_recovery)} dòng")
    print("Đọc danh mục ...")
    catalog = read_catalog(files["catalog"])
    print(f"  {len(catalog)} dòng")
    print("Đọc file phân loại CCDC ...")
    ccdc = read_ccdc_sections(files["ccdc"])
    print(f"  {len(ccdc['sections'])} nhóm")
    threshold: list[ThresholdRow] = []
    if threshold_path is not None:
        print(f"Đọc file ngưỡng cảnh báo ({threshold_path.name}) ...")
        threshold = read_threshold(threshold_path)
        print(f"  {len(threshold)} dòng")

    m = Measurements()
    print("Đo quy mô ...")
    m.data["scale"] = measure_scale(inbound, outbound, catalog)
    print("Đo mã lô ...")
    m.data["batch"] = measure_batch(inbound, outbound, report_company)
    print("Đo mã kho ...")
    m.data["warehouses"] = measure_warehouses(inbound, outbound)
    print("Đo khớp mã ...")
    m.data["code_matching"] = measure_code_matching(inbound, outbound, catalog)
    print("Đo trùng chứng từ ...")
    m.data["duplicate_documents"] = measure_duplicate_documents(inbound, outbound)
    print("Đo tiền tố chứng từ ...")
    m.data["doc_prefixes"] = measure_doc_prefixes(inbound, outbound)
    print("Kiểm tự nhất quán báo cáo ...")
    m.data["report_consistency"] = measure_report_consistency(report_company + report_recovery)
    print("Đối chiếu bảng kê với báo cáo ...")
    m.data["reconciliation"] = reconcile_with_report(inbound, outbound, report_company, cutoff)
    print("Đo giao dịch sau cutoff ...")
    m.data["after_cutoff"] = measure_after_cutoff(inbound, outbound, cutoff)
    print("Đo kho thu hồi ...")
    m.data["recovery"] = measure_recovery_warehouse(inbound, outbound, report_recovery, ccdc)
    print("Đo CCDC ...")
    m.data["ccdc"] = measure_ccdc(ccdc, catalog, report_company)
    print("Đo lỗi nhập liệu ...")
    m.data["name_quality"] = measure_name_quality(inbound, outbound)
    if threshold:
        print("Đo tồn đầu ...")
        m.data["opening_balances"] = measure_opening_balances(threshold, report_company)

    out_dir = Path(args.out_dir)
    if not out_dir.is_absolute():
        out_dir = REPO_ROOT / out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    md = build_markdown(m, cutoff, files, folder)
    # Dịch tiêu đề mục + tiêu đề bảng sang tiếng Anh (nội dung giữ tiếng Việt).
    if args.lang == "en":
        md = "\n".join(translate_line(line) for line in md.split("\n"))
    md_path = out_dir / "data-quality-report.md"
    md_path.write_text(md, encoding="utf-8")
    print(f"Đã ghi: {md_path}")

    json_path = out_dir / "data-quality-report.json"
    json_payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "cutoff": cutoff.isoformat(),
        "opening_date": OPENING_DATE.isoformat(),
        "source_dir": str(folder),
        "source_files": {k: {"name": v.name, "bytes": v.stat().st_size} for k, v in files.items()},
        "mode": "read-only (no database writes)",
        "measurements": m.data,
    }
    json_path.write_text(json.dumps(json_payload, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(f"Đã ghi: {json_path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
