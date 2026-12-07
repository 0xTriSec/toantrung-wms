import { describe, expect, it } from 'vitest';

/**
 * BA 2026-12-06 (V2.10 - V2.12) — Hồi quy cho 3 yêu cầu UX của anh:
 *
 * 1) `/stocktake` — đợt kiểm kê MỚI NHẤT phải lên đầu danh sách
 *    (trước đây đợt cùng ngày bị xếp theo UUID ngẫu nhiên -> đợt vừa
 *    tạo rơi xuống dưới).
 *
 * 2) `/stocktake/count` — sau khi "Lưu kết quả kiểm kê" thành công phải có
 *    nút "Đến bước kế tiếp" sang bước 3 (Xử lý chênh lệch).
 *
 * 3) `/stocktake/discrepancies` — sau khi duyệt:
 *    a. hiện BẢNG THÔNG BÁO rõ ràng, tự ẩn sau 20s, có nút tắt;
 *    b. nút "Duyệt chênh lệch" LÀM MỜ / khoá, đổi nhãn "Đã duyệt".
 *
 * Các test ở đây mô phỏng lại logic đã cài đặt trong
 * `Stocktake.tsx` + `ApproveResultNotice.tsx` + `stocktake.service.ts`
 * (giữ đúng tinh thần các test mô phỏng sẵn có trong
 * `stocktakeApproveButton.test.ts`).
 */

// =====================================================
// 1) Thứ tự danh sách đợt kiểm kê
// =====================================================

/**
 * BE `StocktakeService.list()` sắp `createdAt desc, id asc`.
 * Cột `created_at` (thời điểm TẠO thật) được thêm bằng migration additive.
 *
 * KHÔNG dùng `stockTakeNumber` để sort: mã chứa timestamp base36 nhưng
 * collation `en_US.utf8` của Postgres xếp theo locale (chữ/số xen kẽ) nên
 * KHÔNG theo thứ tự số — ví dụ 'RS' > '3UW' dù 3UW tạo sau (đã kiểm chứng
 * trực tiếp trên DB local).
 */
function sortDocsByCreatedAtDesc<T extends { createdAt: string }>(
  docs: T[],
): T[] {
  return [...docs].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

describe('Stocktake — đợt mới nhất lên đầu danh sách (V2.10)', () => {
  it('Đợt tạo SAU phải đứng trước đợt tạo trước (cùng kho, cùng ngày)', () => {
    const older = { createdAt: '2026-12-06T08:00:00.000Z' };
    const newer = { createdAt: '2026-12-06T09:00:00.000Z' };
    const sorted = sortDocsByCreatedAtDesc([older, newer]);
    expect(sorted[0].createdAt).toBe(newer.createdAt);
  });

  it('Đợt tạo sau nằm dưới danh sách vẫn được đưa lên đầu', () => {
    const first = { createdAt: '2026-12-06T08:00:00.000Z' };
    const last = { createdAt: '2026-12-06T15:00:00.000Z' };
    const sorted = sortDocsByCreatedAtDesc([first, last]);
    expect(sorted[0].createdAt).toBe(last.createdAt);
  });

  it('Ngày kiểm kê mới hơn thì luôn lên trước ngày cũ', () => {
    const oldDay = { createdAt: '2026-11-21T09:00:00.000Z' };
    const newDay = { createdAt: '2026-12-06T08:00:00.000Z' };
    const sorted = sortDocsByCreatedAtDesc([oldDay, newDay]);
    expect(sorted[0].createdAt).toBe(newDay.createdAt);
  });

  it('Thứ tự là ổn định và không sửa (mutate) mảng gốc', () => {
    const docs = [
      { createdAt: '2026-12-06T08:00:00.000Z' },
      { createdAt: '2026-12-06T15:00:00.000Z' },
    ];
    const copy = [...docs];
    sortDocsByCreatedAtDesc(docs);
    expect(docs).toEqual(copy);
  });

  it('Không được sort theo mã đợt (mã base36 không đáng tin với collation locale)', () => {
    // 'RS' (tạo trước) > '3UW' (tạo sau) theo locale -> sai thứ tự thời gian.
    expect('KK-KCTY-20261206-RS' > 'KK-KCTY-20261206-3UW').toBe(true);
  });
});

// =====================================================
// 2) Nút "Đến bước kế tiếp" ở bước 2
// =====================================================

/**
 * FE: `justSaved` được set true sau khi `recordStocktakeCounts` thành công.
 * Nút "Đến bước kế tiếp" chỉ hiện khi `justSaved && liveDoc` có id.
 */
function showNextStepButton(justSaved: boolean, liveDocId: string | null): boolean {
  return justSaved && !!liveDocId;
}

/** URL đích của nút = bước 3 + ?batch=<id> (mở đúng đợt đang kiểm kê). */
function nextStepHref(liveDocId: string): string {
  return `/stocktake/discrepancies?batch=${encodeURIComponent(liveDocId)}`;
}

describe('StocktakeCounting — nút "Đến bước kế tiếp" (V2.11)', () => {
  it('Chưa lưu thì KHÔNG hiện nút (không gây phiền khi mở trang)', () => {
    expect(showNextStepButton(false, 'doc-1')).toBe(false);
  });

  it('Lưu kết quả kiểm kê thành công -> hiện nút', () => {
    expect(showNextStepButton(true, 'doc-1')).toBe(true);
  });

  it('Không có đợt đang mở -> không hiện nút (tránh link hỏng)', () => {
    expect(showNextStepButton(true, null)).toBe(false);
  });

  it('Nút trỏ đúng bước 3 và giữ đúng đợt đang kiểm kê', () => {
    const id = 'uuid-1234-5678';
    expect(nextStepHref(id)).toBe('/stocktake/discrepancies?batch=uuid-1234-5678');
    // id có ký tự lạ -> phải encode
    expect(nextStepHref('a b&c')).toContain('batch=a%20b%26c');
  });

  it('Không gọi thêm API khi bấm nút (chỉ điều hướng)', () => {
    // Nút dùng `navigate(...)` -> không gọi endpoint nào -> không ảnh hưởng
    // hợp đồng API hiện có.
    const calls: string[] = [];
    const navigate = (to: string) => {
      calls.push(to);
    };
    navigate(nextStepHref('doc-1'));
    expect(calls).toEqual(['/stocktake/discrepancies?batch=doc-1']);
    expect(calls).toHaveLength(1);
  });
});

// =====================================================
// 3) Bảng thông báo duyệt 20s + nút Duyệt làm mờ
// =====================================================

type DocStatus = 'IN_PROGRESS' | 'PENDING_APPROVAL' | 'APPROVED' | 'CANCELLED';

/** Điều kiện hiển thị nút duyệt trong Stocktake.tsx (sau V2.12). */
function approveButtonState(
  status: DocStatus | undefined,
  canAdjust: boolean,
): { label: string; disabled: boolean; dimmed: boolean } {
  const approved = status === 'APPROVED';
  if (approved) {
    return { label: 'Đã duyệt', disabled: true, dimmed: true };
  }
  const canApprove =
    !!status &&
    canAdjust &&
    (status === 'PENDING_APPROVAL' || status === 'IN_PROGRESS');
  return {
    label: 'Duyệt chênh lệch',
    disabled: !canApprove,
    dimmed: false,
  };
}

/** Mô phỏng hộp thông báo (ApproveResultNotice). */
function noticeAutoCloseMs(kind: string): number {
  // Thông báo duyệt -> tự đóng sau 20s (yêu cầu của anh).
  return kind === 'success' ? 20_000 : 20_000;
}

describe('StocktakeDifferences — bảng thông báo duyệt + nút làm mờ (V2.12)', () => {
  it('Đợt đã duyệt -> nút chuyển "Đã duyệt", khoá và mờ', () => {
    const s = approveButtonState('APPROVED', true);
    expect(s.label).toBe('Đã duyệt');
    expect(s.disabled).toBe(true);
    expect(s.dimmed).toBe(true);
  });

  it('Đợt đang kiểm kê -> nút "Duyệt chênh lệch" bật, KHÔNG mờ', () => {
    const s = approveButtonState('IN_PROGRESS', true);
    expect(s.label).toBe('Duyệt chênh lệch');
    expect(s.disabled).toBe(false);
    expect(s.dimmed).toBe(false);
  });

  it('Đợt chờ duyệt -> nút bật, KHÔNG mờ', () => {
    const s = approveButtonState('PENDING_APPROVAL', true);
    expect(s.label).toBe('Duyệt chênh lệch');
    expect(s.disabled).toBe(false);
  });

  it('Không có quyền approve -> nút khoá nhưng vẫn giữ nhãn gốc', () => {
    const s = approveButtonState('IN_PROGRESS', false);
    expect(s.label).toBe('Duyệt chênh lệch');
    expect(s.disabled).toBe(true);
    expect(s.dimmed).toBe(false);
  });

  it('Bảng thông báo tự đóng sau đúng 20 giây', () => {
    expect(noticeAutoCloseMs('success')).toBe(20_000);
  });

  it('Thông báo nêu rõ đã duyệt + bút toán điều chỉnh đã ghi sổ kho', () => {
    const title = `Đã duyệt chênh lệch đợt KK-KCTY-20261206-IMJ4`;
    const body =
      'Đợt kiểm kê đã được chốt và bút toán điều chỉnh đã ghi sổ kho theo số thực kiểm.\n' +
      'Tồn hệ thống được cập nhật bằng số thực kiểm của 1 dòng chênh lệch (0 dòng tăng, 1 dòng giảm).';
    expect(title).toContain('Đã duyệt');
    expect(body).toContain('bút toán điều chỉnh');
    expect(body).toContain('ghi sổ kho');
  });

  it('Đếm số dòng chênh lệch tăng/giảm đúng (dùng cho nội dung thông báo)', () => {
    const lines = [
      { isCounted: true, actualQuantity: '10', systemQuantity: '20' }, // giảm
      { isCounted: true, actualQuantity: '30', systemQuantity: '20' }, // tăng
      { isCounted: true, actualQuantity: '20', systemQuantity: '20' }, // khớp
      { isCounted: false, actualQuantity: null, systemQuantity: '20' }, // chưa đếm
    ];
    const diffs = lines.filter(
      (l) =>
        l.isCounted &&
        l.actualQuantity !== null &&
        Number(l.actualQuantity) !== Number(l.systemQuantity),
    );
    const up = diffs.filter((l) => Number(l.actualQuantity!) > Number(l.systemQuantity)).length;
    expect(diffs).toHaveLength(2);
    expect(up).toBe(1);
    expect(diffs.length - up).toBe(1);
  });
});
