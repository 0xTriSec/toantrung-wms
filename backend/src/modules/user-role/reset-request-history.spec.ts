import { UserRoleService } from './user-role.service';

function makeConfig(values: Record<string, any> = {}) {
  return {
    get: jest.fn((key: string) => {
      if (key === 'sensitiveRoles') return values.sensitiveRoles ?? ['GENERAL_ACCOUNTANT', 'DIRECTOR'];
      if (key === 'stepUpMaxAttempts') return values.stepUpMaxAttempts ?? 5;
      return values[key] ?? undefined;
    }),
  } as any;
}

function makeRequest(over: Record<string, any> = {}) {
  return {
    id: 'req-1',
    accountId: 'acc-1',
    status: 'REJECTED',
    requestedAt: new Date('2026-11-30T09:00:00Z'),
    requestIp: '10.0.0.5',
    decidedById: 'acc-admin',
    decidedAt: new Date('2026-11-30T09:05:00Z'),
    rejectReason: 'admin test log',
    account: { username: 'giamdoc01' },
    decidedBy: { username: 'ketoantonghop01', fullName: 'Kế toán tổng hợp' },
    ...over,
  };
}

describe('UserRoleService - Lich su yeu cau cap lai mat khau', () => {
  let prisma: any;

  beforeEach(() => {
    prisma = {
      passwordResetRequest: {
        findMany: jest.fn().mockResolvedValue([makeRequest()]),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockResolvedValue({}),
      },
      account: { findUnique: jest.fn(), update: jest.fn() },
      role: { findUnique: jest.fn() },
      session: { updateMany: jest.fn().mockResolvedValue({}) },
      authEvent: { create: jest.fn().mockResolvedValue({}) },
    };
  });

  it('mac dinh khong truyen status -> tra ve TOAN BO yeu cau (khong chi PENDING)', async () => {
    const svc = new UserRoleService(prisma, makeConfig());
    const res = await svc.listResetRequests(undefined);
    expect(prisma.passwordResetRequest.findMany).toHaveBeenCalled();
    const args = prisma.passwordResetRequest.findMany.mock.calls[0][0];
    expect(args.where).toEqual({});
    expect(res).toHaveLength(1);
  });

  it('truyen status=ALL -> van tra ve toan bo yeu cau', async () => {
    const svc = new UserRoleService(prisma, makeConfig());
    await svc.listResetRequests('ALL');
    const args = prisma.passwordResetRequest.findMany.mock.calls[0][0];
    expect(args.where).toEqual({});
  });

  it('truyen status hop le -> loc dung trang thai', async () => {
    const svc = new UserRoleService(prisma, makeConfig());
    await svc.listResetRequests('REJECTED');
    const args = prisma.passwordResetRequest.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ status: 'REJECTED' });
  });

  it('truyen status khong hop le -> nem 400 VALIDATION_ERROR (khong loi du lieu)', async () => {
    const svc = new UserRoleService(prisma, makeConfig());
    await expect(svc.listResetRequests('FOO')).rejects.toMatchObject({ status: 400 });
    expect(prisma.passwordResetRequest.findMany).not.toHaveBeenCalled();
  });

  it('tra ve ly do tu choi + nguoi xu ly + thoi gian xu ly de tra cuu', async () => {
    const svc = new UserRoleService(prisma, makeConfig());
    const res: any[] = await svc.listResetRequests('REJECTED');
    expect(res[0]).toMatchObject({
      id: 'req-1',
      username: 'giamdoc01',
      status: 'REJECTED',
      rejectReason: 'admin test log',
      decidedBy: 'ketoantonghop01',
      decidedByName: 'Kế toán tổng hợp',
    });
    expect(res[0].decidedAt).toBeInstanceOf(Date);
  });

  it('yeu cau chua xu ly -> rejectReason null (khong loi)', async () => {
    prisma.passwordResetRequest.findMany.mockResolvedValue([
      makeRequest({ status: 'PENDING', rejectReason: null, decidedBy: null, decidedAt: null }),
    ]);
    const svc = new UserRoleService(prisma, makeConfig());
    const res: any[] = await svc.listResetRequests('PENDING');
    expect(res[0].rejectReason).toBeNull();
    expect(res[0].decidedBy).toBeNull();
  });

  it('rejectReset luu ly do va ghi auth_event PASSWORD_RESET_REJECTED', async () => {
    prisma.passwordResetRequest.findUnique.mockResolvedValue(makeRequest({ status: 'PENDING' }));
    const svc = new UserRoleService(prisma, makeConfig());
    await svc.rejectReset('req-1', 'acc-admin', 'admin test log');
    expect(prisma.passwordResetRequest.update).toHaveBeenCalledWith({
      where: { id: 'req-1' },
      data: expect.objectContaining({ status: 'REJECTED', rejectReason: 'admin test log', decidedById: 'acc-admin' }),
    });
    expect(prisma.authEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'PASSWORD_RESET_REJECTED', accountId: 'acc-1' }),
    });
  });

  it('khong cho xu ly yeu cau da quyet dinh -> 409 REQUEST_ALREADY_DECIDED', async () => {
    prisma.passwordResetRequest.findUnique.mockResolvedValue(makeRequest({ status: 'REJECTED' }));
    const svc = new UserRoleService(prisma, makeConfig());
    await expect(svc.rejectReset('req-1', 'acc-admin', 'x')).rejects.toMatchObject({ status: 409 });
    expect(prisma.passwordResetRequest.update).not.toHaveBeenCalled();
  });
});
