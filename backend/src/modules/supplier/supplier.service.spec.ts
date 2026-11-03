import { Prisma } from '@prisma/client';
import { SupplierService } from './supplier.service';
import { PrismaService } from '../../common/prisma.service';
import { CreateSupplierDto } from './supplier.dto';
import type { AuthUser } from '../../common/current-user.decorator';

describe('SupplierService', () => {
  const id = 'f61c2388-a824-402c-8cae-48f0762c6778';
  const dto: CreateSupplierDto = { code: 'KH_TEST', name: 'Nhà cung cấp thử' };
  const user: AuthUser = {
    id: 'account',
    username: 'accountant',
    fullName: 'Kế toán',
    role: 'GENERAL_ACCOUNTANT',
    partnerId: null,
    permissions: ['catalog:view', 'catalog:manage'],
    mustChangePassword: false,
  };
  let service: SupplierService;
  let delegate: {
    count: jest.Mock;
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  let transaction: jest.Mock;
  const dbError = (code: string) =>
    new Prisma.PrismaClientKnownRequestError('test', {
      code,
      clientVersion: '5.22.0',
    });

  beforeEach(() => {
    delegate = {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    };
    transaction = jest.fn((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    service = new SupplierService({
      supplier: delegate,
      $transaction: transaction,
    } as unknown as PrismaService);
  });

  it('returns a snapshot-consistent page with search and false status filter', async () => {
    delegate.count.mockResolvedValue(21);
    delegate.findMany.mockResolvedValue([{ id, ...dto, isActive: false }]);
    const result = await service.list(
      {
        page: 2,
        pageSize: 10,
        q: 'thử',
        isActive: false,
      },
      user,
    );
    expect(result.total).toBe(21);
    expect(result.items).toHaveLength(1);
    expect(delegate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: false,
          OR: expect.any(Array),
        }),
        skip: 10,
        take: 10,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
      }),
    );
    expect(transaction).toHaveBeenCalledWith(expect.any(Array), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  });

  it('creates a record with the validated DTO', async () => {
    delegate.create.mockResolvedValue({ id, ...dto });
    expect(await service.create(dto)).toEqual({ id, ...dto });
  });

  it('maps a database uniqueness race to 409 CODE_EXISTS', async () => {
    delegate.create.mockRejectedValue(dbError('P2002'));
    await expect(service.create(dto)).rejects.toMatchObject({
      response: { statusCode: 409, code: 'CODE_EXISTS' },
    });
  });

  it('returns 404 when reading an unknown record', async () => {
    delegate.findUnique.mockResolvedValue(null);
    await expect(service.findOne(id, user)).rejects.toMatchObject({
      response: { statusCode: 404, code: 'NOT_FOUND' },
    });
  });

  it('uses the authenticated supplier code for list scope, not client search text', async () => {
    delegate.count.mockResolvedValue(0);
    delegate.findMany.mockResolvedValue([]);
    await service.list(
      { page: 1, pageSize: 20, q: 'KH_OTHER' },
      { ...user, role: 'SUPPLIER', partnerId: 'Kh_Mine' },
    );
    expect(delegate.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ code: 'Kh_Mine' }),
    });
  });

  it('does not reveal a supplier outside the authenticated partner scope', async () => {
    delegate.findUnique.mockResolvedValue(null);
    await expect(
      service.findOne(id, { ...user, role: 'SUPPLIER', partnerId: 'KH_MINE' }),
    ).rejects.toMatchObject({ response: { code: 'NOT_FOUND' } });
    expect(delegate.findUnique).toHaveBeenCalledWith({
      where: { id, code: 'KH_MINE' },
    });
  });

  it('rejects a supplier account with no partner code before querying', async () => {
    await expect(
      service.list({ page: 1, pageSize: 20 }, { ...user, role: 'SUPPLIER' }),
    ).rejects.toMatchObject({ response: { code: 'FORBIDDEN' } });
    expect(delegate.count).not.toHaveBeenCalled();
  });

  it('maps an update of a missing record to 404', async () => {
    delegate.update.mockRejectedValue(dbError('P2025'));
    await expect(service.update(id, { name: 'Tên mới' })).rejects.toMatchObject(
      { response: { code: 'NOT_FOUND' } },
    );
  });

  it('deactivates rather than deleting the record', async () => {
    delegate.update.mockResolvedValue({ id, ...dto, isActive: false });
    expect(await service.deactivate(id)).toHaveProperty('isActive', false);
    expect(delegate.update).toHaveBeenCalledWith({
      where: { id },
      data: { isActive: false },
    });
  });

  it('allows nullable text to be cleared and a record to be restored', async () => {
    delegate.update.mockResolvedValue({
      id,
      description: null,
      isActive: true,
    });
    await service.update(id, { description: null, isActive: true });
    expect(delegate.update).toHaveBeenCalledWith({
      where: { id },
      data: { description: null, isActive: true },
    });
  });

  it('does not hide an unexpected database failure', async () => {
    const failure = new Error('connection lost');
    delegate.create.mockRejectedValue(failure);
    await expect(service.create(dto)).rejects.toBe(failure);
  });
});
