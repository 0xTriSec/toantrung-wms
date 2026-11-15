#!/usr/bin/env python3
"""Kiểm chứng bộ khung import (Giai đoạn 2a).

Các kiểm tra này KHÔNG cần file Excel của BA — chạy được trong CI.
Chỉ kiểm tra logic thuần tuý: khoá idempotent, chuẩn hoá mã, phân loại chứng từ.

Chạy:
    python qa/test-import-plan.py
"""
from __future__ import annotations

import importlib.util
import sys
import unittest
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

# Nạp module build-import-plan.py (tên có dấu gạch nên phải dùng spec loader)
spec = importlib.util.spec_from_file_location(
    "build_import_plan", REPO_ROOT / "qa" / "build-import-plan.py"
)
assert spec and spec.loader
mod = importlib.util.module_from_spec(spec)
sys.modules["build_import_plan"] = mod
spec.loader.exec_module(mod)


class TestSourceId(unittest.TestCase):
    """Q6 — khoá idempotent."""

    def test_contains_direction_date_and_doc_number(self):
        key = mod.make_source_id("INBOUND", date(2026, 1, 5), "MH2601001")
        self.assertEqual(key, "IN:2026-01-05:MH2601001")

    def test_outbound_prefix_differs(self):
        key = mod.make_source_id("OUTBOUND", date(2026, 1, 5), "PXK2601001")
        self.assertTrue(key.startswith("OUT:"))

    def test_same_doc_number_on_different_dates_yields_different_keys(self):
        """29 phiếu nhập + 13 phiếu xuất trùng số chứng từ ở nhiều ngày."""
        a = mod.make_source_id("INBOUND", date(2026, 1, 22), "MH2602019")
        b = mod.make_source_id("INBOUND", date(2026, 2, 4), "MH2602019")
        self.assertNotEqual(a, b)

    def test_same_doc_and_date_yields_identical_key(self):
        """Chạy lại import phải cho ra cùng khoá -> không ghi trùng."""
        a = mod.make_source_id("INBOUND", date(2026, 1, 22), "MH2602019")
        b = mod.make_source_id("INBOUND", date(2026, 1, 22), "MH2602019")
        self.assertEqual(a, b)

    def test_key_fits_schema_varchar_100(self):
        key = mod.make_source_id("INBOUND", date(2026, 1, 5), "X" * 80)
        self.assertLessEqual(len(key), 100)


class TestSourceLineKey(unittest.TestCase):
    """Q12 — khoá dòng chi tiết."""

    def _line(self, sheet: str, row: int) -> "mod.LedgerLine":
        return mod.LedgerLine(
            direction="INBOUND",
            sheet=sheet,
            excel_row=row,
            doc_date=date(2026, 1, 5),
            doc_no="MH2601001",
            material_code="A35",
            material_name="",
            description="",
            unit="",
            quantity=1.0,
            unit_price=0.0,
            amount=0.0,
            cost=0.0,
            warehouse="KCTY",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix="MH",
        )

    def test_format_is_sheet_and_excel_row(self):
        key = mod.make_source_line_key(self._line("Sheet1", 1234))
        self.assertEqual(key, "Sheet1:1234")

    def test_distinct_rows_give_distinct_keys(self):
        a = mod.make_source_line_key(self._line("Sheet1", 10))
        b = mod.make_source_line_key(self._line("Sheet1", 11))
        self.assertNotEqual(a, b)

    def test_key_fits_schema_varchar_100(self):
        key = mod.make_source_line_key(self._line("S" * 50, 10**9))
        self.assertLessEqual(len(key), 100)


class TestNormalization(unittest.TestCase):
    """Chuẩn hoá mã."""

    def test_normalize_key_ignores_case_space_underscore_dash(self):
        self.assertEqual(
            mod.normalize_key("A-35_x"),
            mod.normalize_key("a35x"),
        )

    def test_normalize_key_keeps_digits(self):
        self.assertEqual(mod.normalize_key("CAP2.5XANH"), "CAP2.5XANH")

    def test_strip_legacy_prefix_removes_n_prefix(self):
        self.assertEqual(mod.strip_legacy_prefix("N_A35"), "A35")

    def test_strip_legacy_prefix_removes_r_prefix(self):
        self.assertEqual(mod.strip_legacy_prefix("R_P4I_1"), "P4I_1")

    def test_strip_legacy_prefix_removes_n_suffix(self):
        self.assertEqual(mod.strip_legacy_prefix("A35_n"), "A35")

    def test_strip_legacy_prefix_leaves_plain_code(self):
        self.assertEqual(mod.strip_legacy_prefix("A35"), "A35")


class TestContractLike(unittest.TestCase):
    """Mã dạng số hợp đồng không phải mã vật tư."""

    def test_contract_with_slash(self):
        self.assertTrue(mod.is_contract_like("00101/2026/HDCCTB"))

    def test_bg_with_date(self):
        self.assertTrue(mod.is_contract_like("BG 17.02.2026"))

    def test_dotted_contract(self):
        self.assertTrue(mod.is_contract_like("HD175-TT/2026"))

    def test_normal_material_code_is_not_contract(self):
        self.assertFalse(mod.is_contract_like("A35"))

    def test_material_code_with_digits_is_not_contract(self):
        self.assertFalse(mod.is_contract_like("CAP4MAUDO"))

    def test_material_code_with_dot_is_not_contract(self):
        """`CAP2.5XANH` có dấu chấm nhưng KHÔNG phải ngày -> không phải hợp đồng."""
        self.assertFalse(mod.is_contract_like("CAP2.5XANH"))

    def test_material_code_with_hyphen_is_not_contract(self):
        self.assertFalse(mod.is_contract_like("C-COL-5A-75E"))


class TestCodeMatcher(unittest.TestCase):
    """Bộ khớp mã (Q1)."""

    CATALOG = [
        {"code": "A35", "name": "Adapter", "category": "Bộ xử lý"},
        {"code": "X8M", "name": "Switch", "category": "Module"},
        {"code": "HOP-CARD", "name": "Card", "category": "Card"},
    ]

    def test_exact_match(self):
        matcher = mod.CodeMatcher(self.CATALOG)
        code, method = matcher.match("A35")
        self.assertEqual(code, "A35")
        self.assertEqual(method, mod.CodeMatcher.METHOD_EXACT)

    def test_normalized_match(self):
        matcher = mod.CodeMatcher(self.CATALOG)
        code, method = matcher.match("a35")
        self.assertEqual(code, "A35")
        self.assertEqual(method, mod.CodeMatcher.METHOD_NORMALIZED)

    def test_unknown_code_returns_none(self):
        matcher = mod.CodeMatcher(self.CATALOG)
        code, method = matcher.match("KHONG_CO")
        self.assertIsNone(code)
        self.assertEqual(method, mod.CodeMatcher.METHOD_NONE)

    def test_legacy_match_is_flagged_untrusted(self):
        """Khớp bằng quy tắc suy đoán phải nằm trong nhóm không đáng tin."""
        matcher = mod.CodeMatcher(self.CATALOG)
        code, method = matcher.match("N_A35")
        self.assertEqual(code, "A35")
        self.assertEqual(method, mod.CodeMatcher.METHOD_LEGACY)
        self.assertIn(method, mod.CodeMatcher.UNTRUSTED_METHODS)

    def test_ba_mapping_takes_priority_over_everything(self):
        mapping = {"A35": "X8M"}
        matcher = mod.CodeMatcher(self.CATALOG, mapping)
        code, method = matcher.match("A35")
        self.assertEqual(code, "X8M")
        self.assertEqual(method, mod.CodeMatcher.METHOD_MAPPING)

    def test_ba_mapping_to_unknown_code_is_unmatched(self):
        mapping = {"A35": "KHONG_TON_TAI"}
        matcher = mod.CodeMatcher(self.CATALOG, mapping)
        code, _ = matcher.match("A35")
        self.assertIsNone(code)

    def test_count_false_does_not_pollute_stats(self):
        matcher = mod.CodeMatcher(self.CATALOG)
        matcher.match("A35", count=False)
        self.assertEqual(matcher.stats.get(mod.CodeMatcher.METHOD_EXACT, 0), 0)


class TestVoucherClassification(unittest.TestCase):
    """Q7 — phân loại chứng từ."""

    def _line(self, prefix: str, quantity: float = 1.0, amount: float = 0.0):
        return mod.LedgerLine(
            direction="OUTBOUND",
            sheet="Sheet1",
            excel_row=1,
            doc_date=date(2026, 1, 5),
            doc_no=f"{prefix}2601001",
            material_code="A35",
            material_name="",
            description="",
            unit="",
            quantity=quantity,
            unit_price=0.0,
            amount=amount,
            cost=0.0,
            warehouse="KCTY",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix=prefix,
        )

    def test_chenhlech_is_adjustment(self):
        vtype, issue = mod.classify_voucher(self._line("CHENHLECH", quantity=0.0, amount=47_085_188))
        self.assertEqual(vtype, "ADJUSTMENT")
        self.assertIsNone(issue)

    def test_odd_prefix_flags_issue(self):
        vtype, issue = mod.classify_voucher(self._line("0PX"))
        self.assertEqual(vtype, "UNKNOWN")
        self.assertEqual(issue, "ODD_PREFIX")

    def test_normal_outbound_prefix(self):
        vtype, issue = mod.classify_voucher(self._line("PXK"))
        self.assertEqual(vtype, "OUTBOUND_VOUCHER")
        self.assertIsNone(issue)


class TestNumberParsing(unittest.TestCase):
    """Chuyển kiểu dữ liệu Excel -> số."""

    def test_none_is_zero(self):
        self.assertEqual(mod.to_float(None), 0.0)

    def test_empty_string_is_zero(self):
        self.assertEqual(mod.to_float(""), 0.0)

    def test_plain_number(self):
        self.assertEqual(mod.to_float(1234.5), 1234.5)

    def test_numeric_string(self):
        self.assertEqual(mod.to_float("1234.5"), 1234.5)

    def test_vietnamese_thousands_format(self):
        """Excel VN lưu '1.234,56'."""
        self.assertEqual(mod.to_float("1.234,56"), 1234.56)

    def test_non_numeric_is_zero(self):
        self.assertEqual(mod.to_float("N/A"), 0.0)


class TestDateParsing(unittest.TestCase):
    """Chuyển kiểu dữ liệu Excel -> ngày."""

    def test_datetime_object(self):
        from datetime import datetime

        self.assertEqual(mod.to_date(datetime(2026, 1, 5, 10, 30)), date(2026, 1, 5))

    def test_dd_mm_yyyy(self):
        self.assertEqual(mod.to_date("05/01/2026"), date(2026, 1, 5))

    def test_iso(self):
        self.assertEqual(mod.to_date("2026-01-05"), date(2026, 1, 5))

    def test_invalid_returns_none(self):
        self.assertIsNone(mod.to_date("khong-phai-ngay"))

    def test_none_returns_none(self):
        self.assertIsNone(mod.to_date(None))


class TestFullPlan(unittest.TestCase):
    """Chạy end-to-end trên dữ liệu dựng sẵn trong bộ nhớ."""

    def _ledger(self, tmp: Path) -> Path:
        import openpyxl

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Sheet1"
        ws.append(["Ngày ct", "Số ct", "Mã Vt", "Tên Vt", "Số lượng", "Mã kho", "Mã lô"])
        ws.append(["05/01/2026", "MH2601001", "A35", "Adapter", 10, "KCTY", ""])
        ws.append(["05/01/2026", "MH2601001", "A35", "Adapter", 5, "KCTY", ""])
        ws.append(["06/01/2026", "MH2601001", "A35", "Adapter", 2, "KCTY", ""])  # trùng số ct, khác ngày
        ws.append(["07/01/2026", "MH2601002", "KHONG_CO", "Unknown", 3, "KCTY", ""])
        ws.append(["08/01/2026", "MH2601003", "", "Thieu ma", 4, "KCTY", ""])
        ws.append(["09/01/2026", "MH2601004", "A35", "Adapter", 0, "KCTY", ""])
        ws.append(["10/01/2026", "MH2601005", "00101/2026/HDCCTB", "Hop dong", 7, "KHOTP", ""])
        path = tmp / "bang_ke.xlsx"
        wb.save(path)
        return path

    def _catalog(self, tmp: Path) -> Path:
        import openpyxl

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Main"
        ws.append(["STT", "LOẠI VẬT TƯ", "Mã vật tư", "Tên vật tư"])
        ws.append(["1", "Bộ xử lý", "A35", "Adapter"])
        path = tmp / "danh_muc.xlsx"
        wb.save(path)
        return path

    def test_plan_end_to_end(self):
        import tempfile

        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ledger = self._ledger(tmp)
            catalog = self._catalog(tmp)

            lines, excluded = mod.read_ledger(ledger, "INBOUND")
            # 7 dòng có dữ liệu; dòng thiếu mã vật tư bị loại ngay ở read_ledger
            self.assertEqual(len(lines), 6)
            self.assertEqual(len(excluded), 1)
            self.assertEqual(excluded[0]["reason"], "MISSING_MATERIAL_CODE")

            catalog_items = mod.read_catalog(catalog)
            self.assertEqual(len(catalog_items), 1)

            matcher = mod.CodeMatcher(catalog_items)
            plan = mod.build_plan("INBOUND", lines, matcher, mod.DEFAULT_CUTOFF)

            # 3 dòng hợp lệ:
            #   (MH2601001, 05/01, A35, 10)
            #   (MH2601001, 05/01, A35, 5)   -> cùng voucher, khác dòng
            #   (MH2601001, 06/01, A35, 2)   -> cùng SỐ chứng từ, KHÁC NGÀY -> vẫn hợp lệ
            self.assertEqual(len(plan.lines), 3)

            reasons = [e["reason"] for e in plan.excluded]
            self.assertIn("UNMATCHED_MATERIAL_CODE", reasons)
            self.assertIn("ZERO_QUANTITY", reasons)
            self.assertIn("CONTRACT_LIKE_CODE", reasons)

            # Khoá idempotent: 2 dòng cùng voucher/ngày -> khác sourceLineKey
            keys = {mod.make_source_line_key(l) for l in plan.lines}
            self.assertEqual(len(keys), 3)
            # 2 ngày khác nhau -> 2 sourceId khác nhau
            ids = {mod.make_source_id(l.direction, l.doc_date, l.doc_no) for l in plan.lines}
            self.assertEqual(len(ids), 2)  # 05/01 và 06/01

    def test_rerun_produces_identical_keys(self):
        """Chạy lại import phải tạo ra đúng bộ khoá cũ -> idempotent."""
        import tempfile

        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ledger = self._ledger(tmp)
            catalog = self._catalog(tmp)

            lines1, _ = mod.read_ledger(ledger, "INBOUND")
            items = mod.read_catalog(catalog)
            plan1 = mod.build_plan("INBOUND", lines1, mod.CodeMatcher(items), mod.DEFAULT_CUTOFF)

            lines2, _ = mod.read_ledger(ledger, "INBOUND")
            plan2 = mod.build_plan("INBOUND", lines2, mod.CodeMatcher(items), mod.DEFAULT_CUTOFF)

            keys1 = [
                (mod.make_source_id(l.direction, l.doc_date, l.doc_no), mod.make_source_line_key(l))
                for l in plan1.lines
            ]
            keys2 = [
                (mod.make_source_id(l.direction, l.doc_date, l.doc_no), mod.make_source_line_key(l))
                for l in plan2.lines
            ]
            self.assertEqual(keys1, keys2)
            self.assertEqual(len(set(keys1)), len(keys1))  # không trùng lặp


class TestBAApprovedDecisions(unittest.TestCase):
    """Quyết định BA đã chốt (15/11/2026) — nhóm A, B, C, E."""

    def _opening(self, **kwargs) -> mod.OpeningBalance:
        defaults = {
            "warehouse": "KCTY",
            "code": "A35",
            "name": "Adapter",
            "unit": "Cái",
            "opening": 10.0,
            "closing": 10.0,
            "actual": None,
            "diff": None,
            "note": "",
        }
        defaults.update(kwargs)
        return mod.OpeningBalance(**defaults)

    def _matcher(self):
        catalog = [
            {"code": "A35", "name": "Adapter", "category": "Bộ xử lý"},
            {"code": "CCDC1", "name": "Dụng cụ", "category": "CCDC"},
        ]
        return mod.CodeMatcher(catalog)

    # --- A3-A: tồn đầu = movement OPENING_BALANCE ngày 01/01/2026 ---
    def test_opening_uses_opening_balance_source_type(self):
        self.assertEqual(mod.OPENING_SOURCE_TYPE, "OPENING_BALANCE")
        self.assertEqual(mod.OPENING_DATE, date(2026, 1, 1))

    def test_opening_row_uses_opening_date_and_warehouse_key(self):
        rows, _ = mod.build_opening_plan([self._opening()], [], self._matcher())
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].opening_date, date(2026, 1, 1))
        self.assertEqual(rows[0].source_id, "OPENING:KCTY:A35")
        self.assertEqual(rows[0].quantity, 10.0)

    def test_opening_source_id_is_idempotent(self):
        rows1, _ = mod.build_opening_plan([self._opening()], [], self._matcher())
        rows2, _ = mod.build_opening_plan([self._opening()], [], self._matcher())
        self.assertEqual(
            [(r.source_id, r.source_line_key) for r in rows1],
            [(r.source_id, r.source_line_key) for r in rows2],
        )

    # --- B1-A: tồn đầu âm -> 0, ghi chênh lệch vào biên bản điều chỉnh ---
    def test_negative_opening_becomes_zero(self):
        rows, _ = mod.build_opening_plan(
            [self._opening(code="A35", name="Adapter", opening=-31.0)], [], self._matcher()
        )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].quantity, 0.0)
        self.assertIn("-31", rows[0].note)
        self.assertTrue(rows[0].reconciliation_required)

    def test_negative_opening_code_is_known(self):
        self.assertIn("DAYMANG CAT5E", mod.NEGATIVE_OPENING_CODES)
        self.assertEqual(mod.NEGATIVE_OPENING_CODES["DAYMANG CAT5E"], -31.0)

    # --- B2-A: tồn đầu trống -> 0, đối chiếu thủ công ---
    def test_blank_opening_becomes_zero_and_needs_manual_check(self):
        rows, manual = mod.build_opening_plan(
            [self._opening(code="A35", name="Adapter", opening=None)], [], self._matcher()
        )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].quantity, 0.0)
        self.assertTrue(rows[0].reconciliation_required)
        self.assertEqual(len(manual), 1)
        self.assertEqual(manual[0]["reason"], "BLANK_OPENING_MANUAL_RECONCILIATION")

    def test_seven_blank_opening_codes_are_declared(self):
        self.assertEqual(len(mod.BLANK_OPENING_CODES), 7)
        for code in ("CAP4MAUDO", "RUOTGA30", "INOX VUÔNG 50", "NHOMTHANH", "C10"):
            self.assertIn(code, mod.BLANK_OPENING_CODES)

    # --- B3-A: kho thu hồi giữ riêng ---
    def test_recovered_warehouse_is_declared(self):
        self.assertEqual(mod.RECOVERED_WAREHOUSE, "THUHOI")

    def test_recovered_warehouse_keeps_manual_opening(self):
        rows, _ = mod.build_opening_plan(
            [self._opening(warehouse="THUHOI", code="A35", opening=43.0)],
            [],
            self._matcher(),
        )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].warehouse, "THUHOI")
        self.assertEqual(rows[0].quantity, 43.0)

    # --- C3-A: phiếu điều chỉnh giá tách riêng ---
    def test_adjustment_source_type(self):
        self.assertEqual(mod.ADJUSTMENT_SOURCE_TYPE, "ADJUSTMENT")

    def test_chenhlech_goes_to_adjustments_not_excluded(self):
        line = mod.LedgerLine(
            direction="OUTBOUND",
            sheet="Sheet1",
            excel_row=10,
            doc_date=date(2026, 3, 1),
            doc_no="CHENHLECH2603001",
            material_code="A35",
            material_name="Adapter",
            description="",
            unit="Cái",
            quantity=0.0,
            unit_price=100.0,
            amount=47085188.0,
            cost=0.0,
            warehouse="KCTY",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix="CHENHLECH",
        )
        plan = mod.build_plan("OUTBOUND", [line], self._matcher(), mod.DEFAULT_CUTOFF)
        self.assertEqual(len(plan.adjustments), 1)
        self.assertEqual(len(plan.excluded), 0)
        self.assertEqual(len(plan.lines), 0)
        self.assertEqual(plan.adjustments[0].raw["voucherType"], "ADJUSTMENT")
        self.assertEqual(plan.adjustments[0].raw["adjustmentAmount"], 47085188.0)

    # --- C2-A: giữ toàn bộ dòng tiền tố lạ ---
    def test_odd_prefix_lines_are_kept_with_warning(self):
        line = mod.LedgerLine(
            direction="OUTBOUND",
            sheet="Sheet1",
            excel_row=11,
            doc_date=date(2026, 3, 1),
            doc_no="000123",
            material_code="A35",
            material_name="Adapter",
            description="",
            unit="Cái",
            quantity=1.0,
            unit_price=10.0,
            amount=10.0,
            cost=0.0,
            warehouse="KCTY",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix="000",
        )
        plan = mod.build_plan("OUTBOUND", [line], self._matcher(), mod.DEFAULT_CUTOFF)
        self.assertEqual(len(plan.lines), 1)
        self.assertEqual(len(plan.excluded), 0)
        self.assertEqual(plan.warnings[0]["reason"], "ODD_PREFIX_KEPT")

    # --- E2-A: vật tư CCDC tồn đầu = 0, đặt cờ isCcdc ---
    def test_ccdc_items_get_zero_opening_and_flag(self):
        ccdc = mod.CcdcItem(
            group="VẬT TƯ TỒN KHO CÓ TÍNH CHẤT CCDC",
            code="CCDC1",
            name="Dụng cụ",
            unit="Cái",
            opening=99.0,
            closing=99.0,
        )
        rows, _ = mod.build_opening_plan(
            [self._opening(code="CCDC1", name="Dụng cụ", opening=99.0)], [ccdc], self._matcher()
        )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].quantity, 0.0)
        self.assertTrue(rows[0].is_ccdc)

    # --- E3-C: mã tạm hoãn ---
    def test_held_code_is_excluded_and_flagged(self):
        line = mod.LedgerLine(
            direction="OUTBOUND",
            sheet="Sheet1",
            excel_row=12,
            doc_date=date(2026, 10, 1),
            doc_no="PXK2610001",
            material_code="N_G612C_1",
            material_name="Card G612C_1",
            description="",
            unit="Cái",
            quantity=12.0,
            unit_price=10.0,
            amount=120.0,
            cost=0.0,
            warehouse="THUHOI",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix="PXK",
        )
        plan = mod.build_plan("OUTBOUND", [line], self._matcher(), mod.DEFAULT_CUTOFF)
        self.assertEqual(len(plan.lines), 0)
        self.assertEqual(len(plan.excluded), 1)
        self.assertEqual(plan.excluded[0]["reason"], "HELD_PENDING_CONFIRMATION")

    def test_held_code_has_documented_reason(self):
        self.assertIn("N_G612C_1", mod.HELD_CODES)
        self.assertIn("E3-C", mod.HELD_CODES["N_G612C_1"])

    # --- D1-A: giai đoạn này không dùng lô ---
    def test_batch_is_not_used_in_phase_two(self):
        """D1-A — cột 'Mã lô' trống 100%, giai đoạn 2 không dùng batch/lot."""
        line = mod.LedgerLine(
            direction="INBOUND",
            sheet="Sheet1",
            excel_row=13,
            doc_date=date(2026, 1, 5),
            doc_no="MH2601001",
            material_code="A35",
            material_name="Adapter",
            description="",
            unit="Cái",
            quantity=10.0,
            unit_price=10.0,
            amount=100.0,
            cost=0.0,
            warehouse="KCTY",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix="MH",
        )
        plan = mod.build_plan("INBOUND", [line], self._matcher(), mod.DEFAULT_CUTOFF)
        self.assertEqual(len(plan.lines), 1)
        # Không có trường batch nào được sinh ra trong kế hoạch import.
        self.assertNotIn("batchCode", plan.lines[0].raw)

    # --- D2-A: tên vật tư lấy theo danh mục ---
    def test_catalog_code_is_recorded_on_each_line(self):
        line = mod.LedgerLine(
            direction="INBOUND",
            sheet="Sheet1",
            excel_row=14,
            doc_date=date(2026, 1, 5),
            doc_no="MH2601001",
            material_code="A35",
            material_name="Tên trên bảng kê (sẽ bị thay)",
            description="",
            unit="Cái",
            quantity=10.0,
            unit_price=10.0,
            amount=100.0,
            cost=0.0,
            warehouse="KCTY",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix="MH",
        )
        plan = mod.build_plan("INBOUND", [line], self._matcher(), mod.DEFAULT_CUTOFF)
        self.assertEqual(plan.lines[0].raw["catalogCode"], "A35")

    # --- E1-A: nhập toàn bộ 01/01 -> 31/10 ---
    def test_import_range_covers_full_year(self):
        self.assertEqual(mod.DEFAULT_CUTOFF, date(2026, 9, 24))
        # Cutoff chỉ dùng để báo cáo đối chiếu, KHÔNG chặn import (E1-A).
        line = mod.LedgerLine(
            direction="INBOUND",
            sheet="Sheet1",
            excel_row=15,
            doc_date=date(2026, 10, 13),
            doc_no="MH2610131",
            material_code="A35",
            material_name="Adapter",
            description="",
            unit="Cái",
            quantity=10.0,
            unit_price=10.0,
            amount=100.0,
            cost=0.0,
            warehouse="KCTY",
            supplier_code="",
            contract_code="",
            project_code="",
            batch_code="",
            prefix="MH",
        )
        plan = mod.build_plan("INBOUND", [line], self._matcher(), mod.DEFAULT_CUTOFF)
        # Dòng sau ngày kiểm kho vẫn được giữ trong kế hoạch import.
        self.assertEqual(len(plan.lines), 1)


class TestValidateMapping(unittest.TestCase):
    """Kiểm tra chất lượng bảng ánh xạ BA cung cấp."""

    CATALOG = [
        {"code": "A35", "name": "Adapter", "category": "Bộ xử lý"},
        {"code": "X8M", "name": "Switch", "category": "Module"},
    ]
    LEDGER_CODES = {"A35", "N_A35"}

    def _types(self, mapping):
        issues = mod.validate_mapping(mapping, self.CATALOG, self.LEDGER_CODES)
        return {i["type"] for i in issues}

    def test_clean_mapping_has_no_issues(self):
        mapping = {"A35": "A35"}
        self.assertEqual(self._types(mapping), set())

    def test_target_not_in_catalog_is_detected(self):
        mapping = {"A35": "KHONG_TON_TAI"}
        self.assertIn("MAPPING_TARGET_NOT_IN_CATALOG", self._types(mapping))

    def test_source_not_in_ledger_is_detected(self):
        mapping = {"DONG_ThUA": "A35"}
        self.assertIn("MAPPING_SOURCE_NOT_IN_LEDGER", self._types(mapping))

    def test_multiple_codes_mapped_to_one_catalog_is_detected(self):
        mapping = {"A35": "X8M", "N_A35": "X8M"}
        self.assertIn(
            "MULTIPLE_LEDGER_CODES_MAPPED_TO_ONE_CATALOG", self._types(mapping)
        )

    def test_single_mapping_is_not_flagged_as_duplicate(self):
        mapping = {"A35": "X8M"}
        self.assertNotIn(
            "MULTIPLE_LEDGER_CODES_MAPPED_TO_ONE_CATALOG", self._types(mapping)
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
