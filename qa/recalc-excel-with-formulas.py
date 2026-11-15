"""Trich gia tri TINH LAI tu file BA bang engine cong thuc Excel (formulas).

Gia tri mong doi cho bai kiem tra: doc cell cong thuc -> tinh lai bang engine,
doc cell hang (const) -> lay truc tiep tu file BA.

Dung:
    pip install formulas openpyxl
    python qa/recalc-excel-with-formulas.py <duong-dan-file-ba.xlsx> <file-json-out>

Ghi chu: yeu cau `formulas` (engine doc file .xlsx) va `openpyxl` (de doc o hang).
File BA goc khong commit len git; nen chay cuc bo de tao lai fixture.
"""
import io
import json
import re
import sys
import unicodedata
import os
import warnings

warnings.filterwarnings("ignore")
import formulas  # noqa: E402

# File BA goc nam trong qa/data (gitignored). KHONG hard-code duong dan may.
DEFAULT_XLSX = os.path.join("qa", "data", "Nguong_canh_bao_nhap_kho.xlsx")
DEFAULT_OUT = os.path.join("qa", "data", "threshold-excel-recalc.json")

XLSX = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_XLSX
OUT = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_OUT

# Sheet "Ngưỡng cảnh báo" -> khop bang chuoi co dau (engine giu nguyen dau).
SHEET_RE = re.compile(r"NGƯỠNG CẢNH BÁO'?$")
# `rpartition("!")` da tach san ten sheet, nen cell_part KHONG con dau "!".
CELL_RE = re.compile(r"^\$?([A-Z]{1,3})\$?(\d+)$")
COLS = ["B", "C", "D", "G", "H", "I", "J", "K", "M", "O", "P", "Q", "R", "S", "T", "U", "V"]


def unwrap(v):
    try:
        arr = v.value
        try:
            return arr[0, 0]
        except Exception:
            return arr
    except Exception:
        return v


def normalize(v):
    """Chuan hoa gia tri rong cua engine: chuoi rong -> None, 'empty' -> None.

    Cong thuc Excel tra "" khi khong co ket qua; engine `formulas` doi bieu
    dien "" thanh chuoi "empty". Ca hai deu phai thanh None de fixture va
    code nguon so sanh nhat quan.
    """
    if v is None:
        return None
    if isinstance(v, str):
        s = v.strip()
        if not s or s == "empty":
            return None
        return s
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def main():
    xl = formulas.ExcelModel().loads(XLSX).finish()
    sol = xl.calculate()

    cells = {}
    for k, v in sol.items():
        if not isinstance(k, str) or "!" not in k:
            continue
        sheet_part, _, cell_part = k.rpartition("!")
        if not SHEET_RE.search(sheet_part):
            continue
        m = CELL_RE.search(cell_part)
        if not m:
            continue
        col, row = m.group(1), int(m.group(2))
        if row < 4 or row > 184:
            continue
        cells[(row, col)] = normalize(unwrap(v))

    # Cell hang (khong co cong thuc): doc truc tiep tu file BA cho de so sanh day du.
    import openpyxl

    wb = openpyxl.load_workbook(XLSX, data_only=True)
    ws = None
    for name in wb.sheetnames:
        import unicodedata as ud

        n = ud.normalize("NFD", name)
        n = "".join(c for c in n if not ud.combining(c)).upper()
        if n == "NGUONG CANH BAO":
            ws = wb[name]
            break
    if ws is None:
        raise SystemExit("Khong tim thay sheet 'Nguong canh bao'")

    out = []
    for row in range(4, 185):
        rec = {"row": row}
        for c in COLS:
            if (row, c) in cells:
                rec[c] = cells[(row, c)]
            else:
                rec[c] = normalize(ws[f"{c}{row}"].value)
        out.append(rec)

    with io.open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1, default=str)
    print("WROTE", OUT, "rows=", len(out))
    for r in out[:3]:
        print(json.dumps(r, ensure_ascii=False, default=str))


if __name__ == "__main__":
    main()
