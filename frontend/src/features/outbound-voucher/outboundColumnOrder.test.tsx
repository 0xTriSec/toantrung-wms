import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import OutboundList, { type OutboundVoucher } from './OutboundList';

vi.mock('../../components/VoucherPrint02VT', () => ({
  default: () => null,
}));

/**
 * BA 2026-11-28: sap xep lai thu tu cot cua trang "Danh sach phieu xuat kho"
 * (/outbound):
 *   Ngay CT | So CT | Ma Lo | Ma VT | Ten VT | So Luong | Kho |
 *   Ma Cong Trinh | Do Tuong Nhan | Trang Thai | Thao Tac
 *
 * Test render THAT (khong phai source) de bao dam du lieu trong <tbody>
 * that su khop voi tieu de — tranh truong hop sap xep sai chi mot ben.
 */

const EXPECTED_HEADERS = [
  'NGÀY CT',
  'SỐ CT',
  'MÃ LÔ',
  'MÃ VT',
  'TÊN VẬT TƯ',
  'SỐ LƯỢNG',
  'KHO',
  'MÃ CÔNG TRÌNH',
  'ĐỐI TƯỢNG NHẬN',
  'TRẠNG THÁI',
  'THAO TÁC',
];

const voucher: OutboundVoucher = {
  id: 'v-1',
  code: 'PX2026000001',
  date: '2026-11-27',
  warehouseId: 'w-1',
  warehouse: 'KCTY',
  recipientId: 'r-1',
  receiver: 'Công ty CP XYZ',
  projectId: 'p-1',
  projectCode: 'CT-01',
  status: 'CONFIRMED',
  createdBy: 'u-1',
  version: 1,
  items: [
    {
      id: 'i-1',
      materialCode: 'A200',
      materialName: 'Vật tư A200',
      batchId: 'LOT-XYZ',
      quantity: 12.5,
      unit: 'Cái',
    },
  ],
};

describe('Thu tu cot trang Danh sach phieu xuat kho (/outbound)', () => {
  it('thead render dung thu tu cot theo BA 2026-11-28', () => {
    render(<OutboundList vouchers={[voucher]} />);
    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.trim());
    expect(headers).toEqual(EXPECTED_HEADERS);
  });

  it('du lieu trong tbody khop dung thu tu cot', () => {
    render(<OutboundList vouchers={[voucher]} />);
    const cells = screen
      .getAllByRole('cell')
      .map((cell) => cell.textContent?.trim() ?? '');

    // Hang du lieu dau tien cua phieu xuat.
    expect(cells[0]).toBe('27/11/2026'); // NGAY CT
    expect(cells[1]).toBe('PX2026000001'); // SO CT
    expect(cells[2]).toBe('LOT-XYZ'); // MA LO
    expect(cells[3]).toBe('A200'); // MA VT
    expect(cells[4]).toBe('Vật tư A200'); // TEN VAT TU
    expect(cells[5]).toBe('12,5 Cái'); // SO LUONG
    expect(cells[6]).toBe('KCTY'); // KHO
    expect(cells[7]).toBe('CT-01'); // MA CONG TRINH
    expect(cells[8]).toBe('Công ty CP XYZ'); // DOI TUONG NHAN
    expect(cells[9]).toContain('Hoàn thành'); // TRANG THAI
    expect(cells[10]).toContain('Xem'); // THAO TAC
  });

  it('gia tri rong (ma lo) van hien dung o cot MA LO', () => {
    render(
      <OutboundList
        vouchers={[
          {
            ...voucher,
            items: [{ ...voucher.items[0], batchId: null }],
          },
        ]}
      />,
    );
    const cells = screen
      .getAllByRole('cell')
      .map((cell) => cell.textContent?.trim() ?? '');
    expect(cells[2]).toBe('—'); // MA LO rong
    expect(cells[3]).toBe('A200'); // MA VT khong bi day sang
  });
});
