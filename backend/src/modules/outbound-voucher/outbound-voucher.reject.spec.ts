import 'reflect-metadata';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import type { InternalNotificationService } from '../internal-notification/internal-notification.service';
import { OutboundVoucherService } from './outbound-voucher.service';
import type { OutboundAdapters, OutboundDocument } from './outbound-voucher.ports';

/**
 * Giai đoạn 2 (P0.1): Giám đốc TỪ CHỐI phiếu xuất.
 *
 * Ràng buộc được kiểm tra ở tầng service (fail-closed):
 * - Chỉ DIRECTOR có quyền `outbound:reject`.
 * - Chỉ từ chối được phiếu DRAFT.
 * - Lý do bắt buộc (>= 5 ký tự).
 * - Khóa lạc quan `version` chặn ghi đè.
 * - Ghi audit `OUTBOUND_REJECT` + báo chuông realtime tới KTT/KHO.
 */
const director = {
  id: 'director-1',
  role: 'DIRECTOR',
  mustChangePassword: false,
  permissions: ['outbound:view', 'outbound:approve', 'outbound:reject'],
} as AuthUser;

const accountant = {
  id: 'accountant-1',
  role: 'GENERAL_ACCOUNTANT',
  mustChangePassword: false,
  permissions: ['outbound:view', 'outbound:create', 'outbound:approve'],
} as AuthUser;

function fixture(status = 'DRAFT') {
  const record = {
    id: 'doc-reject',
    issueNumber: 'PX2026000009',
    recipientId: null,
    issueDate: new Date('2026-11-08T00:00:00Z'),
    warehouseId: 'wh-1',
    projectId: null,
    createdAt: new Date('2026-11-08T00:00:00Z'),
    createdById: 'accountant-1',
    approvedById: null,
    approvedAt: null,
    cancelReason: null,
    rejectedReason: null,
    status,
    version: 3,
    details: [
      {
        id: 'line-1',
        materialCode: 'TEST-M',
        batchId: null,
        quantity: { toFixed: () => '2.125' },
      },
    ],
  } as unknown as OutboundDocument;

  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: record.id }]),
    goodsIssueNote: {
      findUnique: jest.fn().mockImplementation(async () => record),
      findUniqueOrThrow: jest.fn().mockImplementation(async () => record),
      updateMany: jest.fn().mockImplementation(async ({ data }: any) => {
        Object.assign(record, data);
        return { count: 1 };
      }),
      update: jest.fn().mockImplementation(async ({ data }: any) => {
        Object.assign(record, data);
        return record;
      }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    inventoryTransaction: { count: jest.fn().mockResolvedValue(0) },
  };

  const prisma = {
    $transaction: jest.fn(async (work: (value: typeof tx) => Promise<unknown>) =>
      work(tx),
    ),
  };
  const adapters: OutboundAdapters = {
    catalog: {
      validateRecipient: jest.fn(),
      validateWarehouse: jest.fn(),
      validateLine: jest.fn(),
      validateProject: jest.fn(),
    } as any,
  };
  const inventory = { postOutbound: jest.fn() };
  const notifier = {
    notifyOutboundRejected: jest.fn().mockResolvedValue(undefined),
  } as unknown as InternalNotificationService;

  const service = new OutboundVoucherService(
    prisma as unknown as PrismaService,
    inventory as unknown as InventoryCoreService,
    notifier,
    adapters,
  );
  return { record, tx, prisma, inventory, notifier, service };
}

describe('OutboundVoucherService.reject — Giai đoạn 2 (P0.1)', () => {
  it('Giám đốc từ chối phiếu nháp: chuyển REJECTED + lưu lý do + tăng version', async () => {
    const f = fixture('DRAFT');
    const result = await f.service.reject(director, f.record.id, {
      rejectReason: 'Số lượng vượt quá biên bản kiểm kê',
      version: 3,
    });

    expect(result.status).toBe('REJECTED');
    expect(result.rejectedReason).toBe('Số lượng vượt quá biên bản kiểm kê');
    expect(result.version).toBe(4);
    expect(f.tx.goodsIssueNote.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: f.record.id, status: 'DRAFT', version: 3 },
        data: expect.objectContaining({
          status: 'REJECTED',
          rejectedReason: 'Số lượng vượt quá biên bản kiểm kê',
        }),
      }),
    );
    // Không đụng tồn kho.
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
  });

  it('ghi audit OUTBOUND_REJECT kèm lý do từ chối', async () => {
    const f = fixture('DRAFT');
    await f.service.reject(director, f.record.id, {
      rejectReason: 'Chưa đúng công trình nhận',
      version: 3,
    });
    expect(f.tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'OUTBOUND_REJECT',
          entity: 'outbound-voucher',
          entityId: f.record.id,
          actorId: director.id,
        }),
      }),
    );
  });

  it('báo chuông realtime cho KTT + KHO kèm lý do từ chối', async () => {
    const f = fixture('DRAFT');
    await f.service.reject(director, f.record.id, {
      rejectReason: 'Sai đối tượng nhận',
      version: 3,
    });
    expect(f.notifier.notifyOutboundRejected).toHaveBeenCalledWith({
      actorId: director.id,
      voucherId: f.record.id,
      voucherNumber: 'PX2026000009',
      reason: 'Sai đối tượng nhận',
      // Thông báo phải ghi trong CÙNG transaction với việc chuyển trạng thái.
      client: f.tx,
    });
  });

  it('từ chối phiếu KHÔNG phải DRAFT -> 409 OUTBOUND_NOT_DRAFT', async () => {
    const f = fixture('APPROVED');
    await expect(
      f.service.reject(director, f.record.id, {
        rejectReason: 'Lý do hợp lệ',
        version: 3,
      }),
    ).rejects.toMatchObject({
      response: { code: 'OUTBOUND_NOT_DRAFT' },
    });
    expect(f.tx.goodsIssueNote.updateMany).not.toHaveBeenCalled();
    expect(f.notifier.notifyOutboundRejected).not.toHaveBeenCalled();
  });

  it('Kế toán tổng hợp (không có outbound:reject) -> 403, không ghi gì', async () => {
    const f = fixture('DRAFT');
    await expect(
      f.service.reject(accountant, f.record.id, {
        rejectReason: 'Lý do hợp lệ',
        version: 3,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('Giám đốc thiếu quyền outbound:reject -> 403 trước khi đụng DB', async () => {
    const f = fixture('DRAFT');
    const noPerm = { ...director, permissions: ['outbound:view'] } as AuthUser;
    await expect(
      f.service.reject(noPerm, f.record.id, {
        rejectReason: 'Lý do hợp lệ',
        version: 3,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('lý do từ chối quá ngắn -> 400, không ghi gì', async () => {
    const f = fixture('DRAFT');
    await expect(
      f.service.reject(director, f.record.id, {
        rejectReason: 'abc',
        version: 3,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('phiếu đã thay đổi (version lệch) -> 409 OUTBOUND_CHANGED', async () => {
    const f = fixture('DRAFT');
    await expect(
      f.service.reject(director, f.record.id, {
        rejectReason: 'Lý do hợp lệ',
        version: 99,
      }),
    ).rejects.toMatchObject({
      response: { code: 'OUTBOUND_CHANGED' },
    });
    expect(f.notifier.notifyOutboundRejected).not.toHaveBeenCalled();
  });

  it('lỗi ghi audit không làm hỏng nghiệp vụ từ chối (fail-safe)', async () => {
    const f = fixture('DRAFT');
    f.tx.auditLog.create.mockRejectedValue(new Error('audit down'));
    const result = await f.service.reject(director, f.record.id, {
      rejectReason: 'Lý do hợp lệ',
      version: 3,
    });
    expect(result.status).toBe('REJECTED');
  });
});
