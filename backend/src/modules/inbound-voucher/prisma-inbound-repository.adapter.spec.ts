import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type { CreateInboundVoucherDto } from './inbound-voucher.dto';
import type { Transaction } from './inbound-voucher.ports';
import { InboundCatalogAdapter } from './prisma-catalog.adapter';
import { PrismaInboundRepositoryAdapter } from './prisma-inbound-repository.adapter';

const input: CreateInboundVoucherDto = {
  warehouseId: 'KHTP',
  supplierId: 'NCC_TEST',
  receivedDate: '2026-11-27',
  lines: [{ materialId: 'VT_TEST', lotId: 'LO_TEST', quantity: '10.125', unitPrice: '12500.50' }],
};

function receipt(receiptType: string | null) {
  return {
    id: 'receipt-test',
    warehouseId: 'warehouse-id',
    supplierId: 'supplier-id',
    projectId: null,
    receiptNumber: 'PNK_TEST',
    receiptType,
    receivedDate: new Date('2026-11-27T00:00:00.000Z'),
    createdAt: new Date('2026-11-27T03:00:00.000Z'),
    createdById: 'actor-id',
    confirmedById: null,
    confirmedAt: null,
    cancelReason: null,
    note: null,
    version: 1,
    status: 'DRAFT',
    warehouse: { warehouseCode: 'KHTP', warehouseName: 'Kho thành phẩm' },
    supplier: { code: 'NCC_TEST', name: 'Nhà cung cấp thử' },
    createdBy: { username: 'test-user', fullName: 'Người kiểm thử' },
    confirmedBy: null,
    details: [{
      id: 'line-id',
      materialCode: 'VT_TEST',
      batchId: 'batch-id',
      quantity: new Prisma.Decimal('10.125'),
      unitPrice: new Prisma.Decimal('12500.50'),
      material: { name: 'Vật tư thử', unit: 'Cái' },
      batch: { batchCode: 'LO_TEST' },
    }],
  };
}

type WriteArgs = { data: Record<string, unknown> };

describe('PrismaInboundRepositoryAdapter receipt type persistence', () => {
  let row: ReturnType<typeof receipt>;
  let repository: PrismaInboundRepositoryAdapter;
  let note: {
    create: jest.Mock;
    findUnique: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    updateMany: jest.Mock;
  };
  let catalog: {
    validateWarehouse: jest.Mock;
    validateSupplier: jest.Mock;
    validateProject: jest.Mock;
    validateLine: jest.Mock;
  };
  let tx: Transaction;

  beforeEach(() => {
    row = receipt('production');
    note = {
      create: jest.fn(({ data }: WriteArgs) => Promise.resolve({ ...row, receiptType: data.receiptType ?? null })),
      findUnique: jest.fn(() => Promise.resolve(row)),
      findUniqueOrThrow: jest.fn(() => Promise.resolve(row)),
      findMany: jest.fn(() => Promise.resolve([row])),
      count: jest.fn(() => Promise.resolve(1)),
      updateMany: jest.fn(({ data }: WriteArgs) => {
        row = { ...row, ...data };
        return Promise.resolve({ count: 1 });
      }),
    };
    const client = {
      goodsReceiptNote: note,
      goodsReceiptDetail: { deleteMany: jest.fn(), create: jest.fn() },
    };
    catalog = {
      validateWarehouse: jest.fn().mockResolvedValue('warehouse-id'),
      validateSupplier: jest.fn().mockResolvedValue('supplier-id'),
      validateProject: jest.fn(),
      validateLine: jest.fn().mockResolvedValue({ materialCode: 'VT_TEST', batchId: 'batch-id' }),
    };
    repository = new PrismaInboundRepositoryAdapter(
      client as unknown as PrismaService,
      catalog as unknown as InboundCatalogAdapter,
    );
    tx = { context: client as unknown as Prisma.TransactionClient };
  });

  it('saves the selected type with the original receipt dimensions and Decimal quantity', async () => {
    const result = await repository.create(tx, { ...input, receiptType: 'production' } as CreateInboundVoucherDto, { userId: 'actor-id' });
    expect(note.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        receiptType: 'production',
        warehouseId: 'warehouse-id',
        supplierId: 'supplier-id',
        receivedDate: new Date('2026-11-27T00:00:00.000Z'),
        details: { create: [expect.objectContaining({
          materialCode: 'VT_TEST',
          batchId: 'batch-id',
          quantity: new Prisma.Decimal('10.125'),
        })] },
      }),
    }));
    expect(result).toMatchObject({
      receiptType: 'production',
      warehouseCode: 'KHTP',
      receivedDate: '2026-11-27',
      lines: [{ materialId: 'VT_TEST', lotId: 'batch-id', lotCode: 'LO_TEST', quantity: '10.125' }],
    });
  });

  it('returns the saved type on detail and list without inferring it from the warehouse', async () => {
    note.findMany.mockResolvedValue([receipt('production'), { ...receipt('recovered'), id: 'second-receipt' }]);
    expect(await repository.get('receipt-test')).toMatchObject({ receiptType: 'production', warehouseCode: 'KHTP' });
    const page = await repository.list({ page: 1, pageSize: 20 });
    expect(page.items).toEqual([
      expect.objectContaining({ receiptType: 'production', warehouseCode: 'KHTP' }),
      expect.objectContaining({ receiptType: 'recovered', warehouseCode: 'KHTP' }),
    ]);
  });

  it('persists an explicitly changed receipt type when updating a draft', async () => {
    const result = await repository.replace(tx, 'receipt-test', 1, { ...input, receiptType: 'recovered' } as CreateInboundVoucherDto);
    expect(note.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ receiptType: 'recovered' }) }));
    expect(result).toMatchObject({ receiptType: 'recovered', version: 2, warehouseCode: 'KHTP' });
  });

  it('keeps the saved type when a legacy client updates without this field', async () => {
    const result = await repository.replace(tx, 'receipt-test', 1, input);
    const [{ data }] = note.updateMany.mock.calls[0] as [WriteArgs];
    expect(data).not.toHaveProperty('receiptType');
    expect(result).toMatchObject({ receiptType: 'production', version: 2 });
  });

  it('leaves the type unspecified for new legacy requests instead of defaulting to purchase', async () => {
    const result = await repository.create(tx, input, { userId: 'actor-id' });
    const [{ data }] = note.create.mock.calls[0] as [WriteArgs];
    expect(data.receiptType ?? null).toBeNull();
    expect(result).not.toHaveProperty('receiptType');
  });

  it('does not label a historical receipt with no stored type as a purchase', async () => {
    row = receipt(null);
    expect(await repository.get('receipt-test')).not.toHaveProperty('receiptType');
    expect((await repository.list({ page: 1, pageSize: 20 })).items[0]).not.toHaveProperty('receiptType');
  });
});
