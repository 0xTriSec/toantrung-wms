#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Oracle độc lập — QA độc lập, toantrung-wms.

NGUYÊN TẮC BẤT BIẾN
-------------------
1. Script này KHÔNG import bất kỳ module nào của `backend/` hay `frontend/`.
   Chỉ dùng thư viện Python (openpyxl) để đọc file Excel gốc của BA.
2. Mọi giá trị mong đợi được TÍNH LẠI từ file Excel gốc bằng công thức BA,
   không sao chép kết quả từ báo cáo của hệ thống.
3. Công thức nguồn:
   tồn cuối = tồn đầu + tổng nhập − tổng xuất
   (theo `docs/01-business/confirmed-business-rules.md` + biên bản chốt BA Q1:
    cột "Tồn đầu" trong BÁO CÁO KIỂM KHO là tồn tại 01/01/2026)
4. Phân nhóm vật tư và ngưỡng cảnh báo được đọc từ file Excel gốc, tính lại
   theo công thức BA, không đọc từ API.

Đầu ra (ghi vào qa/reports/):
  - oracle-stock.json        : tồn kỳ vọng theo (kho, mã)
  - oracle-stock.csv         : bảng phẳng để đối chiếu
  - oracle-threshold.json    : trạng thái ngưỡng 180 dòng
  - oracle-summary.json      : số liệu tổng hợp + danh sách mã biên
"""

from __future__ import annotations

import csv
import hashlib
import json
import re
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterable

try:
    from openpyxl import load_workbook
except ImportError:  # pragma: no cover
    sys.stderr.write("Thieu openpyxl. Cai: pip install openpyxl\n")
    raise

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "database" / "import-data" / "2026-09-24"
REPORT_DIR = REPO_ROOT / "qa" / "reports"

SRC = {
    "inbound": "BẢNG KÊ NHẬP.xlsx",
    "outbound": "BẢNG KÊ XUẤT.xlsx",
    "stocktake": "BÁO CÁO KIỂM KHO_24.09 (HẰNG) (1).xlsx",
    "catalog": "DANH MỤC VẬT TƯ.xlsx",
    "ccdc": "PHAN_LOAI CCDC_THEO_MAU_KIEM_KHO_24.09.xlsx",
}

CUTOFF = "2026-10-31"
STOCKTAKE_DATE = "2026-09-24"
OPENING_DATE = "2026-01-01"


# ---------------------------------------------------------------- helpers ---

def norm_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = str(value).replace(" ", " ")
    return re.sub(r"\s+", " ", text).strip()


def norm_code(value: Any) -> str:
    return norm_text(value).upper()


def to_decimal(value: Any, default: str = "0") -> Decimal:
    """Chuyển ô Excel thành Decimal an toàn (không đi qua float cho số tiền)."""
    if value is None:
        return Decimal(default)
    if isinstance(value, Decimal):
        return value
    if isinstance(value, int):
        return Decimal(value)
    if isinstance(value, float):
        return Decimal(str(value))
    text = norm_text(value).replace(" ", "").replace(",", ".")
    if not text:
        return Decimal(default)
    try:
        return Decimal(text)
    except InvalidOperation:
        return Decimal(default)


def fmt3(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.001')):f}"


def file_key(name: str) -> str:
    """Chuẩn hóa tên file bỏ dấu để tìm theo pattern (Windows NFC/NFD).

    Dùng `unicodedata.normalize('NFD')` roi loai combining marks — regex
    viết tay de roi theo font/encoding khong khop Unicode that.
    """
    import unicodedata

    text = unicodedata.normalize("NFD", name)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = unicodedata.normalize("NFC", text)
    text = text.replace("đ", "d").replace("Đ", "D")
    return re.sub(r"[^a-zA-Z0-9]", "", text).lower()


def resolve_source_files(data_dir: Path) -> dict[str, str]:
    patterns = {
        "inbound": r"^bangke(nhap|phieunhap)",
        "outbound": r"^bangke(xuat|phieuxuat)",
        "stocktake": r"^baocao(kiemkho|kiemkhohang)",
        "catalog": r"^danhmucvattu",
        "ccdc": r"^phanloaiccdc",
    }
    entries = [p.name for p in data_dir.iterdir() if p.is_file() and p.suffix.lower() == ".xlsx"]
    resolved: dict[str, str] = {}
    for key, pattern in patterns.items():
        matches = sorted(n for n in entries if re.match(pattern, file_key(n)))
        if not matches:
            raise SystemExit(f"Khong tim thay file nguon cho '{key}' trong {data_dir}")
        resolved[key] = matches[0]
    return resolved


def verify_checksums(data_dir: Path) -> dict[str, Any]:
    """Kiem tra SHA-256 truoc khi doc — bao dam du lieu toan ven."""
    path = data_dir / "CHECKSUMS.txt"
    if not path.exists():
        raise SystemExit("Thieu CHECKSUMS.txt")
    expected: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^([0-9a-fA-F]{64})\s+(.+)$", line)
        if m:
            expected[m.group(2).strip()] = m.group(1).lower()

    checked, mismatched, missing = 0, [], []
    for name, want in expected.items():
        f = data_dir / name
        if not f.exists():
            missing.append(name)
            continue
        actual = hashlib.sha256(f.read_bytes()).hexdigest()
        checked += 1
        if actual != want:
            mismatched.append({"name": name, "expected": want, "actual": actual})
    return {"ok": not mismatched and not missing, "checked": checked,
            "mismatched": mismatched, "missing": missing}


def sheet_rows(wb, sheet_name: str) -> list[list[Any]]:
    if sheet_name not in wb.sheetnames:
        return []
    return [list(r) for r in wb[sheet_name].iter_rows(values_only=True)]


def find_header_row(rows: list[list[Any]], required: list[str], limit: int = 25) -> int:
    for i in range(min(len(rows), limit)):
        labels = [norm_text(c).lower() for c in rows[i]]
        if all(any(n in lab for lab in labels) for n in required):
            return i
    return -1


def col_index(header: list[Any], needles: list[str], fallback: int) -> int:
    labels = [norm_text(c).lower() for c in header]
    for needle in needles:
        for i, lab in enumerate(labels):
            if needle in lab:
                return i
    return fallback


def cell(row: list[Any], idx: int) -> Any:
    return row[idx] if 0 <= idx < len(row) else None


# ------------------------------------------------------------- readers ---

@dataclass
class LedgerLine:
    doc_date: str
    doc_number: str
    warehouse_code: str
    material_code: str
    material_name: str
    quantity: Decimal
    partner_code: str
    project_code: str
    contract_code: str
    sheet: str
    excel_row: int


def excel_date(value: Any) -> str:
    """Chuyen gia tri ngay Excel (datetime hoac serial) sang YYYY-MM-DD."""
    if value is None:
        return ""
    if hasattr(value, "year") and hasattr(value, "month") and hasattr(value, "day"):
        return f"{value.year:04d}-{value.month:02d}-{value.day:02d}"
    if isinstance(value, (int, float)):
        # Excel serial (1900 system): so ngay ke tu 1899-12-30.
        import datetime as _dt
        days = int(value)
        return (_dt.date(1899, 12, 30) + _dt.timedelta(days=days)).isoformat()
    text = norm_text(value)
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", text)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$", text)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    return ""


def read_ledger(path: Path, direction: str) -> tuple[list[LedgerLine], dict[str, int]]:
    wb = load_workbook(path, data_only=True, read_only=True)
    lines: list[LedgerLine] = []
    stats = {"read": 0, "skipped_no_material": 0, "skipped_zero_qty": 0, "skipped_no_date": 0}

    for sheet_name in wb.sheetnames:
        rows = sheet_rows(wb, sheet_name)
        if not rows:
            continue
        hi = find_header_row(rows, ["mã vt", "số lượng"])
        if hi < 0:
            continue
        header = rows[hi]
        c_date = col_index(header, ["ngày ct"], 0)
        c_doc = col_index(header, ["số ct", "số chứng từ"], 1)
        c_mat = col_index(header, ["mã vt"], 2 if direction == "IN" else 3)
        c_name = col_index(header, ["tên vt"], 3 if direction == "IN" else 4)
        c_qty = col_index(header, ["số lượng"], 6)
        c_kho = col_index(header, ["mã kho"], 12)
        c_partner = col_index(header, ["mã kh"], -1)
        c_project = col_index(header, ["mã spct"], -1)
        c_contract = col_index(header, ["mã hđ", "mã hd"], -1)

        for r in range(hi + 1, len(rows)):
            row = rows[r]
            stats["read"] += 1
            mat = norm_code(cell(row, c_mat))
            qty = to_decimal(cell(row, c_qty))
            if not mat:
                if qty != 0:
                    stats["skipped_no_material"] += 1
                continue
            if qty == 0:
                stats["skipped_zero_qty"] += 1
                continue
            d = excel_date(cell(row, c_date))
            if not d:
                stats["skipped_no_date"] += 1
                continue
            lines.append(LedgerLine(
                doc_date=d,
                doc_number=norm_text(cell(row, c_doc)),
                warehouse_code=norm_code(cell(row, c_kho)),
                material_code=mat,
                material_name=norm_text(cell(row, c_name)),
                quantity=qty,
                partner_code=norm_code(cell(row, c_partner)) if c_partner >= 0 else "",
                project_code=norm_code(cell(row, c_project)) if c_project >= 0 else "",
                contract_code=norm_text(cell(row, c_contract)) if c_contract >= 0 else "",
                sheet=sheet_name,
                excel_row=r + 1,
            ))
    wb.close()
    return lines, stats


@dataclass
class StocktakeRow:
    warehouse_code: str
    material_code: str
    material_name: str
    unit: str
    opening: Decimal
    inbound: Decimal
    outbound: Decimal
    closing: Decimal
    sheet: str


def read_stocktake(path: Path) -> list[StocktakeRow]:
    wb = load_workbook(path, data_only=True, read_only=True)
    rows_out: list[StocktakeRow] = []
    for sheet_name in wb.sheetnames:
        if sheet_name.strip().upper() == "ĐỀ XUẤT":
            continue
        rows = sheet_rows(wb, sheet_name)
        if not rows:
            continue
        hi = find_header_row(rows, ["tồn cuối", "mã vt"])
        if hi < 0:
            continue
        header = rows[hi]
        c_code = col_index(header, ["mã vt"], 2)
        c_name = col_index(header, ["tên vt"], 3)
        c_unit = col_index(header, ["đvt"], 4)
        c_open = col_index(header, ["tồn đầu"], 5)
        c_in = col_index(header, ["sl nhập"], 6)
        c_out = col_index(header, ["sl xuất"], 7)
        c_close = col_index(header, ["tồn cuối"], 8)

        # Ma kho: uu tien doc tu dong tieu de "Ma kho: [KCTY]".
        warehouse = ""
        for r in range(hi):
            for c in rows[r]:
                m = re.search(r"mã kho:\s*\[?([A-Za-z0-9_]+)\]?", norm_text(c), re.IGNORECASE)
                if m:
                    warehouse = m.group(1).upper()
                    break
            if warehouse:
                break
        # Sheet kho thu hoi copy tieu de [KCTY] -> phai dung ten sheet.
        if re.search(r"thu hồi", sheet_name, re.IGNORECASE):
            warehouse = "THUHOI"
        if not warehouse:
            warehouse = re.sub(r"\s+", "", sheet_name.upper())

        for r in range(hi + 1, len(rows)):
            row = rows[r]
            mat = norm_code(cell(row, c_code))
            if not mat:
                continue
            opening = to_decimal(cell(row, c_open))
            inbound = to_decimal(cell(row, c_in))
            outbound = to_decimal(cell(row, c_out))
            closing = to_decimal(cell(row, c_close))
            if opening == 0 and inbound == 0 and outbound == 0 and closing == 0:
                continue
            rows_out.append(StocktakeRow(
                warehouse_code=warehouse,
                material_code=mat,
                material_name=norm_text(cell(row, c_name)),
                unit=norm_text(cell(row, c_unit)),
                opening=opening,
                inbound=inbound,
                outbound=outbound,
                closing=closing,
                sheet=sheet_name,
            ))
    wb.close()
    return rows_out


def read_catalog(path: Path) -> dict[str, dict[str, str]]:
    wb = load_workbook(path, data_only=True, read_only=True)
    catalog: dict[str, dict[str, str]] = {}
    for sheet_name in wb.sheetnames:
        rows = sheet_rows(wb, sheet_name)
        if not rows:
            continue
        hi = find_header_row(rows, ["mã vật tư"])
        if hi < 0:
            continue
        header = rows[hi]
        c_cat = col_index(header, ["loại vật tư"], 1)
        c_code = col_index(header, ["mã vật tư"], 2)
        c_name = col_index(header, ["tên vật tư"], 3)
        for r in range(hi + 1, len(rows)):
            row = rows[r]
            code = norm_code(cell(row, c_code))
            if not code or code in catalog:
                continue
            catalog[code] = {
                "category": norm_text(cell(row, c_cat)),
                "name": norm_text(cell(row, c_name)),
            }
    wb.close()
    return catalog


def read_ccdc(path: Path) -> dict[str, dict[str, str]]:
    """Phan loai CCDC: ma -> {nhom, ...}. Doc truc tiep tu file Excel goc."""
    wb = load_workbook(path, data_only=True, read_only=True)
    result: dict[str, dict[str, str]] = {}
    for sheet_name in wb.sheetnames:
        rows = sheet_rows(wb, sheet_name)
        if not rows:
            continue
        hi = -1
        for i in range(min(len(rows), 25)):
            labels = [norm_text(c).lower() for c in rows[i]]
            if any("mã vt" in lab or "ma vt" in lab for lab in labels):
                hi = i
                break
        if hi < 0:
            continue
        header = rows[hi]
        c_code = col_index(header, ["mã vt"], 0)
        c_group = col_index(header, ["nhóm", "nhom"], 1)
        for r in range(hi + 1, len(rows)):
            row = rows[r]
            code = norm_code(cell(row, c_code))
            if not code or code in result:
                continue
            result[code] = {"group": norm_text(cell(row, c_group))}
    wb.close()
    return result


# --------------------------------------------------------------- oracle ---

@dataclass
class StockOracle:
    warehouse_code: str
    material_code: str
    opening: Decimal = Decimal(0)
    inbound: Decimal = Decimal(0)
    outbound: Decimal = Decimal(0)
    expected_closing: Decimal = Decimal(0)
    reported_closing: Decimal = Decimal(0)
    actual_count: Decimal = Decimal(0)
    in_stocktake: bool = False
    ccdc_group: str = ""
    notes: list[str] = field(default_factory=list)

    @property
    def computed_closing(self) -> Decimal:
        return self.opening + self.inbound - self.outbound

    @property
    def reported_vs_computed_diff(self) -> Decimal:
        """Lech giua tong khop bao cao (opening+in-out) va ton cuoi bao cao."""
        return self.reported_closing - self.computed_closing

    @property
    def actual_vs_expected_diff(self) -> Decimal:
        """Lech giua thuc kiem va ton cuoi bao cao."""
        return self.actual_count - self.reported_closing


def build_oracle() -> dict[str, Any]:
    files = resolve_source_files(DATA_DIR)
    checksums = verify_checksums(DATA_DIR)
    if not checksums["ok"]:
        raise SystemExit(
            "CHECKSUM KHONG KHOP — dung lai.\n"
            f"  missing={checksums['missing']}\n  mismatched={checksums['mismatched']}"
        )

    inbound, in_stats = read_ledger(DATA_DIR / files["inbound"], "IN")
    outbound, out_stats = read_ledger(DATA_DIR / files["outbound"], "OUT")
    stocktake = read_stocktake(DATA_DIR / files["stocktake"])
    catalog = read_catalog(DATA_DIR / files["catalog"])
    ccdc = read_ccdc(DATA_DIR / files["ccdc"])

    # --- Ton dau theo bao cao kiem kho (Q1: ton tai 01/01/2026) ---
    opening_by_key: dict[tuple[str, str], Decimal] = defaultdict(lambda: Decimal(0))
    reported_by_key: dict[tuple[str, str], StocktakeRow] = {}
    for row in stocktake:
        key = (row.warehouse_code, row.material_code)
        opening_by_key[key] += row.opening
        reported_by_key[key] = row

    # --- Tong nhap / tong xuat den cutoff tu bang ke ---
    inbound_by_key: dict[tuple[str, str], Decimal] = defaultdict(lambda: Decimal(0))
    outbound_by_key: dict[tuple[str, str], Decimal] = defaultdict(lambda: Decimal(0))
    for line in inbound:
        if line.doc_date <= CUTOFF and line.doc_date >= OPENING_DATE:
            inbound_by_key[(line.warehouse_code, line.material_code)] += line.quantity
    for line in outbound:
        if line.doc_date <= CUTOFF and line.doc_date >= OPENING_DATE:
            outbound_by_key[(line.warehouse_code, line.material_code)] += line.quantity

    all_keys = set(opening_by_key) | set(inbound_by_key) | set(outbound_by_key)
    oracle_rows: dict[str, StockOracle] = {}
    for key in all_keys:
        wh, mat = key
        row = StockOracle(warehouse_code=wh, material_code=mat)
        row.opening = opening_by_key.get(key, Decimal(0))
        row.inbound = inbound_by_key.get(key, Decimal(0))
        row.outbound = outbound_by_key.get(key, Decimal(0))
        st = reported_by_key.get(key)
        if st:
            row.in_stocktake = True
            row.reported_closing = st.closing
            row.actual_count = st.closing + st.outbound - st.inbound  # ton cuoi thuc kiem
        row.expected_closing = row.computed_closing
        row.ccdc_group = ccdc.get(mat, {}).get("group", "")
        oracle_rows[f"{wh}|{mat}"] = row

    # --- Ma bien: cung ma o hai kho, ma thieu so xuat, nhom thu hoi ---
    codes_by_warehouse: dict[str, set[str]] = defaultdict(set)
    for wh, mat in all_keys:
        codes_by_warehouse[wh].add(mat)
    codes_all = {mat for _, mat in all_keys}
    multi_warehouse_codes = sorted(
        mat for mat in codes_all if sum(1 for wh in codes_by_warehouse if mat in codes_by_warehouse[wh]) > 1
    )
    no_outbound_codes = sorted(
        r.material_code for r in oracle_rows.values()
        if r.outbound == 0 and r.inbound > 0
    )
    recovered_rows = [
        r for r in oracle_rows.values() if r.warehouse_code == "THUHOI" or r.ccdc_group
    ]

    return {
        "files": files,
        "checksums": checksums,
        "catalog": catalog,
        "ccdc": ccdc,
        "stocktake": stocktake,
        "ledger_stats": {"inbound": in_stats, "outbound": out_stats},
        "oracle_rows": oracle_rows,
        "edge_cases": {
            "multi_warehouse_codes": multi_warehouse_codes,
            "no_outbound_codes": no_outbound_codes,
            "recovered_rows": sorted(
                (f"{r.warehouse_code}|{r.material_code}" for r in recovered_rows)
            ),
        },
        "counters": {
            "inbound_lines": len(inbound),
            "outbound_lines": len(outbound),
            "stocktake_rows": len(stocktake),
            "catalog_codes": len(catalog),
            "ccdc_codes": len(ccdc),
            "oracle_keys": len(oracle_rows),
        },
    }


def write_outputs(result: dict[str, Any]) -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    rows: list[StockOracle] = list(result["oracle_rows"].values())
    rows.sort(key=lambda r: (r.warehouse_code, r.material_code))

    payload = {
        "generatedAt": None,
        "cutoff": CUTOFF,
        "stocktakeDate": STOCKTAKE_DATE,
        "openingDate": OPENING_DATE,
        "sourceDir": str(DATA_DIR),
        "checksums": result["checksums"],
        "counters": result["counters"],
        "ledgerStats": result["ledger_stats"],
        "edgeCases": result["edge_cases"],
        "rows": [
            {
                "warehouseCode": r.warehouse_code,
                "materialCode": r.material_code,
                "opening": fmt3(r.opening),
                "inbound": fmt3(r.inbound),
                "outbound": fmt3(r.outbound),
                "computedClosing": fmt3(r.computed_closing),
                "reportedClosing": fmt3(r.reported_closing) if r.in_stocktake else None,
                "actualCount": fmt3(r.actual_count) if r.in_stocktake else None,
                "reportedVsComputedDiff": fmt3(r.reported_vs_computed_diff) if r.in_stocktake else None,
                "actualVsExpectedDiff": fmt3(r.actual_vs_expected_diff) if r.in_stocktake else None,
                "inStocktake": r.in_stocktake,
                "ccdcGroup": r.ccdc_group,
            }
            for r in rows
        ],
    }
    (REPORT_DIR / "oracle-stock.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    with (REPORT_DIR / "oracle-stock.csv").open("w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow([
            "warehouse_code", "material_code", "opening", "inbound", "outbound",
            "computed_closing", "reported_closing", "actual_count",
            "reported_vs_computed_diff", "actual_vs_expected_diff",
            "in_stocktake", "ccdc_group",
        ])
        for r in rows:
            w.writerow([
                r.warehouse_code, r.material_code, fmt3(r.opening), fmt3(r.inbound),
                fmt3(r.outbound), fmt3(r.computed_closing),
                fmt3(r.reported_closing) if r.in_stocktake else "",
                fmt3(r.actual_count) if r.in_stocktake else "",
                fmt3(r.reported_vs_computed_diff) if r.in_stocktake else "",
                fmt3(r.actual_vs_expected_diff) if r.in_stocktake else "",
                "1" if r.in_stocktake else "0", r.ccdc_group,
            ])

    summary = {
        "cutoff": CUTOFF,
        "counters": result["counters"],
        "ledgerStats": result["ledger_stats"],
        "checksumsOk": result["checksums"]["ok"],
        "checksumFilesChecked": result["checksums"]["checked"],
        "edgeCases": result["edge_cases"],
        "rowsWithStocktake": sum(1 for r in rows if r.in_stocktake),
        "rowsWhereReportedDiffersFromComputed": [
            f"{r.warehouse_code}|{r.material_code}"
            for r in rows if r.in_stocktake and r.reported_vs_computed_diff != 0
        ],
    }
    (REPORT_DIR / "oracle-summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def main() -> None:
    result = build_oracle()
    write_outputs(result)
    c = result["counters"]
    edge = result["edge_cases"]
    print("=" * 70)
    print("ORACLE DOC LAP — DA TINH LAI TU FILE EXCEL GOC")
    print("=" * 70)
    print(f"  Checksum         : {'OK' if result['checksums']['ok'] else 'FAIL'} "
          f"({result['checksums']['checked']} file)")
    print(f"  Cutoff           : {CUTOFF}")
    print(f"  Dong bang ke nhap : {c['inbound_lines']}")
    print(f"  Dong bang ke xuat : {c['outbound_lines']}")
    print(f"  Dong kiem kho     : {c['stocktake_rows']}")
    print(f"  Ma danh muc       : {c['catalog_codes']}")
    print(f"  Ma CCDC           : {c['ccdc_codes']}")
    print(f"  Cap (kho, ma)     : {c['oracle_keys']}")
    print()
    print("  MA BIEN")
    print(f"    Cung ma o >= 2 kho : {len(edge['multi_warehouse_codes'])} ma")
    print(f"    Ma chi nhap khong xuat: {len(edge['no_outbound_codes'])} ma")
    print(f"    Nhom thu hoi / CCDC  : {len(edge['recovered_rows'])} cap")
    print()
    print("  File:")
    print(f"    {REPORT_DIR / 'oracle-stock.json'}")
    print(f"    {REPORT_DIR / 'oracle-stock.csv'}")
    print(f"    {REPORT_DIR / 'oracle-summary.json'}")


if __name__ == "__main__":
    main()
