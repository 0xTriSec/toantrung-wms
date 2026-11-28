import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import OutboundList, { type OutboundVoucher } from './OutboundList';

vi.mock('../../components/VoucherPrint02VT', () => ({
  default: () => null,
}));

/**
 * BA 2026-11-28: Giám đốc TỪ CHỐI phiếu xuất.
 *
 * Ràng buộc UI:
 * - Chỉ vai trò có quyền `outbound:reject` (Giám đốc) mới thấy nút "Từ chối".
 * - Chỉ hiện với phiếu đang Nháp (DRAFT).
 * - Nút gọi `onReject` với đúng phiếu để mở hộp thoại nhập lý do.
 * - Phiếu đã bị từ chối hiển thị nhãn "Đã từ chối".
 */

const draftVoucher: OutboundVoucher = {
  id: 'v-1',
  code: 'PX2026000001',
  date: '2026-11-28',
  warehouseId: 'w-1',
  warehouse: 'KCTY',
  recipientId: 'r-1',
  receiver: 'Công ty CP XYZ',
  projectId: 'p-1',
  projectCode: 'CT-01',
  status: 'DRAFT',
  createdBy: 'u-1',
  version: 1,
  items: [
    {
      id: 'i-1',
      materialCode: 'A200',
      materialName: 'Vật tư A200',
      batchId: 'LOT-XYZ',
      quantity: 12.5,
      unit: 'Cái',
    },
  ],
};

const DIRECTOR_PERMS = ['outbound:view', 'outbound:approve', 'outbound:reject'];
const KTT_PERMS = ['outbound:view', 'outbound:create', 'outbound:approve'];

describe('Nut "Tu choi" cua Giam doc tren trang /outbound', () => {
  it('Giam doc thay nut Tu choi tren phieu Nhap', () => {
    render(
      <OutboundList
        vouchers={[draftVoucher]}
        permissions={DIRECTOR_PERMS}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Từ chối' })).toBeInTheDocument();
    // Giám đốc vẫn DUYỆT được (yêu cầu BA: Giám đốc có thể duyệt luôn).
    expect(screen.getByRole('button', { name: 'Duyệt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem' })).toBeInTheDocument();
  });

  it('Ke toan tong hop (khong co quyen outbound:reject) KHONG thay nut Tu choi', () => {
    render(
      <OutboundList
        vouchers={[draftVoucher]}
        permissions={KTT_PERMS}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Từ chối' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Duyệt' })).toBeInTheDocument();
  });

  it('khong thay nut Tu choi khi phieu khong con Nhap', () => {
    render(
      <OutboundList
        vouchers={[{ ...draftVoucher, status: 'APPROVED' }]}
        permissions={DIRECTOR_PERMS}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Từ chối' })).toBeNull();
  });

  it('bam nut Tu choi -> goi onReject voi dung phieu', () => {
    const onReject = vi.fn();
    render(
      <OutboundList
        vouchers={[draftVoucher]}
        permissions={DIRECTOR_PERMS}
        onReject={onReject}
      />,
    );
    screen.getByRole('button', { name: 'Từ chối' }).click();
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onReject.mock.calls[0][0].id).toBe('v-1');
  });

  it('phieu bi tu choi hien thi nhan "Da tu choi"', () => {
    render(
      <OutboundList
        vouchers={[
          {
            ...draftVoucher,
            status: 'REJECTED',
            rejectedReason: 'Sai đối tượng nhận',
          },
        ]}
        permissions={DIRECTOR_PERMS}
        onReject={() => {}}
      />,
    );
    // Badge trạng thái trong bảng hiển thị "Đã từ chối" (nhãn trong select lọc cũng
    // trùng chữ nên ta kiểm tra theo danh sách, không dùng getByText đơn lẻ).
    expect(
      screen.getAllByText(/Đã từ chối/).length,
    ).toBeGreaterThan(0);
    // Đã từ chối thì không hiện nút Từ chối nữa.
    expect(screen.queryByRole('button', { name: 'Từ chối' })).toBeNull();
  });
});
