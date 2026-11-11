import 'reflect-metadata';
import { type ExecutionContext, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../../common/permissions.guard';
import { OutboundVoucherController } from './outbound-voucher.controller';
import { CreateOutboundVoucherDto } from './outbound-voucher.dto';

describe('HTTP validation and permission contract (without running a server)', () => {
  const guard = new PermissionsGuard(new Reflector());
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const routes = [
    [OutboundVoucherController, 'create', 'outbound:create'],
    [OutboundVoucherController, 'list', 'outbound:view'],
    [OutboundVoucherController, 'get', 'outbound:view'],
    [OutboundVoucherController, 'confirm', 'outbound:confirm'],
  ] as const;

  it.each(routes)(
    '%p.%s requires %s through the existing guard',
    (controller, method, permission) => {
      const context = (permissions: string[]) =>
        ({
          getClass: () => controller,
          getHandler: () => (controller.prototype as any)[method],
          switchToHttp: () => ({
            getRequest: () => ({ user: { permissions } }),
          }),
        }) as unknown as ExecutionContext;
      expect(() => guard.canActivate(context([]))).toThrow();
      expect(guard.canActivate(context([permission]))).toBe(true);
    },
  );
  it('rejects nested unknown fields and client approval/user claims', async () => {
    const body = {
      warehouseId: '10000000-0000-4000-8000-000000000001',
      userId: 'fake',
      status: 'APPROVED',
      lines: [{ materialCode: 'TEST-M', quantity: '1', approved: true }],
    };
    await expect(
      pipe.transform(body, {
        type: 'body',
        metatype: CreateOutboundVoucherDto,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
