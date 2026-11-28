import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import type { InternalNotificationService } from '../internal-notification/internal-notification.service';
import { OutboundVoucherService } from './outbound-voucher.service';

const actor = {
  id: 'account-sales-red',
  role: 'SALES',
  mustChangePassword: false,
  permissions: ['outbound:view'],
} as AuthUser;

function fixtureWithNames() {
  const record: any = {
    id: 'doc-sales-names',
    issueNumber: 'PX2026000999',
    recipientId: 'rec-1',
    issueDate: new Date('2026-11-10'),
    createdAt: new Date('2026-11-10T00:00:00Z'),
    warehouseId: 'wh-1',
    warehouse: { id: 'wh-1', warehouseCode: 'KCTY', warehouseName: 'Kho cong ty' },
    projectId: 'prj-1',
    project: { id: 'prj-1', code: 'CT-01', name: 'Cong trinh 01' },
    recipient: { id: 'rec-1', code: 'KH001', name: 'Khach hang 01' },
    status: 'APPROVED',
    createdById: 'creator-1',
    approvedById: 'approver-1',
    approvedAt: new Date('2026-11-10T01:00:00Z'),
    cancelReason: null,
    version: 1,
    details: [
      {
        id: 'line-1',
        materialCode: 'VT020',
        batchId: null,
        quantity: new Prisma.Decimal('2.000'),
        material: { code: 'VT020', name: 'Vat tu 020', unit: 'cai', category: 'NHOM-A' },
      },
    ],
  };
  const tx: any = {
    goodsIssueNote: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockImplementation(async () => [record]),
      findFirst: jest.fn().mockImplementation(async () => record),
    },
  };
  const prisma = {
    goodsIssueNote: tx.goodsIssueNote,
    $transaction: jest.fn((work: any) => work(tx)),
  };
  const adapters: any = {
    catalog: {},
    policy: { salesReadScope: jest.fn().mockResolvedValue({ status: { in: ['APPROVED', 'CONFIRMED'] } }) },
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
  return { service, tx };
}

describe('G2 RED — SALES list/get hien thi ten ma khong can catalog:view (additive)', () => {
  it('list tra ve ten vat tu / ten doi tuong nhan / ma cong trinh tu chinh phieu xuat', async () => {
    const { service } = fixtureWithNames();
    const res: any = await service.list(actor, { page: 1, pageSize: 20 } as any);
    expect(res.items).toHaveLength(1);
    // Ten vat tu doc tu phieu, khong can goi /materials
    expect(res.items[0].lines[0].materialName).toBe('Vat tu 020');
    // Doi tuong nhan + cong trinh doc tu phieu
    expect(res.items[0].recipientName).toBe('Khach hang 01');
    expect(res.items[0].projectCode).toBe('CT-01');
  });

  it('get tra ve day du ten hien thi cho vai tro chi co outbound:view', async () => {
    const { service } = fixtureWithNames();
    const res: any = await service.get(actor, 'doc-sales-names');
    expect(res.lines[0].materialName).toBe('Vat tu 020');
    expect(res.recipientName).toBe('Khach hang 01');
    expect(res.projectCode).toBe('CT-01');
  });
});
