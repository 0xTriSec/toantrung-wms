import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../common/prisma.service';
import { InventoryCoreService } from '../inventory-core';
import type { AuthUser } from '../../common/current-user.decorator';
import { OutboundVoucherModule } from './outbound-voucher.module';
import { OutboundVoucherService } from './outbound-voucher.service';
import { OutboundVoucherController } from './outbound-voucher.controller';
import { OutboundCatalogAdapter } from './prisma-catalog.adapter';
import { OutboundApprovalPolicy } from './outbound-approval.policy';
import { OUTBOUND_ADAPTERS } from './outbound-voucher.ports';

// Test doubles only; no runtime adapter or database connection.
const catalog = {
  validateRecipient: jest.fn().mockResolvedValue(undefined),
  validateWarehouse: jest.fn(),
  validateLine: jest.fn(),
  validateProject: jest.fn(),
};

describe('OutboundVoucher module composition without a database', () => {
  it.each([
    { salesReadScope: async () => ({}) },
    { canConfirm: true },
    { canConfirm: async () => true, salesReadScope: true },
  ])(
    'rejects malformed policy adapter before application startup: %p',
    async (policy) => {
      await expect(
        Test.createTestingModule({
          imports: [
            OutboundVoucherModule.registerAsync({
              useFactory: () => ({ catalog, policy: policy as any }),
            }),
          ],
        })
          .overrideProvider(PrismaService)
          .useValue({})
          .compile(),
      ).rejects.toThrow('Outbound policy requires canConfirm');
    },
  );

  it('registers unconfigured module without fake adapters; reads work and writes fail before DB access', async () => {
    const tx = {
      goodsIssueNote: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const transaction = jest.fn(async (work) => work(tx));
    const module = await Test.createTestingModule({
      imports: [OutboundVoucherModule.unconfigured()],
    })
      .overrideProvider(PrismaService)
      .useValue({ $transaction: transaction })
      .compile();
    try {
      const service = module.get(OutboundVoucherService);
      const actor = {
        id: 'test-actor',
        role: 'WAREHOUSE_ACCOUNTANT',
        mustChangePassword: false,
        permissions: ['outbound:view', 'outbound:create', 'outbound:confirm'],
      } as AuthUser;
      expect(await service.list(actor, {} as any)).toMatchObject({
        total: 0,
        items: [],
      });
      transaction.mockClear();
      const warehouseId = '10000000-0000-4000-8000-000000000001';

      await expect(
        service.create(actor, {
          warehouseId,
          recipientId: warehouseId,
          issueDate: '2026-11-08',
          lines: [{ materialCode: 'TEST-M', quantity: '1' }],
        }),
      ).rejects.toMatchObject({
        status: 503,
        response: { code: 'OUTBOUND_ADAPTERS_UNAVAILABLE' },
      });
      await expect(service.confirm(actor, warehouseId)).rejects.toMatchObject({
        status: 503,
      });
      await expect(
        service.confirm({ ...actor, permissions: [] }, warehouseId),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        service.list({ ...actor, role: 'SALES' }, {} as any),
      ).rejects.toMatchObject({ status: 403 });

      expect(transaction).not.toHaveBeenCalled();
    } finally {
      await module.close();
    }
  });

  it('resolves service/controller with explicit catalog adapter', async () => {
    const module = await Test.createTestingModule({
      imports: [
        OutboundVoucherModule.registerAsync({
          useFactory: () => ({ catalog }),
        }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    try {
      expect(module.get(OutboundVoucherService)).toBeInstanceOf(
        OutboundVoucherService,
      );
      expect(module.get(OutboundVoucherController)).toBeInstanceOf(
        OutboundVoucherController,
      );
      expect(module.get(InventoryCoreService)).toBeInstanceOf(
        InventoryCoreService,
      );
    } finally {
      await module.close();
    }
  });

  it('injects the Nest-managed catalog and policy into the adapter factory', async () => {
    const module = await Test.createTestingModule({
      imports: [
        OutboundVoucherModule.registerAsync({
          providers: [OutboundCatalogAdapter, OutboundApprovalPolicy],
          inject: [OutboundCatalogAdapter, OutboundApprovalPolicy],
          useFactory: (
            catalog: OutboundCatalogAdapter,
            policy: OutboundApprovalPolicy,
          ) => ({ catalog, policy }),
        }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    try {
      const adapters = module.get(OUTBOUND_ADAPTERS);
      expect(adapters.catalog).toBe(module.get(OutboundCatalogAdapter));
      expect(adapters.policy).toBe(module.get(OutboundApprovalPolicy));
      expect(adapters.catalog).toBeInstanceOf(OutboundCatalogAdapter);
      expect(adapters.policy).toBeInstanceOf(OutboundApprovalPolicy);
    } finally {
      await module.close();
    }
  });

  it('rejects a catalog without recipient validation before application startup', async () => {
    await expect(
      Test.createTestingModule({
        imports: [
          OutboundVoucherModule.registerAsync({
            useFactory: () => ({
              catalog: { ...catalog, validateRecipient: undefined } as any,
            }),
          }),
        ],
      })
        .overrideProvider(PrismaService)
        .useValue({})
        .compile(),
    ).rejects.toThrow('transaction-aware catalog adapter');
  });

  it('rejects incomplete outbound adapter at composition time', async () => {
    await expect(
      Test.createTestingModule({
        imports: [
          OutboundVoucherModule.registerAsync({
            useFactory: () => ({ catalog: {} as any }),
          }),
        ],
      })
        .overrideProvider(PrismaService)
        .useValue({})
        .compile(),
    ).rejects.toThrow('transaction-aware catalog adapter');
  });
});
