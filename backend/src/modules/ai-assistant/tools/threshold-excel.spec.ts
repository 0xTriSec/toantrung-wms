/**
 * GD5 - Bai kiem tra doi chieu 180 dong voi file BA.
 *
 * Nguon gia tri mong doi: file Excel BA da TINH LAI (khong dung cong thuc trong
 * ma nguon nay). Co hai nguon:
 *   1. Fixture JSON rut gon (qa/data/threshold-excel-fixture.json) - luon co san
 *      trong CI, dung cho kiem thu nhanh.
 *   2. File BA goc qa/data/Nguong_canh_bao_nhap_kho.xlsx - neu co san thi chay
 *      toan bo 180 dong; khong co thi bo qua (skip) co ghi ro ly do.
 *
 * Dau vao cua bai kiem tra CHI gom cot tho cua BA:
 *   kho, nhom vat tu, ma, ton dau, nhap, xuat, ton so, thuc kiem, nguong tay.
 * Cac cot nhom / nguong / tinh trang cua Excel KHONG duoc dua vao dau vao.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';
import {
  computeThresholdRow,
  computeThresholdRowExact,
  DEFAULT_MONTHS_OBSERVED,
  STOCK_TYPE_BY_WAREHOUSE_TYPE,
  type ThresholdInputRow,
} from './threshold-rules';

// Jest chay voi rootDir = backend/src, nen thu muc goc repo la 3 cap tren file spec.
const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const FIXTURE_PATH = path.join(REPO_ROOT, 'qa/data/threshold-excel-fixture.json');
const BA_EXCEL_PATH = path.join(
  REPO_ROOT,
  'qa/data/Nguong_canh_bao_nhap_kho.xlsx',
);

interface ExcelExpectation {
  avgOutboundPerMonth: unknown;
  groupLabel: unknown;
  safetyMonths: unknown;
  calculatedThreshold: unknown;
  appliedThreshold: unknown;
  actualStock: unknown;
  status: unknown;
  shortage: unknown;
}

interface FixtureRow {
  excelRow: number;
  input: Record<string, unknown>;
  expected: ExcelExpectation;
  manualThresholdSource?: string;
  manualThresholdNote?: string;
}

function clean(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return String(value);
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** So sanh chuoi NGUYEN VAN, khong chuan hoa nhan. */
function sameText(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || a === '') {
    return b === null || b === undefined || b === '';
  }
  if (b === null || b === undefined || b === '') return false;
  return String(a) === String(b);
}

function sameNumber(a: unknown, b: unknown, epsilon = 1e-9): boolean {
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na === null && nb === null) return true;
  if (na === null || nb === null) return false;
  return Math.abs(na - nb) <= epsilon;
}

/**
 * Ton thuc te dung cho canh bao: uu tien thuc kiem (da duyet) neu co,
 * nguoc lai ton cuoi so. Khop voi cong thuc BA: TonThucTe = thuc kiem ?? ton so.
 */
function resolveActualStock(input: Record<string, unknown>): number {
  const actual = toNumber(input.actualCount);
  if (actual !== null) return actual;
  return toNumber(input.closingStock) ?? 0;
}

/**
 * PHÉP ÁNH XẠ TRONG BÀI KIỂM TRA (chỉ dùng cho file Excel của BA).
 *
 * File BA dùng TÊN KHO ("Kho cty", "Kho thu hồi"), còn production dùng
 * `warehouses.warehouse_type` trong DB. Bài kiểm tra ánh xạ tên kho của BA
 * sang đúng giá trị `warehouse_type` thực có trong DB rồi đưa vào
 * `computeThresholdRow` - đúng đường đi của production.
 *
 * Giá trị `warehouse_type` thực có (nguồn duy nhất: `INVENTORY_QUERY_POLICY.stockTypes`
 * trong `.env.example` và `backend/test/inventory-query.e2e-spec.ts`):
 *   NORMAL -> MATERIAL, TOOLS -> TOOL, RETURNS -> RECOVERED
 */
const WAREHOUSE_TYPE_BY_BA_NAME: Record<string, string> = {
  'Kho cty': 'NORMAL',
  'Kho thu hồi': 'RETURNS',
};

/** `warehouse_type` của dòng đang xét (lấy từ input nếu có, không thì ánh xạ tên kho BA). */
function resolveWarehouseType(input: Record<string, unknown>): string | null {
  const explicit = input.warehouseType ?? input.warehouse_type;
  if (explicit !== null && explicit !== undefined && String(explicit) !== '') {
    return String(explicit);
  }
  const name = String(input.warehouseCode ?? '').trim();
  return WAREHOUSE_TYPE_BY_BA_NAME[name] ?? null;
}

/** Chuyen 1 dong dau vao tho -> dong dau vao cua ham tinh production. */
export function toThresholdInput(
  input: Record<string, unknown>,
  monthsObserved: number,
): ThresholdInputRow {
  return {
    warehouseCode: String(input.warehouseCode ?? ''),
    warehouseType: resolveWarehouseType(input),
    materialGroup: (input.materialGroup as string | null) ?? null,
    materialCode: String(input.materialCode ?? ''),
    monthsObserved,
    manualThreshold: toNumber(input.manualThreshold),
    closingStock: resolveActualStock(input),
    outbound: toNumber(input.outboundQty),
  };
}

interface ColumnMismatch {
  materialCode: string;
  warehouseCode: string;
  column: string;
  excelValue: unknown;
  codeValue: unknown;
}

/** So sanh 1 dong: tra ve cac cot lech. */
export function compareRow(
  input: Record<string, unknown>,
  expected: ExcelExpectation,
  monthsObserved: number,
): { mismatches: ColumnMismatch[] } {
  const computed = computeThresholdRowExact(toThresholdInput(input, monthsObserved));
  const mismatches: ColumnMismatch[] = [];
  const materialCode = String(input.materialCode ?? '');
  const warehouseCode = String(input.warehouseCode ?? '');

  const push = (column: string, excelValue: unknown, codeValue: unknown) => {
    mismatches.push({ materialCode, warehouseCode, column, excelValue, codeValue });
  };

  if (!sameText(computed.groupLabel, expected.groupLabel)) {
    push('Nhóm ngưỡng', expected.groupLabel, computed.groupLabel);
  }
  if (!sameNumber(computed.avgOutboundPerMonth, expected.avgOutboundPerMonth, 1e-6)) {
    push('Xuất TB/tháng', expected.avgOutboundPerMonth, computed.avgOutboundPerMonth);
  }
  if (!sameNumber(computed.safetyMonths, expected.safetyMonths)) {
    push('Tháng dự phòng', expected.safetyMonths, computed.safetyMonths);
  }
  if (!sameNumber(computed.calculatedThreshold, expected.calculatedThreshold)) {
    push('Ngưỡng tính toán', expected.calculatedThreshold, computed.calculatedThreshold);
  }
  if (!sameNumber(computed.appliedThreshold, expected.appliedThreshold)) {
    push('Ngưỡng áp dụng', expected.appliedThreshold, computed.appliedThreshold);
  }
  if (!sameNumber(computed.closing, expected.actualStock)) {
    push('Tồn thực tế', expected.actualStock, computed.closing);
  }
  if (!sameText(computed.status, expected.status)) {
    push('Tình trạng', expected.status, computed.status);
  }
  if (!sameNumber(computed.shortage, expected.shortage)) {
    push('Thiếu so với ngưỡng', expected.shortage, computed.shortage);
  }

  return { mismatches };
}

describe('GD5 - Đối chiếu ngưỡng cảnh báo với file BA', () => {
  describe('fixture JSON rút gọn (luôn chạy trong CI)', () => {
    let fixture: { monthsObserved: number; rows: FixtureRow[] };

    beforeAll(() => {
      fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf-8'));
    });

    it('fixture phải phủ đủ nhóm A đến H', () => {
      const groups = new Set(
        fixture.rows.map((r) => String(r.expected.groupLabel ?? '').slice(0, 1)),
      );
      for (const g of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
        expect(groups.has(g)).toBe(true);
      }
    });

    it('ánh xạ kho thu hồi dùng chung với Inventory Query (nguồn duy nhất)', () => {
      // Nguon duy nhat: INVENTORY_QUERY_POLICY.stockTypes.
      expect(STOCK_TYPE_BY_WAREHOUSE_TYPE).toEqual({
        NORMAL: 'MATERIAL',
        TOOLS: 'TOOL',
        RETURNS: 'RECOVERED',
      });
      // Fixture phải dùng đúng `warehouse_type` thực có trong DB.
      for (const row of fixture.rows) {
        const type = row.input.warehouseType;
        expect(Object.keys(STOCK_TYPE_BY_WAREHOUSE_TYPE)).toContain(String(type));
      }
      // Dòng kho thu hồi phải khai báo warehouseType = RETURNS.
      const recoveredRows = fixture.rows.filter(
        (r) => r.input.warehouseCode === 'Kho thu hồi',
      );
      expect(recoveredRows.length).toBeGreaterThan(0);
      for (const row of recoveredRows) {
        expect(row.input.warehouseType).toBe('RETURNS');
        expect(STOCK_TYPE_BY_WAREHOUSE_TYPE[String(row.input.warehouseType)]).toBe(
          'RECOVERED',
        );
      }
    });

    it('fixture phải có dòng nhóm H ở kho công ty (vật tư thu hồi)', () => {
      const hit = fixture.rows.find(
        (r) =>
          r.input.warehouseCode === 'Kho cty' &&
          String(r.expected.groupLabel ?? '').startsWith('H'),
      );
      expect(hit).toBeDefined();
    });

    it('fixture phải có cùng một mã ở hai kho', () => {
      const byCode = new Map<string, Set<string>>();
      for (const row of fixture.rows) {
        const code = String(row.input.materialCode);
        const warehouses = byCode.get(code) ?? new Set<string>();
        warehouses.add(String(row.input.warehouseCode));
        byCode.set(code, warehouses);
      }
      const duplicated = [...byCode.entries()].filter(
        ([, warehouses]) => warehouses.size === 2,
      );
      expect(duplicated.length).toBeGreaterThan(0);
    });

    it('fixture phải có ít nhất một dòng có ngưỡng tay', () => {
      const hit = fixture.rows.find(
        (r) => r.input.manualThreshold !== null && r.input.manualThreshold !== undefined,
      );
      expect(hit).toBeDefined();
    });

    it('fixture phải có dòng NGƯỠNG TAY KHÁC ngưỡng tính toán (chứng minh cơ chế ghi đè)', () => {
      // Điều kiện bắt buộc: tồn tại dòng có manualThreshold khác calculatedThreshold,
      // và ngưỡng áp dụng (appliedThreshold) bằng ngưỡng tay.
      // Nếu chỉ có manualThreshold == calculatedThreshold thì KHÔNG chứng minh được
      // việc ghi đè ngưỡng có hiệu lực.
      const manualRows = fixture.rows.filter(
        (r) =>
          r.input.manualThreshold !== null &&
          r.input.manualThreshold !== undefined,
      );
      expect(manualRows.length).toBeGreaterThan(0);

      const distinct = manualRows.filter(
        (r) =>
          toNumber(r.input.manualThreshold) !== toNumber(r.expected.calculatedThreshold),
      );
      expect(distinct.length).toBeGreaterThan(0);

      for (const row of distinct) {
        expect(toNumber(row.expected.appliedThreshold)).toBe(
          toNumber(row.input.manualThreshold),
        );
        // Ngưỡng tính toán phải được giữ nguyên để chứng minh "ghi đè".
        expect(row.expected.calculatedThreshold).not.toBeNull();
      }
    });

    it('fixture phải có ít nhất một dòng có thực kiểm khác tồn sổ', () => {
      const hit = fixture.rows.find((r) => {
        const actual = toNumber(r.input.actualCount);
        const closing = toNumber(r.input.closingStock);
        return actual !== null && closing !== null && actual !== closing;
      });
      expect(hit).toBeDefined();
    });

    it('mọi dòng fixture khớp với Excel (nhóm, TB/tháng, tháng dự phòng, ngưỡng, tồn, tình trạng, thiếu)', () => {
      const mismatches: ColumnMismatch[] = [];
      for (const row of fixture.rows) {
        const { mismatches: rowMismatches } = compareRow(
          row.input,
          row.expected,
          fixture.monthsObserved ?? DEFAULT_MONTHS_OBSERVED,
        );
        mismatches.push(...rowMismatches);
      }
      if (mismatches.length) {
        const detail = mismatches
          .map(
            (m) =>
              `${m.materialCode} @ ${m.warehouseCode} | ${m.column} | Excel=${JSON.stringify(
                m.excelValue,
              )} | code=${JSON.stringify(m.codeValue)}`,
          )
          .join('\n');
        throw new Error(`${mismatches.length} cột lệch:\n${detail}`);
      }
      expect(mismatches).toHaveLength(0);
    });
  });

  (fs.existsSync(BA_EXCEL_PATH) ? describe : describe.skip)('file BA gốc 180 dòng (bỏ qua nếu không có file)', () => {
    const hasExcel = fs.existsSync(BA_EXCEL_PATH);
    const reason =
      `Không có file BA tại ${BA_EXCEL_PATH}. ` +
      'Đặt file Nguong_canh_bao_nhap_kho.xlsx vào qa/data/ để chạy bài kiểm tra đầy đủ 180 dòng. ' +
      'File này không commit lên git (đã khai báo trong .gitignore).';

    /** Doc lai sheet "Ngưỡng cảnh báo" va tra ve cac dong du lieu. */
    const readDataRows = (): unknown[][] => {
      const wb = XLSX.readFile(BA_EXCEL_PATH);
      const sheetName = wb.SheetNames.find(
        (n: string) => n.trim() === 'Ngưỡng cảnh báo',
      );
      if (!sheetName) throw new Error('Không tìm thấy sheet "Ngưỡng cảnh báo"');
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
        header: 1,
        raw: true,
        defval: null,
      }) as unknown[][];
      // Dong tieu de o dong 4 (index 3); du lieu bat dau tu dong 5.
      return rows.slice(4).filter((r) => Array.isArray(r) && r[3] !== null && r[3] !== '');
    };

    it('đọc và đối chiếu toàn bộ dòng của sheet "Ngưỡng cảnh báo"', () => {
      if (!hasExcel) {
        console.warn(`[SKIP] ${reason}`);
        return;
      }

      const dataRows = readDataRows();
      expect(dataRows.length).toBeGreaterThanOrEqual(180);

      const mismatches: ColumnMismatch[] = [];
      const groupCount: Record<string, number> = {};
      const statusCount: Record<string, number> = {};

      for (const r of dataRows) {
        const input = {
          warehouseCode: clean(r[1]),
          materialGroup: clean(r[2]),
          materialCode: clean(r[3]),
          openingStock: clean(r[6]),
          inboundQty: clean(r[7]),
          outboundQty: clean(r[8]),
          closingStock: clean(r[9]),
          actualCount: clean(r[10]),
          manualThreshold: clean(r[18]),
        };
        const expected: ExcelExpectation = {
          avgOutboundPerMonth: clean(r[14]),
          groupLabel: clean(r[15]),
          safetyMonths: clean(r[16]),
          calculatedThreshold: clean(r[17]),
          appliedThreshold: clean(r[19]),
          actualStock: clean(r[12]),
          status: clean(r[20]),
          shortage: clean(r[21]),
        };
        const { mismatches: rowMismatches } = compareRow(
          input,
          expected,
          DEFAULT_MONTHS_OBSERVED,
        );
        mismatches.push(...rowMismatches);
        const g = String(expected.groupLabel ?? '').slice(0, 1) || '(trống)';
        groupCount[g] = (groupCount[g] ?? 0) + 1;
        const s = String(expected.status ?? '') || '(trống)';
        statusCount[s] = (statusCount[s] ?? 0) + 1;
      }

      console.log('[ĐỐI CHIẾU 180 DÒNG] Nhóm:', JSON.stringify(groupCount));
      console.log('[ĐỐI CHIẾU 180 DÒNG] Tình trạng:', JSON.stringify(statusCount));

      // Ghi bao cao ra file de doc lai duoc dung dau (console hay loi encoding Windows).
      const reportPath = path.join(REPO_ROOT, 'qa/data/threshold-excel-report.json');
      fs.writeFileSync(
        reportPath,
        JSON.stringify(
          {
            totalRows: dataRows.length,
            groupCount,
            statusCount,
            mismatchCount: mismatches.length,
            mismatches,
          },
          null,
          1,
        ),
        'utf-8',
      );

      if (mismatches.length) {
        const detail = mismatches
          .map(
            (m) =>
              `${m.materialCode} @ ${m.warehouseCode} | ${m.column} | Excel=${JSON.stringify(
                m.excelValue,
              )} | code=${JSON.stringify(m.codeValue)}`,
          )
          .join('\n');
        throw new Error(`${mismatches.length} cột lệch:\n${detail}`);
      }
      expect(mismatches).toHaveLength(0);
    });

    it('bảng đếm nhóm phải khớp BA: A6 B18 C24 D27 E26 F47 G7 H25', () => {
      if (!hasExcel) {
        console.warn(`[SKIP] ${reason}`);
        return;
      }
      const groupCount: Record<string, number> = {};
      for (const r of readDataRows()) {
        const g = String(clean(r[15]) ?? '').slice(0, 1) || '(trống)';
        groupCount[g] = (groupCount[g] ?? 0) + 1;
      }
      expect(groupCount).toEqual({
        A: 6,
        B: 18,
        C: 24,
        D: 27,
        E: 26,
        F: 47,
        G: 7,
        H: 25,
      });
    });

    it('bảng đếm tình trạng phải khớp BA (8 nhãn)', () => {
      if (!hasExcel) {
        console.warn(`[SKIP] ${reason}`);
        return;
      }
      const statusCount: Record<string, number> = {};
      for (const r of readDataRows()) {
        const s = String(clean(r[20]) ?? '') || '(trống)';
        statusCount[s] = (statusCount[s] ?? 0) + 1;
      }
      expect(statusCount).toEqual({
        'Dưới ngưỡng': 22,
        'Sắp chạm ngưỡng': 11,
        'An toàn': 63,
        'HẾT HÀNG': 5,
        'Không xuất trong kỳ – theo dõi': 46,
        'Thiếu số liệu – cần bổ sung': 7,
        'Hết hàng – chưa phát sinh xuất': 1,
        'Thu hồi – theo dõi tồn': 25,
      });
    });

    it('24 dòng kho thu hồi đều xếp H (ưu tiên H trước G), không dòng nào xếp G', () => {
      if (!hasExcel) {
        console.warn(`[SKIP] ${reason}`);
        return;
      }
      const dataRows = readDataRows();
      const recoveredRows = dataRows.filter((r) => clean(r[1]) === 'Kho thu hồi');
      expect(recoveredRows.length).toBe(24);
      // Tất cả đều thiếu số xuất -> nếu kiểm tra G trước H thì sẽ xếp G (sai).
      for (const r of recoveredRows) {
        expect(clean(r[8]) === null || clean(r[8]) === '').toBe(true);
      }

      const computedGroups = recoveredRows.map((r) =>
        computeThresholdRow(
          toThresholdInput(
            {
              warehouseCode: clean(r[1]),
              materialGroup: clean(r[2]),
              materialCode: clean(r[3]),
              outboundQty: clean(r[8]),
              closingStock: clean(r[9]),
              actualCount: clean(r[10]),
              manualThreshold: clean(r[18]),
            },
            DEFAULT_MONTHS_OBSERVED,
          ),
        ).groupCode,
      );
      expect(computedGroups.every((g) => g === 'H')).toBe(true);
      expect(computedGroups.filter((g) => g === 'G')).toHaveLength(0);
    });

    it('dòng biên: kho công ty + nhóm vật tư thu hồi -> H, xuất TB/tháng khác 0', () => {
      if (!hasExcel) {
        console.warn(`[SKIP] ${reason}`);
        return;
      }
      const row = readDataRows().find(
        (r) =>
          clean(r[1]) === 'Kho cty' &&
          String(clean(r[2]) ?? '') === 'VẬT TƯ THU HỒI',
      );
      expect(row).toBeDefined();

      const computed = computeThresholdRow(
        toThresholdInput(
          {
            warehouseCode: clean(row![1]),
            materialGroup: clean(row![2]),
            materialCode: clean(row![3]),
            outboundQty: clean(row![8]),
            closingStock: clean(row![9]),
            actualCount: clean(row![10]),
            manualThreshold: clean(row![18]),
          },
          DEFAULT_MONTHS_OBSERVED,
        ),
      );
      expect(computed.groupCode).toBe('H');
      // Xuất TB/tháng khác 0: nhóm H vẫn tính xuất trung bình như các nhóm khác.
      expect(computed.avgOutboundPerMonth).toBeGreaterThan(0);
      expect(computed.avgOutboundPerMonth).toBeCloseTo(
        toNumber(clean(row![8]))! / DEFAULT_MONTHS_OBSERVED,
        9,
      );
    });

    /**
     * KIỂM TRA PHỤ: so 11 dòng GỐC (file BA thật) với 11 dòng ẨN DANH
     * (fixture đã commit).
     *
     * Fixture commit chỉ chứa SỐ LƯỢNG đã làm tròn và thay thế (không phải số
     * kho thật). Vì vậy bài kiểm tra này KHÔNG so số lượng, mà so các thuộc
     * tính cấu trúc:
     *   {mã vật tư, kho, nhóm ngưỡng, tình trạng, đặc điểm biên}
     *
     * Chỉ chạy khi có file BA thật trong qa/data/ (gitignored).
     */
    describe('đối chiếu 11 dòng gốc với 11 dòng fixture ẩn danh', () => {
      /** Đặc điểm biên của một dòng, không dùng số lượng tuyệt đối. */
      const edgeCaseFlags = (
        input: Record<string, unknown>,
        options: { skipManualThreshold?: boolean } = {},
      ): string[] => {
        const flags: string[] = [];
        const outbound = toNumber(input.outboundQty);
        const actual = toNumber(input.actualCount);
        const closing = toNumber(input.closingStock);
        const manual = toNumber(input.manualThreshold);
        if (outbound === null) flags.push('thiếu-số-xuất');
        else if (outbound === 0) flags.push('xuất-bằng-0');
        if (actual !== null && closing !== null && actual !== closing) {
          flags.push('thực-kiểm-khác-tồn-sổ');
        }
        // Ngưỡng tay trong file BA để trống. Fixture thêm MỘT giá trị tay
        // ("derived-for-test") để kiểm thử cơ chế ghi đè, nên cờ này không
        // phản ánh đặc điểm biên của dòng gốc.
        if (!options.skipManualThreshold && manual !== null) {
          flags.push('có-ngưỡng-tay');
        }
        return flags;
      };

      it('tập {mã, kho, nhóm, tình trạng, đặc điểm biên} khớp từng dòng', () => {
        if (!hasExcel) {
          console.warn(`[SKIP] ${reason}`);
          return;
        }

        const fixture = JSON.parse(
          fs.readFileSync(FIXTURE_PATH, 'utf-8'),
        ) as { rows: FixtureRow[] };

        // Đọc 11 dòng gốc từ file BA thật, theo đúng thứ tự dòng của fixture.
        const dataRows = readDataRows();
        const byCodeWarehouse = new Map<string, unknown[]>();
        for (const r of dataRows) {
          const key = `${clean(r[3])}|${clean(r[1])}`;
          byCodeWarehouse.set(key, r);
        }

        expect(fixture.rows).toHaveLength(11);

        for (const row of fixture.rows) {
          const key = `${row.input.materialCode}|${row.input.warehouseCode}`;
          const original = byCodeWarehouse.get(key);
          expect(original).toBeDefined();

          const originalInput = {
            outboundQty: clean(original![8]),
            actualCount: clean(original![10]),
            closingStock: clean(original![9]),
            manualThreshold: clean(original![18]),
          };

          // Nhóm ngưỡng: lấy từ cột P của file gốc, so với fixture.
          const originalGroup = clean(original![15]);
          expect(String(originalGroup)).toBe(
            String(row.expected.groupLabel),
          );

          // Tình trạng: lấy từ cột U của file gốc, so với fixture.
          const originalStatus = clean(original![20]);
          expect(String(originalStatus)).toBe(String(row.expected.status));

          // Đặc điểm biên: so tập cờ, KHÔNG so số lượng tuyệt đối.
          expect(
            edgeCaseFlags(originalInput, {
              skipManualThreshold: true,
            }).sort(),
          ).toEqual(
            edgeCaseFlags(row.input, {
              skipManualThreshold: true,
            }).sort(),
          );
        }
      });

      it('fixture không chứa số lượng thật từ 10 trở lên của 11 dòng gốc', () => {
        if (!hasExcel) {
          console.warn(`[SKIP] ${reason}`);
          return;
        }

        const fixture = JSON.parse(
          fs.readFileSync(FIXTURE_PATH, 'utf-8'),
        ) as { rows: FixtureRow[] };

        const dataRows = readDataRows();
        const originalRows = fixture.rows.map((row) => {
          const key = `${row.input.materialCode}|${row.input.warehouseCode}`;
          const original = dataRows.find(
            (r) => `${clean(r[3])}|${clean(r[1])}` === key,
          );
          expect(original).toBeDefined();
          return original!;
        });

        // Rút mọi số lượng thật từ 10 trở lên trong các cột số lượng.
        //
        // PHAM VI (giai doan 2 - BA quyet dinh giu nguyen nhom + bang dem):
        //   Cot XUAT (I) duoc GIU NGUYEN trong file an danh hoa, vi
        //   XuấtTB = I / 8.77 quyet dinh NHOM nguong A..E va bang dem canh bao.
        //   Do do cot I khong nam trong pham vi kiem tra "khong ro ri so that".
        //   Cac cot TON DAU (G), NHAP (H), TON SO (J), THUC KIEM (K) va
        //   NGUONG TAY (S) deu phai duoc thay the.
        const REAL_QTY_COLS = [6, 7, 9, 10, 18]; // G, H, J, K, S (khong co I)
        const realNumbers = new Set<number>();
        for (const r of originalRows) {
          for (const col of REAL_QTY_COLS) {
            const v = toNumber(clean(r[col]));
            if (v !== null && v >= 10) realNumbers.add(v);
          }
        }
        expect(realNumbers.size).toBeGreaterThan(0);

        // Fixture (và tài liệu/spec) không được chứa bất kỳ số nào trong tập này.
        const used = new Set<number>();
        for (const row of fixture.rows) {
          for (const key of [
            'openingStock',
            'inboundQty',
            'closingStock',
            'actualCount',
            'manualThreshold',
          ]) {
            const v = toNumber(row.input[key]);
            if (v !== null && v >= 10) used.add(v);
          }
        }
        const leaked = [...used].filter((n) => realNumbers.has(n));
        expect(leaked).toEqual([]);
      });
    });
  });
});
