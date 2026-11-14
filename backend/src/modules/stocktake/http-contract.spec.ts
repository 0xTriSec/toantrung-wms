import 'reflect-metadata';
import { type ExecutionContext, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../../common/permissions.guard';
import { StocktakeController } from './stocktake.controller';
import { RecordStocktakeCountsDto } from './stocktake.dto';

describe('HTTP validation and permission contract (without running a server)', () => {
  const guard = new PermissionsGuard(new Reflector());
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const routes = [
    [StocktakeController, 'create', 'stocktake:manage'],
    [StocktakeController, 'list', 'stocktake:manage'],
    [StocktakeController, 'get', 'stocktake:manage'],
    [StocktakeController, 'recordCounts', 'stocktake:manage'],
    [StocktakeController, 'submit', 'stocktake:manage'],
    [StocktakeController, 'approve', 'stocktake:approve'],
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
  it('rejects client system balance, actor and inventory adjustment on count requests', async () => {
    await expect(
      pipe.transform(
        {
          userId: 'fake',
          lines: [
            {
              detailId: '10000000-0000-4000-8000-000000000001',
              actualQuantity: '0',
              systemQuantity: '100',
            },
          ],
        },
        { type: 'body', metatype: RecordStocktakeCountsDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
});
