/**
 * H2 — Nhật ký hoạt động tạo/sửa/hủy lệnh nhập (BA 2026-12-06).
 *
 * Phạm vi kiểm chứng:
 * 1. Chuyển trạng thái phiếu nhập ghi action `INBOUND_STATUS_CHANGE`
 *    (KHÔNG còn dùng chung `INBOUND_UPDATE` với hành động sửa nội dung).
 * 2. Chi tiết `detail.statusChange` có from/to/reason/changedFields.
 * 3. Bộ lọc theo nhóm (`actionGroup=inbound`) khớp CẢ bản ghi cũ
 *    (`INBOUND_UPDATE`) lẫn bản ghi mới (`INBOUND_STATUS_CHANGE`).
 */

import { PrismaInboundRepositoryAdapter } from './prisma-inbound-repository.adapter';
import { INBOUND_AUDIT_ACTIONS } from '../../common/audit-actions';
import type { InboundVoucherResponseDto } from './inbound-voucher.dto';

type AuditCall = { data: Record<string, unknown> };

function makeAdapter() {
  const created: AuditCall[] = [];
  const auditLog = {
    create: jest.fn(async (args: { data: Record<string, unknown> }) => {
      created.push(args);
      return args;
    }),
  };
  const goodsReceiptNote = {
    findUniqueOrThrow: jest.fn(),
  };
  const tx = { context: { auditLog, goodsReceiptNote } };
  const adapter = new PrismaInboundRepositoryAdapter(
    {} as never,
    {} as never,
  );
  // Gắn client giả để adapter dùng (client(tx) đọc tx.context).
  (adapter as unknown as { client: () => unknown }).client = () => tx.context;
  return { adapter, created, auditLog, tx };
}

function voucher(overrides: Partial<InboundVoucherResponseDto> = {}) {
  return {
    id: 'voucher-1',
    receiptNumber: 'TH0001',
    status: 'ORDERED',
    version: 2,
    ...overrides,
  } as InboundVoucherResponseDto;
}

describe('H2 — audit action của phiếu nhập', () => {
  it('hành động CHUYỂN TRẠNG THÁI ghi `INBOUND_STATUS_CHANGE`', async () => {
    const { adapter, created } = makeAdapter();
    await adapter.audit(
      {
        context: {} as never,
      } as never,
      {
        action: 'STATUS_CHANGE',
        actor: { userId: 'user-1' },
        before: voucher({ status: 'DRAFT' }),
        after: voucher({ status: 'ORDERED' }),
        statusChange: {
          fromStatus: 'DRAFT',
          toStatus: 'ORDERED',
          reason: 'NCC đã nhận đơn',
          changedFields: ['status'],
        },
      },
    );
    expect(created).toHaveLength(1);
    expect(created[0].data.action).toBe('INBOUND_STATUS_CHANGE');
    expect(created[0].data.entity).toBe('inbound-voucher');
    expect(created[0].data.entityId).toBe('voucher-1');
  });

  it('hành động SỬA NỘI DUNG vẫn ghi `INBOUND_UPDATE` (không đổi hành vi cũ)', async () => {
    const { adapter, created } = makeAdapter();
    await adapter.audit(
      { context: {} as never } as never,
      {
        action: 'UPDATE',
        actor: { userId: 'user-1' },
        before: voucher(),
        after: voucher(),
      },
    );
    expect(created).toHaveLength(1);
    expect(created[0].data.action).toBe('INBOUND_UPDATE');
  });

  it('chi tiết chuyển trạng thái có from/to/reason/changedFields', async () => {
    const { adapter, created } = makeAdapter();
    await adapter.audit(
      { context: {} as never } as never,
      {
        action: 'STATUS_CHANGE',
        actor: { userId: 'user-1' },
        before: voucher({ status: 'DELIVERING' }),
        after: voucher({ status: 'ORDERED' }),
        statusChange: {
          fromStatus: 'DELIVERING',
          toStatus: 'ORDERED',
          reason: 'Hàng chưa đủ số lượng, QC chưa đạt',
          changedFields: ['status'],
        },
      },
    );
    const detail = created[0].data.detail as {
      statusChange: {
        fromStatus: string;
        toStatus: string;
        reason: string;
        changedFields: string[];
      };
    };
    expect(detail.statusChange.fromStatus).toBe('DELIVERING');
    expect(detail.statusChange.toStatus).toBe('ORDERED');
    expect(detail.statusChange.reason).toBe(
      'Hàng chưa đủ số lượng, QC chưa đạt',
    );
    expect(detail.statusChange.changedFields).toEqual(['status']);
  });

  it('hành động KHÔNG phải chuyển trạng thái thì KHÔNG có khối statusChange', async () => {
    const { adapter, created } = makeAdapter();
    await adapter.audit(
      { context: {} as never } as never,
      {
        action: 'CREATE',
        actor: { userId: 'user-1' },
        before: null,
        after: voucher(),
      },
    );
    const detail = created[0].data.detail as Record<string, unknown>;
    expect(detail.statusChange).toBeUndefined();
  });

  it('lỗi ghi audit KHÔNG làm hỏng nghiệp vụ (fail-safe)', async () => {
    const { adapter, auditLog } = makeAdapter();
    auditLog.create.mockRejectedValueOnce(new Error('DB down'));
    await expect(
      adapter.audit(
        { context: {} as never } as never,
        {
          action: 'STATUS_CHANGE',
          actor: { userId: 'user-1' },
          before: voucher(),
          after: voucher(),
          statusChange: { fromStatus: 'DRAFT', toStatus: 'ORDERED' },
        },
      ),
    ).resolves.toBeUndefined();
  });
});

describe('H2 — mã hành động dùng chung BE/FE', () => {
  it('`INBOUND_STATUS_CHANGE` là hằng số, không gõ tay', () => {
    expect(INBOUND_AUDIT_ACTIONS.STATUS_CHANGE).toBe(
      'INBOUND_STATUS_CHANGE',
    );
  });

  it('mã hành động không vượt quá 50 ký tự (cột `action` VarChar(50))', () => {
    for (const action of Object.values(INBOUND_AUDIT_ACTIONS)) {
      expect(action.length).toBeLessThanOrEqual(50);
    }
  });
});
