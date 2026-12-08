import { describe, expect, it } from 'vitest';

/**
 * BA 2026-12-06 — V2.8: fix lỗi "không duyệt được chênh lệch".
 *
 * LỖI GỐC (ảnh BA, đợt KK-KCTY-20261206-NJ5W):
 * 1. Nút "Gửi duyệt" ở bước 3 (Xử lý chênh lệch) chỉ hiện khi
 *    `!access.canAdjust`. Kế toán tổng hợp có CẢ `stocktake:manage` và
 *    `stocktake:approve` -> `canAdjust = true` -> nút Gửi duyệt biến mất
 *    -> không có đường gửi duyệt -> nút "Duyệt chênh lệch" mãi không bật.
 *    Kết quả: người dùng tưởng chức năng duyệt hỏng.
 * 2. Badge hiển thị "Chờ giải trình" cho MỌI đợt chưa duyệt (kể cả
 *    IN_PROGRESS) -> người dùng tưởng đợt đã gửi duyệt.
 *
 * QUY ẾT ĐỊNH:
 * - Nút "Gửi duyệt" hiện cho mọi người có `stocktake:manage` khi đợt còn
 *   IN_PROGRESS (quyền gửi duyệt thật sự là manage, không phải approve).
 * - Badge hiển thị TRẠNG THÁI THẬT của đợt.
 */

/** Mô phỏng getStocktakeAccess (Stocktake.tsx). */
function getStocktakeAccess(permissions: string[]) {
  const canManage = permissions.includes('stocktake:manage');
  const canApprove = permissions.includes('stocktake:approve');
  return {
    canView: canManage,
    canCreate: canManage,
    canUpload: canManage,
    canCount: canManage,
    canExplain: canManage,
    canAdjust: canApprove,
  };
}

type DocStatus = 'IN_PROGRESS' | 'PENDING_APPROVAL' | 'APPROVED' | 'CANCELLED';

/** Mô phỏng điều kiện hiển thị nút "Gửi duyệt" ở bước 3 (sau khi sửa). */
function showSubmitButton(
  status: DocStatus | undefined,
  access: ReturnType<typeof getStocktakeAccess>,
): boolean {
  if (status !== 'IN_PROGRESS') return false;
  return access.canCount;
}

/** Mô phỏng điều kiện enable nút "Duyệt chênh lệch". */
function approveButtonEnabled(
  status: DocStatus | undefined,
  access: ReturnType<typeof getStocktakeAccess>,
): boolean {
  if (!status) return false;
  if (!access.canAdjust) return false;
  // BA 2026-12-06 (V2.9): duyệt THẲNG được đợt IN_PROGRESS — không bắt
  // buộc bấm "Gửi duyệt" ở màn khác trước (1 lần bấm, realtime).
  if (status !== 'PENDING_APPROVAL' && status !== 'IN_PROGRESS') return false;
  return true;
}

/** Mô phỏng badge trạng thái (sau khi sửa): luôn theo trạng thái thật của đợt. */
function statusBadge(status: DocStatus | undefined, fallback: string): string {
  if (status === 'APPROVED') return 'Đã chốt';
  if (status === 'PENDING_APPROVAL') return 'Chờ duyệt';
  if (status === 'CANCELLED') return 'Đã hủy';
  if (status === 'IN_PROGRESS') return 'Đang kiểm kê';
  return fallback;
}

describe('StocktakeDifferences — sửa lỗi "không duyệt được chênh lệch" (BA 2026-12-06)', () => {
  it('Kế toán tổng hợp (manage + approve) VẪN thấy nút "Gửi duyệt" khi đợt IN_PROGRESS', () => {
    const access = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    expect(access.canAdjust).toBe(true);
    // Đây là điều kiện GỐC đã gây lỗi: `!access.canAdjust` -> false -> ẩn nút.
    expect(showSubmitButton('IN_PROGRESS', access)).toBe(true);
  });

  it('Kế toán kho (chỉ manage) cũng thấy nút "Gửi duyệt"', () => {
    const access = getStocktakeAccess(['stocktake:manage']);
    expect(showSubmitButton('IN_PROGRESS', access)).toBe(true);
  });

  it('Không có quyền manage -> không thấy nút "Gửi duyệt"', () => {
    const access = getStocktakeAccess(['stocktake:approve']);
    expect(showSubmitButton('IN_PROGRESS', access)).toBe(false);
  });

  it('Đợt đã gửi duyệt / đã duyệt / đã hủy -> ẩn nút "Gửi duyệt"', () => {
    const access = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    expect(showSubmitButton('PENDING_APPROVAL', access)).toBe(false);
    expect(showSubmitButton('APPROVED', access)).toBe(false);
    expect(showSubmitButton('CANCELLED', access)).toBe(false);
  });

  it('Nút "Duyệt chênh lệch" bật khi đợt PENDING_APPROVAL và người có quyền approve', () => {
    const ktt = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    const kho = getStocktakeAccess(['stocktake:manage']);

    expect(approveButtonEnabled('PENDING_APPROVAL', ktt)).toBe(true);
    expect(approveButtonEnabled('APPROVED', ktt)).toBe(false);
    expect(approveButtonEnabled('PENDING_APPROVAL', kho)).toBe(false);
  });

  // BA 2026-12-06 (V2.9): duyệt THẲNG đợt IN_PROGRESS.
  it('Nút "Duyệt chênh lệch" bật NGAY với đợt IN_PROGRESS (không cần bấm "Gửi duyệt" trước)', () => {
    const ktt = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    const kho = getStocktakeAccess(['stocktake:manage']);

    expect(approveButtonEnabled('IN_PROGRESS', ktt)).toBe(true);
    // Kế toán kho không có quyền approve -> vẫn khoá.
    expect(approveButtonEnabled('IN_PROGRESS', kho)).toBe(false);
  });

  it('Đợt đã duyệt / đã hủy -> nút "Duyệt chênh lệch" khoá', () => {
    const ktt = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    expect(approveButtonEnabled('APPROVED', ktt)).toBe(false);
    expect(approveButtonEnabled('CANCELLED', ktt)).toBe(false);
  });

  it('Badge phản ánh trạng thái thật của đợt, không phải "Chờ giải trình" cho mọi đợt', () => {
    expect(statusBadge('IN_PROGRESS', 'Chờ giải trình')).toBe('Đang kiểm kê');
    expect(statusBadge('PENDING_APPROVAL', 'Chờ giải trình')).toBe('Chờ duyệt');
    expect(statusBadge('APPROVED', 'Chờ giải trình')).toBe('Đã chốt');
    expect(statusBadge('CANCELLED', 'Chờ giải trình')).toBe('Đã hủy');
  });

  it('Luồng đầy đủ: KTT tự tạo đợt -> Gửi duyệt -> Duyệt được (không bị kẹt)', () => {
    const access = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    // Bước 1: đợt vừa tạo -> thấy nút Gửi duyệt VÀ nút Duyệt bật sẵn.
    expect(showSubmitButton('IN_PROGRESS', access)).toBe(true);
    expect(approveButtonEnabled('IN_PROGRESS', access)).toBe(true);
    // Bước 2: sau khi gửi duyệt -> nút Gửi duyệt ẩn, nút Duyệt vẫn bật.
    expect(showSubmitButton('PENDING_APPROVAL', access)).toBe(false);
    expect(approveButtonEnabled('PENDING_APPROVAL', access)).toBe(true);
    // Bước 3: sau khi duyệt -> mọi nút khoá.
    expect(showSubmitButton('APPROVED', access)).toBe(false);
    expect(approveButtonEnabled('APPROVED', access)).toBe(false);
  });

  it('KTT duyệt chỉ 1 lần bấm ngay tại màn chênh lệch (V2.9)', () => {
    const access = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    // Đợt IN_PROGRESS: nút Duyệt bật ngay -> không cần sang tab khác bấm
    // "Gửi duyệt" trước.
    expect(approveButtonEnabled('IN_PROGRESS', access)).toBe(true);
  });
});
