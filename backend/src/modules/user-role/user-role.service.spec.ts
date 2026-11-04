import { UserRoleService } from './user-role.service';
import { hashPassword } from '../../common/password.util';

function makeConfig(values: Record<string, any> = {}) {
  return {
    get: jest.fn((key: string) => {
      if (key === 'sensitiveRoles') return values.sensitiveRoles ?? ['GENERAL_ACCOUNTANT', 'DIRECTOR'];
      if (key === 'stepUpMaxAttempts') return values.stepUpMaxAttempts ?? 5;
      return values[key] ?? undefined;
    }),
  } as any;
}

async function makeActors(prisma: any) {
  const actorHash = await hashPassword('ActorMatKhau123');
  prisma.account.findUnique.mockImplementation(async (args: any) => {
    if (args.where?.id === 'actor-1') {
      return { id: 'actor-1', passwordHash: actorHash, roleId: 'r-sales', role: { code: 'SALES' }, status: 'ACTIVE', partnerId: null };
    }
    if (args.where?.id === 'target-ga') {
      return { id: 'target-ga', roleId: 'r-ga', role: { code: 'GENERAL_ACCOUNTANT' }, status: 'ACTIVE', partnerId: null };
    }
    if (args.where?.id === 'target-sales') {
      return { id: 'target-sales', roleId: 'r-sales', role: { code: 'SALES' }, status: 'ACTIVE', partnerId: null };
    }
    if (args.where?.id === 'target-sup') {
      return { id: 'target-sup', roleId: 'r-sup', role: { code: 'SUPPLIER' }, status: 'ACTIVE', partnerId: 'KH0012' };
    }
    return null;
  });
  return actorHash;
}

describe('UserRoleService 2B (doi vai tro an toan, khoa/mo/ngung/kich hoat)', () => {
  let prisma: any;

  beforeEach(() => {
    prisma = {
      account: { findUnique: jest.fn(), count: jest.fn().mockResolvedValue(2), update: jest.fn() },
      role: { findUnique: jest.fn() },
      session: { updateMany: jest.fn().mockResolvedValue({}) },
      authEvent: { create: jest.fn().mockResolvedValue({}) },
    };
  });

  it('tu doi vai tro bi chan 403 CANNOT_CHANGE_OWN_ROLE', async () => {
    await makeActors(prisma);
    const svc = new UserRoleService(prisma, makeConfig());
    await expect(
      svc.updateUser('actor-1', { roleCode: 'DIRECTOR', reason: 'Ly do hop le' } as any, 'actor-1'),
    ).rejects.toMatchObject({ status: 403 });
    try {
      await svc.updateUser('actor-1', { roleCode: 'DIRECTOR', reason: 'Ly do hop le' } as any, 'actor-1');
      throw new Error('Phai nem loi');
    } catch (e: any) {
      expect(e.getResponse()).toMatchObject({ statusCode: 403, code: 'CANNOT_CHANGE_OWN_ROLE' });
    }
  });

  it('doi vai tro thieu ly do bi chan 400 VALIDATION_ERROR', async () => {
    await makeActors(prisma);
    prisma.account.findUnique.mockResolvedValueOnce({
      id: 'target-sales', roleId: 'r-sales', role: { code: 'SALES' }, status: 'ACTIVE', partnerId: null,
    });
    const svc = new UserRoleService(prisma, makeConfig());
    await expect(
      svc.updateUser('target-sales', { roleCode: 'WAREHOUSE_ACCOUNTANT' } as any, 'actor-1'),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('doi sang vai tro nhay cam sai mat khau xac nhan tra 403 STEP_UP_FAILED', async () => {
    await makeActors(prisma);
    // target-sales SALES -> DIRECTOR (nhay cam) can checkStepUp voi actor-1
    prisma.account.findUnique.mockImplementation(async (args: any) => {
      if (args.where?.id === 'actor-1') return { id: 'actor-1', passwordHash: await hashPassword('ActorMatKhau123') };
      return { id: 'target-sales', roleId: 'r-sales', role: { code: 'SALES' }, status: 'ACTIVE', partnerId: null };
    });
    prisma.role.findUnique.mockResolvedValue({ id: 'r-dir', code: 'DIRECTOR' });
    prisma.account.update.mockResolvedValue({ id: 'target-sales', username: 'u', fullName: 'n', role: { code: 'DIRECTOR' }, partnerId: null, status: 'ACTIVE' });
    const svc = new UserRoleService(prisma, makeConfig());
    try {
      await svc.updateUser(
        'target-sales',
        { roleCode: 'DIRECTOR', reason: 'Chuyen cong tac hop le', currentPassword: 'SaiMatKhau' } as any,
        'actor-1',
      );
      throw new Error('Phai nem loi');
    } catch (e: any) {
      expect(e.getResponse()).toMatchObject({ statusCode: 403, code: 'STEP_UP_FAILED' });
    }
    expect(prisma.session.updateMany).not.toHaveBeenCalled();
  });

  it('doi giua SUPPLIER va noi bo bi chan 409 ROLE_CHANGE_NOT_ALLOWED', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'target-sup', roleId: 'r-sup', role: { code: 'SUPPLIER' }, status: 'ACTIVE', partnerId: 'KH0012',
    });
    const svc = new UserRoleService(prisma, makeConfig());
    try {
      await svc.updateUser('target-sup', { roleCode: 'SALES', reason: 'Ly do hop le day' } as any, 'actor-1');
      throw new Error('Phai nem loi');
    } catch (e: any) {
      expect(e.getResponse()).toMatchObject({ statusCode: 409, code: 'ROLE_CHANGE_NOT_ALLOWED' });
    }
  });

  it('ha vai tro Ke toan tong hop cuoi cung bi chan 409 LAST_GENERAL_ACCOUNTANT', async () => {
    const actorHash = await hashPassword('ActorMatKhau123');
    prisma.account.findUnique.mockImplementation(async (args: any) => {
      if (args.where?.id === 'actor-1') {
        return { id: 'actor-1', passwordHash: actorHash, roleId: 'r-ga2', role: { code: 'GENERAL_ACCOUNTANT' }, status: 'ACTIVE', partnerId: null };
      }
      return {
        id: 'target-ga', roleId: 'r-ga', role: { code: 'GENERAL_ACCOUNTANT' }, status: 'ACTIVE', partnerId: null,
      };
    });
    // Khong con GA nao khac ngoai target -> bao ve Ke toan tong hop cuoi cung
    prisma.account.count.mockResolvedValue(0);
    prisma.role.findUnique.mockResolvedValue({ id: 'r-sales', code: 'SALES' });
    prisma.account.update.mockResolvedValue({ id: 'target-ga', username: 'u', fullName: 'n', role: { code: 'SALES' }, partnerId: null, status: 'ACTIVE' });
    const svc = new UserRoleService(prisma, makeConfig());
    try {
      await svc.updateUser(
        'target-ga',
        { roleCode: 'SALES', reason: 'Ly do ha vai tro hop le', currentPassword: 'ActorMatKhau123' } as any,
        'actor-1',
      );
      throw new Error('Phai nem loi');
    } catch (e: any) {
      expect(e.getResponse()).toMatchObject({ statusCode: 409, code: 'LAST_GENERAL_ACCOUNTANT' });
    }
    expect(prisma.session.updateMany).not.toHaveBeenCalled();
  });

  it('lock chi cho ACTIVE, unlock chi cho LOCKED, disable/enable dung ma tran', async () => {
    const svc = new UserRoleService(prisma, makeConfig());
    prisma.account.findUnique.mockResolvedValue({ id: 'x', status: 'LOCKED', role: { code: 'SALES' } });
    await expect(svc.lockUser('x', 'actor-1')).rejects.toMatchObject({ status: 409 });
    prisma.account.findUnique.mockResolvedValue({ id: 'x', status: 'ACTIVE', role: { code: 'SALES' } });
    await expect(svc.unlockUser('x')).rejects.toMatchObject({ status: 409 });
    prisma.account.findUnique.mockResolvedValue({ id: 'x', status: 'DISABLED', role: { code: 'SALES' } });
    await expect(svc.disableUser('x', 'actor-1', { reason: 'Nghi viec han su dung' } as any)).rejects.toMatchObject({ status: 409 });
    prisma.account.findUnique.mockResolvedValue({ id: 'x', status: 'ACTIVE', role: { code: 'SALES' } });
    await expect(svc.enableUser('x')).rejects.toMatchObject({ status: 409 });
    try {
      await svc.enableUser('x');
      throw new Error('Phai nem loi');
    } catch (e: any) {
      expect(e.getResponse()).toMatchObject({ statusCode: 409, code: 'INVALID_STATUS_TRANSITION' });
    }
  });

  it('disable thieu ly do bi chan 400, tu disable bi chan 403', async () => {
    const svc = new UserRoleService(prisma, makeConfig());
    prisma.account.findUnique.mockResolvedValue({ id: 'x', status: 'ACTIVE', role: { code: 'SALES' } });
    await expect(svc.disableUser('me', 'me', { reason: 'Ly do hop le day' } as any)).rejects.toMatchObject({ status: 403 });
    await expect(svc.disableUser('x', 'actor-1', { reason: 'ngan' } as any)).rejects.toMatchObject({ status: 400 });
  });
});
