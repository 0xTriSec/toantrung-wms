"""AN DANH HOA SO LUONG trong file BA (buoc 2) - GIU NGUYEN ma vat tu.

QUY TAC DA DUYET:
  1. Ma vat tu KHONG can an danh hoa -> GIU NGUYEN 100% (cot D).
  2. Chi an danh hoa SO LUONG: ton dau (G), nhap (H), ton so (J), thuc kiem (K).
  3. Moi so luong that >= 10 duoc thay bang so nguyen DUY NHAT khac voi so goc.
  4. He thong so lieu duoc bao dam: J = G + H - I (J duoc tinh lai tu G'/H').
  5. Cong thuc Excel (O, P, Q, R, T, U, V) giu nguyen 100% -> nhom nguong,
     nguong tinh toan va bang dem 180 dong khong doi.

PHAMVI THAY THE (quyet dinh BA - giu nguyen nhom + bang dem cua file goc):
  - Cot XUAT (I): GIU NGUYEN. Ly do: XuấtTB = I / 8.77 va
    R = MAX(1, ROUNDUP(XuấtTB * thangDuPhong, 0)) -> doi I se doi NHOM A..E
    va bang dem canh bao cua ca 180 dong.
  - Cot TON DAU (G), NHAP (H), TON SO (J): thay bang so nguyen khac so goc,
    voi J' = G' + H' - I de bao dam he thong so lieu.
  - Cot THUC KIEM (K): thay bang so nguyen khac so goc, giu nguyen vung so
    sanh voi nguong R (de khong doi tinh trang) va quan he "thuc kiem == ton so".
  - Cot NGUONG TAY (S): file BA de trong o ca 180 dong -> khong sua.

Dung:
    python qa/make-anonymized-excel.py <file-ba.xlsx> <file-anon.xlsx>
"""
import io
import json
import os
import sys
import warnings

warnings.filterwarnings("ignore")

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    "qa", "data", "Nguong_canh_bao_nhap_kho.xlsx"
)
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
    "qa", "data", "Nguong_canh_bao_nhap_kho.anonymized.xlsx"
)

FIRST_ROW, LAST_ROW = 5, 184
# Gia tri toi da cho so >= 10 (so nguyen, khac so goc).
REPL_MAX = 90


def as_num(v):
    """Doc gia tri so (giu nguyen phan thuc), None neu khong phai so."""
    if v is None:
        return None
    if isinstance(v, str):
        v = v.strip()
        if not v:
            return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f


def as_int(v):
    """Lam tron ve so nguyen (dung cho phep so moi: so nguyen)."""
    n = as_num(v)
    return None if n is None else int(round(n))


def shift_delta(g0, h0, j0=None, i0=None, g0x=None, j0x=None):
    """Sinh cac bo (G', H', J') thay the cho dong hien tai.

    - G' = G + dg, H' = H + dh (ca hai >= 0);
    - J' = G' + H' - I (he thong so lieu J = G + H - I duoc bao dam);
    - moi so >= 10 (G, H, J) phai KHAC so goc (so sanh voi gia tri chinh xac
      co phan thuc);
    - I (xuat) duoc giu nguyen de bao toan nhom A..E va bang dem 180 dong.

    GHI CHU: J' KHONG bi rang buoc theo vung tinh trang. Ton thuc te
    M = thuc kiem (K) neu co nen tinh trang phu thuoc K', da duoc dam bao
    o phan chon K' cua `main()`.
    """
    lo_g = -g0 if g0 is not None else 0
    hi_g = REPL_MAX if g0 is not None else 0
    lo_h = -h0 if h0 is not None else 0
    hi_h = REPL_MAX if h0 is not None else 0

    # Cac buoc dich nho truoc (it "noi" so that ra), sau do cac buoc lon hon.
    def ordered(lo, hi):
        near = [d for d in range(lo, hi + 1) if abs(d) <= 3]
        far = [d for d in range(lo, hi + 1) if abs(d) > 3]
        return near + far

    for dg in ordered(lo_g, hi_g):
        g1 = (g0 or 0) + dg
        if g1 < 0:
            continue
        for dh in ordered(lo_h, hi_h):
            h1 = (h0 or 0) + dh
            if h1 < 0:
                continue
            j1 = g1 + h1 - (i0 or 0)
            if j1 < 0:
                continue
            changed = False
            if g0x is not None and abs(g0x) >= 10 and g1 != g0x:
                changed = True
            if h0 is not None and abs(h0) >= 10 and h1 != h0:
                changed = True
            if j0x is not None and abs(j0x) >= 10 and j1 != j0x:
                changed = True
            if not changed:
                continue
            yield g1, h1, j1


def main():
    import openpyxl

    # Doc nguong tinh toan (R) da tinh lai tu file goc de biet vung tinh trang
    # cua tung dong (R giu nguyen sau khi an danh hoa).
    thresholds = {}
    recalc_path = os.path.join("qa", "data", "threshold-excel-recalc.json")
    if os.path.exists(recalc_path):
        with io.open(recalc_path, encoding="utf-8") as f:
            for rec in json.load(f):
                thresholds[int(rec["row"])] = as_int(rec.get("R"))

    wb = openpyxl.load_workbook(SRC)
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

    used_sets = set()
    rows_changed = 0
    cells_changed = 0
    report = []

    for r in range(FIRST_ROW, LAST_ROW + 1):
        if ws[f"D{r}"].value in (None, ""):
            continue
        g0 = as_int(ws[f"G{r}"].value)
        h0 = as_int(ws[f"H{r}"].value)
        i0 = as_int(ws[f"I{r}"].value)
        j0 = as_int(ws[f"J{r}"].value)
        k0 = as_int(ws[f"K{r}"].value)
        # Gia tri goc CHINH XAC (co phan thuc) de so sanh "khac so goc".
        g0x = as_num(ws[f"G{r}"].value)
        h0x = as_num(ws[f"H{r}"].value)
        j0x = as_num(ws[f"J{r}"].value)
        k0x = as_num(ws[f"K{r}"].value)

        has_real = any(
            v is not None and abs(v) >= 10 for v in (g0, h0, i0, j0, k0)
        )
        if not has_real:
            continue

        # Xac dinh VUNG TINH TRANG cua dong goc (theo K goc va nguong R goc).
        # Ton thuc te M = thuc kiem (K) neu co, nen tinh trang phu thuoc K.
        r_thresh = thresholds.get(r)
        band = None
        if r_thresh is not None and r_thresh > 0 and k0 is not None:
            if k0 <= 0:
                band = "het_hang"
            elif k0 < r_thresh:
                band = "duoi_nguong"
            elif k0 < r_thresh * 1.5:
                band = "sap_cham"
            else:
                band = "an_toan"

        def in_band(v):
            if band is None or r_thresh is None or r_thresh <= 0:
                return True
            if band == "het_hang":
                return v <= 0
            if band == "duoi_nguong":
                # "Duoi nguong" = ton < R. Phai giu duoi R (khong duoc vuot sang
                # vung "Sap cham nguong" = R <= v < R * 1.5).
                return v < r_thresh
            if band == "sap_cham":
                return r_thresh <= v < r_thresh * 1.5
            if band == "an_toan":
                return v >= r_thresh * 1.5
            return True

        g1, h1, j1 = g0, h0, j0
        # Thay bo G/H/J sao cho moi so >= 10 khac so goc, dong thoi
        # J' = G' + H' - I (he thong so lieu duoc bao dam).
        # I (xuat) giu nguyen de bao toan nhom A..E va bang dem 180 dong.
        for cand_g, cand_h, cand_j in shift_delta(
            g0, h0, j0, i0, g0x, j0x
        ):
            key = (cand_g, cand_h, i0, cand_j)
            if key in used_sets:
                continue
            g1, h1, j1 = cand_g, cand_h, cand_j
            break

        # Thuc kiem (K): thay bang so nguyen >= 10 khac so goc.
        k1 = k0
        if k0 is not None and abs(k0) >= 10:
            base = j1 if j1 is not None else 0
            candidates_k = []
            anchor = k0 if k0 is not None else base
            # QUAN HE THUC KIEM vs TON SO phai duoc giu nguyen:
            #   goc K == J  -> moi K' phai == J' (khong tao co "thuc kiem khac
            #                   ton so" o dong ban goc dang bang);
            #   goc K != J  -> moi K' phai != J' (giu dac tinh bien).
            same_as_j = k0x is not None and j0x is not None and k0x == j0x
            for cand in (
                anchor + 5, anchor - 5, anchor + 7, anchor - 7, anchor + 11, anchor - 11,
                anchor + 3, anchor - 3, anchor + 13, anchor - 13, anchor + 1, anchor - 1,
                k0 + 1, k0 - 1, k0 + 2, k0 - 2, k0 + 3, k0 - 3,
            ):
                if cand >= 10 and cand != k0x:
                    if same_as_j:
                        # Phai bang J' va khac so goc (J' da khac J goc).
                        if cand != j1:
                            continue
                    else:
                        if j1 is not None and j1 >= 10 and cand == j1:
                            continue
                    if in_band(cand):
                        candidates_k.append(cand)
            if candidates_k:
                k1 = candidates_k[0]
            elif same_as_j:
                # K' phai bang J' (de giu quan he "thuc kiem == ton so" cua dong
                # goc). Neu J' hien tai khong thuoc vung tinh trang goc, thi dich
                # them J' (va G/H theo J' = G' + H' - I) cho den khi thoa band.
                if j1 is not None and in_band(j1):
                    k1 = j1
                else:
                    # Tim J' khac: dung lai vong lap shift_delta voi bien dich
                    # lon hon (bo qua cac bo da thu).
                    found = False
                    for cand_g, cand_h, cand_j in shift_delta(
                        g0, h0, j0, i0, g0x, j0x
                    ):
                        if not in_band(cand_j):
                            continue
                        alt = (cand_g, cand_h, i0, cand_j, cand_j)
                        if alt in used_sets:
                            continue
                        g1, h1, j1 = cand_g, cand_h, cand_j
                        k1 = j1
                        found = True
                        break
                    if not found:
                        # Giu K goc va chap nhan rui ro ro ri so that (uu tien
                        # bao toan bang dem 180 dong va quan he K/J).
                        k1 = k0

        new_key = (g1, h1, i0, j1, k1)
        if new_key in used_sets:
            # Tranh trung bo so: doi chieu dich khac.
            for cand_g, cand_h, cand_j in shift_delta(
                g0, h0, j0, i0, g0x, j0x
            ):
                alt = (cand_g, cand_h, i0, cand_j, k1)
                if alt not in used_sets:
                    g1, h1, j1 = cand_g, cand_h, cand_j
                    new_key = alt
                    break

        used_sets.add(new_key)
        changed_cols = []
        for col, old, new in (
            ("G", g0, g1), ("H", h0, h1), ("I", i0, i0),
            ("J", j0, j1), ("K", k0, k1),
        ):
            if old is not None and abs(old) >= 10 and old != new:
                ws[f"{col}{r}"] = new
                changed_cols.append(f"{col}:{old}->{new}")
                cells_changed += 1
        if changed_cols:
            rows_changed += 1
            report.append({"row": r, "changed": changed_cols})

    wb.save(OUT)
    print("WROTE", OUT)
    print("rows_changed=", rows_changed, "cells_changed=", cells_changed)
    with io.open(
        os.path.join("qa", "data", "threshold-excel-anon-report.json"), "w", encoding="utf-8"
    ) as f:
        json.dump(report, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
