/**
 * HỒI QUY BA 2026-11-30 — Bộ lọc trạng thái PHIẾU THU HỒI.
 *
 * Lỗi đã sửa: dropdown "Trạng thái" và "Trạng thái thu hồi" từng CÙNG bind
 * vào `value.status`. Chọn "Thu hồi" ở dropdown thứ 2 làm dropdown thứ 1
 * hiện giá trị lạ `recovery:PENDING...`, và khi hủy phiếu thì phiếu biến
 * mất khỏi danh sách mà kế toán không hiểu tại sao.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ReceiptFilters, { type ReceiptFilterValues } from './ReceiptFilters';

function renderFilters(onChange: (v: ReceiptFilterValues) => void, value: ReceiptFilterValues = { search: '' }) {
  return render(<ReceiptFilters value={value} onChange={onChange} />);
}

describe('ReceiptFilters — tách trạng thái thu hồi khỏi trạng thái nhập', () => {
  it('chon "Thu hồi" chi thay recoveryStatus, khong doi status', () => {
    const onChange = vi.fn();
    renderFilters(onChange);
    const selects = document.querySelectorAll('.ant-select');
    // Select thứ 2 = "Trạng thái thu hồi".
    fireEvent.mouseDown(selects[1].querySelector('.ant-select-selector')!);
    fireEvent.click(screen.getByTitle('Thu hồi'));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ recoveryStatus: 'recovery:PENDING_PROCESSING' }),
    );
    // Không được ghi đè field `status` của phiếu nhập bằng mã thu hồi.
    expect(onChange.mock.calls[0][0].status).toBeUndefined();
  });

  it('xoa loc danh sach ca 2 truong trang thai', () => {
    const onChange = vi.fn();
    renderFilters(onChange, {
      search: 'TH123',
      status: 'draft',
      recoveryStatus: 'recovery:PENDING_PROCESSING',
    });
    fireEvent.click(screen.getByRole('button', { name: /Xóa lọc/ }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ status: undefined, recoveryStatus: undefined, search: '' }),
    );
  });
});
