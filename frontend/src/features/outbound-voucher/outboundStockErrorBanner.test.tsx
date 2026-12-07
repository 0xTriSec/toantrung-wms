import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import OutboundManagement from './OutboundManagement';
import { confirmOutboundVoucher } from './outboundVoucherApi';

/**
 * BA 2026-12-06: thông báo "Tồn kho không đủ cho vật tư" phải TO và RÕ để
 * kế toán không bỏ sót.
 *
 * Hành vi cần bảo vệ:
 *  1. Khi BE trả 409 INSUFFICIENT_STOCK, UI hiện tiêu đề "TỒN KHO KHÔNG ĐỦ"
 *     + message gốc của BE + gợi ý xử lý.
 *  2. Hộp thoại lỗi dùng `role="alert"` (không phải `role="status"` của dải
 *     xanh thông báo thành công), hiển thị ở GIỮA màn hình, chữ to/đỏ.
 *  3. Có nút ✕ + "Đã hiểu" để đóng, và tự đóng sau 20s.
 *  4. Thông báo thành công giữ nguyên dải xanh nhạt như trước (không đổi).
 */

vi.mock('../../components/VoucherPrint02VT', () => ({ default: () => null }));

vi.mock('./outboundVoucherApi', async () => {
  const actual = await vi.importActual<typeof import('./outboundVoucherApi')>(
    './outboundVoucherApi',
  );
  return {
    ...actual,
    fetchOutboundVouchers: vi.fn(async () => [
      {
        id: 'v-1',
        code: 'PX2026000001',
        date: '2026-12-01',
        status: 'APPROVED',
        warehouseId: 'w-1',
        recipientId: 'r-1',
        projectId: 'p-1',
        createdBy: 'u-1',
        version: 1,
        lines: [
          {
            id: 'i-1',
            materialCode: 'A100',
            materialName: 'Vật tư A100',
            batchId: null,
            quantity: '100',
          },
        ],
      },
    ]),
    fetchOutboundRecipients: vi.fn(async () => [
      { id: 'r-1', code: 'RC-1', name: 'Công ty CP XYZ', partnerId: null },
    ]),
    fetchProjectSites: vi.fn(async () => [
      { id: 'p-1', code: 'CT-01', name: 'Công trình 01' },
    ]),
    approveOutboundVoucher: vi.fn(async () => undefined),
    cancelOutboundVoucher: vi.fn(async () => undefined),
    rejectOutboundVoucher: vi.fn(async () => undefined),
    confirmOutboundVoucher: vi.fn(),
  };
});

vi.mock('../material-catalog/catalogApi', () => ({
  fetchWarehouses: vi.fn(async () => [
    { id: 'w-1', code: 'KCTY', name: 'Kho công ty', type: 'MAIN' },
  ]),
  fetchMaterials: vi.fn(async () => [
    { id: 'm-1', code: 'A100', name: 'Vật tư A100', unit: 'Cái', group: 'Vật tư' },
  ]),
}));

const PERMS = ['outbound:view', 'outbound:create', 'outbound:approve', 'outbound:confirm'];

function renderPage() {
  return render(
    <MemoryRouter>
      <OutboundManagement permissions={PERMS} currentUserName="Kế toán tổng hợp" currentUserId="u-1" />
    </MemoryRouter>,
  );
}

describe('Thong bao loi "Ton kho khong du" khi xac nhan xuat kho', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hien thi tieu de "TON KHO KHONG DU" + message cua BE + goi y xu ly', async () => {
    vi.mocked(confirmOutboundVoucher).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          statusCode: 409,
          code: 'INSUFFICIENT_STOCK',
          message: 'Tồn kho không đủ cho vật tư A100',
        },
      },
    });

    renderPage();

    const confirmBtn = await screen.findByRole('button', { name: /Xác nhận/i });
    confirmBtn.click();

    await waitFor(() => {
      expect(screen.getByText('TỒN KHO KHÔNG ĐỦ')).toBeInTheDocument();
    });
    expect(screen.getByText('Tồn kho không đủ cho vật tư A100')).toBeInTheDocument();
    expect(screen.getByText(/kiểm tra lại tồn kho/i)).toBeInTheDocument();
  });

  it('hop thoai loi dung role="alert" (khong phai role="status" cua thong bao thanh cong)', async () => {
    vi.mocked(confirmOutboundVoucher).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          statusCode: 409,
          code: 'INSUFFICIENT_STOCK',
          message: 'Tồn kho không đủ cho vật tư A100',
        },
      },
    });

    renderPage();

    const confirmBtn = await screen.findByRole('button', { name: /Xác nhận/i });
    confirmBtn.click();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('TỒN KHO KHÔNG ĐỦ');
    // Chu to + do de ke toan khong bo sot (tieu de 18px, noi dung 15px).
    const title = screen.getByText('TỒN KHO KHÔNG ĐỦ');
    expect(title.style.fontSize).toBe('18px');
    expect(title.style.color).toBe('rgb(185, 28, 28)');
    // Font chu dep, khong loi.
    expect(alert.style.fontFamily).toContain('Segoe UI');
  });

  it('hop thoai o GIUA man hinh (overlay co fix), khong tran ngang', async () => {
    vi.mocked(confirmOutboundVoucher).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          statusCode: 409,
          code: 'INSUFFICIENT_STOCK',
          message: 'Tồn kho không đủ cho vật tư A100',
        },
      },
    });

    renderPage();

    const confirmBtn = await screen.findByRole('button', { name: /Xác nhận/i });
    confirmBtn.click();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    const overlay = screen.getByRole('presentation');
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.style.display).toBe('flex');
    expect(overlay.style.justifyContent).toBe('center');
    expect(overlay.style.alignItems).toBe('center');
    // The loi khong tran ngang man hinh.
    const alert = screen.getByRole('alert');
    expect(alert.style.width).toBe('520px');
  });

  it('co nut X de dong ngay + nut "Da hieu"', async () => {
    vi.mocked(confirmOutboundVoucher).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          statusCode: 409,
          code: 'INSUFFICIENT_STOCK',
          message: 'Tồn kho không đủ cho vật tư A100',
        },
      },
    });

    renderPage();

    const confirmBtn = await screen.findByRole('button', { name: /Xác nhận/i });
    confirmBtn.click();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Đóng thông báo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đã hiểu' })).toBeInTheDocument();

    screen.getByRole('button', { name: 'Đóng thông báo' }).click();

    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('tu dong dong sau 20 giay', async () => {
    // Spy setTimeout TRUOC khi render -> bat duoc thoi gian tu dong dong.
    const setTimeoutSpy = vi.spyOn(window, 'setTimeout');

    vi.mocked(confirmOutboundVoucher).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          statusCode: 409,
          code: 'INSUFFICIENT_STOCK',
          message: 'Tồn kho không đủ cho vật tư A100',
        },
      },
    });

    renderPage();

    const confirmBtn = await screen.findByRole('button', { name: /Xác nhận/i });
    confirmBtn.click();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    // Yêu cầu BA: hộp thoại lỗi tự đóng sau 20 giây.
    const autoClose = setTimeoutSpy.mock.calls.filter(([, ms]) => ms === 20_000);
    expect(autoClose.length).toBeGreaterThan(0);

    setTimeoutSpy.mockRestore();
  });
});
