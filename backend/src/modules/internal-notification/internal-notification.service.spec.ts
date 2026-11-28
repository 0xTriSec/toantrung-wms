import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import {
  INTERNAL_NOTIFICATION_TYPE_OUTBOUND_REJECTED,
  InternalNotificationService,
  OUTBOUND_REJECT_RECIPIENT_ROLES,
} from './internal-notification.service';

const accountant = {
  id: 'ktt-1',
  role: 'GENERAL_ACCOUNTANT',
  mustChangePassword: false,
  permissions: ['outbound:view'],
} as AuthUser;

const director = {
  id: 'gd-1',
  role: 'DIRECTOR',
  mustChangePassword: false,
  permissions: ['outbound:view', 'outbound:approve'],
} as AuthUser;

function makeService() {
  const rows: any[] = [];
  const prisma: any = {
    internalNotification: {
      count: jest.fn().mockImplementation(async ({ where }: any) =>
        rows.filter((r) => matchWhere(r, where)).length,
      ),
      findMany: jest.fn().mockImplementation(async ({ where }: any) =>
        rows.filter((r) => matchWhere(r, where)),
      ),
      updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
        let count = 0;
        for (const row of rows) {
          if (matchWhere(row, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      }),
      createMany: jest.fn().mockImplementation(async ({ data }: any) => {
        for (const item of data) {
          rows.push({ id: `n-${rows.length + 1}`, status: 'UNREAD', ...item });
        }
        return { count: data.length };
      }),
    },
  };
  const service = new InternalNotificationService(prisma as unknown as PrismaService);
  return { service, prisma, rows };
}

/** Hỗ trợ tối giản cho điều kiện AND/OR dùng trong service. */
function matchWhere(row: any, where: any): boolean {
  if (!where) return true;
  if (Array.isArray(where.AND))
    return where.AND.every((w: any) => matchWhere(row, w));
  if (Array.isArray(where.OR))
    return where.OR.some((w: any) => matchWhere(row, w));
  if (where.recipientId !== undefined)
    return row.recipientId === where.recipientId;
  if (where.recipientRole !== undefined)
    return row.recipientRole === where.recipientRole;
  if (where.status !== undefined) return row.status === where.status;
  if (where.id !== undefined) return row.id === where.id;
  return true;
}

describe('InternalNotificationService — Giai đoạn 2 (P0.1)', () => {
  it('tạo thông báo từ chối cho đúng nhóm KTT + KHO', async () => {
    const { service, prisma } = makeService();
    await service.notifyOutboundRejected({
      actorId: 'gd-1',
      voucherId: 'doc-1',
      voucherNumber: 'PX2026000009',
      reason: 'Sai đối tượng nhận',
    });

    expect(prisma.internalNotification.createMany).toHaveBeenCalledTimes(1);
    const data =
      prisma.internalNotification.createMany.mock.calls[0][0].data as any[];
    expect(data).toHaveLength(OUTBOUND_REJECT_RECIPIENT_ROLES.length);
    expect(data.map((d) => d.recipientRole).sort()).toEqual([
      'GENERAL_ACCOUNTANT',
      'WAREHOUSE_ACCOUNTANT',
    ]);
    for (const item of data) {
      expect(item.type).toBe(INTERNAL_NOTIFICATION_TYPE_OUTBOUND_REJECTED);
      expect(item.reason).toBe('Sai đối tượng nhận');
      expect(item.actorId).toBe('gd-1');
      expect(item.recipientId).toBeNull();
      expect(item.status).toBe('UNREAD');
    }
  });

  it('lỗi ghi thông báo không ném ra (fail-safe — không hỏng nghiệp vụ từ chối)', async () => {
    const { service, prisma } = makeService();
    prisma.internalNotification.createMany.mockRejectedValue(new Error('db down'));
    await expect(
      service.notifyOutboundRejected({
        actorId: 'gd-1',
        voucherId: 'doc-1',
        voucherNumber: 'PX2026000009',
        reason: 'Lý do',
      }),
    ).resolves.toBeUndefined();
  });

  it('KTT nhận được thông báo gửi theo vai trò', async () => {
    const { service } = makeService();
    await service.notifyOutboundRejected({
      actorId: 'gd-1',
      voucherId: 'doc-1',
      voucherNumber: 'PX2026000009',
      reason: 'Lý do',
    });
    const res = await service.list(accountant, {});
    expect(res.total).toBe(1);
    expect(res.unreadCount).toBe(1);
  });

  it('Giám đốc KHÔNG thấy thông báo do chính mình tạo', async () => {
    const { service } = makeService();
    await service.notifyOutboundRejected({
      actorId: 'gd-1',
      voucherId: 'doc-1',
      voucherNumber: 'PX2026000009',
      reason: 'Lý do',
    });
    const res = await service.list(director, {});
    expect(res.total).toBe(0);
    expect(res.unreadCount).toBe(0);
  });

  it('đánh dấu đã đọc chỉ tác động tới thông báo của chính mình', async () => {
    const { service } = makeService();
    await service.notifyOutboundRejected({
      actorId: 'gd-1',
      voucherId: 'doc-1',
      voucherNumber: 'PX2026000009',
      reason: 'Lý do',
    });
    const before = await service.list(accountant, {});
    const target = before.items[0].id as string;

    const res = await service.markOneRead(accountant, target);
    expect(res.updated).toBe(1);
    const after = await service.list(accountant, {});
    expect(after.unreadCount).toBe(0);
  });

  it('markAllRead dọn sạch thông báo chưa đọc của tôi', async () => {
    const { service } = makeService();
    await service.notifyOutboundRejected({
      actorId: 'gd-1',
      voucherId: 'doc-1',
      voucherNumber: 'PX2026000009',
      reason: 'Lý do',
    });
    const res = await service.markAllRead(accountant);
    expect(res.updated).toBe(1);
    const after = await service.list(accountant, {});
    expect(after.unreadCount).toBe(0);
  });

  it('tài khoản không có quyền outbound:view bị từ chối', async () => {
    const { service } = makeService();
    const sales = {
      id: 'kd-1',
      role: 'SALES',
      mustChangePassword: false,
      permissions: ['outbound:view'],
    } as AuthUser;
    // SALES có outbound:view nên vẫn đọc được, nhưng không có thông báo nào
    // vì vai trò không nằm trong nhóm nhận.
    const res = await service.list(sales, {});
    expect(res.total).toBe(0);

    const noPerm = { ...sales, permissions: [] } as AuthUser;
    await expect(service.list(noPerm, {})).rejects.toMatchObject({ status: 403 });
  });
});
