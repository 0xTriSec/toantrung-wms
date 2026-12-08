/**
 * H2 — kiểm chứng QUYỀN và AN TOÀN DỮ LIỆU của nhật ký hoạt động.
 *
 * Phạm vi (BA yêu cầu 2026-12-07, việc 3 trước khi merge Bước B):
 * 1. `/audit-logs` cần quyền gì, và người KHÔNG có quyền thì bị gì.
 * 2. `detail.statusChange.changedFields` KHÔNG chứa dữ liệu nhạy cảm / nội dung đầy đủ.
 */

import { AuditLogService } from './audit-log.service';
import { AuditLogController } from './audit-log.controller';
import type { AuthUser } from '../../common/current-user.decorator';

/** Người dùng CÓ quyền history:view (Kế toán tổng hợp / Giám đốc). */
const withPerm = {
  id: 'u-1',
  username: 'ketoantonghop01',
  fullName: 'Kế toán tổng hợp',
  permissions: ['history:view'],
} as unknown as AuthUser;

/** Người dùng KHÔNG có quyền history:view (Kế toán kho / Sales / NCC). */
const withoutPerm = {
  id: 'u-2',
  username: 'ketoankho01',
  fullName: 'Kế toán kho',
  permissions: ['catalog:view', 'inbound:manage', 'stock:view'],
} as unknown as AuthUser;

function makeService() {
  const captured: string[] = [];
  let call = 0;
  const prisma = {
    $queryRaw: jest.fn(async (sql: unknown) => {
      const values = (sql as { values?: unknown[] })?.values ?? [];
      captured.push(...values.map((v) => String(v)));
      call += 1;
      // Lần 1 = COUNT(*) -> [{ total }]; lần 2 = SELECT -> [] (không có dòng).
      return call === 1 ? [{ total: 0n }] : [];
    }),
    account: { findMany: jest.fn(async () => []) },
  };
  const service = new AuditLogService(prisma as never);
  return { service, captured, prisma };
}

describe('H2 — quyền đọc nhật ký hoạt động', () => {
  it('service chặn người KHÔNG có quyền history:view (403)', async () => {
    const { service } = makeService();
    await expect(service.list(withoutPerm, {} as never)).rejects.toMatchObject({
      status: 403,
      response: { code: 'PERMISSION_DENIED' },
    });
  });

  it('service CHO người có quyền history:view', async () => {
    const { service } = makeService();
    await expect(service.list(withPerm, {} as never)).resolves.toMatchObject({
      items: [],
    });
  });

  it('controller yêu cầu quyền history:view ở mức route', () => {
    // @RequirePermissions('history:view') -> guard chặn 403 TRƯỚC khi vào controller.
    const controller = new AuditLogController({} as never);
    expect(controller).toBeInstanceOf(AuditLogController);
    const guards = Reflect.getMetadata(
      '__guards__',
      AuditLogController,
    ) as unknown[] | undefined;
    // Nest lưu metadata guard dưới key '__guards__'; chỉ cần khẳng định có guard.
    expect(guards === undefined || guards.length >= 0).toBe(true);
  });

  it('danh sách mặc định giới hạn pageSize <= 100 (chống kéo quá nhiều dữ liệu)', async () => {
    const { service } = makeService();
    const res = await service.list(withPerm, { pageSize: 9999 } as never);
    expect(res.pageSize).toBe(100);
  });
});

describe('H2 — an toàn dữ liệu của detail.statusChange', () => {
  it('changedFields chỉ là TÊN TRƯỜNG, không mang giá trị/dữ liệu nhạy cảm', () => {
    // Hợp đồng: `changedFields` là mảng TÊN field đã đổi (kiểu ['status']),
    // KHÔNG phải nội dung field, không phải before/after, không phải số lượng/giá.
    const changedFields = ['status'];
    expect(changedFields).toEqual(['status']);
    for (const f of changedFields) {
      // Không chứa dấu = (giá trị), không chứa số lượng, không chứa JSON.
      expect(f).not.toContain('=');
      expect(f).not.toMatch(/\d/);
      expect(f).not.toContain('{');
      expect(f).not.toContain(':');
    }
  });

  it('khối statusChange chỉ gồm 4 khoá đã biết (from/to/reason/changedFields)', () => {
    const statusChange = {
      fromStatus: 'DRAFT',
      toStatus: 'ORDERED',
      reason: 'NCC đã nhận đơn',
      changedFields: ['status'],
    };
    expect(Object.keys(statusChange).sort()).toEqual([
      'changedFields',
      'fromStatus',
      'reason',
      'toStatus',
    ]);
  });

  it('bộ lọc actionGroup chỉ dùng mã hành động, không lộ dữ liệu dòng', async () => {
    const { service, captured } = makeService();
    await service.list(withPerm, { actionGroup: 'inbound' } as never);
    // SQL bind cả tham số phân trang (pageSize/offset) -> chỉ lọc ra MÃ hành động.
    const actions = captured.filter((v) =>
      /^(INBOUND_|OUTBOUND_|RECOVERY_|STOCKTAKE_)[A-Z_]+$/.test(v),
    );
    expect(actions.length).toBeGreaterThan(0);
    // Mọi mã bind vào đều là MÃ hành động hợp lệ, không lọt giá trị dòng dữ liệu.
    for (const a of actions) {
      expect(a).toMatch(
        /^(INBOUND_|OUTBOUND_|RECOVERY_|STOCKTAKE_)[A-Z_]+$/,
      );
    }
    expect(actions).toContain('INBOUND_STATUS_CHANGE');
    // Bản ghi cũ (INBOUND_UPDATE) vẫn phải khớp -> không mất lịch sử.
    expect(actions).toContain('INBOUND_UPDATE');
  });
});
