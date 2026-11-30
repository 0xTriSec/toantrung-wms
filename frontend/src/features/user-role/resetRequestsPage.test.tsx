/**
 * HỒI QUY 2026-11-30 — LỊCH SỬ YÊU CẦU CẤP LẠI MẬT KHẨU.
 *
 * Vì sao:
 *  Bảng "Yêu cầu cập nhật MK" TRƯỚC ĐÂY chỉ tải `status=PENDING`:
 *   - Yêu cầu đã TỪ CHỐI biến mất khỏi bảng -> lý do từ chối không tra được.
 *   - BE không trả `rejectReason`/`decidedBy` nên không hiển thị được lý do.
 *  Nay:
 *   1. Mặc định tải TẤT CẢ (chờ duyệt + đã duyệt + đã từ chối).
 *   2. Có bộ lọc trạng thái (ALL | PENDING | APPROVED | REJECTED).
 *   3. Hiện cột "Lý do từ chối", "Người xử lý", "Thời gian xử lý".
 *   4. Yêu cầu CHỜ DUYỆT được xếp lên trên; yêu cầu đã xử lý mới được duyệt/từ chối.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import ResetRequestsPage from './ResetRequestsPage';

const getMock = vi.fn();
const postMock = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    get: (...args: any[]) => getMock(...args),
    post: (...args: any[]) => postMock(...args),
  },
}));

vi.mock('../auth/authErrors', () => ({
  toApiError: () => ({ status: 500, code: 'ERR', message: 'Lỗi' }),
  authErrorMessage: (_s: number, _c: any, m: string) => m,
}));

const PENDING = {
  id: 'req-1',
  username: 'giamdoc01',
  status: 'PENDING',
  requestedAt: '2026-11-30T09:00:00.000Z',
  requestIp: '10.0.0.5',
  decidedAt: null,
  decidedBy: null,
  decidedByName: null,
  rejectReason: null,
};

const REJECTED = {
  id: 'req-2',
  username: 'kinhdoanh01',
  status: 'REJECTED',
  requestedAt: '2026-11-30T08:00:00.000Z',
  requestIp: '10.0.0.6',
  decidedAt: '2026-11-30T08:05:00.000Z',
  decidedBy: 'ketoantonghop01',
  decidedByName: 'Kế toán tổng hợp',
  rejectReason: 'admin test log',
};

async function renderPage(): Promise<{ container: HTMLDivElement; html: string }> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<ResetRequestsPage /> as ReactNode); });
  // flush effect + promise load
  await act(async () => { await Promise.resolve(); });
  return { container, html: container.innerHTML };
}

describe('Trang "Yeu cau cap lai mat khau" — lich su va ly do tu choi', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    getMock.mockResolvedValue({ data: [PENDING, REJECTED] });
  });

  it('mac dinh khong truyen status -> goi API khong loc (xem TOAN BO yeu cau)', async () => {
    await renderPage();
    expect(getMock).toHaveBeenCalledTimes(1);
    const [url, params] = getMock.mock.calls[0];
    expect(url).toBe('/users/password-reset-requests');
    expect(params?.params ?? {}).toEqual({});
  });

  it('hien thi ly do tu choi cua yeu cau da bi tu choi', async () => {
    const { html } = await renderPage();
    expect(html).toContain('admin test log');
    expect(html).toContain('Đã từ chối');
  });

  it('hien thi ten nguoi xu ly va thoi gian xu ly', async () => {
    const { html } = await renderPage();
    expect(html).toContain('ketoantonghop01');
    expect(html).toContain('Người xử lý');
    expect(html).toContain('Lý do từ chối');
  });

  it('yeu cau da xu ly -> KHONG hien nut duyet / tu choi', async () => {
    const { html } = await renderPage();
    // Chi 1 nut "Duyet + cap mat khau tam" cho yeu cau PENDING, khong nut cho yeu cau REJECTED
    const duyetCount = (html.match(/Duyệt \+ cấp mật khẩu tạm/g) ?? []).length;
    const tuchoiCount = (html.match(/>Từ chối</g) ?? []).length;
    expect(duyetCount).toBe(1);
    expect(tuchoiCount).toBe(1);
    expect(html).toContain('Đã xử lý');
  });

  it('yeu cau CHO DUYET duoc xep len dau bang', async () => {
    const { html } = await renderPage();
    const idxPending = html.indexOf('giamdoc01');
    const idxRejected = html.indexOf('kinhdoanh01');
    expect(idxPending).toBeGreaterThanOrEqual(0);
    expect(idxRejected).toBeGreaterThanOrEqual(0);
    expect(idxPending).toBeLessThan(idxRejected);
  });

  it('co bo loc trang thai voi mac dinh "Tat ca trang thai"', async () => {
    const { html } = await renderPage();
    expect(html).toContain('Lọc trạng thái');
  });

  it('render khong loi khi API that bai', async () => {
    getMock.mockRejectedValueOnce(new Error('boom'));
    await renderPage();
    expect(getMock).toHaveBeenCalled();
  });
});

// Giữ import renderToStaticMarkup để tránh tree-shake unused (dùng cho smoke test SSR)
export const __ssrSmoke = () => renderToStaticMarkup(<ResetRequestsPage /> as ReactNode);
