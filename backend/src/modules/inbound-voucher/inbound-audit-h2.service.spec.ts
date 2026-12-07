/**
 * H2 — kiểm chứng MỨC SERVICE: đúng hành động nào ghi action nào.
 *
 * Bổ sung cho `inbound-audit-h2.spec.ts` (mức adapter). Lý do cần mức này:
 * bug thật đã xảy ra là đặt nhầm block `statusChange` vào hàm `update()`
 * (sửa nội dung) thay vì `transition()` (đổi trạng thái) → build vẫn lỗi TS
 * (`current`/`target` không tồn tại) nhưng test mức adapter vẫn xanh vì adapter
 * không biết hàm nào gọi nó.
 *
 * Test mức service gọi thẳng `update()` và `transition()` rồi assert action
 * ghi ra — đảm bảo mapping hành động ↔ action không bị lẫn.
 */

import { InboundVoucherService } from './inbound-voucher.service';
import type { AuthUser } from '../../common/current-user.decorator';

type AuditCall = { action: string; statusChange?: unknown };

function makeService() {
  const audits: AuditCall[] = [];

  const voucher = (overrides: Record<string, unknown> = {}) => ({
    id: 'voucher-1',
    receiptNumber: 'TH0001',
    status: 'DRAFT',
    version: 2,
    lines: [{ materialId: 'm-1', quantity: '1' }],
    ...overrides,
  });

  const repo = {
    lock: jest.fn(async () => voucher()),
    replace: jest.fn(async () => voucher({ status: 'DRAFT' })),
    markStatus: jest.fn(async () => voucher({ status: 'ORDERED' })),
    audit: jest.fn(async (_tx: unknown, payload: AuditCall) => {
      audits.push(payload);
    }),
    transaction: jest.fn(async (fn: (tx: unknown) => unknown) =>
      fn({ context: {} }),
    ),
    list: jest.fn(async () => []),
    find: jest.fn(async () => voucher()),
    create: jest.fn(async () => voucher()),
  };

  const service = new InboundVoucherService(
    {} as never,
    repo as never,
  );
  return { service, repo, audits };
}

const actor = {
  id: 'user-1',
  role: 'ADMIN',
  permissions: ['inbound:manage'],
} as unknown as AuthUser;

/** Payload tối thiểu cho `CreateInboundVoucherDto` (warehouseId/receivedDate/supplierId là bắt buộc). */
function validCreatePayload() {
  return {
    warehouseId: 'wh-1',
    receivedDate: '2026-12-06',
    supplierId: 'sup-1',
    lines: [{ materialId: 'm-1', quantity: '1' }],
  };
}

describe('H2 — service ghi đúng action theo hành động', () => {
  it('`update()` (sửa nội dung) ghi `UPDATE` và KHÔNG kèm statusChange', async () => {
    const { service, audits } = makeService();

    await service.update(actor, 'voucher-1', {
      ...validCreatePayload(),
      version: 2,
    } as never);

    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe('UPDATE');
    expect(audits[0].statusChange).toBeUndefined();
  });

  it('`transition()` (chuyển trạng thái) ghi `STATUS_CHANGE` + đủ from/to/reason', async () => {
    const { service, audits } = makeService();

    await service.transition(actor, 'voucher-1', {
      version: 2,
      status: 'ORDERED',
      reason: 'NCC đã nhận đơn',
    } as never);

    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe('STATUS_CHANGE');
    expect(audits[0].statusChange).toMatchObject({
      fromStatus: 'DRAFT',
      toStatus: 'ORDERED',
      reason: 'NCC đã nhận đơn',
      changedFields: ['status'],
    });
  });

  it('`transition()` không lý do → reason rỗng, vẫn ghi statusChange', async () => {
    const { service, audits } = makeService();

    await service.transition(actor, 'voucher-1', {
      version: 2,
      status: 'ORDERED',
    } as never);

    expect(audits[0].action).toBe('STATUS_CHANGE');
    expect(audits[0].statusChange).toMatchObject({
      fromStatus: 'DRAFT',
      toStatus: 'ORDERED',
      reason: '',
    });
  });

  it('`create()` ghi `CREATE`, không kèm statusChange', async () => {
    const { service, audits } = makeService();

    await service.create(actor, validCreatePayload() as never);

    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe('CREATE');
    expect(audits[0].statusChange).toBeUndefined();
  });
});
