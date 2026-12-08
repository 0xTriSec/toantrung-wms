import { describe, expect, it } from 'vitest';
import {
  countByStatus,
  filterByKeyword,
  filterByMaterial,
  filterByWarehouse,
  thresholdSourceColor,
  thresholdSourceLabel,
  toWarehouseOptions,
  warehouseTypeLabel,
} from './warehouseThreshold';

describe('warehouseThreshold (H3)', () => {
  describe('warehouseTypeLabel', () => {
    it('gọi tên đúng từng loại kho', () => {
      expect(warehouseTypeLabel('RETURNS')).toBe('Kho thu hồi');
      expect(warehouseTypeLabel('NORMAL')).toBe('Kho thường');
      expect(warehouseTypeLabel('TOOLS')).toBe('Kho thiết bị');
      expect(warehouseTypeLabel(null)).toBe('Kho');
      expect(warehouseTypeLabel('')).toBe('Kho');
    });
  });

  describe('thresholdSourceLabel', () => {
    it('phân biệt 3 nguồn ngưỡng', () => {
      expect(thresholdSourceLabel('WAREHOUSE')).toBe('Ngưỡng riêng của kho');
      expect(thresholdSourceLabel('MATERIAL')).toBe('Ngưỡng chung theo mã');
      expect(thresholdSourceLabel('COMPUTED')).toBe('Tính theo công thức BA');
      expect(thresholdSourceLabel(undefined)).toBe('Tính theo công thức BA');
    });

    it('màu badge khác nhau theo nguồn', () => {
      expect(thresholdSourceColor('WAREHOUSE')).toBe('purple');
      expect(thresholdSourceColor('MATERIAL')).toBe('blue');
      expect(thresholdSourceColor('COMPUTED')).toBe('default');
    });
  });

  describe('filterByWarehouse', () => {
    const items = [
      { warehouseCode: 'KCTY', materialCode: 'A35' },
      { warehouseCode: 'THUHOI', materialCode: 'R_X' },
      { warehouseCode: 'KCTY', materialCode: 'A500' },
    ];

    it('rỗng -> trả về tất cả', () => {
      expect(filterByWarehouse(items, '')).toHaveLength(3);
      expect(filterByWarehouse(items, '   ')).toHaveLength(3);
    });

    it('lọc theo mã kho (không phân biệt hoa thường)', () => {
      expect(filterByWarehouse(items, 'kcty').map((i) => i.materialCode)).toEqual([
        'A35',
        'A500',
      ]);
      expect(filterByWarehouse(items, 'THUHOI').map((i) => i.materialCode)).toEqual([
        'R_X',
      ]);
    });

    it('khớp MỘT PHẦN (gõ "CTY" cũng ra)', () => {
      expect(filterByWarehouse(items, 'CTY')).toHaveLength(2);
    });

    it('không khớp -> mảng rỗng', () => {
      expect(filterByWarehouse(items, 'KHONGCO')).toEqual([]);
    });
  });

  describe('filterByMaterial', () => {
    const items = [
      { materialCode: 'A35' },
      { materialCode: 'A500' },
      { materialCode: 'KP2HC' },
    ];

    it('rỗng -> tất cả; lọc theo mã một phần', () => {
      expect(filterByMaterial(items, '')).toHaveLength(3);
      expect(filterByMaterial(items, 'A').map((i) => i.materialCode)).toEqual([
        'A35',
        'A500',
      ]);
      expect(filterByMaterial(items, 'KP2HC')).toHaveLength(1);
    });
  });

  describe('filterByKeyword', () => {
    const items = [
      { warehouseCode: 'KCTY', materialCode: 'A35', materialName: 'Bộ xử lý A35' },
      { warehouseCode: 'THUHOI', materialCode: 'R_X', materialName: 'Vật tư thu hồi' },
    ];

    it('rỗng -> tất cả', () => {
      expect(filterByKeyword(items, '')).toHaveLength(2);
    });

    it('tìm theo tên / mã / kho', () => {
      expect(filterByKeyword(items, 'thu hồi')).toHaveLength(1);
      expect(filterByKeyword(items, 'KCTY')).toHaveLength(1);
      expect(filterByKeyword(items, 'a35')).toHaveLength(1);
      expect(filterByKeyword(items, 'khongco')).toEqual([]);
    });
  });

  describe('countByStatus', () => {
    it('đếm số dòng theo tình trạng', () => {
      const items = [
        { status: 'Dưới ngưỡng' },
        { status: 'Dưới ngưỡng' },
        { status: 'An toàn' },
        { status: '' },
      ];
      expect(countByStatus(items)).toEqual({
        'Dưới ngưỡng': 2,
        'An toàn': 1,
      });
    });
  });

  describe('toWarehouseOptions', () => {
    it('kho thu hồi xếp CUỐI, còn lại theo mã A–Z', () => {
      const options = toWarehouseOptions([
        { warehouseCode: 'THUHOI', warehouseName: 'Kho thu hồi', warehouseType: 'RETURNS' },
        { warehouseCode: 'KHAC', warehouseName: 'Kho khác', warehouseType: 'NORMAL' },
        { warehouseCode: 'KCTY', warehouseName: 'Kho KCTY', warehouseType: 'NORMAL' },
      ]);
      expect(options.map((o) => o.value)).toEqual(['KCTY', 'KHAC', 'THUHOI']);
      expect(options[2].label).toContain('Kho thu hồi');
    });

    it('bỏ kho thiếu mã; chuẩn hoá mã về hoa thường', () => {
      const options = toWarehouseOptions([
        { warehouseCode: 'kcty', warehouseName: 'Kho KCTY', warehouseType: 'NORMAL' },
        { warehouseCode: '', warehouseName: 'Không mã', warehouseType: 'NORMAL' },
      ]);
      expect(options).toHaveLength(1);
      expect(options[0].value).toBe('KCTY');
    });
  });
});
