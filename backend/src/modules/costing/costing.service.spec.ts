import { CostingService } from './costing.service';

function prismaMock(opts: { inv?: any[]; tx?: any[]; mat?: any } = {}) {
  return {
    warehouse: { findFirst: jest.fn().mockResolvedValue(null) },
    inventory: {
      count: jest.fn().mockResolvedValue(opts.inv?.length ?? 0),
      findMany: jest.fn().mockResolvedValue(opts.inv ?? []),
    },
    inventoryTransaction: { findMany: jest.fn().mockResolvedValue(opts.tx ?? []) },
    material: {
      findFirst: jest.fn().mockResolvedValue(opts.mat ?? null),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

describe('CostingService (UC10 read-only, fail-safe)', () => {
  it('overview chi doc, khong ghi so', async () => {
    const prisma: any = prismaMock({
      inv: [
        {
          materialCode: 'N_A35',
          closingStock: '10.000',
          material: { code: 'N_A35', name: 'Vat tu A', unit: 'Cai' },
          warehouse: { warehouseCode: 'KCTY' },
        },
      ],
      tx: [{ materialCode: 'N_A35', unitPrice: '100.00', sourceType: 'GOODS_RECEIPT' }],
    });
    const svc = new CostingService(prisma);
    const res: any = await svc.overview({ id: 'u1' } as any, { page: 1, pageSize: 20 } as any);
    expect(res.items[0].lastUnitPrice).toBe('100.00');
    expect(res.items[0].stockValue).toBe('1000.00');
    expect(res.note).toMatch(/Chỉ đọc/);
  });

  it('preview tinh chenh lech nhung applied=false', async () => {
    const prisma: any = prismaMock({
      inv: [{ materialCode: 'N_A35', closingStock: '10.000' }],
      tx: [{ materialCode: 'N_A35', unitPrice: '100.00' }],
      mat: { code: 'N_A35', name: 'Vat tu A' },
    });
    const svc = new CostingService(prisma);
    const res: any = await svc.preview(
      { id: 'u1' } as any,
      { materialCode: 'N_A35', newUnitPrice: '120.00' } as any,
    );
    expect(res.deltaPerUnit).toBe('20.00');
    expect(res.totalImpact).toBe('200.00');
    expect(res.applied).toBe(false);
  });

  it('preview tu choi don gia sai dinh dang', async () => {
    const prisma: any = prismaMock();
    const svc = new CostingService(prisma);
    await expect(
      svc.preview({ id: 'u1' } as any, { materialCode: 'N_A35', newUnitPrice: 'abc' } as any),
    ).rejects.toMatchObject({ status: 400 });
  });
});
