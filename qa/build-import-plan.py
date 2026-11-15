#!/usr/bin/env python3
"""Giai đoạn 2a — Bộ khung import chuẩn hoá (read-only, KHÔNG ghi database).

Đọc 5 file Excel của BA, chuẩn hoá về một mô hình dữ liệu thống nhất, rồi sinh
ra "import plan" để BA rà soát trước khi ghi vào hệ thống.

Nguyên tắc (giữ đúng kỷ luật của Giai đoạn 1):
- CHỈ ĐỌC. Không ghi DB, không ghi `ai/knowledge`, không gửi Gemini.
- Không tự quyết nghiệp vụ chưa có câu trả lời của BA. Mỗi quyết định nghiệp vụ
  đều gắn với một câu hỏi trong báo cáo Giai đoạn 1 (Q1..Q12).
- Mọi dòng bị loại đều được liệt kê kèm lý do, không âm thầm bỏ.

Đầu ra (mặc định `qa/reports/import-plan/`):
- `import-plan.json` — toàn bộ kế hoạch import (machine readable)
- `import-plan.md`   — bản tóm tắt cho BA rà soát
- `mapping-template.csv` — mẫu bảng ánh xạ mã để BA điền (cho Q1)

Dùng:
    $env:BA_IMPORT_DATA_DIR = "E:\\toantrung-wms"
    python qa/build-import-plan.py
    python qa/build-import-plan.py --mapping qa/data/mapping.csv
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from typing import Any

import openpyxl

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

REPO_ROOT = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------------------
# Hằng số cấu hình
# ---------------------------------------------------------------------------
OPENING_DATE = date(2026, 1, 1)
DEFAULT_CUTOFF = date(2026, 9, 24)

#: Chiều nghiệp vụ -> tiền tố số chứng từ dự kiến.
EXPECTED_PREFIXES: dict[str, set[str]] = {
    "INBOUND": {"MH", "PN", "PNK"},
    "OUTBOUND": {"PX", "PXK", "BH", "CH"},
}

#: Tiền tố lạ -> cần BA giải thích (Q7).
KNOWN_ODD_PREFIXES = {"00", "0P", "0B"}

#: Mã dạng số hợp đồng / số báo giá (KHOTP) — KHÔNG phải mã vật tư.
#: Không thể ánh xạ sang danh mục vì bản chất, nên tách riêng khỏi bảng ánh xạ.
CONTRACT_CODE = re.compile(r"/|\d{2}[.\-]\d{2}[.\-]\d{2,4}")


def is_contract_like(code: str) -> bool:
    """Mã dạng số hợp đồng / số báo giá (VD `00101/2026/HDCCTB`, `BG 17.02.2026`)."""
    return bool(code) and bool(CONTRACT_CODE.search(code))

#: Phiếu điều chỉnh giá: số lượng = 0 nhưng thành tiền khác 0 (Q7).
ADJUSTMENT_PREFIX = "CHENHLECH"

# ---------------------------------------------------------------------------
# Quyết định BA đã chốt (15/11/2026) — nguồn nghiệp vụ cho Giai đoạn 2b
# ---------------------------------------------------------------------------

#: A3-A — Tồn đầu ghi bằng movement riêng, tách khỏi phiếu nhập thật.
OPENING_SOURCE_TYPE = "OPENING_BALANCE"

#: C3-A — Phiếu CHENHLECH tạo loại chứng từ ADJUSTMENT (điều chỉnh giá trị,
#: không đổi số lượng). Thông tin điều chỉnh giá phải giữ lại cho kế toán.
ADJUSTMENT_SOURCE_TYPE = "ADJUSTMENT"

#: E3-C — Mã tạm hoãn, chờ kế toán kho xác nhận kho trước khi import.
HELD_CODES: dict[str, str] = {
    "N_G612C_1": "Tạm hoãn theo E3-C: tồn đầu lệch (8 so với 3), có xuất 12 ở THUHOI "
    "nhưng chưa đủ căn cứ chọn kho — chờ kế toán kho xác nhận",
}

#: B2-A — 7 mã tồn đầu để trống: tồn đầu = 0, đưa vào danh sách đối chiếu thủ công.
BLANK_OPENING_CODES: dict[str, str] = {
    "CAP4MAUDO": "Tồn đầu trống — đối chiếu thủ công",
    "RUOTGA30": "Tồn đầu trống — đối chiếu thủ công",
    "INOX VUÔNG 50": "Tồn đầu trống — đối chiếu thủ công",
    "INOX VUÔNG 50x100": "Tồn đầu trống — đối chiếu thủ công",
    "SATVUONG30": "Tồn đầu trống — đối chiếu thủ công",
    "NHOMTHANH": "Tồn đầu trống — đối chiếu thủ công",
    "C10": "Tồn đầu trống — đối chiếu thủ công",
}

#: B1-A — Tồn đầu âm: đặt 0, ghi chênh lệch vào biên bản điều chỉnh.
NEGATIVE_OPENING_CODES: dict[str, float] = {
    "DAYMANG CAT5E": -31.0,
}

#: B3-A — Kho thu hồi giữ riêng, không dùng làm căn cứ đối chiếu.
RECOVERED_WAREHOUSE = "THUHOI"

#: C2-A — Giữ toàn bộ dòng tiền tố lạ trong OUTBOUND_VOUCHER (không loại dòng nào).
#: BA rà sau; chỉ ghi cảnh báo.
ODD_PREFIX_POLICY = "Giữ trong OUTBOUND_VOUCHER theo C2-A (BA rà sau)"

#: E2-A — Nhóm vật tư CCDC (tách riêng tồn CCDC, chờ đợt kiểm kê riêng).
CCDC_FLAG_NAME = "isCcdc"

FILE_NAMES = {
    "inbound": "BẢNG KÊ NHẬP.xlsx",
    "outbound": "BẢNG KÊ XUẤT.xlsx",
    "catalog": "DANH MỤC VẬT TƯ.xlsx",
    "stocktake": "BÁO CÁO KIỂM KHO_24.09 (HẰNG) (1).xlsx",
    "ccdc": "PHAN_LOAI_CCDC_THEO_MAU_KIEM_KHO_24.09.xlsx",
}


# ---------------------------------------------------------------------------
# Kiểu dữ liệu
# ---------------------------------------------------------------------------
@dataclass
class LedgerLine:
    """Một dòng chi tiết trong bảng kê nhập / xuất."""

    direction: str  # "INBOUND" | "OUTBOUND"
    sheet: str
    excel_row: int  # dòng Excel 1-based -> dùng làm sourceLineKey
    doc_date: date | None
    doc_no: str
    material_code: str
    material_name: str
    description: str
    unit: str
    quantity: float
    unit_price: float
    amount: float
    cost: float
    warehouse: str
    supplier_code: str
    contract_code: str
    project_code: str
    batch_code: str
    prefix: str
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass
class ImportPlan:
    """Kế hoạch import của một chiều nghiệp vụ."""

    direction: str
    lines: list[LedgerLine] = field(default_factory=list)
    excluded: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[dict[str, Any]] = field(default_factory=list)
    #: Phiếu điều chỉnh giá (C3-A) — giữ riêng, không sinh movement.
    adjustments: list[LedgerLine] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Tiện ích
# ---------------------------------------------------------------------------
def norm_code(value: Any) -> str:
    """Chuẩn hóa mã: bỏ khoảng trắng thừa."""
    if value is None:
        return ""
    return str(value).strip()


def norm_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def to_float(value: Any) -> float:
    """Chuyển ô Excel sang float. Ô trống / chữ -> 0.0."""
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    if not text:
        return 0.0
    # Excel có thể lưu số dạng "1.234,56" (VN) hoặc "1234.56" (số thuần)
    if re.fullmatch(r"-?\d{1,3}(\.\d{3})+(,\d+)?", text):
        text = text.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"-?\d+,\d+", text):
        text = text.replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return 0.0


def to_date(value: Any) -> date | None:
    """Chuyển ô Excel sang date. Nhiều kiểu trong file BA."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    for fmt in ("%d/%m/%Y", "%d/%m/%y", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def sheet_rows(ws, start_row: int):
    """Lặp qua các dòng từ `start_row`, trả về (số dòng Excel, tuple giá trị)."""
    for offset, values in enumerate(ws.iter_rows(min_row=start_row, values_only=True)):
        yield start_row + offset, values


def find_header_row(ws, must_have: list[str], max_scan: int = 25) -> int:
    """Tìm dòng header chứa đủ các cột bắt buộc."""
    for row_idx, values in enumerate(ws.iter_rows(min_row=1, max_row=max_scan, values_only=True), 1):
        headers = {norm_text(v) for v in values if v is not None}
        if all(any(mh.lower() in h.lower() for h in headers) for mh in must_have):
            return row_idx
    raise RuntimeError(f"Không tìm thấy dòng header chứa {must_have}")


def build_header_index(headers: tuple) -> dict[str, int]:
    """Map tên cột (chuẩn hóa) -> chỉ số. Hỗ trợ header có khoảng trắng."""
    index: dict[str, int] = {}
    for i, raw in enumerate(headers):
        key = norm_text(raw).lower()
        if key:
            index[key] = i
    return index


def pick(index: dict[str, int], *candidates: str) -> int | None:
    """Trả về chỉ số cột đầu tiên khớp một trong các tên ứng viên."""
    for cand in candidates:
        if cand.lower() in index:
            return index[cand.lower()]
    return None


# ---------------------------------------------------------------------------
# Đọc bảng kê
# ---------------------------------------------------------------------------
def read_ledger(path: Path, direction: str) -> tuple[list[LedgerLine], list[dict[str, Any]]]:
    """Đọc bảng kê nhập hoặc xuất.

    Trả về (dòng hợp lệ, dòng bị loại kèm lý do).
    """
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb[wb.sheetnames[0]]
    sheet_name = wb.sheetnames[0]

    header_row = find_header_row(ws, ["Ngày ct", "Số ct", "Mã Vt"])
    headers = next(ws.iter_rows(min_row=header_row, max_row=header_row, values_only=True))
    idx = build_header_index(headers)

    col_date = pick(idx, "ngày ct", "ngay ct")
    col_doc = pick(idx, "số ct", "so ct")
    col_code = pick(idx, "mã vt", "ma vt")
    col_name = pick(idx, "tên vt", "ten vt")
    col_desc = pick(idx, "diễn giải", "dien giai")
    col_unit = pick(idx, "đvt", "dvt")
    col_qty = pick(idx, "số lượng", "so luong")
    col_price = pick(idx, "đơn giá", "don gia")
    col_amount = pick(idx, "thành tiền", "thanh tien")
    col_cost = pick(idx, "chi phí", "chi phi")
    col_wh = pick(idx, "mã kho", "mã kho", "ma kho")
    col_supplier = pick(idx, "mã kh", "ma kh")
    col_contract = pick(idx, "mã spct", "ma spct")
    col_project = pick(idx, "mã nx", "ma nx", "mã hđ", "ma hđ")
    col_batch = pick(idx, "mã lô", "ma lo")

    lines: list[LedgerLine] = []
    excluded: list[dict[str, Any]] = []

    for excel_row, values in sheet_rows(ws, header_row + 1):
        def cell(col: int | None) -> Any:
            if col is None or col >= len(values):
                return None
            return values[col]

        code = norm_code(cell(col_code))
        doc_no = norm_code(cell(col_doc))
        qty = to_float(cell(col_qty))

        # Dòng hoàn toàn trống -> bỏ qua (không phải "loại" có ý nghĩa)
        if not code and not doc_no and qty == 0.0:
            continue

        if not code:
            excluded.append(
                {
                    "row": excel_row,
                    "reason": "MISSING_MATERIAL_CODE",
                    "detail": "Thiếu mã vật tư",
                    "docNo": doc_no,
                }
            )
            continue

        if not doc_no:
            excluded.append(
                {
                    "row": excel_row,
                    "reason": "MISSING_DOCUMENT_NUMBER",
                    "detail": "Thiếu số chứng từ",
                    "materialCode": code,
                }
            )
            continue

        doc_date = to_date(cell(col_date))
        if doc_date is None:
            excluded.append(
                {
                    "row": excel_row,
                    "reason": "MISSING_DATE",
                    "detail": "Không đọc được ngày chứng từ",
                    "docNo": doc_no,
                    "materialCode": code,
                }
            )
            continue

        prefix = ""
        m = re.match(r"^([A-Za-z]*)", doc_no)
        if m:
            prefix = m.group(1).upper()

        lines.append(
            LedgerLine(
                direction=direction,
                sheet=sheet_name,
                excel_row=excel_row,
                doc_date=doc_date,
                doc_no=doc_no,
                material_code=code,
                material_name=norm_text(cell(col_name)),
                description=norm_text(cell(col_desc)),
                unit=norm_text(cell(col_unit)),
                quantity=qty,
                unit_price=to_float(cell(col_price)),
                amount=to_float(cell(col_amount)),
                cost=to_float(cell(col_cost)),
                warehouse=norm_code(cell(col_wh)),
                supplier_code=norm_code(cell(col_supplier)),
                contract_code=norm_code(cell(col_contract)),
                project_code=norm_code(cell(col_project)),
                batch_code=norm_code(cell(col_batch)),
                prefix=prefix,
                raw={
                    "ngay_ct": norm_text(cell(col_date)),
                    "ma_vt": code,
                    "so_luong": qty,
                    "don_gia": to_float(cell(col_price)),
                    "thanh_tien": to_float(cell(col_amount)),
                },
            )
        )

    wb.close()
    return lines, excluded


# ---------------------------------------------------------------------------
# Đọc danh mục
# ---------------------------------------------------------------------------
def read_catalog(path: Path) -> list[dict[str, str]]:
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb["Main"]
    header_row = find_header_row(ws, ["Mã vật tư", "Tên vật tư"])
    headers = next(ws.iter_rows(min_row=header_row, max_row=header_row, values_only=True))
    idx = build_header_index(headers)
    col_cat = pick(idx, "loại vật tư", "loai vat tu")
    col_code = pick(idx, "mã vật tư", "ma vat tu")
    col_name = pick(idx, "tên vật tư", "ten vat tu")

    items: list[dict[str, str]] = []
    for _row, values in sheet_rows(ws, header_row + 1):
        code = norm_code(values[col_code] if col_code is not None and col_code < len(values) else None)
        if not code:
            continue
        items.append(
            {
                "category": norm_text(values[col_cat] if col_cat is not None and col_cat < len(values) else None),
                "code": code,
                "name": norm_text(values[col_name] if col_name is not None and col_name < len(values) else None),
            }
        )
    wb.close()
    return items


# ---------------------------------------------------------------------------
# Đọc tồn đầu (biên bản kiểm kho) + danh sách CCDC
# ---------------------------------------------------------------------------
#: Nhóm CCDC trong file phân loại -> ghi nhận để đặt cờ `isCcdc` (E2-A).
CCDC_GROUP_MARKERS = (
    "CÔNG CỤ DỤNG CỤ THEO SỔ",
    "VẬT TƯ XUẤT DÙNG NỘI BỘ",
    "ĐỒNG PHỤC",
    "VẬT TƯ TỒN KHO CÓ TÍNH",
)

#: Kho suy ra từ tên sheet của báo cáo kiểm kho.
SHEET_WAREHOUSE_HINTS = (
    ("thu hồi", RECOVERED_WAREHOUSE),
    ("thu hoi", RECOVERED_WAREHOUSE),
    ("otp", "KHOTP"),
    ("công ty", "KCTY"),
    ("cong ty", "KCTY"),
    ("cty", "KCTY"),
)


def warehouse_from_sheet_name(sheet_name: str) -> str:
    """Suy ra mã kho từ tên sheet (ưu tiên hơn dòng tiêu đề bị copy chéo)."""
    text = sheet_name.strip().lower()
    for hint, code in SHEET_WAREHOUSE_HINTS:
        if hint in text:
            return code
    return ""


@dataclass
class OpeningBalance:
    """Tồn đầu kỳ của một mã tại một kho (nguồn: biên bản kiểm kho)."""

    warehouse: str
    code: str
    name: str
    unit: str
    opening: float | None  # None = để trống trong biên bản
    closing: float
    actual: float | None
    diff: float | None
    note: str
    sheet: str = ""
    excel_row: int = 0


def read_opening_balances(path: Path) -> list[OpeningBalance]:
    """Đọc tồn đầu từ biên bản kiểm kho (sheet 'Kho cty' + 'Kho thu hồi')."""
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    result: list[OpeningBalance] = []

    for sheet_name in wb.sheetnames:
        if sheet_name == "ĐỀ XUẤT":
            continue
        ws = wb[sheet_name]
        header_row = find_header_row(ws, ["Mã Vt", "Tồn cuối"])
        headers = next(ws.iter_rows(min_row=header_row, max_row=header_row, values_only=True))
        idx = build_header_index(headers)

        col_code = pick(idx, "mã vt", "ma vt")
        col_name = pick(idx, "tên vt", "ten vt")
        col_unit = pick(idx, "đvt", "dvt")
        col_open = pick(idx, "tồn đầu", "ton dau")
        col_close = pick(idx, "tồn cuối", "ton cuoi")
        col_actual = pick(idx, "thực kiểm", "thuc kiem")
        col_diff = pick(idx, "chênh lệch", "chenh lech")
        col_note = pick(idx, "ghi chú sp", "ghi chú", "ghi chu")

        warehouse = ""
        for _row, values in enumerate(ws.iter_rows(min_row=1, max_row=header_row, values_only=True), 1):
            for value in values:
                m = re.search(r"mã kho:\s*\[([^\]]+)\]", norm_text(value), re.IGNORECASE)
                if m:
                    warehouse = m.group(1).strip().upper()
                    break
            if warehouse:
                break
        sheet_wh = warehouse_from_sheet_name(sheet_name)
        if sheet_wh:
            warehouse = sheet_wh

        for offset, values in enumerate(ws.iter_rows(min_row=header_row + 1, values_only=True)):
            excel_row = header_row + 1 + offset

            def cell(col: int | None) -> Any:
                if col is None or col >= len(values):
                    return None
                return values[col]

            code = norm_code(cell(col_code))
            if not code:
                continue

            opening_raw = cell(col_open)
            opening = to_float(opening_raw) if norm_text(opening_raw) else None
            actual_raw = cell(col_actual)
            actual = to_float(actual_raw) if norm_text(actual_raw) else None
            diff_raw = cell(col_diff)
            diff = to_float(diff_raw) if norm_text(diff_raw) else None

            result.append(
                OpeningBalance(
                    warehouse=warehouse,
                    code=code,
                    name=norm_text(cell(col_name)),
                    unit=norm_text(cell(col_unit)),
                    opening=opening,
                    closing=to_float(cell(col_close)),
                    actual=actual,
                    diff=diff,
                    note=norm_text(cell(col_note)),
                    sheet=sheet_name,
                    excel_row=excel_row,
                )
            )

    wb.close()
    return result


@dataclass
class CcdcItem:
    """Một mã CCDC kèm nhóm phân loại (E2-A: đặt cờ isCcdc, tồn đầu = 0)."""

    group: str
    code: str
    name: str
    unit: str
    opening: float | None
    closing: float
    sheet: str = ""
    excel_row: int = 0


def read_ccdc_items(path: Path) -> list[CcdcItem]:
    """Đọc danh sách vật tư CCDC từ file phân loại theo mẫu kiểm kho."""
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    result: list[CcdcItem] = []

    for sheet_name in wb.sheetnames:
        if sheet_name == "ĐỀ XUẤT":
            continue
        ws = wb[sheet_name]
        header_row = find_header_row(ws, ["Mã Vt", "Tồn cuối"])
        headers = next(ws.iter_rows(min_row=header_row, max_row=header_row, values_only=True))
        idx = build_header_index(headers)

        col_code = pick(idx, "mã vt", "ma vt")
        col_name = pick(idx, "tên vt", "ten vt")
        col_unit = pick(idx, "đvt", "dvt")
        col_open = pick(idx, "tồn đầu", "ton dau")
        col_close = pick(idx, "tồn cuối", "ton cuoi")

        current_group = ""
        for offset, values in enumerate(ws.iter_rows(min_row=header_row + 1, values_only=True)):
            excel_row = header_row + 1 + offset

            def cell(col: int | None) -> Any:
                if col is None or col >= len(values):
                    return None
                return values[col]

            code = norm_code(cell(col_code))
            if not code:
                # Dòng tiêu đề nhóm (vd 'CÔNG CỤ DỤNG CỤ THEO SỔ ...')
                for value in values:
                    text = norm_text(value).upper()
                    for marker in CCDC_GROUP_MARKERS:
                        if marker in text:
                            current_group = norm_text(value)
                            break
                    if current_group:
                        break
                continue

            opening_raw = cell(col_open)
            result.append(
                CcdcItem(
                    group=current_group,
                    code=code,
                    name=norm_text(cell(col_name)),
                    unit=norm_text(cell(col_unit)),
                    opening=to_float(opening_raw) if norm_text(opening_raw) else None,
                    closing=to_float(cell(col_close)),
                    sheet=sheet_name,
                    excel_row=excel_row,
                )
            )

    wb.close()
    return result


# ---------------------------------------------------------------------------
# Bộ khớp mã (Q1)
# ---------------------------------------------------------------------------
def normalize_key(code: str) -> str:
    """Chuẩn hóa để so khớp: bỏ khoảng trắng, `_`, `-`, không phân biệt hoa thường."""
    return re.sub(r"[\s_\-]+", "", code).upper()


def strip_legacy_prefix(code: str) -> str:
    """Bỏ tiền tố legacy `N_`/`R_` và hậu tố `_n` (quy tắc thử nghiệm, chỉ ~7% khớp)."""
    out = code
    if out[:2] in ("N_", "R_"):
        out = out[2:]
    if out.endswith("_n"):
        out = out[:-2]
    return out


class CodeMatcher:
    """Khớp mã bảng kê với mã danh mục.

    Thứ tự ưu tiên (giảm dần):
    1. Bảng ánh xng do BA cung cấp (file CSV) -> nguồn sự thật, tuyệt đối tin.
    2. Khớp chính xác.
    3. Khớp sau chuẩn hoá (bỏ khoảng trắng/`_`/`-`/hoa thường).
    4. Khớp sau khi bỏ tiền tố legacy `N_`/`R_` + hậu tố `_n`  -> KHÔNG đáng tin.

    Mỗi dòng đều mang `matchMethod` để BA đối chiếu và chỉnh.
    """

    METHOD_EXACT = "EXACT"
    METHOD_NORMALIZED = "NORMALIZED"
    METHOD_LEGACY = "LEGACY_PREFIX"  # không đáng tin, cần BA xác nhận
    METHOD_MAPPING = "BA_MAPPING"
    METHOD_NONE = "UNMATCHED"

    #: Những method không nên dùng làm khoá ánh xạ tự động.
    UNTRUSTED_METHODS = {METHOD_LEGACY}

    def __init__(self, catalog: list[dict[str, str]], mapping: dict[str, str] | None = None):
        self.catalog = catalog
        self.by_code = {item["code"]: item for item in catalog}
        self.by_normalized: dict[str, list[str]] = defaultdict(list)
        for item in catalog:
            self.by_normalized[normalize_key(item["code"])].append(item["code"])

        self.mapping = mapping or {}
        self.stats: Counter[str] = Counter()

    def match(self, ledger_code: str, count: bool = True) -> tuple[str | None, str]:
        """Trả về (mã danh mục, phương pháp khớp).

        `count=False` dùng khi tra cứu lại (ví dụ lập mẫu bảng ánh xạ) để không
        làm nhiễu bộ đếm thống kê.
        """
        if ledger_code in self.mapping:
            target = self.mapping[ledger_code]
            if count:
                self.stats[self.METHOD_MAPPING] += 1
            if target in self.by_code:
                return target, self.METHOD_MAPPING
            return None, self.METHOD_MAPPING
        if ledger_code in self.by_code:
            if count:
                self.stats[self.METHOD_EXACT] += 1
            return ledger_code, self.METHOD_EXACT

        normalized = normalize_key(ledger_code)
        candidates = self.by_normalized.get(normalized, [])
        if len(candidates) == 1:
            if count:
                self.stats[self.METHOD_NORMALIZED] += 1
            return candidates[0], self.METHOD_NORMALIZED
        if len(candidates) > 1:
            # Ambiguous -> treat as unmatched, phải hỏi BA
            if count:
                self.stats["AMBIGUOUS_NORMALIZED"] += 1
            return None, "AMBIGUOUS"

        stripped = strip_legacy_prefix(ledger_code)
        if stripped != ledger_code:
            candidates = self.by_normalized.get(normalize_key(stripped), [])
            if len(candidates) == 1:
                if count:
                    self.stats[self.METHOD_LEGACY] += 1
                return candidates[0], self.METHOD_LEGACY

        if count:
            self.stats[self.METHOD_NONE] += 1
        return None, self.METHOD_NONE


def load_mapping(path: Path | None) -> dict[str, str]:
    """Đọc bảng ánh xạ do BA cung cấp (CSV/TSV).

    Cột bắt buộc: `ledger_code` và `catalog_code`.
    """
    if path is None or not path.exists():
        return {}
    mapping: dict[str, str] = {}
    with path.open("r", encoding="utf-8-sig", newline="") as fh:
        sample = fh.read(4096)
        fh.seek(0)
        delimiter = "\t" if sample.count("\t") > sample.count(",") else ","
        reader = csv.DictReader(fh, delimiter=delimiter)
        if not reader.fieldnames:
            return {}
        field_map = {norm_text(f).lower(): f for f in reader.fieldnames if f}
        ledger_col = field_map.get("ledger_code") or field_map.get("mã bảng kê")
        catalog_col = field_map.get("catalog_code") or field_map.get("mã danh mục")
        if not ledger_col or not catalog_col:
            raise RuntimeError(
                "File ánh xạ phải có cột `ledger_code` và `catalog_code` "
                f"(tìm thấy: {reader.fieldnames})"
            )
        for row in reader:
            ledger = norm_code(row.get(ledger_col))
            catalog = norm_code(row.get(catalog_col))
            if ledger and catalog:
                mapping[ledger] = catalog
    return mapping


# ---------------------------------------------------------------------------
# Chuẩn hoá chứng từ & dòng
# ---------------------------------------------------------------------------
def make_source_id(direction: str, doc_date: date, doc_no: str) -> str:
    """Khoá idempotent (Q6, phương án A — khuyến nghị).

    Số chứng từ KHÔNG duy nhất theo năm (29 phiếu nhập + 13 phiếu xuất trùng ở
    nhiều ngày), nên `sourceId` bắt buộc có ngày.
    """
    prefix = "IN" if direction == "INBOUND" else "OUT"
    return f"{prefix}:{doc_date.isoformat()}:{doc_no}"


def make_source_line_key(line: LedgerLine) -> str:
    """Khoá dòng chi tiết (Q12, phương án A — khuyến nghị).

    Bảng kê không có cột STT cho dòng chi tiết, nên dùng thứ tự dòng trong file
    (`{sheet}:{excel_row}`) — ổn định miễn là file không bị chỉnh sửa.
    """
    return f"{line.sheet}:{line.excel_row}"


def classify_voucher(line: LedgerLine) -> tuple[str, str | None]:
    """Phân loại chứng từ (Q7).

    Trả về (loại chứng từ hệ thống, lý do nếu cần BA giải thích).
    """
    if line.prefix == ADJUSTMENT_PREFIX:
        # Số lượng = 0 nhưng thành tiền khác 0 -> phiếu điều chỉnh giá
        return "ADJUSTMENT", None
    if line.prefix in KNOWN_ODD_PREFIXES or (
        line.prefix and not line.prefix.isalpha() and line.prefix not in {"MH", "PN", "PNK", "PX", "PXK", "BH", "CH"}
    ):
        return "UNKNOWN", "ODD_PREFIX"
    if line.direction == "INBOUND":
        return "INBOUND_VOUCHER", None
    return "OUTBOUND_VOUCHER", None


def validate_mapping(
    mapping: dict[str, str], catalog: list[dict[str, str]], ledger_codes: set[str]
) -> list[dict[str, Any]]:
    """Kiểm tra bảng ánh xạ do BA cung cấp.

    Bắt các lỗi BA có thể mắc khi điền tay:
    - mã danh mục không tồn tại trong danh mục (gõ sai)
    - mã bảng kê trong mapping không tồn tại trong bảng kê (thừa)
    - nhiều mã bảng kê cùng trỏ tới một mã danh mục (gộp nhầm vật tư)
    """
    catalog_codes = {item["code"] for item in catalog}
    issues: list[dict[str, Any]] = []

    for ledger_code, catalog_code in sorted(mapping.items()):
        if catalog_code not in catalog_codes:
            issues.append(
                {
                    "type": "MAPPING_TARGET_NOT_IN_CATALOG",
                    "ledgerCode": ledger_code,
                    "catalogCode": catalog_code,
                    "detail": "Mã danh mục không tồn tại trong danh mục (287 mã) — kiểm tra lại chính tả",
                }
            )
        if ledger_code not in ledger_codes:
            issues.append(
                {
                    "type": "MAPPING_SOURCE_NOT_IN_LEDGER",
                    "ledgerCode": ledger_code,
                    "catalogCode": catalog_code,
                    "detail": "Mã bảng kê không xuất hiện trong bảng kê — dòng thừa",
                }
            )

    # Nhiều mã bảng kê -> cùng một mã danh mục: cảnh báo gộp nhầm vật tư
    reverse: dict[str, list[str]] = defaultdict(list)
    for ledger_code, catalog_code in mapping.items():
        reverse[catalog_code].append(ledger_code)
    for catalog_code, ledger_codes in sorted(reverse.items()):
        if len(ledger_codes) > 1:
            issues.append(
                {
                    "type": "MULTIPLE_LEDGER_CODES_MAPPED_TO_ONE_CATALOG",
                    "catalogCode": catalog_code,
                    "ledgerCodes": sorted(ledger_codes),
                    "detail": f"{len(ledger_codes)} mã bảng kê cùng trỏ tới 1 mã danh mục — xác nhận đây là cùng vật tư",
                }
            )

    return issues


def build_plan(
    direction: str,
    lines: list[LedgerLine],
    matcher: CodeMatcher,
    cutoff: date,
) -> ImportPlan:
    """Chuyển dòng bảng kê thô thành kế hoạch import có kiểm soát."""
    plan = ImportPlan(direction=direction)
    expected = EXPECTED_PREFIXES[direction]

    # Gom theo (sourceId) để đếm voucher
    seen_source_ids: dict[str, int] = defaultdict(int)

    for line in lines:
        # --- 0. Mã tạm hoãn theo E3-C ---
        if line.material_code in HELD_CODES:
            plan.excluded.append(
                {
                    "row": line.excel_row,
                    "reason": "HELD_PENDING_CONFIRMATION",
                    "detail": HELD_CODES[line.material_code],
                    "docNo": line.doc_no,
                    "materialCode": line.material_code,
                    "warehouse": line.warehouse,
                }
            )
            continue

        # --- 1. Kiểm tra kho ---
        if not line.warehouse:
            plan.excluded.append(
                {
                    "row": line.excel_row,
                    "reason": "MISSING_WAREHOUSE",
                    "detail": "Thiếu mã kho",
                    "docNo": line.doc_no,
                    "materialCode": line.material_code,
                }
            )
            continue

        # --- 2. Số lượng = 0: phiếu điều chỉnh giá (C3-A) ---
        if line.quantity <= 0:
            voucher_type, issue = classify_voucher(line)
            if voucher_type == ADJUSTMENT_SOURCE_TYPE:
                # C3-A: tạo loại chứng từ ADJUSTMENT — điều chỉnh giá trị,
                # không đổi số lượng. Giữ lại thông tin điều chỉnh cho kế toán.
                # Dòng này KHÔNG sinh movement (số lượng = 0) nhưng vẫn phải
                # được giữ trong kế hoạch để không mất dữ liệu.
                line.raw["voucherType"] = ADJUSTMENT_SOURCE_TYPE
                line.raw["adjustmentAmount"] = line.amount
                line.raw["adjustmentUnitPrice"] = line.unit_price
                plan.adjustments.append(line)
                continue
            if line.quantity < 0:
                plan.excluded.append(
                    {
                        "row": line.excel_row,
                        "reason": "NEGATIVE_QUANTITY",
                        "detail": "Số lượng âm",
                        "docNo": line.doc_no,
                        "materialCode": line.material_code,
                    }
                )
                continue
            # quantity == 0, không phải điều chỉnh -> không có tác động tồn kho
            plan.excluded.append(
                {
                    "row": line.excel_row,
                    "reason": "ZERO_QUANTITY",
                    "detail": "Số lượng = 0, không có tác động tồn kho",
                    "docNo": line.doc_no,
                    "materialCode": line.material_code,
                }
            )
            continue

        # --- 3. Tiền tố lạ: C2-A giữ toàn bộ trong OUTBOUND_VOUCHER ---
        if line.prefix and line.prefix not in expected:
            plan.warnings.append(
                {
                    "row": line.excel_row,
                    "reason": "ODD_PREFIX_KEPT",
                    "detail": f"Tiền tố `{line.prefix}` ngoài dự kiến {sorted(expected)} — {ODD_PREFIX_POLICY}",
                    "docNo": line.doc_no,
                    "materialCode": line.material_code,
                }
            )

        # --- 4. Mã dạng số hợp đồng: KHÔNG phải mã vật tư ---
        if is_contract_like(line.material_code):
            plan.excluded.append(
                {
                    "row": line.excel_row,
                    "reason": "CONTRACT_LIKE_CODE",
                    "detail": "Mã dạng số hợp đồng / số báo giá, không phải mã vật tư",
                    "docNo": line.doc_no,
                    "materialCode": line.material_code,
                    "warehouse": line.warehouse,
                }
            )
            continue

        # --- 5. Khớp mã vật tư ---
        catalog_code, method = matcher.match(line.material_code)
        if catalog_code is None:
            plan.excluded.append(
                {
                    "row": line.excel_row,
                    "reason": "UNMATCHED_MATERIAL_CODE",
                    "detail": f"Không khớp danh mục (phương pháp: {method}) — chặn bởi A1",
                    "docNo": line.doc_no,
                    "materialCode": line.material_code,
                }
            )
            continue

        if method in CodeMatcher.UNTRUSTED_METHODS:
            plan.warnings.append(
                {
                    "row": line.excel_row,
                    "reason": "LOW_CONFIDENCE_MATCH",
                    "detail": f"Khớp mã bằng quy tắc suy đoán ({method}) — cần BA xác nhận",
                    "docNo": line.doc_no,
                    "materialCode": line.material_code,
                    "catalogCode": catalog_code,
                }
            )

        # --- 6. Khoá idempotent (C1-A + C4-A) ---
        source_id = make_source_id(direction, line.doc_date, line.doc_no)
        source_line_key = make_source_line_key(line)
        seen_source_ids[source_id] += 1

        line.raw["catalogCode"] = catalog_code
        line.raw["matchMethod"] = method
        plan.lines.append(line)

    return plan


def attach_keys(plan: ImportPlan) -> None:
    """Gắn sourceId/sourceLineKey vào từng dòng (giữ nguyên dataclass, dùng side-table)."""
    for line in plan.lines:
        line.raw["sourceId"] = make_source_id(line.direction, line.doc_date, line.doc_no)
        line.raw["sourceLineKey"] = make_source_line_key(line)


# ---------------------------------------------------------------------------
# Kế hoạch tồn đầu (A3-A, B1-A, B2-A, B3-A, E2-A)
# ---------------------------------------------------------------------------
@dataclass
class OpeningPlanRow:
    """Một dòng movement tồn đầu sẽ ghi vào WMS."""

    warehouse: str
    material_code: str
    material_name: str
    unit: str
    quantity: float
    unit_price: float
    source_id: str
    source_line_key: str
    opening_date: date
    origin: str
    note: str
    is_ccdc: bool = False
    reconciliation_required: bool = False
    adjustment_note: str = ""


def build_opening_plan(
    openings: list[OpeningBalance],
    ccdc_items: list[CcdcItem],
    matcher: CodeMatcher,
) -> tuple[list[OpeningPlanRow], list[dict[str, Any]]]:
    """Dựng danh sách movement `OPENING_BALANCE` theo quyết định BA.

    - A3-A: tồn đầu = movement riêng ngày 01/01/2026, tách khỏi phiếu nhập thật.
    - B1-A: tồn đầu âm -> đặt 0, ghi chênh lệch vào biên bản điều chỉnh.
    - B2-A: tồn đầu trống -> 0, đưa vào danh sách đối chiếu thủ công.
    - B3-A: kho thu hồi giữ riêng, tồn đầu nhập tay có căn cứ, không đối chiếu.
    - E2-A: vật tư CCDC tồn đầu = 0, đặt cờ `isCcdc`.
    """
    ccdc_codes = {item.code for item in ccdc_items}
    rows: list[OpeningPlanRow] = []
    manual_reconciliation: list[dict[str, Any]] = []
    adjustments: list[dict[str, Any]] = []

    for item in openings:
        # Bỏ dòng tiêu đề nhóm trong biên bản (vd 'BỘ XỬ LÝ') — không phải mã vật tư.
        if not item.name and item.opening in (None, 0.0) and item.closing == 0.0 and item.actual is None:
            continue

        # --- E3-C: mã tạm hoãn ---
        if item.code in HELD_CODES:
            manual_reconciliation.append(
                {
                    "warehouse": item.warehouse,
                    "code": item.code,
                    "name": item.name,
                    "reason": "HELD_PENDING_CONFIRMATION",
                    "detail": HELD_CODES[item.code],
                }
            )
            continue

        # --- B2-A: tồn đầu để trống ---
        if item.opening is None:
            manual_reconciliation.append(
                {
                    "warehouse": item.warehouse,
                    "code": item.code,
                    "name": item.name,
                    "reason": "BLANK_OPENING_MANUAL_RECONCILIATION",
                    "detail": BLANK_OPENING_CODES.get(
                        item.code, "Tồn đầu trống trong biên bản kiểm kho — đặt 0, cần đối chiếu thủ công"
                    ),
                }
            )
            quantity = 0.0
            origin = "BIEN_BAN_KIEM_KHO"
            note = "Tồn đầu trống trong biên bản kiểm kho — đặt 0 theo B2-A, cần đối chiếu thủ công"
            recon_required = True
        # --- B1-A: tồn đầu âm ---
        elif item.opening < 0:
            quantity = 0.0
            origin = "BIEN_BAN_KIEM_KHO"
            note = (
                f"Tồn đầu âm {item.opening:g} trong biên bản kiểm kho — đặt 0 theo B1-A, "
                "ghi chênh lệch vào biên bản điều chỉnh"
            )
            recon_required = True
            adjustments.append(
                {
                    "warehouse": item.warehouse,
                    "code": item.code,
                    "name": item.name,
                    "openingInReport": item.opening,
                    "openingUsed": 0.0,
                    "difference": item.opening,
                    "detail": note,
                }
            )
        else:
            quantity = item.opening
            origin = "BIEN_BAN_KIEM_KHO"
            note = "Lấy theo biên bản kiểm kho 24/09/2026"
            recon_required = False

        # --- E2-A: vật tư CCDC tồn đầu = 0 ---
        is_ccdc = item.code in ccdc_codes
        if is_ccdc:
            quantity = 0.0
            note = (
                "Vật tư CCDC — tồn đầu đặt 0 theo E2-A, chờ đợt kiểm kê CCDC riêng "
                "(showroom, tổ điện, văn phòng)"
            )
            recon_required = True

        catalog_code, method = matcher.match(item.code, count=False)
        if catalog_code is None:
            manual_reconciliation.append(
                {
                    "warehouse": item.warehouse,
                    "code": item.code,
                    "name": item.name,
                    "reason": "UNMATCHED_MATERIAL_CODE",
                    "detail": f"Không khớp danh mục (phương pháp: {method}) — chặn bởi A1",
                }
            )
            continue

        source_id = f"OPENING:{item.warehouse}:{catalog_code}"
        rows.append(
            OpeningPlanRow(
                warehouse=item.warehouse,
                material_code=catalog_code,
                material_name=item.name,
                unit=item.unit,
                quantity=quantity,
                unit_price=0.0,
                source_id=source_id,
                source_line_key=f"OPENING:{item.warehouse}:{catalog_code}",
                opening_date=OPENING_DATE,
                origin=origin,
                note=note,
                is_ccdc=is_ccdc,
                reconciliation_required=recon_required,
                adjustment_note=(
                    f"Chênh lệch tồn đầu {item.opening:g} ghi vào biên bản điều chỉnh"
                    if item.opening is not None and item.opening < 0
                    else ""
                ),
            )
        )

    return rows, manual_reconciliation


# ---------------------------------------------------------------------------
# Xuất báo cáo
# ---------------------------------------------------------------------------
def summarize(plan: ImportPlan, matcher: CodeMatcher, cutoff: date) -> dict[str, Any]:
    lines = plan.lines
    vouchers = {(l.doc_date, l.doc_no) for l in lines}
    total_qty = sum(l.quantity for l in lines)

    excluded_reasons = Counter(e["reason"] for e in plan.excluded)
    warning_reasons = Counter(w["reason"] for w in plan.warnings)

    after_cutoff = [l for l in lines if l.doc_date > cutoff]
    warehouses = Counter(l.warehouse for l in lines)
    prefixes = Counter(l.prefix for l in lines)

    return {
        "direction": plan.direction,
        "importableLines": len(lines),
        "importableVouchers": len(vouchers),
        "totalQuantity": round(total_qty, 4),
        "excludedLines": len(plan.excluded),
        "excludedByReason": dict(excluded_reasons.most_common()),
        "warnings": len(plan.warnings),
        "warningsByReason": dict(warning_reasons.most_common()),
        "afterCutoffLines": len(after_cutoff),
        "afterCutoffLatest": max((l.doc_date for l in after_cutoff), default=None) and max(
            l.doc_date for l in after_cutoff
        ).isoformat(),
        "byWarehouse": dict(warehouses.most_common()),
        "byPrefix": dict(prefixes.most_common()),
        "matchStats": dict(matcher.stats.most_common()),
    }


def write_markdown(
    out_path: Path,
    summaries: list[dict[str, Any]],
    plans: dict[str, ImportPlan],
    matcher: CodeMatcher,
    catalog: list[dict[str, str]],
    mapping: dict[str, str],
    mapping_issues: list[dict[str, Any]],
) -> None:
    lines: list[str] = []
    A = lines.append

    A("# GIAI ĐOẠN 2A — KẾ HOẠCH IMPORT (CANONICAL IMPORT PLAN)")
    A("")
    A(f"- Ngày đối chiếu (cut-off): **{DEFAULT_CUTOFF.isoformat()}**")
    A(f"- Mốc tồn đầu kỳ: **{OPENING_DATE.isoformat()}**")
    A("- Chế độ: **chỉ đọc** — chưa ghi bất kỳ dữ liệu nào vào database.")
    A("")

    A("## 1. Tóm tắt")
    A("")
    A("| Chiều | Dòng sẵn sàng | Chứng từ | Bị loại | Cảnh báo | Sau cutoff |")
    A("|---|---:|---:|---:|---:|---:|")
    for s in summaries:
        A(
            f"| {s['direction']} | {s['importableLines']} | {s['importableVouchers']} | "
            f"{s['excludedLines']} | {s['warnings']} | {s['afterCutoffLines']} |"
        )
    A("")

    A("## 2. Khoá idempotent đề xuất (Q6)")
    A("")
    A("| Trường | Công thức | Ví dụ |")
    A("|---|---|---|")
    A("| `sourceId` | `{IN\\|OUT}:{yyyy-MM-dd}:{số chứng từ}` | `IN:2026-01-05:MH2601001` |")
    A("| `sourceLineKey` | `{sheet}:{dòng Excel}` | `Sheet1:1234` |")
    A("")
    A("> Số chứng từ **không duy nhất theo năm** (29 phiếu nhập + 13 phiếu xuất trùng ở nhiều ngày),")
    A("> nên `sourceId` bắt buộc có ngày. DB đã có `@@unique([sourceType, sourceId, sourceLineKey])`.")
    A("")

    A("## 3. Đối chiếu mã vật tư (Q1)")
    A("")
    A(f"- Mã danh mục: **{len(catalog)}**")
    A(f"- Bảng ánh xạ từ BA: **{len(mapping)}** dòng")
    A("")
    A("| Phương pháp khớp | Số dòng | Đáng tin? |")
    A("|---|---:|---|")
    for method, count in matcher.stats.most_common():
        trust = {
            CodeMatcher.METHOD_EXACT: "✅ Có",
            CodeMatcher.METHOD_NORMALIZED: "✅ Có",
            CodeMatcher.METHOD_MAPPING: "✅ Có (nguồn sự thật)",
            CodeMatcher.METHOD_LEGACY: "⚠️ Không — cần BA xác nhận (Q1-D)",
            "AMBIGUOUS": "❌ Không — nhiều mã danh mục cùng khớp",
            CodeMatcher.METHOD_NONE: "❌ Không — chưa có trong danh mục",
        }.get(method, "❓")
        A(f"| `{method}` | {count} | {trust} |")
    A("")

    A("## 4. Vấn đề bảng ánh xạ (chỉ hiện khi có file mapping)")
    A("")
    if not mapping:
        A("Chưa có bảng ánh xạ nào được cung cấp.")
    elif not mapping_issues:
        A("✅ Bảng ánh xạ không có vấn đề nào.")
    else:
        A("| Loại | Chi tiết |")
        A("|---|---|")
        for issue in mapping_issues:
            detail = issue.get("detail", "")
            if issue.get("ledgerCodes"):
                detail += f" — `{', '.join(issue['ledgerCodes'][:5])}`"
            A(f"| `{issue['type']}` | {detail} |")
    A("")

    A("## 5. Dòng bị loại")
    A("")
    A("> Số liệu loại ở đây tính **sau khi** đã loại dòng thiếu mã vật tư / thiếu số chứng từ /")
    A("> thiếu ngày. Vì vậy cột 'mã hợp đồng' có thể nhỏ hơn con số tương ứng trong báo cáo")
    A("> Giai đoạn 1 (vốn đếm trên *toàn bộ* dòng, kể cả dòng thiếu mã).")
    A("")
    for direction, plan in plans.items():
        if not plan.excluded:
            continue
        A(f"### {direction}")
        A("")
        A("| Lý do | Số dòng |")
        A("|---|---:|")
        for reason, count in Counter(e["reason"] for e in plan.excluded).most_common():
            A(f"| `{reason}` | {count} |")
        A("")

    A("## 6. Cảnh báo")
    A("")
    for direction, plan in plans.items():
        if not plan.warnings:
            continue
        A(f"### {direction}")
        A("")
        A("| Lý do | Số dòng |")
        A("|---|---:|")
        for reason, count in Counter(w["reason"] for w in plan.warnings).most_common():
            A(f"| `{reason}` | {count} |")
        A("")

    A("## 7. Bước tiếp theo")
    A("")
    A("1. BA cung cấp **bảng ánh xạ mã** (Q1) -> điền `qa/data/mapping.csv` theo mẫu `mapping-template.csv`.")
    A("2. Chạy lại `python qa/build-import-plan.py --mapping qa/data/mapping.csv`.")
    A("3. Khi tỉ lệ khớp đạt 100%, bắt đầu viết **Giai đoạn 2b** (ghi dữ liệu).")
    A("")
    A("> **DỪNG** — chưa ghi gì vào database.")
    A("")

    out_path.write_text("\n".join(lines), encoding="utf-8")


def write_opening_plan_csv(out_path: Path, rows: list[OpeningPlanRow]) -> None:
    """Xuất kế hoạch movement tồn đầu (A3-A) cho bước ghi dữ liệu."""
    with out_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(
            [
                "sourceType",
                "sourceId",
                "sourceLineKey",
                "date",
                "warehouse",
                "materialCode",
                "materialName",
                "unit",
                "quantity",
                "unitPrice",
                "isCcdc",
                "reconciliationRequired",
                "origin",
                "note",
                "adjustmentNote",
            ]
        )
        for r in rows:
            writer.writerow(
                [
                    OPENING_SOURCE_TYPE,
                    r.source_id,
                    r.source_line_key,
                    r.opening_date.isoformat(),
                    r.warehouse,
                    r.material_code,
                    r.material_name,
                    r.unit,
                    f"{r.quantity:g}",
                    f"{r.unit_price:g}",
                    "true" if r.is_ccdc else "false",
                    "true" if r.reconciliation_required else "false",
                    r.origin,
                    r.note,
                    r.adjustment_note,
                ]
            )


def write_manual_reconciliation_csv(out_path: Path, rows: list[dict[str, Any]]) -> None:
    """Xuất danh sách mã cần BA đối chiếu thủ công (B2-A, E3-C)."""
    with out_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(
            [
                "warehouse",
                "materialCode",
                "materialName",
                "reason",
                "detail",
                "openingUsed",
                "baConfirmedOpening",
                "baNote",
            ]
        )
        for r in rows:
            writer.writerow(
                [
                    r.get("warehouse", ""),
                    r.get("code", ""),
                    r.get("name", ""),
                    r.get("reason", ""),
                    r.get("detail", ""),
                    "0",
                    "",
                    "",
                ]
            )


def write_adjustment_csv(out_path: Path, plans: dict[str, ImportPlan]) -> int:
    """Xuất phiếu điều chỉnh giá (C3-A) — giữ thông tin cho kế toán."""
    count = 0
    with out_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(
            [
                "sourceType",
                "sourceId",
                "sourceLineKey",
                "date",
                "docNo",
                "materialCode",
                "warehouse",
                "adjustmentAmount",
                "unitPrice",
                "description",
                "note",
            ]
        )
        for direction, plan in plans.items():
            for line in plan.adjustments:
                writer.writerow(
                    [
                        ADJUSTMENT_SOURCE_TYPE,
                        make_source_id(direction, line.doc_date, line.doc_no),
                        make_source_line_key(line),
                        line.doc_date.isoformat(),
                        line.doc_no,
                        line.material_code,
                        line.warehouse,
                        f"{line.raw.get('adjustmentAmount', 0.0):g}",
                        f"{line.raw.get('adjustmentUnitPrice', 0.0):g}",
                        line.description,
                        "Phiếu điều chỉnh giá (CHENHLECH) — điều chỉnh giá trị, không đổi số lượng",
                    ]
                )
                count += 1
    return count


def write_mapping_template(out_path: Path, catalog: list[dict[str, str]], unmatched: list[str]) -> None:
    """Sinh mẫu bảng ánh xạ mã cho BA điền."""
    with out_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["ledger_code", "catalog_code", "note"])
        for code in unmatched:
            writer.writerow([code, "", ""])
        # Thêm cả mã danh mục chưa dùng để BA tham khảo
        writer.writerow([])
        writer.writerow(["# Mã danh mục hiện có (để tra cứu):"])
        for item in catalog:
            writer.writerow([item["code"], item["name"], item["category"]])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=os.environ.get("BA_IMPORT_DATA_DIR", ""), help="Thư mục chứa 5 file Excel")
    ap.add_argument("--mapping", default="", help="File CSV bảng ánh xạ mã do BA cung cấp")
    ap.add_argument("--cutoff", default=DEFAULT_CUTOFF.isoformat(), help="Ngày chốt đối chiếu (YYYY-MM-DD)")
    ap.add_argument("--out-dir", default="qa/reports/import-plan", help="Thư mục xuất báo cáo")
    args = ap.parse_args()

    data_dir = Path(args.data_dir) if args.data_dir else REPO_ROOT
    cutoff = datetime.strptime(args.cutoff, "%Y-%m-%d").date()

    files: dict[str, Path] = {}
    for key, name in FILE_NAMES.items():
        path = data_dir / name
        if not path.exists():
            print(f"[WARN] Không thấy file: {path}")
        files[key] = path

    # --- Đọc ---
    print("Đọc danh mục vật tư ...")
    catalog = read_catalog(files["catalog"])
    print(f"  -> {len(catalog)} mã")

    print("Đọc bảng kê nhập ...")
    in_lines, in_excluded = read_ledger(files["inbound"], "INBOUND")
    print(f"  -> {len(in_lines)} dòng")

    print("Đọc bảng kê xuất ...")
    out_lines, out_excluded = read_ledger(files["outbound"], "OUTBOUND")
    print(f"  -> {len(out_lines)} dòng")

    # --- Mapping ---
    mapping_path = Path(args.mapping) if args.mapping else None
    mapping = load_mapping(mapping_path)
    if mapping:
        print(f"Đã nạp bảng ánh xạ: {len(mapping)} dòng từ {mapping_path}")

    matcher = CodeMatcher(catalog, mapping)

    # --- Kiểm tra chất lượng bảng ánh xạ do BA cung cấp ---
    ledger_codes = {l.material_code for l in in_lines} | {l.material_code for l in out_lines}
    mapping_issues = validate_mapping(mapping, catalog, ledger_codes)
    if mapping:
        print(f"Kiểm tra bảng ánh xạ: {len(mapping_issues)} vấn đề")
        for issue in mapping_issues:
            print(f"  [{issue['type']}] {issue['detail']}")

    # --- Lập kế hoạch ---
    plans: dict[str, ImportPlan] = {}
    for direction, lines, excluded in (
        ("INBOUND", in_lines, in_excluded),
        ("OUTBOUND", out_lines, out_excluded),
    ):
        plan = build_plan(direction, lines, matcher, cutoff)
        plan.excluded.extend(excluded)
        attach_keys(plan)
        plans[direction] = plan

    summaries = [summarize(plans[d], matcher, cutoff) for d in ("INBOUND", "OUTBOUND")]

    # --- Kế hoạch tồn đầu (A3-A, B1-A, B2-A, B3-A, E2-A) ---
    print("Đọc biên bản kiểm kho (tồn đầu) ...")
    openings = read_opening_balances(files["stocktake"])
    print(f"  -> {len(openings)} dòng")

    print("Đọc danh sách vật tư CCDC ...")
    ccdc_items = read_ccdc_items(files["ccdc"])
    print(f"  -> {len(ccdc_items)} mã")

    opening_rows, manual_reconciliation = build_opening_plan(openings, ccdc_items, matcher)
    print(f"  -> {len(opening_rows)} movement OPENING_BALANCE")
    print(f"  -> {len(manual_reconciliation)} mã cần đối chiếu thủ công")

    # --- Xuất ---
    out_dir = Path(args.out_dir)
    if not out_dir.is_absolute():
        out_dir = REPO_ROOT / out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    json_path = out_dir / "import-plan.json"
    payload = {
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "cutoff": cutoff.isoformat(),
        "openingDate": OPENING_DATE.isoformat(),
        "catalogCodes": len(catalog),
        "mappingRows": len(mapping),
        "mappingIssues": mapping_issues,
        "summaries": summaries,
        "excluded": {d: plans[d].excluded for d in plans},
        "warnings": {d: plans[d].warnings for d in plans},
        "adjustments": {
            d: [
                {
                    "sourceId": make_source_id(d, l.doc_date, l.doc_no),
                    "sourceLineKey": make_source_line_key(l),
                    "date": l.doc_date.isoformat(),
                    "docNo": l.doc_no,
                    "materialCode": l.material_code,
                    "adjustmentAmount": l.raw.get("adjustmentAmount"),
                    "unitPrice": l.raw.get("adjustmentUnitPrice"),
                    "warehouse": l.warehouse,
                    "voucherType": ADJUSTMENT_SOURCE_TYPE,
                }
                for l in plans[d].adjustments
            ]
            for d in plans
        },
        "openingBalance": {
            "sourceType": OPENING_SOURCE_TYPE,
            "date": OPENING_DATE.isoformat(),
            "rows": [
                {
                    "sourceId": r.source_id,
                    "sourceLineKey": r.source_line_key,
                    "warehouse": r.warehouse,
                    "materialCode": r.material_code,
                    "materialName": r.material_name,
                    "unit": r.unit,
                    "quantity": r.quantity,
                    "origin": r.origin,
                    "isCcdc": r.is_ccdc,
                    "reconciliationRequired": r.reconciliation_required,
                    "note": r.note,
                    "adjustmentNote": r.adjustment_note,
                }
                for r in opening_rows
            ],
        },
        "manualReconciliation": manual_reconciliation,
        "ccdcItems": [
            {
                "code": c.code,
                "name": c.name,
                "unit": c.unit,
                "group": c.group,
                "openingInReport": c.opening,
                "closing": c.closing,
            }
            for c in ccdc_items
        ],
        "lines": {
            d: [
                {
                    "sourceId": l.raw["sourceId"],
                    "sourceLineKey": l.raw["sourceLineKey"],
                    "date": l.doc_date.isoformat(),
                    "docNo": l.doc_no,
                    "materialCode": l.material_code,
                    "quantity": l.quantity,
                    "unitPrice": l.unit_price,
                    "amount": l.amount,
                    "warehouse": l.warehouse,
                    "prefix": l.prefix,
                }
                for l in plans[d].lines
            ]
            for d in plans
        },
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Đã ghi: {json_path}")

    md_path = out_dir / "import-plan.md"
    write_markdown(md_path, summaries, plans, matcher, catalog, mapping, mapping_issues)
    print(f"Đã ghi: {md_path}")

    # Mẫu bảng ánh xạ: lấy mã chưa khớp từ danh sách bị loại (không gọi lại match()
    # để không làm nhiễu bộ đếm thống kê).
    unmatched = sorted(
        {
            e.get("materialCode")
            for plan in plans.values()
            for e in plan.excluded
            if e.get("reason") == "UNMATCHED_MATERIAL_CODE" and e.get("materialCode")
        }
    )
    contract_like = sum(
        1
        for plan in plans.values()
        for e in plan.excluded
        if e.get("reason") == "CONTRACT_LIKE_CODE"
    )
    template_path = out_dir / "mapping-template.csv"
    write_mapping_template(template_path, catalog, unmatched)
    print(f"Đã ghi: {template_path} ({len(unmatched)} mã chưa khớp)")
    print(f"  (bỏ qua {contract_like} dòng mã dạng số hợp đồng — không phải mã vật tư)")

    # Kế hoạch tồn đầu (A3-A) — CSV cho bước ghi dữ liệu
    opening_csv = out_dir / "opening-balance-plan.csv"
    write_opening_plan_csv(opening_csv, opening_rows)
    print(f"Đã ghi: {opening_csv} ({len(opening_rows)} dòng tồn đầu)")

    # Danh sách đối chiếu thủ công (B2-A, E3-C) + biên bản điều chỉnh (B1-A)
    recon_csv = out_dir / "manual-reconciliation.csv"
    write_manual_reconciliation_csv(recon_csv, manual_reconciliation)
    print(f"Đã ghi: {recon_csv} ({len(manual_reconciliation)} mã cần BA xác nhận)")

    # Phiếu điều chỉnh giá (C3-A)
    adjustment_csv = out_dir / "adjustment-vouchers.csv"
    adjustment_count = write_adjustment_csv(adjustment_csv, plans)
    print(f"Đã ghi: {adjustment_csv} ({adjustment_count} dòng CHENHLECH)")

    # --- Tóm tắt ra màn hình ---
    print()
    for s in summaries:
        print(f"=== {s['direction']} ===")
        print(f"  Sẵn sàng import : {s['importableLines']} dòng / {s['importableVouchers']} chứng từ")
        print(f"  Bị loại          : {s['excludedLines']} {s['excludedByReason']}")
        print(f"  Cảnh báo        : {s['warnings']} {s['warningsByReason']}")
        print(f"  Sau cutoff      : {s['afterCutoffLines']} dòng (tới {s['afterCutoffLatest']})")
    print()
    print("Khớp mã:", dict(matcher.stats.most_common()))
    print()
    print("DỪNG — chưa ghi gì vào database.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
