/**
 * H3 (BA 2026-12-06, câu 40) — NGƯỠNG CẢNH BÁO THEO KHO.
 *
 * BA hỏi: ngưỡng có khác nhau giữa kho cty và kho thu hồi không?
 * Trả lời: CÓ — bảng `warehouse_thresholds` khoá theo (KHO, MÃ).
 *
 * Test ở đây chỉ kiểm tra logic THUẦN (không đụng DB) để chạy nhanh và
 * ổn định. Phần đọc/ghi DB đã có script seed riêng (dry-run mặc định).
 */
import {
  computeWarehouseThresholdRow,
  normalizeGroupCode,
  resolveThreshold,
  toWarehouseThresholdRow,
  type WarehouseThresholdRow,
} from './warehouse-threshold';

describe('warehouse-threshold (H3)', () => {
  describe('normalizeGroupCode', () => {
    it('nhận A–H, không phân biệt hoa thường', () => {
      expect(normalizeGroupCode('A')).toBe('A');
      expect(normalizeGroupCode('a')).toBe('A');
      expect(normalizeGroupCode(' H ')).toBe('H');
    });

    it('lấy chữ đầu của nhãn đầy đủ ("E – Tiêu hao rất chậm")', () => {
      expect(normalizeGroupCode('E – Tiêu hao rất chậm')).toBe('E');
      expect(normalizeGroupCode('H – Vật tư thu hồi')).toBe('H');
    });

    it('trả null cho giá trị lạ / rỗng', () => {
      expect(normalizeGroupCode('I')).toBeNull();
      expect(normalizeGroupCode('')).toBeNull();
      expect(normalizeGroupCode(null)).toBeNull();
      expect(normalizeGroupCode(undefined)).toBeNull();
    });
  });

  describe('resolveThreshold', () => {
    const whRows: WarehouseThresholdRow[] = [
      {
        warehouseCode: 'THUHOI',
        materialCode: 'A35',
        groupCode: 'H',
        safetyMonths: null,
        manualThreshold: 12,
      },
    ];

    it('ngưỡng RIÊNG của kho được ưu tiên', () => {
      const resolved = resolveThreshold(whRows, 'THUHOI', 'A35', {
        groupCode: 'E',
        manualThreshold: 5,
      });
      expect(resolved.source).toBe('WAREHOUSE');
      expect(resolved.manualThreshold).toBe(12);
      expect(resolved.groupCode).toBe('H');
    });

    it('cùng mã ở KHO KHÁC -> dùng ngưỡng chung theo mã', () => {
      const resolved = resolveThreshold(whRows, 'KCTY', 'A35', {
        groupCode: 'E',
        safetyMonths: 3,
        manualThreshold: 5,
      });
      expect(resolved.source).toBe('MATERIAL');
      expect(resolved.manualThreshold).toBe(5);
      expect(resolved.groupCode).toBe('E');
      expect(resolved.safetyMonths).toBe(3);
    });

    it('không có gì -> dùng công thức BA', () => {
      const resolved = resolveThreshold([], 'KCTY', 'A35', null);
      expect(resolved.source).toBe('COMPUTED');
      expect(resolved.manualThreshold).toBeNull();
      expect(resolved.groupCode).toBeNull();
    });

    it('khớp mã không phân biệt hoa thường', () => {
      const resolved = resolveThreshold(whRows, 'thuhoi', 'a35', null);
      expect(resolved.source).toBe('WAREHOUSE');
    });
  });

  describe('computeWarehouseThresholdRow', () => {
    const base = {
      warehouseCode: 'KCTY',
      warehouseType: 'NORMAL',
      materialGroup: 'BỘ XỬ LÝ',
      materialCode: 'A35',
      monthsObserved: 8.77,
      closingStock: 1,
      outbound: 4,
      hasStockData: true,
    };

    it('ngưỡng tay được dùng đúng, không tính lại theo nhóm', () => {
      const computed = computeWarehouseThresholdRow({
        ...base,
        threshold: {
          source: 'WAREHOUSE',
          manualThreshold: 3,
          groupCode: 'E',
          safetyMonths: 3,
        },
      });
      expect(computed.appliedThreshold).toBe(3);
      expect(computed.shortage).toBe(2);
      expect(computed.status).toBe('Dưới ngưỡng');
      expect(computed.thresholdSource).toBe('WAREHOUSE');
    });

    it('không có ngưỡng tay -> tự phân nhóm A–H theo xuất trung bình/tháng', () => {
      const computed = computeWarehouseThresholdRow({
        ...base,
        threshold: {
          source: 'COMPUTED',
          manualThreshold: null,
          groupCode: null,
          safetyMonths: null,
        },
      });
      // TB/thang = 4 / 8.77 = 0.456 -> nhom E, thang du phong 3 -> nguong = 2
      expect(computed.groupCode).toBe('E');
      expect(computed.appliedThreshold).toBe(2);
      expect(computed.shortage).toBe(1);
      expect(computed.thresholdSource).toBe('COMPUTED');
    });

    it('kho thu hồi -> nhóm H, không tính ngưỡng nhập', () => {
      const computed = computeWarehouseThresholdRow({
        ...base,
        warehouseCode: 'THUHOI',
        warehouseType: 'RETURNS',
        closingStock: 58,
        outbound: null,
        threshold: {
          source: 'COMPUTED',
          manualThreshold: null,
          groupCode: null,
          safetyMonths: null,
        },
      });
      expect(computed.groupCode).toBe('H');
      expect(computed.appliedThreshold).toBeNull();
      expect(computed.shortage).toBeNull();
      expect(computed.status).toBe('Thu hồi – theo dõi tồn');
    });

    it('giữ lại nhóm/tháng dự phòng lấy từ DB', () => {
      const computed = computeWarehouseThresholdRow({
        ...base,
        threshold: {
          source: 'MATERIAL',
          manualThreshold: null,
          groupCode: 'C',
          safetyMonths: 1.5,
        },
      });
      expect(computed.configuredGroupCode).toBe('C');
      expect(computed.configuredSafetyMonths).toBe(1.5);
    });
  });

  describe('toWarehouseThresholdRow', () => {
    it('chuẩn hoá bản ghi DB (mã kho từ quan hệ, số từ Decimal)', () => {
      const row = toWarehouseThresholdRow({
        warehouse: { warehouseCode: 'kcty' },
        materialCode: 'a35',
        groupCode: 'e – Tiêu hao rất chậm',
        safetyMonths: 3,
        manualThreshold: null,
      });
      expect(row.warehouseCode).toBe('KCTY');
      expect(row.materialCode).toBe('A35');
      expect(row.groupCode).toBe('E');
      expect(row.safetyMonths).toBe(3);
      expect(row.manualThreshold).toBeNull();
    });

    it('chấp nhận cả tên cột snake_case', () => {
      const row = toWarehouseThresholdRow({
        warehouseCode: 'THUHOI',
        materialCode: 'R_X',
        groupCode: 'H',
        safetyMonths: null,
        manualThreshold: 7,
      });
      expect(row.warehouseCode).toBe('THUHOI');
      expect(row.manualThreshold).toBe(7);
    });
  });
});
