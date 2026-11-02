import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy.validate (hieu luc doi vai tro ngay)', () => {
  const makeStrategy = (account: any) => {
    const prisma: any = { account: { findUnique: jest.fn().mockResolvedValue(account) } };
    const config: any = { get: jest.fn().mockReturnValue('12345678901234567890123456789012') };
    const strategy = new JwtStrategy(config, prisma);
    return { strategy, prisma };
  };

  it('doc quyen moi nhat tu DB sau khi doi vai tro, khong dung cache cu', async () => {
    const base = {
      id: 'acc-1',
      username: 'ketoankho01',
      fullName: 'Ke toan kho',
      roleId: 'role-kho',
      role: { code: 'WAREHOUSE_ACCOUNTANT', permissions: [{ permission: { code: 'stock:view' } }] },
      partnerId: null,
      status: 'ACTIVE',
      mustChangePassword: false,
    };
    const { strategy, prisma } = makeStrategy(base);
    const first = await strategy.validate({ sub: 'acc-1', role: 'WAREHOUSE_ACCOUNTANT' });
    expect(first?.permissions).toEqual(['stock:view']);
    expect(first?.username).toBe('ketoankho01');
    expect(first?.fullName).toBe('Ke toan kho');

    // Doi vai tro: lan validate tiep theo phai thay quyen moi ngay
    prisma.account.findUnique.mockResolvedValue({
      ...base,
      roleId: 'role-ktth',
      role: { code: 'GENERAL_ACCOUNTANT', permissions: [{ permission: { code: 'user:manage' } }] },
    });
    const second = await strategy.validate({ sub: 'acc-1', role: 'GENERAL_ACCOUNTANT' });
    expect(second?.role).toBe('GENERAL_ACCOUNTANT');
    expect(second?.permissions).toEqual(['user:manage']);
  });

  it('tai khoan LOCKED hoac DISABLED bi tu choi ngay', async () => {
    const locked = {
      id: 'acc-2',
      username: 'ncc-abc01',
      fullName: 'NCC',
      roleId: 'role-ncc',
      role: { code: 'SUPPLIER', permissions: [] },
      partnerId: 'KH0012',
      status: 'LOCKED',
      mustChangePassword: false,
    };
    const { strategy } = makeStrategy(locked);
    await expect(strategy.validate({ sub: 'acc-2', role: 'SUPPLIER' })).resolves.toBeNull();
  });
});
