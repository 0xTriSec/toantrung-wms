import 'reflect-metadata';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import type { InternalNotificationService } from '../internal-notification/internal-notification.service';
import { OutboundVoucherService } from './outbound-voucher.service';
import type { OutboundAdapters, OutboundDocument } from './outbound-voucher.ports';

/**
 * Giai đoạn 2 (BA 2026-11-28): GIÁM ĐỐC xác nhận phiếu xuất được duyệt.
 *
 * Bối cảnh:
 * - Trước đây DIRECTOR chỉ có outbound:approve + outbound:reject, KHÔNG có
 *   outbound:confirm -> Giám đốc duyệt xong phiếu rơi vào APPROVED và phải
 *   nhờ KTT/KHO bấm "Xác nhận" mới ghi sổ tồn kho.
 * - Yêu cầu BA: "giám đốc vẫn có thể bấm xác nhận và duyệt như bên kế toán".
 *
 * Ràng buộc kiểm tra ở tầng service:
 * - DIRECTOR có `outbound:confirm` -> được confirm phiếu đã APPROVED.
 * - Phiếu đã duyệt bởi KTT vẫn confirm được bởi Giám đốc (song duyệt).
 * - Confirm là idempotent: confirm lần 2 trả về nguyên trạng thái, KHÔNG
 *   ghi sổ tồn kho 2 lần.
 * - Phiếu CHƯA duyệt -> 409 OUTBOUND_NOT_APPROVED.
 * - Thiếu quyền -> 403 trước khi đụng DB.
 */
const director = {
  id: 'director-1',
  role: 'DIRECTOR',
  mustChangePassword: false,
  permissions: [
    'outbound:view',
    'outbound:approve',
    'outbound:reject',
    'outbound:confirm',
  ],
} as AuthUser;

const directorNoConfirm = {
  id: 'director-1',
  role: 'DIRECTOR',
  mustChangePassword: false,
  permissions: ['outbound:view', 'outbound:approve', 'outbound:reject'],
} as AuthUser;

const accountant = {
  id: 'accountant-1',
  role: 'GENERAL_ACCOUNTANT',
  mustChangePassword: false,
  permissions: ['outbound:view', 'outbound:create', 'outbound:confirm'],
} as AuthUser;

/**
 * Fixture cho phiếu đã APPROVED.
 *
 * @param status      trạng thái phiếu
 * @param approvedById ai duyệt (null = chưa duyệt)
 */
function fixture(
  status = 'APPROVED',
  approvedById: string | null = 'director-1',
) {
  const record = {
    id: 'doc-confirm',
    issueNumber: 'PX2026000029',
    recipientId: null,
    issueDate: new Date('2026-11-08T00:00:00Z'),
    warehouseId: 'wh-1',
    projectId: null,
    createdAt: new Date('2026-11-08T00:00:00Z'),
    createdById: 'accountant-1',
    approvedById,
    approvedAt: approvedById ? new Date('2026-11-09T00:00:00Z') : null,
    approvalDigest: approvedById ? 'digest-abc' : null,
    cancelReason: null,
    rejectedReason: null,
    status,
    version: 4,
    details: [
      {
        id: 'line-1',
        materialCode: 'TEST-M',
        batchId: null,
        quantity: { toFixed: () => '2.125', toString: () => '2.125' },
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
    // Policy: xác minh duyệt — với vai trò DIRECTOR/KTT và digest khớp.
    account: {
      findUnique: jest.fn().mockImplementation(async () => ({
        id: approvedById,
        status: 'ACTIVE',
        role: {
          code: approvedById === 'director-1' ? 'DIRECTOR' : 'GENERAL_ACCOUNTANT',
          permissions: [
            { permission: { code: 'outbound:approve' } },
            { permission: { code: 'outbound:confirm' } },
          ],
        },
      })),
    },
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
    policy: {
      canConfirm: jest.fn().mockResolvedValue(true),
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

describe('OutboundVoucherService — Giám đốc xác nhận & duyệt idempotent', () => {
  it('Giám đốc (có outbound:confirm) xác nhận được phiếu đã duyệt', async () => {
    const f = fixture('APPROVED');
    await f.service.confirm(director, f.record.id);
    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
  });

  it('Giám đốc xác nhận được phiếu do KẾ TOÁN duyệt (không cần KTT bấm)', async () => {
    const f = fixture('APPROVED', 'accountant-1');
    await f.service.confirm(director, f.record.id);
    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
  });

  it('Giám đốc thiếu outbound:confirm -> 403 trước khi đụng DB', async () => {
    const f = fixture('APPROVED');
    await expect(
      f.service.confirm(directorNoConfirm, f.record.id),
    ).rejects.toMatchObject({ status: 403 });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
  });

  it('phiếu CHƯA duyệt -> 409 OUTBOUND_NOT_APPROVED, không ghi sổ tồn kho', async () => {
    const f = fixture('DRAFT', null);
    await expect(
      f.service.confirm(director, f.record.id),
    ).rejects.toMatchObject({
      response: { code: 'OUTBOUND_NOT_APPROVED' },
    });
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
  });

  it('xác nhận lần 2 là idempotent: KHÔNG ghi sổ tồn kho 2 lần', async () => {
    const f = fixture('APPROVED');
    await f.service.confirm(director, f.record.id);
    // Lần 2: phiếu đã CONFIRMED -> trả về nguyên trạng thái, không postOutbound.
    const second = await f.service.confirm(director, f.record.id);
    expect(second.status).toBe('CONFIRMED');
    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
  });

  it('KTT (không có outbound:approve) vẫn confirm được phiếu GĐ duyệt', async () => {
    const f = fixture('APPROVED', 'director-1');
    await f.service.confirm(accountant, f.record.id);
    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
  });
});

describe('OutboundVoucherService.approve — idempotent (bấm Duyệt 2 lần)', () => {
  it('bấm Duyệt lần 2 khi CHÍNH MÌNH đã duyệt -> trả về nguyên trạng thái, KHÔNG 409', async () => {
    const f = fixture('APPROVED', 'director-1');
    const result = await f.service.approve(director, f.record.id);
    expect(result.status).toBe('APPROVED');
    // Không ghi audit lần 2 (idempotent, không nhân bản vết duyệt).
    expect(f.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('phiếu APPROVED do NGƯỜI KHÁC duyệt -> vẫn 409 OUTBOUND_NOT_DRAFT', async () => {
    const f = fixture('APPROVED', 'accountant-1');
    await expect(f.service.approve(director, f.record.id)).rejects.toMatchObject({
      response: { code: 'OUTBOUND_NOT_DRAFT' },
    });
  });
});
