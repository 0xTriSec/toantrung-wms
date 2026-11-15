"""Sinh fixture JSON rut gon cho bai kiem tra doi chieu Excel (GD5).

Lay truc tiep tu file BA goc (khong sua tinh toan) va chi giu:
  - dau vao tho: kho, nhom vat tu, ma, ton dau, nhap, xuat, ton so, thuc kiem, nguong tay
  - gia tri mong doi (tinh lai boi Excel): nhom, xuat TB/thang, thang du phong,
    nguong tinh toan, nguong ap dung, ton thuc te, tinh trang, so thieu

VE AN DANH HOA SO LUONG (buoc 2):
  File BA goc khong duoc commit (khai bao trong .gitignore: qa/data/*.xlsx).
  Fixture commit chi chua SO LUONG da lam tron va thay the (khong phai so kho
  that); ma vat tu giu nguyen. Cong thuc Excel giu nguyen 100%.

Dung:
    python qa/recalc-excel-with-formulas.py <file-ba.xlsx> <json-recalc>
    python qa/build-threshold-fixture.py <file-ba.xlsx> <json-recalc> <json-fixture>

    python qa/build-threshold-fixture.py <file-anon.xlsx> <json-recalc-anon> <json-fixture-anon>
"""
import io
import json
import os
import sys

# File BA goc nam trong qa/data (gitignored). KHONG hard-code duong dan may.
DEFAULT_SRC = os.path.join("qa", "data", "Nguong_canh_bao_nhap_kho.xlsx")
DEFAULT_RECALC = os.path.join("qa", "data", "threshold-excel-recalc.json")
DEFAULT_OUT = os.path.join("qa", "data", "threshold-excel-fixture.json")

SRC = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SRC
RECALC = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_RECALC
OUT = sys.argv[3] if len(sys.argv) > 3 else DEFAULT_OUT

# Cac dong can cover: nhom A..H, dong bien (VT thu hoi o kho cong ty),
# cung ma o hai kho, dong co nguong tay, dong co thuc kiem.
WANTED_CODES = [
    "DAUDAYBUS",       # A - Rất nhanh
    "N_KR7512_2",      # B - Nhanh
    "N_KP2HC_4",       # D - Chậm
    "N_A35",           # E - Rất chậm
    "N_A500_1",        # F - Không xuất
    "RUOTGA30",        # G - Thiếu số liệu
    "N_G612C_1",       # H - Thu hồi (Kho thu hồi)
    "R_A-350AA-5_1",   # H - VT thu hồi nhưng nằm ở Kho cty (điểm biên)
    "R_HDR501_1",      # H - Kho thu hồi
]

COL_INPUT = {
    "warehouseCode": "B",
    "materialGroup": "C",
    "materialCode": "D",
    "openingStock": "G",
    "inboundQty": "H",
    "outboundQty": "I",
    "closingStock": "J",
    "actualCount": "K",
    "manualThreshold": "S",
}
COL_EXPECT = {
    "avgOutboundPerMonth": "O",
    "groupLabel": "P",
    "safetyMonths": "Q",
    "calculatedThreshold": "R",
    "appliedThreshold": "T",
    "actualStock": "M",
    "status": "U",
    "shortage": "V",
}

# Phep anh xa ten kho cua file BA -> `warehouses.warehouse_type` trong DB.
# Nguon duy nhat: INVENTORY_QUERY_POLICY.stockTypes (xem .env.example va
# backend/test/inventory-query.e2e-spec.ts):
#   NORMAL -> MATERIAL, TOOLS -> TOOL, RETURNS -> RECOVERED
WAREHOUSE_TYPE_BY_BA_NAME = {
    "Kho cty": "NORMAL",
    "Kho thu hồi": "RETURNS",
}


def clean(v):
    if v is None:
        return None
    if isinstance(v, str):
        s = v.strip()
        return s if s else None
    return v


def main():
    import openpyxl

    wb = openpyxl.load_workbook(SRC, data_only=True)
    ws = None
    for name in wb.sheetnames:
        if name.strip() == "Ngưỡng cảnh báo":
            ws = wb[name]
            break
    if ws is None:
        raise SystemExit("Khong tim thay sheet 'Nguong canh bao'")

    recalc = {}
    with io.open(RECALC, encoding="utf-8") as f:
        for rec in json.load(f):
            recalc[rec["row"]] = rec

    picked = []  # danh sach (row, code, warehouse)
    manual_overrides = []  # cac dong them ngung tay de kiem thu co che ghi de

    def already(code, warehouse):
        return any(c == code and w == warehouse for _, c, w in picked)

    for r in range(5, 185):
        code = clean(ws[f"D{r}"].value)
        warehouse = clean(ws[f"B{r}"].value)
        if code in WANTED_CODES and not already(code, warehouse):
            picked.append((r, code, warehouse))

    # Dam bao co it nhat mot dong nhom C (trung binh) va mot dong co nguong tay.
    group_seen = set()
    for r, _, _ in picked:
        rec = recalc.get(r, {})
        group_seen.add(str(rec.get("P") or "")[:1])

    def pick_extra(predicate):
        for r in range(5, 185):
            code = clean(ws[f"D{r}"].value)
            warehouse = clean(ws[f"B{r}"].value)
            if not code or already(code, warehouse):
                continue
            rec = recalc.get(r, {})
            if not predicate(rec, ws, r):
                continue
            picked.append((r, code, warehouse))
            return

    def has_group(group):
        def p(rec, ws_, r):
            return str(rec.get("P") or "")[:1] == group
        return p

    def has_manual(rec, ws_, r):
        return clean(ws_[f"S{r}"].value) is not None

    def has_actual_diff(rec, ws_, r):
        k = clean(ws_[f"K{r}"].value)
        j = clean(ws_[f"J{r}"].value)
        return k is not None and j is not None and float(k) != float(j)

    if "C" not in group_seen:
        pick_extra(has_group("C"))
    if not any(clean(ws[f"S{r}"].value) is not None for r, _, _ in picked):
        # File BA hien tai de trong cot S ("Nguong nhap tay") cho ca 180 dong.
        # De chay duoc co che ghi de nguong nhap tay, ta them MOT dong kiem thu
        # duoc danh dau ro "manualThresholdSource": "derived-for-test".
        #
        # YEU CAU: nguong tay phai KHAC nguong tinh toan (calc) cua cung dong do,
        # neu khong thi khong chung minh duoc co che ghi de co hieu luc.
        # Voi vay ta uu tien dong co nhom A..E va chon gia tri tay KHONG bang calc.
        # Gia tri tay duoc chon la so nguyen < 10 de khong lo kho so luong that
        # vao fixture commit (quy tac an danh hoa so luong).
        manual_row = None
        manual_value = None
        for r, _, _ in list(picked):
            rec = recalc.get(r, {})
            calc = rec.get("R")
            if calc is None or str(rec.get("P") or "")[:1] not in ("A", "B", "C", "D", "E"):
                continue
            # Uu tien gia tri tay = calc + 1 (khac calc) va giu < 10.
            for candidate in (int(calc) + 1, int(calc) + 2, int(calc) - 1):
                if candidate > 0 and candidate < 10 and candidate != int(calc):
                    manual_row = r
                    manual_value = candidate
                    break
            if manual_row is not None:
                break
        if manual_row is None:
            # Khong tim duoc dong A..E trong `picked`: them them mot dong thuoc
            # nhom A..E de phuc vu co che ghi de nguong nhap tay.
            def has_group_abc(rec, ws_, r):
                return str(rec.get("P") or "")[:1] in ("A", "B", "C", "D", "E")

            pick_extra(has_group_abc)
            for r, _, _ in list(picked):
                rec = recalc.get(r, {})
                calc = rec.get("R")
                if calc is None or str(rec.get("P") or "")[:1] not in ("A", "B", "C", "D", "E"):
                    continue
                for candidate in (int(calc) + 1, int(calc) + 2, int(calc) - 1):
                    if candidate > 0 and candidate < 10 and candidate != int(calc):
                        manual_row = r
                        manual_value = candidate
                        break
                if manual_row is not None:
                    break
        if manual_row is not None:
            manual_overrides.append(
                {
                    "row": manual_row,
                    "manualThreshold": manual_value,
                    "note": (
                        "cot S trong file BA de trong; gia tri nay KHAC nguong tinh toan "
                        "cua dong do de kiem thu co che ghi de co hieu luc"
                    ),
                }
            )
    if not any(has_actual_diff(recalc.get(r, {}), ws, r) for r, _, _ in picked):
        pick_extra(has_actual_diff)

    out_rows = []
    override_by_row = {o["row"]: o for o in manual_overrides}
    for item in sorted(picked, key=lambda x: x[0]):
        r = item[0]
        rec = recalc.get(r, {})
        override = override_by_row.get(r)
        src = {
            "warehouseCode": clean(ws[f"B{r}"].value),
            "warehouseType": WAREHOUSE_TYPE_BY_BA_NAME.get(
                str(clean(ws[f"B{r}"].value) or "")
            ),
            "materialGroup": clean(ws[f"C{r}"].value),
            "materialCode": clean(ws[f"D{r}"].value),
            "openingStock": clean(ws[f"G{r}"].value),
            "inboundQty": clean(ws[f"H{r}"].value),
            "outboundQty": clean(ws[f"I{r}"].value),
            "closingStock": clean(ws[f"J{r}"].value),
            "actualCount": clean(ws[f"K{r}"].value),
            "manualThreshold": clean(ws[f"S{r}"].value),
        }
        expect = {k: rec.get(c) for k, c in COL_EXPECT.items()}
        row_out = {"excelRow": r, "input": src, "expected": expect}
        if override:
            src["manualThreshold"] = override["manualThreshold"]
            # Khi co nguong tay, Excel ap dung nguong tay (cot T) va tinh trang/so thieu doi theo.
            expect["appliedThreshold"] = override["manualThreshold"]
            expect["shortage"] = max(
                0, override["manualThreshold"] - float(expect["actualStock"] or 0)
            )
            # `calculatedThreshold` GIU NGUYEN gia tri tinh toan cua Excel (cot R) -
            # do la bang chung de chung minh nguong tay KHAC nguong tinh toan.
            #
            # Tinh lai tinh trang (cot U) theo nguong AP DUNG, dung cong thuc Excel:
            #   ton <= 0                      -> "HET HANG"
            #   ton < nguong ap dung           -> "Duoi nguong"
            #   ton < nguong ap dung * 1.5     -> "Sap cham nguong"
            #   nguong ap dung <= ton          -> "An toan"
            actual = float(expect["actualStock"] or 0)
            applied = float(override["manualThreshold"])
            if actual <= 0:
                expect["status"] = "HẾT HÀNG"
            elif actual < applied:
                expect["status"] = "Dưới ngưỡng"
            elif actual < applied * 1.5:
                expect["status"] = "Sắp chạm ngưỡng"
            else:
                expect["status"] = "An toàn"
            row_out["manualThresholdSource"] = "derived-for-test"
            row_out["manualThresholdNote"] = override["note"]
        out_rows.append(row_out)

    payload = {
        "description": (
            "Fixture rut gon tu file BA Nguong_canh_bao_nhap_kho.xlsx. "
            "Gia tri mong doi lay tu Excel da tinh lai (engine formulas), "
            "khong dung cong thuc trong ma nguon."
        ),
        "source": "Nguong_canh_bao_nhap_kho.xlsx",
        "monthsObserved": 8.77,
        "rows": out_rows,
    }
    with io.open(OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    print("WROTE", OUT, "rows=", len(out_rows))
    for row in out_rows:
        print(
            row["excelRow"],
            row["input"]["materialCode"],
            "|", row["input"]["warehouseCode"],
            "|", str(row["expected"]["groupLabel"])[:1],
            "|", row["expected"]["status"],
            "| manual:", row["input"]["manualThreshold"],
            "| actual:", row["input"]["actualCount"],
        )


if __name__ == "__main__":
    main()
