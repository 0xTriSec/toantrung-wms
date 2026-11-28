import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import OutboundList, { type OutboundVoucher } from './OutboundList';

vi.mock('../../components/VoucherPrint02VT', () => ({
  default: () => null,
}));

/**
 * BA 2026-11-28: sửa lỗi "bấm 2 lần duyệt mới được" + cấp quyền Xác nhận cho
 * Giám đốc.
 *
 * 1) Nút hành động phải bị VÔ HIỆU HOÁ khi request đang bay (busyId) — chống
 *    double-click gửi 2 request (BE trả 409 OUTBOUND_NOT_DRAFT).
 * 2) Giám đốc (có outbound:confirm) phải thấy nút "Xác nhận" trên phiếu
 *    APPROVED — không cần chờ KTT/KHO bấm.
 * 3) Reload queue phải GỮ yêu cầu tải lại thay vì bỏ qua — nếu bỏ qua,
 *    danh sách giữ trạng thái cũ và nút "Duyệt" vẫn còn -> user bấm lần 2.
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

const approvedVoucher: OutboundVoucher = {
  ...draftVoucher,
  status: 'APPROVED',
};

const DIRECTOR_PERMS = [
  'outbound:view',
  'outbound:approve',
  'outbound:reject',
  'outbound:confirm',
];

describe('Nut hanh dong bi vo hieu hoa khi request dang bay (busyId)', () => {
  it('nut "Duyet" bi disabled + doi chu "Dang duyet..." khi busyId khop phieu', () => {
    render(
      <OutboundList
        vouchers={[draftVoucher]}
        permissions={DIRECTOR_PERMS}
        onApprove={() => {}}
        busyId={draftVoucher.id}
      />,
    );
    const button = screen.getByRole('button', { name: 'Đang duyệt...' });
    expect(button).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Duyệt' })).toBeNull();
  });

  it('nut "Xac nhan" bi disabled + doi chu "Dang xac nhan..." khi busyId khop phieu', () => {
    render(
      <OutboundList
        vouchers={[approvedVoucher]}
        permissions={DIRECTOR_PERMS}
        onConfirm={() => {}}
        busyId={approvedVoucher.id}
      />,
    );
    expect(screen.getByRole('button', { name: 'Đang xác nhận...' })).toBeDisabled();
  });

  it('busyId khac phieu -> nut van bam duoc (khong khoa nham loi)', () => {
    render(
      <OutboundList
        vouchers={[draftVoucher]}
        permissions={DIRECTOR_PERMS}
        onApprove={() => {}}
        busyId="v-khac"
      />,
    );
    expect(screen.getByRole('button', { name: 'Duyệt' })).not.toBeDisabled();
  });
});

describe('Giam doc duoc XAC NHAN (quyen outbound:confirm)', () => {
  it('Giam doc thay nut "Xac nhan" tren phieu da duyet', () => {
    render(
      <OutboundList
        vouchers={[approvedVoucher]}
        permissions={DIRECTOR_PERMS}
        onConfirm={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeInTheDocument();
  });

  it('bam nut "Xac nhan" -> goi onConfirm voi dung phieu', () => {
    const onConfirm = vi.fn();
    render(
      <OutboundList
        vouchers={[approvedVoucher]}
        permissions={DIRECTOR_PERMS}
        onConfirm={onConfirm}
      />,
    );
    screen.getByRole('button', { name: 'Xác nhận' }).click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0].id).toBe('v-1');
  });

  it('Giam doc KHONG co outbound:confirm -> khong thay nut "Xac nhan"', () => {
    render(
      <OutboundList
        vouchers={[approvedVoucher]}
        permissions={['outbound:view', 'outbound:approve']}
        onConfirm={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Xác nhận' })).toBeNull();
  });
});
