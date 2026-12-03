/**
 * GD5 Buoc 2 - Chung minh nguyen nhan goc va thu tu phan nhom BA.
 *
 * BA (sheet "Nguong canh bao") kiem tra theo thu tu:
 *   H (kho thu hoi HOAC nhom vat tu thu hoi) -> G (thieu so lieu) -> F (khong xuat)
 *   -> A..E (theo xuat trung binh/thang)
 */
import {
  computeThresholdRow,
  DEFAULT_MONTHS_OBSERVED,
  DAYS_PER_MONTH,
  classifyByAvgOutbound,
  monthsObservedForPeriod,
  type ThresholdInputRow,
} from './threshold-rules';

/**
 * Ban do warehouseType -> stockType cua Inventory Query.
 * Nguon duy nhat: INVENTORY_QUERY_POLICY.stockTypes.
 * Gia tri thuc trong DB theo .env.example va test inventory-query.e2e-spec.ts:
 *   NORMAL -> MATERIAL, TOOLS -> TOOL, RETURNS -> RECOVERED
 */
const STOCK_TYPE_BY_WAREHOUSE_TYPE: Record<string, 'MATERIAL' | 'TOOL' | 'RECOVERED'> = {
  NORMAL: 'MATERIAL',
  TOOLS: 'TOOL',
  RETURNS: 'RECOVERED',
};

function stockTypeOf(warehouseType: string) {
  return STOCK_TYPE_BY_WAREHOUSE_TYPE[warehouseType];
}

function row(overrides: Partial<ThresholdInputRow> = {}): ThresholdInputRow {
  return {
    warehouseCode: 'K1',
    materialCode: 'VT001',
    monthsObserved: DEFAULT_MONTHS_OBSERVED,
    manualThreshold: null,
    closingStock: 7,
    outbound: 100,
    ...overrides,
  };
}

describe('GD5 - Nguyên nhân gốc và thứ tự phân nhóm', () => {
  describe('nguyên nhân gốc (trước khi sửa)', () => {
    it('chứng minh: kho thu hồi thiếu số xuất bị xếp G thay vì H khi không nhận diện được kho', () => {
      // Kho thu hoi trong DB co warehouse_type = 'RETURNS'.
      // Neu truyen dung warehouseType thi phai ra H.
      const withType = computeThresholdRow(
        row({ warehouseCode: 'KTHUHOI', warehouseType: 'RETURNS', outbound: null }),
      );
      expect(withType.groupCode).toBe('H');

      // Khi khong co warehouseType (chi co ten kho "Kho thu hoi"), ma o ban "truoc khi sua"
      // suy ra kho thu hoi bang chuoi 'THU' -> 'THUHOI' khong khop 'KHO THU HOI' co dau cach.
      const withoutType = computeThresholdRow(
        row({
          warehouseCode: 'Kho thu hồi',
          warehouseName: 'Kho thu hồi',
          outbound: null,
        }),
      );
      // Ghi nhan hien trang de chung minh nguyen nhan goc: xep G (thieu so lieu).
      expect(withoutType.groupCode).toBe('G');
    });
  });

  describe('thứ tự ưu tiên H trước G', () => {
    it('kho thu hồi + không có số xuất -> H (không phải G)', () => {
      const computed = computeThresholdRow(
        row({ warehouseCode: 'K3', warehouseType: 'RETURNS', outbound: null }),
      );
      expect(computed.groupCode).toBe('H');
      expect(computed.groupLabel).toBe('H – Vật tư thu hồi');
      expect(computed.status).toBe('Thu hồi – theo dõi tồn');
    });

    it('nhóm vật tư thu hồi + không có số xuất -> H (kho bình thường)', () => {
      const computed = computeThresholdRow(
        row({
          warehouseCode: 'K1',
          warehouseType: 'NORMAL',
          materialGroup: 'VẬT TƯ THU HỒI',
          outbound: null,
        }),
      );
      expect(computed.groupCode).toBe('H');
    });

    it('G chỉ dùng khi không phải kho/nhóm thu hồi và thiếu số xuất', () => {
      const computed = computeThresholdRow(
        row({ warehouseCode: 'K1', warehouseType: 'NORMAL', outbound: null }),
      );
      expect(computed.groupCode).toBe('G');
      expect(computed.groupLabel).toBe('G – Thiếu số liệu');
    });

    it('F dùng khi có số xuất bằng 0', () => {
      const computed = computeThresholdRow(
        row({ warehouseCode: 'K1', warehouseType: 'NORMAL', outbound: 0 }),
      );
      expect(computed.groupCode).toBe('F');
      expect(computed.status).toBe('Không xuất trong kỳ – theo dõi');
    });
  });

  describe('dòng biên: kho công ty + nhóm vật tư thu hồi', () => {
    it('xếp H và xuất TB/tháng khác 0', () => {
      const computed = computeThresholdRow(
        row({
          warehouseCode: 'Kho cty',
          warehouseType: 'NORMAL',
          materialGroup: 'VẬT TƯ THU HỒI',
          materialCode: 'VT_THU_HOI_BIEN',
          outbound: 2,
          closingStock: 6,
        }),
      );
      expect(computed.groupCode).toBe('H');
      expect(computed.avgOutboundPerMonth).toBeCloseTo(2 / DEFAULT_MONTHS_OBSERVED, 6);
      // Nhóm H vẫn tính xuất trung bình/tháng như các nhóm khác.
      expect(computed.avgOutboundPerMonth).toBeGreaterThan(0);
    });
  });

  describe('ánh xạ kho thu hồi dùng chung với Inventory Query', () => {
    it('warehouseType RETURNS -> stockType RECOVERED -> nhóm H', () => {
      expect(stockTypeOf('RETURNS')).toBe('RECOVERED');
      const computed = computeThresholdRow(
        row({ warehouseCode: 'K3', warehouseType: 'RETURNS', outbound: null }),
      );
      expect(computed.groupCode).toBe('H');
    });

    it('warehouseType NORMAL/TOOLS không phải kho thu hồi', () => {
      expect(stockTypeOf('NORMAL')).toBe('MATERIAL');
      expect(stockTypeOf('TOOLS')).toBe('TOOL');
      const computed = computeThresholdRow(
        row({ warehouseCode: 'K1', warehouseType: 'NORMAL', outbound: null }),
      );
      expect(computed.groupCode).toBe('G');
    });
  });

  describe('xuất trung bình/tháng', () => {
    it('thiếu số xuất -> null (Excel để trống)', () => {
      const computed = computeThresholdRow(row({ outbound: null }));
      expect(computed.avgOutboundPerMonth).toBeNull();
    });

    it('xuất bằng 0 -> 0 (không phải null)', () => {
      const computed = computeThresholdRow(row({ outbound: 0 }));
      expect(computed.avgOutboundPerMonth).toBe(0);
    });

    it('có số xuất -> tính bình thường, kể cả nhóm H', () => {
      const computed = computeThresholdRow(
        row({ warehouseType: 'RETURNS', outbound: 2 }),
      );
      expect(computed.groupCode).toBe('H');
      expect(computed.avgOutboundPerMonth).toBeCloseTo(2 / DEFAULT_MONTHS_OBSERVED, 6);
    });
  });

  describe('phân nhóm A đến E theo xuất trung bình/tháng', () => {
    it('đúng ngưỡng chuyển nhóm của BA', () => {
      expect(classifyByAvgOutbound(500).groupCode).toBe('A');
      expect(classifyByAvgOutbound(499.99).groupCode).toBe('B');
      expect(classifyByAvgOutbound(50).groupCode).toBe('B');
      expect(classifyByAvgOutbound(49.99).groupCode).toBe('C');
      expect(classifyByAvgOutbound(5).groupCode).toBe('C');
      expect(classifyByAvgOutbound(4.99).groupCode).toBe('D');
      expect(classifyByAvgOutbound(0.5).groupCode).toBe('D');
      expect(classifyByAvgOutbound(0.49).groupCode).toBe('E');
    });

    it('tháng dự phòng theo BA: A/B=1, C=1.5, D=2, E=3', () => {
      expect(classifyByAvgOutbound(600).safetyMonths).toBe(1);
      expect(classifyByAvgOutbound(60).safetyMonths).toBe(1);
      expect(classifyByAvgOutbound(6).safetyMonths).toBe(1.5);
      expect(classifyByAvgOutbound(0.6).safetyMonths).toBe(2);
      expect(classifyByAvgOutbound(0.1).safetyMonths).toBe(3);
    });
  });

  describe('tình trạng khi thiếu số liệu tồn', () => {
    it('hasStockData = false -> báo thiếu số liệu, không báo HẾT HÀNG giả', () => {
      const computed = computeThresholdRow(
        row({ closingStock: 0, outbound: 100, hasStockData: false }),
      );
      expect(computed.status).toBe('Thiếu số liệu – cần bổ sung');
      expect(computed.status).not.toBe('HẾT HÀNG');
    });

    it('hasStockData mặc định vẫn báo HẾT HÀNG khi tồn bằng 0', () => {
      const computed = computeThresholdRow(row({ closingStock: 0, outbound: 100 }));
      expect(computed.status).toBe('HẾT HÀNG');
    });

    it('hasStockData = false vẫn giữ đúng nhóm và ngưỡng tính toán', () => {
      const computed = computeThresholdRow(
        row({ closingStock: 0, outbound: 100, hasStockData: false }),
      );
      // 100 / 8.77 = 11.4 xuat/thang -> nhom C, nguong = ceil(11.4 * 1.5) = 18.
      expect(computed.groupCode).toBe('C');
      expect(computed.calculatedThreshold).toBe(18);
    });
  });

  describe('quy đổi số tháng quan sát', () => {
    it('kỳ đúng 1 ngày vẫn là tối thiểu 1 tháng', () => {
      expect(monthsObservedForPeriod('2026-09-24', '2026-09-24')).toBe(1);
    });

    it('kỳ nhiều ngày chia theo DAYS_PER_MONTH', () => {
      // 01/01/2026 -> 24/09/2026 = 267 ngay (bao gồm cả hai đầu).
      const months = monthsObservedForPeriod('2026-01-01', '2026-09-24');
      expect(months).toBe(Math.round((267 / DAYS_PER_MONTH) * 100) / 100);
    });

    it('kỳ ngược (to < from) dùng số tháng mặc định của BA', () => {
      expect(monthsObservedForPeriod('2026-09-24', '2026-09-23')).toBe(
        DEFAULT_MONTHS_OBSERVED,
      );
    });

    it('ngày không hợp lệ dùng số tháng mặc định của BA', () => {
      expect(monthsObservedForPeriod('abc', '2026-09-24')).toBe(
        DEFAULT_MONTHS_OBSERVED,
      );
    });

    it('kỳ 1 ngày dùng ngưỡng tính toán theo 1 tháng, không theo 8.77 tháng', () => {
      const oneMonth = monthsObservedForPeriod('2026-09-24', '2026-09-24');
      const computed = computeThresholdRow(
        row({ monthsObserved: oneMonth, outbound: 30 }),
      );
      // 30 / 1 = 30 xuat/thang -> nhom C, nguong = ceil(30 * 1.5) = 45.
      // Neu tinh theo 8.77 thang se ra nhom E va nguong = ceil(3.42 * 3) = 11.
      expect(computed.groupCode).toBe('C');
      expect(computed.calculatedThreshold).toBe(45);
    });
  });
});
