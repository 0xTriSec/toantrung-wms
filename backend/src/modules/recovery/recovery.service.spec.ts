import { RecoveryService } from './recovery.service';

function prismaMock(rows: any[] = [], total = 0) {
  return {
    materialReturn: {
      count: jest.fn().mockResolvedValue(total),
      findMany: jest.fn().mockResolvedValue(rows),
      findUnique: jest.fn().mockResolvedValue(rows[0] ?? null),
    },
  };
}

function row() {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    returnNumber: 'TH-001',
    returnDate: new Date('2026-11-01T00:00:00.000Z'),
    status: 'PENDING_PROCESSING',
    note: null,
    returnWarehouse: { warehouseCode: 'THUHOI', warehouseName: 'Kho thu hoi' },
    project: { code: 'CT01', name: 'Cong trinh 01' },
    details: [
      {
        materialCode: 'R_VT01',
        reconciliationQuantity: '10.000',
        materialCondition: 'TOT',
        note: null,
        material: { name: 'Vat tu thu hoi', unit: 'Cai' },
        batch: { batchCode: 'LO1' },
      },
    ],
  };
}

describe('RecoveryService (UC07 read-only)', () => {
  it('list tra ve page + item co quantity 3 so le', async () => {
    const prisma: any = prismaMock([row()], 1);
    const svc = new RecoveryService(prisma);
    const res: any = await svc.list({ id: 'u1' } as any, { page: 1, pageSize: 20 } as any);
    expect(res.total).toBe(1);
    expect(res.items[0].lines[0].quantity).toBe('10.000');
    expect(res.items[0].warehouseCode).toBe('THUHOI');
  });

  it('findOne 404 khi khong co phieu', async () => {
    const prisma: any = {
      materialReturn: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const svc = new RecoveryService(prisma);
    await expect(
      svc.findOne({ id: 'u1' } as any, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('summary khong throw khi DB trong', async () => {
    const prisma: any = prismaMock([], 0);
    const svc = new RecoveryService(prisma);
    const res = await svc.summary({ id: 'u1' } as any);
    expect(res.total).toBe(0);
    expect(res.recent).toEqual([]);
  });
});
