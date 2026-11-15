"""Sinh bang anh xa ma vat tu de BA xac nhan.

Quyet dinh A1: BA lap bang anh xa; chi map ma co phat sinh; uu tien 156 ma kiem kho.
Quyet dinh D2: ten vat tu lay theo danh muc.

Cong cu nay CHI de XUAT, khong tu quyet dinh. Moi dong duoc ghi:
- `de_xuat`       — may sinh, BA chi can xac nhan
- `can_ba_dien`   — may khong suy luat duoc, BA phai dien
- `hop_dong_bao_gia` — ma hop dong/bao gia, khong phai ma vat tu (bo qua)
- `trung_ma_can_gop` — nhieu dong goc cung ma, can BA quyet dinh gop

Quy tac sinh de xuat:
1. Ma dang cho trong danh muc 287 ma -> giong nguyen.
2. Ma co tien to N_/R_ va hau to _1.._9 -> bo tien to va hau to, doi thu muc
   (vi du N_KP1_7 -> KP1, N_A35 -> A35). Chi de xuat khi ma sau khi bo
   that su co trong danh muc.
3. Ma co dau gach / -> KHONG map (hop dong, bao gia).
4. Ma khong co trong danh muc -> BA dien.
"""

from __future__ import annotations

import csv
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(r"E:\toantrung-wms")
QA_DATA = ROOT / "qa" / "data"

# Ma du an: N_ hoac R_ + phan than + hau to _1.._9 (hoac khong hau to).
LEGACY_PATTERN = re.compile(r"^[NR]_(.+?)(?:_(\d))?$")


def load_catalog() -> dict[str, str]:
    """Danh muc vat tu: ma -> ten."""
    catalog: dict[str, str] = {}
    with (QA_DATA / "catalog-lookup.csv").open(encoding="utf-8-sig", errors="replace") as fh:
        for row in csv.DictReader(fh):
            code = (row.get("catalog_code") or "").strip().upper()
            if code:
                catalog[code] = (row.get("ten_vat_tu") or "").strip()
    return catalog


def load_sources() -> list[dict[str, str]]:
    """Gop 2 file mapping: uu tien kiem kho truoc, phan con lai sau.

    File CSV co BOM (utf-8-sig) nen ten cot dau tien co them ky tu BOM.
    """
    rows: list[dict[str, str]] = []
    for name in ("mapping-priority-stocktake.csv", "mapping-rest.csv"):
        path = QA_DATA / name
        if not path.exists():
            continue
        with path.open(encoding="utf-8-sig", errors="replace") as fh:
            for row in csv.DictReader(fh):
                rows.append(row)
    return rows


def normalize(code: str) -> str:
    return code.strip().upper()


def propose(source: str, catalog: dict[str, str]) -> tuple[str, str, str]:
    """Tra ve (ma_de_xuat, trang_thai, ly_do)."""
    code = normalize(source)
    if not code:
        return "", "khong_co_ma", "Thieu ma"

    # 1. Ma dang cho.
    if code in catalog:
        return code, "de_xuat", "Ma dang cho trong danh muc"

    # 3. Ma hop dong / bao gia -> khong phai ma vat tu.
    if "/" in code:
        return "", "hop_dong_bao_gia", "Ma hop dong/bao gia, khong phai ma vat tu"

    # 2. Ma du an: N_KP1_7 -> KP1, N_A35 -> A35.
    match = LEGACY_PATTERN.match(code)
    if match:
        stripped = match.group(1)
        if stripped in catalog:
            suffix = match.group(2)
            if suffix:
                return (
                    stripped,
                    "de_xuat",
                    f"Bo tien to N_/R_ va hau to _{suffix} -> {stripped}",
                )
            return stripped, "de_xuat", f"Bo tien to N_/R_ -> {stripped}"

    return "", "can_ba_dien", "Khong tu suy luat duoc, can BA dien"


def main() -> None:
    catalog = load_catalog()
    rows = load_sources()

    # Nhom theo ma goc de phat hien trung.
    by_source: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in rows:
        by_source[normalize(row.get("ledger_code") or "")].append(row)

    out_path = QA_DATA / "mapping-proposal.csv"
    fields = [
        "ledger_code",
        "catalog_code",
        "ten_vat_tu_bang_ke",
        "ten_vat_tu_danh_muc",
        "kho",
        "so_luong_nhap",
        "so_luong_xuat",
        "ton_dau_bien_ban",
        "ton_cuoi_bien_ban",
        "thuc_kiem",
        "co_giao_dich",
        "can_map",
        "de_xuat_ma",
        "trang_thai",
        "ly_do",
        "can_ba_xac_nhan",
    ]

    stats: dict[str, int] = defaultdict(int)
    written = 0

    with out_path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields)
        writer.writeheader()

        for source in sorted(by_source):
            if not source:
                continue
            group = by_source[source]
            first = group[0]

            proposal, status, reason = propose(source, catalog)

            # 4. Trung ma goc -> can BA quyet dinh gop.
            distinct_targets = {
                (r.get("catalog_code") or "").strip().upper()
                for r in group
                if (r.get("catalog_code") or "").strip()
            }
            if len(distinct_targets) > 1:
                proposal, status = "", "trung_ma_can_gop"
                reason = "Trung ma goc, can BA quyet dinh gop"
            elif proposal and distinct_targets and proposal not in distinct_targets:
                proposal, status = "", "trung_ma_can_gop"
                reason = f"Da co {sorted(distinct_targets)[0]}, de xuat {proposal} -> can BA chot"

            def total(field: str) -> str:
                values = []
                for r in group:
                    raw = (r.get(field) or "").strip()
                    if not raw:
                        continue
                    try:
                        values.append(float(raw))
                    except ValueError:
                        continue
                if not values:
                    return ""
                return str(round(sum(values), 3)).rstrip("0").rstrip(".")

            kho = ""
            for r in group:
                candidate = (r.get("kho") or "").strip().upper()
                if candidate:
                    kho = candidate
                    break

            stats[status] += 1
            written += 1

            writer.writerow({
                "ledger_code": source,
                "catalog_code": "",
                "ten_vat_tu_bang_ke": (first.get("ten_vat_tu_bang_ke") or "").strip(),
                "ten_vat_tu_danh_muc": catalog.get(proposal, ""),
                "kho": kho,
                "so_luong_nhap": total("so_luong_nhap"),
                "so_luong_xuat": total("so_luong_xuat"),
                "ton_dau_bien_ban": (first.get("ton_dau_bien_ban") or "").strip(),
                "ton_cuoi_bien_ban": (first.get("ton_cuoi_bien_ban") or "").strip(),
                "thuc_kiem": (first.get("thuc_kiem") or "").strip(),
                "co_giao_dich": (first.get("co_giao_dich") or "").strip(),
                "can_map": (first.get("can_map") or "").strip(),
                "de_xuat_ma": proposal,
                "trang_thai": status,
                "ly_do": reason,
                "can_ba_xac_nhan": "co" if status != "de_xuat" else "khong",
            })

    print(f"Da ghi {written} dong vao {out_path}")
    print("\nThong ke:")
    for status, count in sorted(stats.items(), key=lambda kv: -kv[1]):
        print(f"  {status:<24} {count}")
    print(f"\n  De xuat san co: {stats['de_xuat']}")
    print(f"  Can BA dien:    {stats['can_ba_dien'] + stats['trung_ma_can_gop']}")
    print(f"  Hop dong/bao gia (bo qua): {stats['hop_dong_bao_gia']}")


if __name__ == "__main__":
    main()
