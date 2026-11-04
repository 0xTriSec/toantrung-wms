import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { hashPassword } from '../../common/password.util';

describe('AuthService.changePassword', () => {
  const accountId = 'acc-1';
  let prisma: any;
  let config: any;
  let jwt: any;
  let service: AuthService;

  beforeEach(async () => {
    const passwordHash = await hashPassword('MatKhauCu123');
    prisma = {
      account: {
        findUnique: jest.fn().mockResolvedValue({ id: accountId, username: 'ketoankho01', passwordHash }),
        update: jest.fn().mockResolvedValue({}),
      },
      session: { updateMany: jest.fn().mockResolvedValue({}) },
      authEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    config = {
      get: jest.fn((key: string) => {
        if (key === 'passwordMinLength') return 10;
        if (key === 'passwordMaxLength') return 128;
        return 10;
      }),
    };
    jwt = { sign: jest.fn() };
    service = new AuthService(prisma, jwt, config);
  });

  it('mat khau ngan thi tra 400 VALIDATION_ERROR', async () => {
    await expect(service.changePassword(accountId, 'MatKhauCu123', 'ngan')).rejects.toMatchObject({
      status: 400,
    });
    try {
      await service.changePassword(accountId, 'MatKhauCu123', 'ngan');
      throw new Error('Phai nem loi nhung khong nem');
    } catch (e) {
      expect(e).toBeInstanceOf(BadRequestException);
      expect((e as any).getResponse()).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
    }
  });

  it('mat khau trung ten dang nhap thi tra 400 VALIDATION_ERROR', async () => {
    await expect(service.changePassword(accountId, 'MatKhauCu123', 'Ketoankho01')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('sai mat khau cu thi tra 401 INVALID_CREDENTIALS', async () => {
    await expect(service.changePassword(accountId, 'SaiMatKhau123', 'MatKhauMoi123')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('doi mat khau dung thi thu hoi phien va tat co mustChange', async () => {
    await service.changePassword(accountId, 'MatKhauCu123', 'MatKhauMoi123');
    expect(prisma.account.update).toHaveBeenCalledWith({
      where: { id: accountId },
      data: expect.objectContaining({ mustChangePassword: false }),
    });
    expect(prisma.session.updateMany).toHaveBeenCalled();
  });
});
