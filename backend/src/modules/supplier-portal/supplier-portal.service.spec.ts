import { SupplierPortalService } from './supplier-portal.service';
import type { AuthUser } from '../../common/current-user.decorator';

function user(partnerId: string | null, role = 'SUPPLIER'): AuthUser {
  return {
    id: 'u1',
    username: 'ncc-abc01',
    fullName: 'NCC ABC',
    role,
    partnerId,
    permissions: ['supplier-order:view-own'],
    mustChangePassword: false,
  };
}

/**
 * Cổng NCC: kho gửi đơn (DRAFT -> ORDERED), NCC tự xác nhận + giao hàng
 * (ORDERED -> DELIVERING), kho kiểm nhận tại kho (DELIVERING -> CONFIRMED).
 * - Không partnerId -> danh sách rỗng (không 500, không lộ).
 * - Vai trò khác -> 403 ở list/summary, 404 ở chi tiết/deliver.
 * - Đơn DRAFT không bao giờ xuất hiện (ẩn nháp nội bộ, chỉ ORDERED trở đi).
 */
describe('SupplierPortalService (GĐ3 read-only scope)', () => {
  const prisma: any = {
    supplier: { findFirst: jest.fn() },
    goodsReceiptNote: { count: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new SupplierPortalService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('không partnerId -> list rỗng, không gọi goodsReceiptNote', async () => {
    const res = await service.list(user(null), { page: 1, pageSize: 20 } as any);
    expect(res).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    expect(prisma.goodsReceiptNote.count).not.toHaveBeenCalled();
  });

  it('vai trò nội bộ -> list 403 (dù có partnerId lẻ)', async () => {
    await expect(
      service.list(user('KH0012', 'GENERAL_ACCOUNTANT'), { page: 1, pageSize: 20 } as any),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('vai trò nội bộ -> chi tiết 404 (tránh lộ tồn tại)', async () => {
    await expect(
      service.findOne(user('KH0012', 'WAREHOUSE_ACCOUNTANT'), '11111111-1111-4111-8111-111111111111'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('pageSize > 50 bị chặn tối đa 50 (chống quét)', async () => {
    prisma.supplier.findFirst.mockResolvedValue({ id: 'sup-abc' });
    prisma.$transaction.mockResolvedValue([0, []]);
    const res = await service.list(user('KH0012'), { page: 1, pageSize: 1000 } as any);
    expect(res.pageSize).toBe(50);
  });

  it('ngày sai định dạng -> 400, không lộ stack', async () => {
    prisma.supplier.findFirst.mockResolvedValue({ id: 'sup-abc' });
    await expect(
      service.list(user('KH0012'), { page: 1, pageSize: 20, from: 'khong-phai-ngay' } as any),
    ).rejects.toMatchObject({ status: 400 });
  });
});
