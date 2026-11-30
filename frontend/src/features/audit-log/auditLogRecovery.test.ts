/**
 * HỒI QUY BA 2026-11-29 (lần 2) — Nhật ký hoạt động hiển thị PHIẾU THU HỒI.
 *
 * Vì sao:
 *  Module recovery TRƯỚC ĐÂY không ghi `audit_logs` -> mọi thao tác thu hồi
 *  vật tư VÔ HÌNH với kế toán. Nay BE ghi action `RECOVERY_RETURN_CREATE`
 *  + entity `recovery-return`, và FE phải:
 *   1. Nhận diện đúng loại chứng từ ("Phiếu thu hồi").
 *   2. Hiện số phiếu (TH...) ở cột MÃ THAM CHIẾU.
 *   3. Hiển thị trạng thái "Thu hồi" (KHÔNG lộ mã thô `PENDING_PROCESSING`).
 */
import { describe, expect, it } from 'vitest';
import { mapAuditItemToEntry } from './auditLogservice';

describe('Nhat ky hoat dong — PHIẾU THU HỒI (RECOVERY_RETURN_CREATE)', () => {
  const base = {
    id: 'log-rec-1',
    createdAt: '2026-11-29T02:00:00.000Z',
    entity: 'recovery-return',
    entityId: 'aaaaaaaa-1111-4111-8111-111111111111',
    actorId: 'kho-1',
    actorUsername: 'ketoankho01',
    actorName: 'Kế toán kho 01',
  };

  it('nhan dien loai chung tu "Phiếu thu hồi"', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_CREATE',
      detail: {
        before: null,
        after: {
          returnNumber: 'TH2026000001',
          returnDate: '2026-11-29',
          status: 'PENDING_PROCESSING',
          warehouseCode: 'THUHOI',
          projectCode: 'CT_DEMO_001',
          lines: [{ materialCode: 'ALU-TC-IN', quantity: '1' }],
        },
      },
    });
    expect(entry.target).toBe('Phiếu thu hồi');
    expect(entry.materialGroup).toBe('Chứng từ');
  });

  it('hien thi so phieu TH... o cot ma tham chieu', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_CREATE',
      detail: {
        before: null,
        after: {
          returnNumber: 'TH2026000001',
          status: 'PENDING_PROCESSING',
          warehouseCode: 'THUHOI',
          projectCode: 'CT_DEMO_001',
        },
      },
    });
    expect(entry.reference).toBe('TH2026000001');
  });

  it('trang thai PENDING_PROCESSING -> "Thu hồi" (KHONG lo ma tho)', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_CREATE',
      detail: {
        before: null,
        after: {
          returnNumber: 'TH2026000001',
          status: 'PENDING_PROCESSING',
        },
      },
    });
    expect(entry.newValue).toContain('Thu hồi');
    expect(entry.newValue).not.toContain('PENDING_PROCESSING');
  });

  it('ly do mo ta la "ghi nhan phieu thu hoi"', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_CREATE',
      detail: {
        before: null,
        after: {
          returnNumber: 'TH2026000001',
          status: 'PENDING_PROCESSING',
        },
      },
    });
    expect(entry.reason).toBe(
      'Ghi nhận phiếu thu hồi vật tư về kho thu hồi',
    );
  });

  it('rawAction giu nguyen de loc theo hanh dong "Thu hoi"', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_CREATE',
      detail: { before: null, after: { returnNumber: 'TH1' } },
    });
    expect(entry.rawAction).toBe('RECOVERY_RETURN_CREATE');
  });
});

/**
 * HỒI QUY BA 2026-11-29 lần 6 — ĐIỀU CHỈNH PHIẾU THU HỒI trên /audit-log.
 *
 * Vì sao: trước đây thao tác "Điều chỉnh" phiếu thu hồi KHÔNG ghi audit ->
 * kế toán không thấy gì trên nhật ký (BA phản ánh). Nay BE ghi action
 * `RECOVERY_RETURN_UPDATE`; FE phải hiện đúng:
 *   1. badge hành động = "Điều chỉnh" (KHÔNG phải "Sửa" — dễ hiểu nhầm
 *      là lập phiếu mới),
 *   2. đối tượng = "Phiếu thu hồi",
 *   3. mã tham chiếu = số phiếu gốc,
 *   4. giá trị cũ/mới = SO SÁNH SỐ LƯỢNG từng dòng vật tư (trạng thái phiếu
 *      không đổi nên so trạng thái sẽ ra "Thu hồi" ở cả hai bên -> vô nghĩa).
 */
describe('Nhat ky hoat dong — ĐIỀU CHỈNH PHIẾU THU HỒI (RECOVERY_RETURN_UPDATE)', () => {
  const base = {
    id: 'log-rec-upd-1',
    createdAt: '2026-11-30T00:10:00.000Z',
    entity: 'recovery-return',
    entityId: 'bbbbbbbb-2222-4222-8222-222222222222',
    actorId: 'kho-1',
    actorUsername: 'ketoankho01',
    actorName: 'Kế toán kho 01',
  };

  const updateDetail = {
    before: {
      returnNumber: 'TH12345',
      returnDate: '2026-11-29',
      status: 'PENDING_PROCESSING',
      warehouseCode: 'THUHOI',
      projectCode: 'CT_UTH_Led',
      lines: [{ materialCode: 'CABINET', quantity: '9', materialCondition: 'usable' }],
    },
    after: {
      returnNumber: 'TH12345',
      returnDate: '2026-11-29',
      status: 'PENDING_PROCESSING',
      warehouseCode: 'THUHOI',
      projectCode: 'CT_UTH_Led',
      lines: [{ materialCode: 'CABINET', quantity: '12', materialCondition: 'usable' }],
    },
  };

  it('hanh dong hien "Điều chỉnh" (action = adjust)', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_UPDATE',
      detail: updateDetail,
    });
    expect(entry.action).toBe('adjust');
  });

  it('doi tuong la "Phiếu thu hồi"', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_UPDATE',
      detail: updateDetail,
    });
    expect(entry.target).toBe('Phiếu thu hồi');
  });

  it('ma tham chieu la so phieu GOC (khong doi so chung tu)', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_UPDATE',
      detail: updateDetail,
    });
    expect(entry.reference).toBe('TH12345');
  });

  it('gia tri CU/MOI so sanh SO LUONG tung dong vat tu', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_UPDATE',
      detail: updateDetail,
    });
    expect(entry.oldValue).toContain('CABINET');
    expect(entry.oldValue).toContain('9');
    expect(entry.newValue).toContain('CABINET');
    expect(entry.newValue).toContain('12');
  });

  it('ly do mo ta ro la dieu chinh phiếu thu hoi', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_UPDATE',
      detail: updateDetail,
    });
    expect(entry.reason).toContain('Điều chỉnh phiếu thu hồi');
  });

  it('rawAction giu nguyen de loc theo hanh dong', () => {
    const entry = mapAuditItemToEntry({
      ...base,
      action: 'RECOVERY_RETURN_UPDATE',
      detail: updateDetail,
    });
    expect(entry.rawAction).toBe('RECOVERY_RETURN_UPDATE');
  });
});

/**
 * BA 2026-11-30: hủy phiếu thu hồi đã ghi tồn phải hiện trong /audit-log
 * với nhãn "Hủy", trạng thái trước/sau "Thu hồi" -> "Đã hủy",
 * và lý do KHÔNG được gộp nhầm thành "Hủy phiếu nhập".
 */
describe('Nhat ky hoat dong — HỦY PHIẾU THU HỒI (RECOVERY_RETURN_CANCEL)', () => {
  const base = {
    id: 'log-rec-cancel-1',
    createdAt: '2026-11-30T03:00:00.000Z',
    entity: 'recovery-return',
    entityId: 'aaaaaaaa-1111-4111-8111-111111111111',
    actorId: 'ktk-1',
    actorUsername: 'ketoankho01',
    actorName: 'Kế toán tổng hợp 01',
  };
  const detail = {
    before: {
      returnNumber: 'TH2026000001',
      status: 'PENDING_PROCESSING',
      lines: [{ materialCode: 'CABINET', quantity: '9' }],
    },
    after: {
      returnNumber: 'TH2026000001',
      status: 'CANCELLED',
      lines: [],
    },
    reason: 'Hủy do thu hồi nhầm công trình',
  };

  it('hien Huy / Phieu thu hoi / TH... va old->new la Thu hoi -> Da huy', () => {
    const entry = mapAuditItemToEntry({ ...base, action: 'RECOVERY_RETURN_CANCEL', detail });
    expect(entry.action).toBe('cancel');
    expect(entry.target).toBe('Phiếu thu hồi');
    expect(entry.reference).toBe('TH2026000001');
    expect(entry.reason).toContain('Hủy phiếu thu hồi');
    expect(entry.reason).not.toContain('Hủy phiếu nhập');
    expect(entry.oldValue).toContain('Thu hồi');
    expect(entry.newValue).toContain('Đã hủy');
    expect(entry.rawAction).toBe('RECOVERY_RETURN_CANCEL');
  });
});
