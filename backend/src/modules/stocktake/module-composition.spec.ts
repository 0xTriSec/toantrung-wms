import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../common/prisma.service';
import { InventoryCoreService } from '../inventory-core';
import type { AuthUser } from '../../common/current-user.decorator';
import { StocktakeModule } from './stocktake.module';
import { StocktakeService } from './stocktake.service';
import { StocktakeController } from './stocktake.controller';
import { StocktakeCatalogAdapter } from './prisma-catalog.adapter';
import { STOCKTAKE_ADAPTERS } from './stocktake.ports';

// Test doubles only; no runtime adapter or database connection.
const catalog = {
  validateWarehouse: jest.fn(),
  validateLine: jest.fn(),
  validateProject: jest.fn(),
};

describe('Stocktake module composition without a database', () => {
  it('registers unconfigured module without fake adapters; reads work and writes fail before DB access', async () => {
    const tx = {
      stockTakeNote: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const transaction = jest.fn(async (work) => work(tx));
    const module = await Test.createTestingModule({
      imports: [StocktakeModule.unconfigured()],
    })
      .overrideProvider(PrismaService)
      .useValue({ $transaction: transaction })
      .compile();
    try {
      const service = module.get(StocktakeService);
      const actor = {
        id: 'test-actor',
        role: 'WAREHOUSE_ACCOUNTANT',
        mustChangePassword: false,
        permissions: ['stocktake:manage'],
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
          stockTakeNumber: 'TEST',
          stockTakePeriod: 'TEST',
          stockTakeDate: '2026-11-08',
          lines: [{ materialCode: 'TEST-M' }],
        }),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        service.recordCounts(actor, warehouseId, {
          lines: [{ detailId: warehouseId, actualQuantity: '0' }],
        }),
      ).rejects.toMatchObject({
        status: 503,
        response: { code: 'STOCKTAKE_ADAPTERS_UNAVAILABLE' },
      });

      expect(transaction).not.toHaveBeenCalled();
    } finally {
      await module.close();
    }
  });

  it('resolves service/controller with explicit catalog adapter', async () => {
    const module = await Test.createTestingModule({
      imports: [
        StocktakeModule.registerAsync({ useFactory: () => ({ catalog }) }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    try {
      expect(module.get(StocktakeService)).toBeInstanceOf(StocktakeService);
      expect(module.get(StocktakeController)).toBeInstanceOf(
        StocktakeController,
      );
      expect(module.get(InventoryCoreService)).toBeInstanceOf(
        InventoryCoreService,
      );
    } finally {
      await module.close();
    }
  });

  it('injects the Nest-managed catalog provider into the adapter factory', async () => {
    const module = await Test.createTestingModule({
      imports: [
        StocktakeModule.registerAsync({
          providers: [StocktakeCatalogAdapter],
          inject: [StocktakeCatalogAdapter],
          useFactory: (catalog: StocktakeCatalogAdapter) => ({ catalog }),
        }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    try {
      const catalog = module.get(StocktakeCatalogAdapter);
      expect(catalog).toBeInstanceOf(StocktakeCatalogAdapter);
      expect(module.get(STOCKTAKE_ADAPTERS).catalog).toBe(catalog);
    } finally {
      await module.close();
    }
  });

  it('rejects incomplete stocktake adapter at composition time', async () => {
    await expect(
      Test.createTestingModule({
        imports: [
          StocktakeModule.registerAsync({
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
