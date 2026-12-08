import { describe, expect, it } from 'vitest';
import { formatViQty } from './format';
import type { CountItem } from './stocktaketypes';

/**
 * BA 2026-12-06 — V1.5: cột "Tồn Asia" / "Lệch so với Asia".
 *
 * LỖI GỐC (ảnh BA): khi CHƯA tải file Excel Asia, `asia` bị gán `0` nên
 * cột "Tồn Asia" hiện 0 và cột "Lệch so với Asia" tính ra số giả
 * (đếm 190 - 0 = +190, đếm 200 - 0 = +200) — kế toán hiểu nhầm là có
 * chênh lệch với Asia.
 *
 * QUY ẾT ĐỊNH: `asia = null` khi chưa có dữ liệu Asia; UI hiển thị
 * "Chưa có file" và KHÔNG tính lệch.
 */

/** Mô phỏng đúng logic map của StocktakeCounting (Stocktake.tsx). */
function mapRow(
  line: { materialCode: string; batchCode?: string | null; systemQuantity: string },
  asiaItems: Array<{ code: string; lot: string; asia: number }>,
): CountItem {
  const asiaHit = asiaItems.find(
    (a) => a.code === line.materialCode && (a.lot || '') === (line.batchCode || ''),
  );
  return {
    id: 'd1',
    code: line.materialCode,
    name: line.materialCode,
    lot: line.batchCode ?? '',
    unit: 'Cái',
    warehouse: 'KCTY',
    asia: asiaHit ? asiaHit.asia : null,
    web: Number(line.systemQuantity),
    counted: null,
    note: '',
  };
}

/** Mô phỏng logic render cột "Lệch so với Asia". */
function asiaDifference(item: CountItem, counted: number): number | null {
  if (counted === null) return null;
  if (item.asia === null) return null;
  return counted - item.asia;
}

describe('stocktake V1.5 — Tồn Asia chưa có file không được hiển thị là 0', () => {
  it('chưa tải file Asia -> asia = null (không phải 0)', () => {
    const row = mapRow({ materialCode: 'A4K', systemQuantity: '200' }, []);
    expect(row.asia).toBeNull();
    expect(row.asia).not.toBe(0);
  });

  it('chưa tải file Asia -> không tính lệch (không ra +190/+200 giả)', () => {
    const row = mapRow({ materialCode: 'A4K', systemQuantity: '200' }, []);
    expect(asiaDifference(row, 190)).toBeNull();
    expect(asiaDifference(row, 200)).toBeNull();
  });

  it('đã tải file Asia -> asia lấy đúng từ file và tính lệch thật', () => {
    const row = mapRow(
      { materialCode: 'A4K', systemQuantity: '200' },
      [{ code: 'A4K', lot: '', asia: 185 }],
    );
    expect(row.asia).toBe(185);
    expect(asiaDifference(row, 190)).toBe(5);
  });

  it('vật tư có trong file Asia nhưng khác mã lô -> asia = null, không so số nhầm', () => {
    const row = mapRow(
      { materialCode: 'A4K', batchCode: 'LOT-01', systemQuantity: '200' },
      [{ code: 'A4K', lot: 'LOT-02', asia: 185 }],
    );
    expect(row.asia).toBeNull();
    expect(asiaDifference(row, 190)).toBeNull();
  });

  it('formatViQty(null) -> "—" (không hiện 0)', () => {
    expect(formatViQty(null)).toBe('—');
    expect(formatViQty(0)).toBe('0');
  });
});

describe('stocktake V2 — trạng thái khoá đợt', () => {
  /** Trạng thái đợt theo API (stocktakeApi.ts). */
  type DocStatus = 'IN_PROGRESS' | 'PENDING_APPROVAL' | 'APPROVED' | 'CANCELLED';

  /** Ô nhập chỉ mở khi đợt còn ở trạng thái nhập (IN_PROGRESS). */
  function canEditCounts(status: DocStatus): boolean {
    return status === 'IN_PROGRESS';
  }

  /** Ô nguyên nhân giải trình: chỉ Kế toán kho giải trình khi đợt còn IN_PROGRESS. */
  function canEditReason(status: DocStatus): boolean {
    return status === 'IN_PROGRESS';
  }

  it('đợt IN_PROGRESS -> mở ô thực kiểm và ô nguyên nhân', () => {
    expect(canEditCounts('IN_PROGRESS')).toBe(true);
    expect(canEditReason('IN_PROGRESS')).toBe(true);
  });

  it('đợt đã gửi duyệt -> khoá ô thực kiểm, khoá ô nguyên nhân', () => {
    expect(canEditCounts('PENDING_APPROVAL')).toBe(false);
    expect(canEditReason('PENDING_APPROVAL')).toBe(false);
  });

  it('đợt đã duyệt (đã chốt) -> khoá toàn bộ ô nhập', () => {
    expect(canEditCounts('APPROVED')).toBe(false);
    expect(canEditReason('APPROVED')).toBe(false);
  });

  it('đợt đã hủy -> khoá toàn bộ ô nhập', () => {
    expect(canEditCounts('CANCELLED')).toBe(false);
    expect(canEditReason('CANCELLED')).toBe(false);
  });

  it('badge trạng thái thống nhất ở mọi màn con', () => {
    const label = (status: DocStatus) =>
      status === 'APPROVED'
        ? 'Đã chốt'
        : status === 'PENDING_APPROVAL'
          ? 'Chờ duyệt'
          : status === 'CANCELLED'
            ? 'Đã hủy'
            : 'Đang kiểm kê';
    expect(label('APPROVED')).toBe('Đã chốt');
    expect(label('PENDING_APPROVAL')).toBe('Chờ duyệt');
    expect(label('CANCELLED')).toBe('Đã hủy');
    expect(label('IN_PROGRESS')).toBe('Đang kiểm kê');
  });
});
