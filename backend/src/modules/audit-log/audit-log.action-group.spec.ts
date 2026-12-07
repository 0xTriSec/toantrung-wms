/**
 * H2 — Bộ lọc theo NHÓM hành động ở Nhật ký hoạt động (BA 2026-12-06).
 *
 * Vì sao cần (câu 17 của BA):
 * - Hành động chuyển trạng thái phiếu nhập giờ ghi `INBOUND_STATUS_CHANGE`.
 * - Bản ghi CŨ ghi `INBOUND_UPDATE` **giữ nguyên** trong DB (không migrate).
 * - Kế toán nghĩ "lệnh nhập" là MỘT nhóm nghiệp vụ → bộ lọc `actionGroup=inbound`
 *   phải khớp CẢ HAI mã, không được bỏ sót bản ghi cũ.
 */

import { AuditLogService } from './audit-log.service';
import type { AuthUser } from '../../common/current-user.decorator';

const actor = {
  id: 'user-1',
  username: 'ketoankho01',
  fullName: 'Kế toán kho',
  permissions: ['history:view'],
} as unknown as AuthUser;

/** Bắt SQL thô để kiểm tra điều kiện lọc. */
function makeService() {
  /** Toàn bộ giá trị đã bind vào SQL (dùng để assert danh sách hành động). */
  const captured: string[] = [];
  const prisma = {
    $queryRaw: jest.fn(async (sql: unknown) => {
      // @ts-expect-error - truy cập nội bộ để test
      const values = (sql?.values ?? []) as unknown[];
      for (const value of values) captured.push(String(value));
      return [];
    }),
    account: { findMany: jest.fn(async () => []) },
  };
  const service = new AuditLogService(prisma as never);
  return { service, captured, prisma };
}

describe('H2 — bộ lọc nhóm hành động', () => {
  it('actionGroup=inbound sinh điều kiện IN gồm cả UPDATE lẫn STATUS_CHANGE', async () => {
    const { service, captured } = makeService();
    await service.list(actor, { page: 1, pageSize: 20, actionGroup: 'inbound' });
    const values = captured;
    expect(values).toContain('INBOUND_UPDATE');
    expect(values).toContain('INBOUND_STATUS_CHANGE');
    expect(values).toContain('INBOUND_CREATE');
    expect(values).toContain('INBOUND_CONFIRM');
    expect(values).toContain('INBOUND_CANCEL');
  });

  it('actionGroup=outbound không lẫn hành động phiếu nhập', async () => {
    const { service, captured } = makeService();
    await service.list(actor, {
      page: 1,
      pageSize: 20,
      actionGroup: 'outbound',
    });
    const values = captured;
    expect(values).toContain('OUTBOUND_CREATE');
    expect(values).toContain('OUTBOUND_REJECT');
    expect(values).not.toContain('INBOUND_STATUS_CHANGE');
  });

  it('actionGroup=recovery lấy đúng nhóm phiếu thu hồi', async () => {
    const { service, captured } = makeService();
    await service.list(actor, {
      page: 1,
      pageSize: 20,
      actionGroup: 'recovery',
    });
    const values = captured;
    expect(values).toContain('RECOVERY_RETURN_CREATE');
    expect(values).toContain('RECOVERY_RETURN_UPDATE');
    expect(values).toContain('RECOVERY_RETURN_CANCEL');
  });

  it('actionGroup=stocktake lấy đúng nhóm kiểm kê', async () => {
    const { service, captured } = makeService();
    await service.list(actor, {
      page: 1,
      pageSize: 20,
      actionGroup: 'stocktake',
    });
    const values = captured;
    expect(values).toContain('STOCKTAKE_CREATE');
    expect(values).toContain('STOCKTAKE_APPROVE');
    expect(values).not.toContain('INBOUND_STATUS_CHANGE');
  });

  it('không truyền actionGroup thì KHÔNG thêm điều kiện lọc nhóm', async () => {
    const { service, captured } = makeService();
    await service.list(actor, { page: 1, pageSize: 20 });
    const values = captured;
    expect(values).not.toContain('INBOUND_STATUS_CHANGE');
  });

  it('lọc theo entity + entityId (dùng cho tab "Lịch sử hoạt động")', async () => {
    const { service, captured } = makeService();
    await service.list(actor, {
      page: 1,
      pageSize: 20,
      entity: 'inbound-voucher',
      entityId: 'voucher-1',
    });
    const values = captured;
    // entity + entityId được bind vào SQL để lọc đúng chứng từ.
    expect(values).toContain('inbound-voucher');
    expect(values).toContain('voucher-1');
  });
});
