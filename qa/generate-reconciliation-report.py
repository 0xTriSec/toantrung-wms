#!/usr/bin/env python3
"""Sinh báo cáo đối chiếu chi tiết các mã lệch giữa bảng kê và biên bản kiểm kho 24/09.

Quyết định BA (B4-B): Dev xuất báo cáo chi tiết từng mã lệch (số sổ vs báo cáo,
lệch bao nhiêu) để BA đánh dấu nguyên nhân. Sau đó lập biên bản điều chỉnh.

Script chỉ ĐỌC dữ liệu, không ghi gì vào database.

Nguyên tắc:
- Tồn đầu lấy từ cột 'Tồn đầu' của báo cáo kiểm kho (nguồn BA đã xác nhận).
- SL nhập / SL xuất trong báo cáo kiểm kho được so với TỔNG giao dịch THẬT trong
  bảng kê (nhập + xuất), tính tới ngày kiểm kho (24/09/2026) theo mặc định.
- Mọi mã có giao dịch nhưng không có trong báo cáo kiểm kho cũng được liệt kê
  (nhóm B5 — vật tư tiêu hao không kiểm kê), tách riêng khỏi 34 mã lệch.

Cách dùng:
    python qa/generate-reconciliation-report.py --data-dir . --out-dir qa/reports/reconciliation
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from typing import Any

import openpyxl

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")

REPO_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_STOCKTAKE_DATE = date(2026, 9, 24)
DEFAULT_IMPORT_END = date(2026, 10, 31)
DEFAULT_IMPORT_START = date(2026, 1, 1)

FILE_NAMES = {
    "inbound": "BẢNG KÊ NHẬP.xlsx",
    "outbound": "BẢNG KÊ XUẤT.xlsx",
    "stocktake": "BÁO CÁO KIỂM KHO_24.09 (HẰNG) (1).xlsx",
}

#: Kho có dữ liệu trong báo cáo kiểm kho 24/09 — chỉ những kho này mới đối chiếu.
#: Báo cáo kiểm kho 24/09 chỉ có sheet 'Kho cty' (KCTY) và 'Kho thu hồi' (THUHOI).
#: KHOTP không có trong báo cáo kiểm kho nên không có căn cứ đối chiếu (B3-A).
#: Kho thu hồi giữ riêng, không dùng làm căn cứ đối chiếu (quyết định B3-A).
RECONCILIATION_WAREHOUSES = ("KCTY",)

#: Mã bị tạm hoãn theo quyết định BA (E3-C): chờ kế toán kho xác nhận kho.
HELD_CODES = {"N_G612C_1"}

#: Mã có tồn đầu âm — ghi chênh lệch vào biên bản điều chỉnh (B1-A).
NEGATIVE_OPENING_CODES = {"DAYMANG CAT5E"}

#: Mã tồn đầu để trống — cần đối chiếu thủ công (B2-A).
BLANK_OPENING_CODES = {
    "CAP4MAUDO",
    "RUOTGA30",
    "INOX VUÔNG 50",
    "INOX VUÔNG 50x100",
    "SATVUONG30",
    "NHOMTHANH",
    "C10",
}


# ---------------------------------------------------------------------------
# Tiện ích
# ---------------------------------------------------------------------------
def norm_code(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def norm_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def to_float(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    if not text:
        return 0.0
    if re.fullmatch(r"-?\d{1,3}(\.\d{3})+(,\d+)?", text):
        text = text.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"-?\d+,\d+", text):
        text = text.replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return 0.0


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
    for fmt in ("%d/%m/%Y", "%d/%m/%y", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def find_header_row(ws, must_have: list[str], max_scan: int = 25) -> int:
    for row_idx, values in enumerate(ws.iter_rows(min_row=1, max_row=max_scan, values_only=True), 1):
        headers = {norm_text(v) for v in values if v is not None}
        if all(any(mh.lower() in h.lower() for h in headers) for mh in must_have):
            return row_idx
    raise RuntimeError(f"Không tìm thấy dòng header chứa {must_have}")


def build_header_index(headers: tuple) -> dict[str, int]:
    index: dict[str, int] = {}
    for i, raw in enumerate(headers):
        key = norm_text(raw).lower()
        if key:
            index[key] = i
    return index


def pick(index: dict[str, int], *candidates: str) -> int | None:
    for cand in candidates:
        if cand.lower() in index:
            return index[cand.lower()]
    return None


#: Suy ra mã kho từ tên sheet của báo cáo kiểm kho.
#: Sheet 'Kho cty' -> KCTY, 'Kho thu hồi' -> THUHOI, 'Kho OTP' -> KHOTP.
SHEET_WAREHOUSE_HINTS = (
    ("thu hồi", "THUHOI"),
    ("thu hoi", "THUHOI"),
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


# ---------------------------------------------------------------------------
# Đọc báo cáo kiểm kho
# ---------------------------------------------------------------------------
@dataclass
class StocktakeRow:
    warehouse: str
    sheet: str
    excel_row: int
    code: str
    name: str
    unit: str
    opening: float | None  # None = trống trong báo cáo
    in_qty: float
    out_qty: float
    closing: float
    actual: float | None
    diff: float | None
    note: str


def read_stocktake(path: Path) -> list[StocktakeRow]:
    """Đọc các sheet kiểm kho ('Kho cty', 'Kho thu hồi') của báo cáo kiểm kho."""
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    rows: list[StocktakeRow] = []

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
        col_in = pick(idx, "sl nhập", "sl nhap")
        col_out = pick(idx, "sl xuất", "sl xuat")
        col_close = pick(idx, "tồn cuối", "ton cuoi")
        col_actual = pick(idx, "thực kiểm", "thuc kiem")
        col_diff = pick(idx, "chênh lệch", "chenh lech")
        col_note = pick(idx, "ghi chú sp", "ghi chú", "ghi chu")

        # Tên kho lấy từ dòng tiêu đề "Mã kho: [KCTY]" nếu có.
        # LƯU Ý: sheet 'Kho thu hồi' trong file BA copy nguyên dòng tiêu đề của
        # sheet 'Kho cty' (vẫn ghi [KCTY]) — nên phải ưu tiên suy ra kho từ TÊN SHEET.
        warehouse = ""
        for row_idx, values in enumerate(ws.iter_rows(min_row=1, max_row=header_row, values_only=True), 1):
            for value in values:
                text = norm_text(value)
                m = re.search(r"mã kho:\s*\[([^\]]+)\]", text, re.IGNORECASE)
                if m:
                    warehouse = m.group(1).strip().upper()
                    break
            if warehouse:
                break

        sheet_warehouse = warehouse_from_sheet_name(sheet_name)
        if sheet_warehouse:
            warehouse = sheet_warehouse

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

            rows.append(
                StocktakeRow(
                    warehouse=warehouse,
                    sheet=sheet_name,
                    excel_row=excel_row,
                    code=code,
                    name=norm_text(cell(col_name)),
                    unit=norm_text(cell(col_unit)),
                    opening=opening,
                    in_qty=to_float(cell(col_in)),
                    out_qty=to_float(cell(col_out)),
                    closing=to_float(cell(col_close)),
                    actual=actual,
                    diff=diff,
                    note=norm_text(cell(col_note)),
                )
            )

    wb.close()
    return rows


# ---------------------------------------------------------------------------
# Đọc bảng kê (giao dịch thật)
# ---------------------------------------------------------------------------
@dataclass
class LedgerRow:
    direction: str
    sheet: str
    excel_row: int
    doc_date: date | None
    doc_no: str
    code: str
    name: str
    quantity: float
    amount: float
    warehouse: str
    prefix: str
    description: str = ""


def read_ledger(path: Path, direction: str) -> list[LedgerRow]:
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
    col_qty = pick(idx, "số lượng", "so luong")
    col_amount = pick(idx, "thành tiền", "thanh tien")
    col_wh = pick(idx, "mã kho", "ma kho")

    rows: list[LedgerRow] = []
    for offset, values in enumerate(ws.iter_rows(min_row=header_row + 1, values_only=True)):
        excel_row = header_row + 1 + offset

        def cell(col: int | None) -> Any:
            if col is None or col >= len(values):
                return None
            return values[col]

        code = norm_code(cell(col_code))
        if not code:
            continue
        doc_no = norm_code(cell(col_doc))
        doc_date = to_date(cell(col_date))
        prefix = ""
        m = re.match(r"^([A-Za-z]*)", doc_no)
        if m:
            prefix = m.group(1).upper()

        rows.append(
            LedgerRow(
                direction=direction,
                sheet=sheet_name,
                excel_row=excel_row,
                doc_date=doc_date,
                doc_no=doc_no,
                code=code,
                name=norm_text(cell(col_name)),
                quantity=to_float(cell(col_qty)),
                amount=to_float(cell(col_amount)),
                warehouse=norm_code(cell(col_wh)).upper(),
                prefix=prefix,
                description=norm_text(cell(col_desc)),
            )
        )

    wb.close()
    return rows


# ---------------------------------------------------------------------------
# Đối chiếu
# ---------------------------------------------------------------------------
@dataclass
class ReconciliationRow:
    warehouse: str
    code: str
    name: str
    unit: str
    opening_report: float | None
    opening_used: float
    opening_note: str
    in_report: float
    in_ledger: float
    in_diff: float
    out_report: float
    out_ledger: float
    out_diff: float
    close_report: float
    close_ledger: float
    close_diff: float
    actual: float | None
    diff_report: float | None
    ledger_lines: list[LedgerRow] = field(default_factory=list)
    status: str = ""
    reason: str = ""
    ba_note: str = ""


def build_reconciliation(
    stocktake_rows: list[StocktakeRow],
    ledger_rows: list[LedgerRow],
    cutoff: date,
    import_start: date,
    import_end: date,
) -> list[ReconciliationRow]:
    """So từng mã trong báo cáo kiểm kho với giao dịch thật trong bảng kê."""
    # Gom giao dịch theo (kho, mã), chỉ tính trong khoảng import và <= cutoff
    tx_in: dict[tuple[str, str], list[LedgerRow]] = defaultdict(list)
    tx_out: dict[tuple[str, str], list[LedgerRow]] = defaultdict(list)
    tx_by_code: dict[str, list[LedgerRow]] = defaultdict(list)

    for row in ledger_rows:
        if row.doc_date is None:
            continue
        if not (import_start <= row.doc_date <= import_end):
            continue
        if row.doc_date > cutoff:
            continue
        key = (row.warehouse, row.code)
        if row.direction == "INBOUND":
            tx_in[key].append(row)
        else:
            tx_out[key].append(row)
        tx_by_code[row.code].append(row)

    results: list[ReconciliationRow] = []
    seen_codes: set[str] = set()

    for st in stocktake_rows:
        if st.warehouse not in RECONCILIATION_WAREHOUSES:
            # Kho thu hồi: giữ riêng, không dùng làm căn cứ đối chiếu (B3-A)
            continue
        seen_codes.add(st.code)
        key = (st.warehouse, st.code)

        in_rows = tx_in.get(key, [])
        out_rows = tx_out.get(key, [])
        in_ledger = sum(r.quantity for r in in_rows)
        out_ledger = sum(r.quantity for r in out_rows)

        # Tồn đầu: quyết định BA
        opening_note = ""
        if st.code in NEGATIVE_OPENING_CODES:
            opening_used = 0.0
            opening_note = "Tồn đầu âm -31 → đặt 0, ghi chênh lệch vào biên bản điều chỉnh (B1-A)"
        elif st.opening is None:
            opening_used = 0.0
            opening_note = "Tồn đầu trống → đặt 0, cần đối chiếu thủ công (B2-A)"
        elif st.opening < 0:
            opening_used = 0.0
            opening_note = f"Tồn đầu âm {st.opening:g} → đặt 0, ghi chênh lệch vào biên bản điều chỉnh"
        else:
            opening_used = st.opening
            opening_note = "Lấy theo báo cáo kiểm kho"

        close_ledger = opening_used + in_ledger - out_ledger

        row = ReconciliationRow(
            warehouse=st.warehouse,
            code=st.code,
            name=st.name,
            unit=st.unit,
            opening_report=st.opening,
            opening_used=opening_used,
            opening_note=opening_note,
            in_report=st.in_qty,
            in_ledger=in_ledger,
            in_diff=round(in_ledger - st.in_qty, 6),
            out_report=st.out_qty,
            out_ledger=out_ledger,
            out_diff=round(out_ledger - st.out_qty, 6),
            close_report=st.closing,
            close_ledger=close_ledger,
            close_diff=round(close_ledger - st.closing, 6),
            actual=st.actual,
            diff_report=st.diff,
            ledger_lines=sorted(in_rows + out_rows, key=lambda r: (r.doc_date or date.min, r.excel_row)),
        )

        if row.in_diff == 0 and row.out_diff == 0:
            row.status = "KHỚP"
        else:
            parts = []
            if row.in_diff != 0:
                parts.append("lệch NHẬP")
            if row.out_diff != 0:
                parts.append("lệch XUẤT")
            row.status = " + ".join(parts)
        results.append(row)

    # Mã có giao dịch nhưng không có trong báo cáo kiểm kho (nhóm B5)
    for code, rows in sorted(tx_by_code.items()):
        if code in seen_codes:
            continue
        by_wh: dict[str, list[LedgerRow]] = defaultdict(list)
        for r in rows:
            by_wh[r.warehouse].append(r)
        for wh, wh_rows in sorted(by_wh.items()):
            if wh not in RECONCILIATION_WAREHOUSES:
                continue
            in_ledger = sum(r.quantity for r in wh_rows if r.direction == "INBOUND")
            out_ledger = sum(r.quantity for r in wh_rows if r.direction == "OUTBOUND")
            name = next((r.name for r in wh_rows if r.name), "")
            results.append(
                ReconciliationRow(
                    warehouse=wh,
                    code=code,
                    name=name,
                    unit="",
                    opening_report=None,
                    opening_used=0.0,
                    opening_note="Không có trong biên bản kiểm kho (vật tư tiêu hao — B5-A)",
                    in_report=0.0,
                    in_ledger=in_ledger,
                    in_diff=in_ledger,
                    out_report=0.0,
                    out_ledger=out_ledger,
                    out_diff=out_ledger,
                    close_report=0.0,
                    close_ledger=in_ledger - out_ledger,
                    close_diff=in_ledger - out_ledger,
                    actual=None,
                    diff_report=None,
                    ledger_lines=sorted(wh_rows, key=lambda r: (r.doc_date or date.min, r.excel_row)),
                    status="KHÔNG CÓ TRONG KIỂM KHO",
                )
            )

    return results


# ---------------------------------------------------------------------------
# Xuất báo cáo
# ---------------------------------------------------------------------------
CSV_COLUMNS = [
    "Kho",
    "Ma vt",
    "Ten Vt",
    "DVT",
    "Ton dau bao cao",
    "Ton dau dung",
    "Ghi chu ton dau",
    "SL nhap bao cao",
    "SL nhap bang ke",
    "Lech nhap",
    "SL xuat bao cao",
    "SL xuat bang ke",
    "Lech xuat",
    "Ton cuoi bao cao",
    "Ton cuoi bang ke",
    "Lech ton cuoi",
    "Thuc kiem",
    "Chenh lech bao cao",
    "Trang thai",
    "Nguyen nhan (BA dien)",
    "Ghi chu (BA dien)",
]


def write_csv(path: Path, rows: list[ReconciliationRow]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(CSV_COLUMNS)
        for r in rows:
            writer.writerow(
                [
                    r.warehouse,
                    r.code,
                    r.name,
                    r.unit,
                    "" if r.opening_report is None else f"{r.opening_report:g}",
                    f"{r.opening_used:g}",
                    r.opening_note,
                    f"{r.in_report:g}",
                    f"{r.in_ledger:g}",
                    f"{r.in_diff:g}",
                    f"{r.out_report:g}",
                    f"{r.out_ledger:g}",
                    f"{r.out_diff:g}",
                    f"{r.close_report:g}",
                    f"{r.close_ledger:g}",
                    f"{r.close_diff:g}",
                    "" if r.actual is None else f"{r.actual:g}",
                    "" if r.diff_report is None else f"{r.diff_report:g}",
                    r.status,
                    r.reason,
                    r.ba_note,
                ]
            )


def write_detail_csv(path: Path, rows: list[ReconciliationRow]) -> None:
    """Dòng giao dịch chi tiết của các mã lệch — để BA truy ngược nguồn chênh lệch."""
    with path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(
            [
                "Kho",
                "Ma vt",
                "Ten Vt",
                "Huong",
                "Ngay ct",
                "So ct",
                "Tien to",
                "So luong",
                "Thanh tien",
                "Dien giai",
                "Sheet",
                "Dong Excel",
                "sourceId",
                "sourceLineKey",
            ]
        )
        for r in rows:
            for t in r.ledger_lines:
                writer.writerow(
                    [
                        r.warehouse,
                        r.code,
                        r.name,
                        "NHAP" if t.direction == "INBOUND" else "XUAT",
                        t.doc_date.isoformat() if t.doc_date else "",
                        t.doc_no,
                        t.prefix,
                        f"{t.quantity:g}",
                        f"{t.amount:g}",
                        t.description,
                        t.sheet,
                        t.excel_row,
                        f"{'IN' if t.direction == 'INBOUND' else 'OUT'}:{t.doc_date.isoformat()}:{t.doc_no}"
                        if t.doc_date
                        else "",
                        f"{t.sheet}:{t.excel_row}",
                    ]
                )


def write_markdown(
    path: Path,
    rows: list[ReconciliationRow],
    cutoff: date,
    stocktake_rows: list[StocktakeRow],
    ledger_rows: list[LedgerRow],
) -> None:
    mismatched = [r for r in rows if r.status != "KHỚP"]
    no_stocktake = [r for r in rows if r.status == "KHÔNG CÓ TRONG KIỂM KHO"]
    matched = [r for r in rows if r.status == "KHỚP"]

    lines: list[str] = []
    lines.append("# Báo cáo đối chiếu chi tiết — biên bản kiểm kho 24/09/2026")
    lines.append("")
    lines.append(
        f"**Ngày kiểm kho:** {cutoff.strftime('%d/%m/%Y')}  |  "
        f"**Kho đối chiếu:** {', '.join(RECONCILIATION_WAREHOUSES)}  |  "
        "**Kho thu hồi:** tách riêng, không dùng làm căn cứ đối chiếu (B3-A)  |  "
        "**KHOTP:** không có trong báo cáo kiểm kho 24/09 — không có căn cứ đối chiếu"
    )
    lines.append("")
    lines.append("> Nguồn: báo cáo kiểm kho 24/09/2026 (do BA cung cấp) vs bảng kê nhập/xuất 2026.")
    lines.append("> Chỉ đọc dữ liệu — chưa ghi gì vào database.")
    lines.append("")
    lines.append("## Tóm tắt")
    lines.append("")
    lines.append("| Chỉ tiêu | Số mã |")
    lines.append("|---|---|")
    lines.append(f"| Mã trong biên bản kiểm kho (KCTY) | {len(rows) - len(no_stocktake)} |")
    lines.append(f"| Khớp cả nhập và xuất | {len(matched)} |")
    lines.append(f"| **Lệch — cần BA đánh dấu nguyên nhân** | **{len(mismatched) - len(no_stocktake)}** |")
    lines.append(f"| Có giao dịch nhưng không kiểm kê (B5-A) | {len(no_stocktake)} |")
    lines.append("")
    lines.append("## Cách dùng báo cáo này")
    lines.append("")
    lines.append(
        "1. Mở `reconciliation-detail.csv`, cột **Trang thai** = `LỆCH ...`."
    )
    lines.append(
        "2. Điền cột **Nguyen nhan (BA dien)** và **Ghi chu (BA dien)** cho từng mã lệch."
    )
    lines.append(
        "3. Dùng `reconciliation-transactions.csv` để truy ngược từng giao dịch "
        "(`sourceId` / `sourceLineKey` khớp đúng khoá ghi của WMS)."
    )
    lines.append("4. Sau khi BA xác nhận, lập biên bản điều chỉnh cho các mã lệch.")
    lines.append("")

    lines.append("## A. Mã lệch — BA đánh dấu nguyên nhân")
    lines.append("")
    if mismatched:
        lines.append(
            "| # | Kho | Mã VT | Tên VT | Tồn đầu | Nhập (BC) | Nhập (BK) | Lệch nhập | "
            "Xuất (BC) | Xuất (BK) | Lệch xuất | Tồn cuối (BC) | Tồn cuối (BK) | Lệch | "
            "Thực kiểm | Nguyên nhân | Ghi chú |"
        )
        lines.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
        for i, r in enumerate(mismatched, 1):
            opening = "trống" if r.opening_report is None else f"{r.opening_report:g}"
            actual = "" if r.actual is None else f"{r.actual:g}"
            lines.append(
                f"| {i} | {r.warehouse} | `{r.code}` | {r.name} | {opening} | "
                f"{r.in_report:g} | {r.in_ledger:g} | {r.in_diff:+g} | "
                f"{r.out_report:g} | {r.out_ledger:g} | {r.out_diff:+g} | "
                f"{r.close_report:g} | {r.close_ledger:g} | {r.close_diff:+g} | "
                f"{actual} | {r.reason} | {r.ba_note} |"
            )
    else:
        lines.append("_Không có mã lệch._")
    lines.append("")

    lines.append("## B. Mã có giao dịch nhưng không có trong biên bản kiểm kho (B5-A)")
    lines.append("")
    lines.append(
        "Phần lớn là vật tư tiêu hao không đưa vào kiểm kê — vẫn nhập hệ thống bình thường. "
        "Danh sách này để BA xem xét nếu cần loại trừ (B5-B)."
    )
    lines.append("")
    if no_stocktake:
        lines.append("| Kho | Mã VT | Tên VT | Nhập | Xuất | Tồn (0 + N − X) |")
        lines.append("|---|---|---|---|---|---|")
        for r in no_stocktake:
            lines.append(
                f"| {r.warehouse} | `{r.code}` | {r.name} | {r.in_ledger:g} | "
                f"{r.out_ledger:g} | {r.close_ledger:g} |"
            )
    else:
        lines.append("_Không có mã nào._")
    lines.append("")

    held = [r for r in rows if r.code in HELD_CODES]
    if held:
        lines.append("## C. Mã tạm hoãn theo quyết định BA (E3-C)")
        lines.append("")
        for r in held:
            lines.append(
                f"- `{r.code}` (kho {r.warehouse}): tồn đầu lệch giữa file ngưỡng và kiểm kho — "
                "**tạm hoãn**, chờ kế toán kho xác nhận kho trước khi import."
            )
        lines.append("")

    lines.append("## D. Ghi chú về tồn đầu đã xử lý theo quyết định BA")
    lines.append("")
    lines.append(
        "Các mã dưới đây có tồn đầu đặc biệt (âm hoặc để trống) — xử lý theo quyết định "
        "B1-A và B2-A thay vì lấy thẳng từ báo cáo kiểm kho."
    )
    lines.append("")
    lines.append("| Mã | Tồn đầu báo cáo | Tồn đầu dùng khi import | Ghi chú |")
    lines.append("|---|---|---|---|")
    special = [
        r
        for r in rows
        if r.opening_note
        and "Lấy theo báo cáo kiểm kho" not in r.opening_note
        and "Không có trong biên bản kiểm kho" not in r.opening_note
    ]
    for r in special:
        opening = "trống" if r.opening_report is None else f"{r.opening_report:g}"
        lines.append(f"| `{r.code}` | {opening} | {r.opening_used:g} | {r.opening_note} |")
    lines.append("")

    # --- Kho thu hồi: tách riêng theo quyết định B3-A ---
    recovered_st = [r for r in stocktake_rows if r.warehouse == "THUHOI"]
    if recovered_st:
        recovered_tx: dict[str, list[LedgerRow]] = defaultdict(list)
        for t in ledger_rows:
            if t.warehouse == "THUHOI":
                recovered_tx[t.code].append(t)

        lines.append("## E. Kho thu hồi (THUHOI) — tách riêng, không đối chiếu (B3-A)")
        lines.append("")
        lines.append(
            "Tồn đầu kho thu hồi là **số nhập tay có căn cứ** — dùng làm movement "
            "`OPENING_BALANCE` ngày 01/01/2026 nhưng **không** dùng làm căn cứ đối chiếu "
            "kiểm kho. Không gộp vào KCTY vì báo cáo phải tách riêng tồn kho thu hồi."
        )
        lines.append("")
        lines.append(
            "| Mã VT | Tên VT | Tồn đầu (nhập tay) | Tồn cuối (BC) | Thực kiểm | "
            "Chênh lệch | Nhập 2026 | Xuất 2026 | Tồn tính hệ thống |"
        )
        lines.append("|---|---|---|---|---|---|---|---|---|")
        for st in recovered_st:
            tx = recovered_tx.get(st.code, [])
            in_q = sum(t.quantity for t in tx if t.direction == "INBOUND")
            out_q = sum(t.quantity for t in tx if t.direction == "OUTBOUND")
            opening = st.opening if st.opening is not None else 0.0
            actual = "" if st.actual is None else f"{st.actual:g}"
            diff = "" if st.diff is None else f"{st.diff:g}"
            closing = "" if st.closing is None else f"{st.closing:g}"
            lines.append(
                f"| `{st.code}` | {st.name} | {opening:g} | {closing} | {actual} | {diff} | "
                f"{in_q:g} | {out_q:g} | {opening + in_q - out_q:g} |"
            )
        lines.append("")
        lines.append(
            "> Mã `N_G612C_1` nằm trong kho thu hồi trong báo cáo kiểm kho nhưng lại có "
            "giao dịch xuất ở cả KCTY (2) và THUHOI (12) — **tạm hoãn theo E3-C**, "
            "chờ kế toán kho xác nhận."
        )
        lines.append("")

    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=os.environ.get("BA_IMPORT_DATA_DIR", ""), help="Thư mục chứa file Excel")
    ap.add_argument("--stocktake-date", default=DEFAULT_STOCKTAKE_DATE.isoformat(), help="Ngày kiểm kho (YYYY-MM-DD)")
    ap.add_argument("--import-start", default=DEFAULT_IMPORT_START.isoformat(), help="Ngày bắt đầu import (YYYY-MM-DD)")
    ap.add_argument("--import-end", default=DEFAULT_IMPORT_END.isoformat(), help="Ngày kết thúc import (YYYY-MM-DD)")
    ap.add_argument("--out-dir", default="qa/reports/reconciliation", help="Thư mục xuất báo cáo")
    args = ap.parse_args()

    data_dir = Path(args.data_dir) if args.data_dir else REPO_ROOT
    cutoff = datetime.strptime(args.stocktake_date, "%Y-%m-%d").date()
    import_start = datetime.strptime(args.import_start, "%Y-%m-%d").date()
    import_end = datetime.strptime(args.import_end, "%Y-%m-%d").date()

    files = {k: data_dir / v for k, v in FILE_NAMES.items()}
    for key, path in files.items():
        if not path.exists():
            print(f"[ERROR] Không thấy file: {path}")
            return 2

    print("Đọc báo cáo kiểm kho ...")
    stocktake = read_stocktake(files["stocktake"])
    print(f"  -> {len(stocktake)} dòng")

    print("Đọc bảng kê nhập ...")
    inbound = read_ledger(files["inbound"], "INBOUND")
    print(f"  -> {len(inbound)} dòng")

    print("Đọc bảng kê xuất ...")
    outbound = read_ledger(files["outbound"], "OUTBOUND")
    print(f"  -> {len(outbound)} dòng")

    rows = build_reconciliation(stocktake, inbound + outbound, cutoff, import_start, import_end)

    out_dir = Path(args.out_dir)
    if not out_dir.is_absolute():
        out_dir = REPO_ROOT / out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    mismatched = [r for r in rows if r.status != "KHỚP" and r.status != "KHÔNG CÓ TRONG KIỂM KHO"]
    no_stocktake = [r for r in rows if r.status == "KHÔNG CÓ TRONG KIỂM KHO"]
    matched = [r for r in rows if r.status == "KHỚP"]

    csv_path = out_dir / "reconciliation-detail.csv"
    write_csv(csv_path, rows)
    print(f"Đã ghi: {csv_path}")

    detail_path = out_dir / "reconciliation-transactions.csv"
    write_detail_csv(detail_path, mismatched)
    print(f"Đã ghi: {detail_path}")

    md_path = out_dir / "reconciliation-report.md"
    write_markdown(md_path, rows, cutoff, stocktake, inbound + outbound)
    print(f"Đã ghi: {md_path}")

    json_path = out_dir / "reconciliation.json"
    payload = {
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "stocktakeDate": cutoff.isoformat(),
        "importRange": [import_start.isoformat(), import_end.isoformat()],
        "reconciliationWarehouses": list(RECONCILIATION_WAREHOUSES),
        "summary": {
            "inStocktake": len(rows) - len(no_stocktake),
            "matched": len(matched),
            "mismatched": len(mismatched),
            "notInStocktake": len(no_stocktake),
        },
        "mismatched": [
            {
                "warehouse": r.warehouse,
                "code": r.code,
                "name": r.name,
                "openingReport": r.opening_report,
                "openingUsed": r.opening_used,
                "inReport": r.in_report,
                "inLedger": r.in_ledger,
                "inDiff": r.in_diff,
                "outReport": r.out_report,
                "outLedger": r.out_ledger,
                "outDiff": r.out_diff,
                "closeReport": r.close_report,
                "closeLedger": r.close_ledger,
                "closeDiff": r.close_diff,
                "actual": r.actual,
                "diffReport": r.diff_report,
                "status": r.status,
                "transactionCount": len(r.ledger_lines),
            }
            for r in mismatched
        ],
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Đã ghi: {json_path}")

    # File cho BA điền nguyên nhân — chỉ gồm các mã lệch (không kèm giao dịch chi tiết).
    ba_path = REPO_ROOT / "qa" / "data" / "reconciliation-34-mismatch.csv"
    ba_path.parent.mkdir(parents=True, exist_ok=True)
    write_csv(ba_path, mismatched)
    print(f"Đã ghi: {ba_path} ({len(mismatched)} mã lệch — BA điền nguyên nhân)")

    print()
    print("=== TÓM TẮT ===")
    print(f"  Mã trong biên bản kiểm kho : {len(rows) - len(no_stocktake)}")
    print(f"  Khớp cả nhập và xuất       : {len(matched)}")
    print(f"  Lệch (cần BA xác nhận)     : {len(mismatched)}")
    print(f"  Có giao dịch, không kiểm kê : {len(no_stocktake)}")
    print()
    print("DỪNG — chưa ghi gì vào database.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
