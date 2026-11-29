/**
 * HỒI QUY BA 2026-11-29 (lần 5) — gợi ý SỐ CHỨNG TỪ phải theo LOẠI PHIẾU.
 *
 * Vì sao:
 *  Form tạo phiếu gợi ý số chứng từ từ 2 nguồn:
 *   - effect `[]`         -> số phiếu NHẬP KHO (`GET /inbound-vouchers`)
 *   - effect `[isRecovery]` -> số phiếu THU HỒI (`GET /recovery/returns`)
 *  Hai effect hoàn tất theo bất kỳ thứ tự nào (async). Nếu effect phiếu nhập
 *  set state SAU effect thu hồi -> **ghi đè** danh sách `TH` -> kế toán mở
 *  form điều chỉnh PHIẾU THU HỒI mà thấy gợi ý `PNK...` -> dễ lập nhầm loại
 *  chứng từ.
 *
 * Nguyên tắc:
 *  - Chế độ thu hồi -> gợi ý prefix `TH` (và danh sách dropdown chỉ có `TH`).
 *  - Chế độ phiếu nhập kho -> KHÔNG gợi ý `TH`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { Form } from 'antd';

vi.mock('../material-catalog/catalogApi', () => ({
  fetchSuppliers: async () => [],
  fetchWarehouses: async () => [
    { warehouseCode: 'THUHOI', warehouseName: 'Kho Thu Hoi' },
    { warehouseCode: 'KCTY', warehouseName: 'Kho Cong Ty' },
  ],
  fetchProjectSites: async () => [],
}));
vi.mock('./inboundVoucherApi', () => ({
  fetchInboundVouchers: async () => ({
    items: [{ id: 'v1', receiptNumber: 'PNK233542436234324' }],
    total: 1,
    page: 1,
    pageSize: 100,
  }),
}));
vi.mock('./recoveryReturnApi', () => ({
  fetchRecoveryReturns: async () => ({
    items: [{ id: 'r1', returnNumber: 'TH12345' }],
    total: 1,
    page: 1,
    pageSize: 100,
  }),
}));
vi.mock('./receiptStorage', () => ({
  getReceiptDocuments: () => [],
}));

import ReceiptGeneralInfo from './ReceiptGeneralInfo';

afterEach(() => cleanup());

/** Render form với kho nhập cho trước. */
function renderForm(warehouseCode?: string) {
  return render(
    <Form initialValues={{ warehouseCode }}>
      <ReceiptGeneralInfo mode="purchase" />
    </Form>,
  );
}

/**
 * Số chứng từ được gợi ý hiện tại.
 *
 * Nút gợi ý nằm trong `Form.Item extra` -> text "Gợi ý số tiếp theo:" thuộc
 * span CHA, còn nút chỉ chứa số ("PNK233542436234325"). Vì vậy tìm nút theo
 * nội dung số, không theo text của nút.
 */
function suggestedNumber(): string | null {
  const btn = screen
    .getAllByRole('button')
    .find((b) => /^[A-Za-z]+\d+$/.test(b.textContent?.trim() ?? ''));
  return btn ? (btn.textContent ?? '').trim() : null;
}

describe('Goi y so chung tu theo loai phieu (BA 2026-11-29 lan 5)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('che do THU HOI -> goi y prefix TH (KHONG phai PNK/MH)', async () => {
    renderForm('THUHOI');
    await waitFor(() => {
      expect(document.body.textContent).toContain('Gợi ý số tiếp theo');
    }, { timeout: 10000 });
    expect(suggestedNumber()).toMatch(/^TH\d+$/);
  }, 20000);

  it('che do NHAP KHO -> KHONG goi y prefix TH', async () => {
    renderForm('KCTY');
    await waitFor(() => {
      expect(suggestedNumber()).toBeTruthy();
    }, { timeout: 10000 });
    expect(suggestedNumber()).not.toMatch(/^TH\d+$/);
  }, 20000);
});
