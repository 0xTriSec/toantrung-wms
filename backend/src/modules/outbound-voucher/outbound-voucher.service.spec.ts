import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import type { InternalNotificationService } from '../internal-notification/internal-notification.service';
import { OutboundVoucherService } from './outbound-voucher.service';
import type {
  OutboundAdapters,
  OutboundDocument,
} from './outbound-voucher.ports';

const warehouseId = '10000000-0000-4000-8000-000000000001';
const projectId = '10000000-0000-4000-8000-000000000002';
const actor = {
  id: 'account-test',
  role: 'WAREHOUSE_ACCOUNTANT',
  mustChangePassword: false,
  permissions: ['outbound:create', 'outbound:view', 'outbound:confirm'],
} as AuthUser;
const draft = {
  recipientId: warehouseId,
  issueDate: '2026-11-08',
  warehouseId,
  projectId,
  lines: [{ materialCode: 'TEST-M', quantity: '2.125' }],
};

function fixture() {
  const record = {
    id: 'document-test',
    issueNumber: null,
    warehouseId,
    projectId,
    createdAt: new Date('2026-11-08T00:00:00Z'),
    createdById: actor.id,
    approvedById: 'director-test',
    approvedAt: new Date('2026-11-08T01:00:00Z'),
    status: 'APPROVED',
    details: [
      {
        id: 'line-test',
        materialCode: 'TEST-M',
        batchId: null,
        quantity: new Prisma.Decimal('2.125'),
      },
    ],
  } as OutboundDocument;
  const tx = {
    // Sinh số phiếu từ sequence PostgreSQL (`next_goods_issue_number()`).
    $queryRaw: jest
      .fn()
      .mockResolvedValue([{ issueNumber: 'PX2026000001' }]),
    goodsIssueNote: {
      create: jest
        .fn()
        .mockImplementation(async () => ({ ...record, status: 'DRAFT' })),
      findUnique: jest.fn().mockImplementation(async () => record),
      findFirst: jest.fn().mockImplementation(async () => record),
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockImplementation(async () => [record]),
      update: jest
        .fn()
        .mockImplementation(async ({ data }) => Object.assign(record, data)),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-test' }),
    },
  };
  // This mock serializes transactions to model a row lock. It is not proof of
  // PostgreSQL locking/rollback semantics; those require an authorized test DB.
  let queue = Promise.resolve();
  const prisma = {
    goodsIssueNote: tx.goodsIssueNote,
    $transaction: jest.fn((work: (value: typeof tx) => Promise<unknown>) => {
      const run = queue.then(async () => {
        const prior = record.status;
        try {
          return await work(tx);
        } catch (error) {
          record.status = prior;
          throw error;
        }
      });
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    }),
  };
  const catalog = {
    validateRecipient: jest.fn().mockResolvedValue(undefined),
    validateWarehouse: jest.fn().mockResolvedValue(undefined),
    validateLine: jest.fn().mockResolvedValue(undefined),
    validateProject: jest.fn().mockResolvedValue(undefined),
  };
  const policy = { canConfirm: jest.fn().mockResolvedValue(true) };
  const adapters: OutboundAdapters = { catalog, policy };
  const inventory = { postOutbound: jest.fn().mockResolvedValue(undefined) };
  const notifier = {
    notifyOutboundRejected: jest.fn().mockResolvedValue(undefined),
  } as unknown as InternalNotificationService;
  const service = new OutboundVoucherService(
    prisma as unknown as PrismaService,
    inventory as unknown as InventoryCoreService,
    notifier,
    adapters,
  );
  return { record, tx, prisma, catalog, policy, inventory, service, adapters, notifier };
}

describe('OutboundVoucherService', () => {
  it.each([null, undefined, [], 'invalid'])(
    'denies malformed sales scope %p instead of querying without a filter',
    async (scope) => {
      const f = fixture();
      f.adapters.policy!.salesReadScope = jest.fn().mockResolvedValue(scope);
      await expect(
        f.service.list({ ...actor, role: 'SALES' }, {} as any),
      ).rejects.toMatchObject({ status: 403 });
      expect(f.prisma.$transaction).not.toHaveBeenCalled();
    },
  );
  it.each(['approved', 1, {}])(
    'requires literal true from approval adapter, rejects %p',
    async (approval) => {
      const f = fixture();
      f.policy.canConfirm.mockResolvedValue(approval);
      await expect(f.service.confirm(actor, f.record.id)).rejects.toMatchObject(
        {
          response: { code: 'APPROVAL_UNVERIFIED' },
        },
      );
      expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    },
  );
  it('creates a draft with server actor; no stock posting or client approval', async () => {
    const f = fixture();
    expect((await f.service.create(actor, draft)).status).toBe('DRAFT');
    expect(f.tx.goodsIssueNote.create.mock.calls[0][0].data).toMatchObject({
      status: 'DRAFT',
      createdById: actor.id,
      // Số phiếu do server sinh, không do client khai báo.
      issueNumber: 'PX2026000001',
      version: 1,
    });
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
  });
  it.each(['0', '-1', '0.000', '1.0001', '1000000000000000', '1e3'])(
    'rejects quantity %s',
    async (value) => {
      const f = fixture();
      await expect(
        f.service.create(actor, {
          ...draft,
          lines: [{ materialCode: 'TEST-M', quantity: value }],
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(f.prisma.$transaction).not.toHaveBeenCalled();
    },
  );
  it.each(['validateWarehouse', 'validateLine', 'validateProject'] as const)(
    'propagates invalid catalog reference: %s',
    async (method) => {
      const f = fixture();
      f.catalog[method].mockRejectedValue(
        new ConflictException('invalid reference'),
      );
      await expect(f.service.create(actor, draft)).rejects.toThrow(
        'invalid reference',
      );
      expect(f.tx.goodsIssueNote.create).not.toHaveBeenCalled();
    },
  );
  it('passes batch/material to catalog validation', async () => {
    const f = fixture();
    f.catalog.validateLine.mockRejectedValue(
      new ConflictException('INVALID_BATCH'),
    );
    await expect(
      f.service.create(actor, {
        ...draft,
        lines: [{ ...draft.lines[0], batchId: warehouseId }],
      }),
    ).rejects.toThrow('INVALID_BATCH');
    expect(f.catalog.validateLine).toHaveBeenCalledWith(
      f.tx,
      'TEST-M',
      warehouseId,
    );
  });
  it.each(['approvedById', 'status', 'userId', 'recipientCode', 'issueDate'])(
    'rejects unsupported/client-controlled field %s',
    async (field) => {
      const f = fixture();
      await expect(
        f.service.create(actor, { ...draft, [field]: 'fake' }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );
  it('blocks unapproved documents', async () => {
    const f = fixture();
    f.record.status = 'DRAFT';
    await expect(f.service.confirm(actor, f.record.id)).rejects.toMatchObject({
      response: { code: 'OUTBOUND_NOT_APPROVED' },
    });
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
  });
  it.each([false, undefined])(
    'fails closed without verified approval/recipient: %s',
    async (result) => {
      const f = fixture();
      if (result === undefined) f.adapters.policy = undefined;
      else f.policy.canConfirm.mockResolvedValue(false);
      await expect(f.service.confirm(actor, f.record.id)).rejects.toMatchObject(
        { response: { code: 'APPROVAL_UNVERIFIED' } },
      );
      expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    },
  );
  it('shares Prisma transaction with core and uses stable source line keys', async () => {
    const f = fixture();
    await f.service.confirm(actor, f.record.id);
    expect(f.inventory.postOutbound).toHaveBeenCalledWith(
      { context: f.tx },
      expect.objectContaining({
        sourceId: f.record.id,
        sourceType: 'OUTBOUND_VOUCHER',
        performedById: actor.id,
        lines: [
          {
            lineKey: 'line-test',
            materialId: 'TEST-M',
            lotId: null,
            quantity: '2.125',
          },
        ],
      }),
    );
    expect(f.record.status).toBe('CONFIRMED');
  });
  it('does not post twice on sequential confirmation', async () => {
    const f = fixture();
    await f.service.confirm(actor, f.record.id);
    await f.service.confirm(actor, f.record.id);
    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
  });
  it('serializes two confirmations under mocked transaction locking', async () => {
    const f = fixture();
    await Promise.all([
      f.service.confirm(actor, f.record.id),
      f.service.confirm(actor, f.record.id),
    ]);
    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
    expect(f.tx.$queryRaw).toHaveBeenCalledTimes(2);
  });
  it('does not confirm when core reports insufficient stock', async () => {
    const f = fixture();
    f.inventory.postOutbound.mockRejectedValue(
      new ConflictException({ code: 'INSUFFICIENT_STOCK' }),
    );
    await expect(f.service.confirm(actor, f.record.id)).rejects.toMatchObject({
      response: { code: 'INSUFFICIENT_STOCK' },
    });
    expect(f.tx.goodsIssueNote.update).not.toHaveBeenCalled();
    expect(f.record.status).toBe('APPROVED');
  });
  it('propagates core failure out of the transaction for rollback', async () => {
    const f = fixture();
    f.inventory.postOutbound.mockRejectedValue(new Error('test failure'));
    await expect(f.service.confirm(actor, f.record.id)).rejects.toThrow(
      'test failure',
    );
    expect(f.record.status).toBe('APPROVED');
  });
  it('propagates document update failure; does not catch it inside the transaction', async () => {
    const f = fixture();
    f.tx.goodsIssueNote.update.mockRejectedValue(new Error('write failure'));
    await expect(f.service.confirm(actor, f.record.id)).rejects.toThrow(
      'write failure',
    );
    expect(f.record.status).toBe('APPROVED');
  });
  it('rejects missing permissions before DB work', async () => {
    const f = fixture();
    const noPermission = { ...actor, permissions: [] };
    await expect(f.service.create(noPermission, draft)).rejects.toMatchObject({
      status: 403,
    });
    await expect(f.service.confirm(noPermission, 'test')).rejects.toMatchObject(
      { status: 403 },
    );
    await expect(f.service.list(noPermission, {} as any)).rejects.toMatchObject(
      { status: 403 },
    );
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });
  it('denies sales reads until explicit scope exists', async () => {
    const f = fixture();
    await expect(
      f.service.get({ ...actor, role: 'SALES' }, 'test'),
    ).rejects.toMatchObject({ status: 403 });
    expect(f.tx.goodsIssueNote.findFirst).not.toHaveBeenCalled();
  });
  it('applies sales scope with AND on detail queries', async () => {
    const f = fixture();
    f.adapters.policy!.salesReadScope = jest
      .fn()
      .mockResolvedValue({ projectId });
    await f.service.get({ ...actor, role: 'SALES' }, f.record.id);
    expect(f.tx.goodsIssueNote.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ projectId }, { id: f.record.id }] },
      }),
    );
  });
  it('paginates without exposing prices and validates query', async () => {
    const f = fixture();
    const response = await f.service.list(actor, {} as any);
    expect(response).toMatchObject({ total: 1, page: 1, pageSize: 20 });
    expect(response.items[0]).not.toHaveProperty('totalAmount');
    await expect(
      f.service.list(actor, { page: 0 } as any),
    ).rejects.toMatchObject({ status: 400 });
  });
});
