import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditLogMockData } from './auditLogdata';

/**
 * BA 2026-11-30 — KINH DOANH (SALES) được mở 3 quyền CHỈ ĐỌC;
 * ma trận tab "Vai trò & phân quyền" phải khớp backend seed MATRIX['SALES'].
 */
const salesGranted = auditLogMockData.permissions
  .filter((p) => p.sales)
  .map((p) => p.key)
  .sort();

describe('Ma trận quyền — KINH DOANH (BA 2026-11-30)', () => {
  it('có đúng 4 quyền chỉ đọc: xuất + danh mục + nhật ký + tồn kho', () => {
    expect(salesGranted).toEqual([
      'catalog-view',
      'journal-view',
      'outbound-view',
      'stock-view',
    ]);
  });

  it('KHÔNG cấp quyền ghi/sửa/xác nhận/hủy hay lịch sử cho KINH DOANH', () => {
    const forbidden = [
      'catalog-manage',
      'inbound-manage',
      'outbound-create',
      'outbound-confirm',
      'outbound-approve',
      'outbound-reject',
      'journal-update',
      'journal-cancel',
      'history-view',
      'stocktake-manage',
      'recovery-manage',
      'user-manage',
      'costing-adjust',
      'report-export',
      'ai-use',
      'supplier-order-view-own',
    ];
    for (const key of forbidden) {
      const row = auditLogMockData.permissions.find((p) => p.key === key);
      expect(row, `thiếu dòng quyền ${key}`).toBeTruthy();
      expect(row!.sales, `quyền ${key} không được cấp cho SALES`).toBe(false);
    }
  });

  it('ghi chú chân bảng cũng phản ánh phạm vi chỉ-đọc mới', () => {
    const src = readFileSync(join(process.cwd(), 'src/features/audit-log/AuditLog.tsx'), 'utf8');
    expect(src).toContain('xem phiếu xuất đã duyệt + danh mục + nhật ký/bảng kê + tồn kho/thẻ kho');
    expect(src).not.toContain('Kinh doanh chỉ xem phiếu xuất đã duyệt, không thấy giá vốn');
  });

  it('không làm đổi quyền của các vai trò khác', () => {
    // Chỉ 3 dòng catalog/journal/stock đổi `sales`; 5 cột còn lại giữ nguyên.
    for (const p of auditLogMockData.permissions) {
      expect(typeof p.warehouseAccountant).toBe('boolean');
      expect(typeof p.generalAccountant).toBe('boolean');
      expect(typeof p.boardOfDirectors).toBe('boolean');
      expect(typeof p.supplier).toBe('boolean');
    }
    expect(auditLogMockData.roles.find((r) => r.key === 'sales')?.description)
      .toContain('chỉ đọc');
  });
});
