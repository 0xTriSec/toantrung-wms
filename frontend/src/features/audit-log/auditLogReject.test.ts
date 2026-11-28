import { describe, expect, it } from 'vitest';
import { mapAuditItemToEntry } from './auditLogservice';

/**
 * BA 2026-11-28: Nhật ký hoạt động phải ghi nhận sự kiện "Từ chối"
 * (Giám đốc từ chối phiếu xuất) và hiển thị đúng lý do từ chối.
 */
describe('Nhat ky hoat dong — han dong "Tu choi" (OUTBOUND_REJECT)', () => {
  const base = {
    id: 'log-1',
    createdAt: '2026-11-28T02:00:00.000Z',
    entity: 'outbound-voucher',
    entityId: 'doc-1',
    actorId: 'gd-1',
    actorUsername: 'giamdoc01',
    actorName: 'Giám đốc 01',
  };

  it('OUTBOUND_REJECT -> action "reject" (khong bi gop nham vao "cancel")', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'OUTBOUND_REJECT',
      detail: {
        before: { status: 'DRAFT' },
        after: { status: 'REJECTED', rejectedReason: 'Sai đối tượng nhận' },
        reason: 'Sai đối tượng nhận',
      },
    });
    expect(entry.action).toBe('reject');
    expect(entry.target).toBe('Phiếu xuất');
  });

  it('hien thi ly do tu choi o cot LY DO', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'OUTBOUND_REJECT',
      detail: {
        before: { status: 'DRAFT' },
        after: { status: 'REJECTED', rejectedReason: 'Sai đối tượng nhận' },
        reason: 'Sai đối tượng nhận',
      },
    });
    expect(entry.reason).toBe('Sai đối tượng nhận');
    expect(entry.newValue).toContain('Đã từ chối');
    expect(entry.oldValue).toContain('Nháp');
  });

  it('OUTBOUND_CANCEL van giu action "cancel" (khong bi REJECT anh huong)', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'OUTBOUND_CANCEL',
      detail: {
        before: { status: 'DRAFT' },
        after: { status: 'CANCELLED', cancelReason: 'Nhập lại số lượng' },
      },
    });
    expect(entry.action).toBe('cancel');
    expect(entry.reason).toBe('Nhập lại số lượng');
  });

  it('OUTBOUND_APPROVE van giu action "confirm" (duyet)', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'OUTBOUND_APPROVE',
      detail: {
        before: { status: 'DRAFT' },
        after: { status: 'APPROVED', issueNumber: 'PX2026000009' },
      },
    });
    expect(entry.action).toBe('confirm');
  });
});
