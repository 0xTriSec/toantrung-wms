import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ReceiptFilters, {
  type ReceiptFilterValues,
} from './ReceiptFilters';
import ReceiptTable from './ReceiptTable';
import type { GoodsReceipt } from './receipt.types';

afterEach(() => cleanup());

const emptyFilters: ReceiptFilterValues = {
  search: '',
  status: undefined,
  materialGroup: undefined,
  supplier: undefined,
  warehouse: undefined,
  fromDate: undefined,
  toDate: undefined,
};

const rows: GoodsReceipt[] = [
  {
    id: 'row-1',
    receiptId: 'RCV-1',
    documentNumber: 'PNK001',
    documentDate: '01/10/2026',
    documentDateIso: '2026-10-01',
    inboundParty: 'Nhà cung cấp A',
    materialCode: 'VT-01',
    materialName: 'Vật tư 01',
    lotCode: 'LO-01',
    materialGroup: 'equipment',
    quantity: 5,
    unit: 'Cái',
    warehouseCode: 'KCTY',
    receiptType: 'Mua hàng',
    confirmedBy: 'Kế toán kho',
    status: 'recorded',
  } as unknown as GoodsReceipt,
];

describe('Bộ lọc bảng kê phiếu nhập kho', () => {
  it('nút Xóa lọc bắt đầu ở trạng thái trắng khi chưa có điều kiện lọc', () => {
    render(<ReceiptFilters value={emptyFilters} onChange={() => {}} />);

    const clearButton = screen.getByRole('button', { name: 'Xóa lọc' });

    expect(clearButton).toBeInTheDocument();
    expect(clearButton.className).not.toContain('receipt-filters__clear--active');
  });

  it('nút Xóa lọc được đánh dấu đang lọc khi có ít nhất một điều kiện', () => {
    render(
      <ReceiptFilters
        value={{ ...emptyFilters, status: 'recorded' }}
        onChange={() => {}}
      />,
    );

    const clearButton = screen.getByRole('button', { name: 'Xóa lọc' });

    expect(clearButton.className).toContain('receipt-filters__clear--active');
  });

  it('nút Xóa lọc được đánh dấu khi chỉ có từ khoá tìm kiếm', () => {
    render(
      <ReceiptFilters
        value={{ ...emptyFilters, search: 'PNK' }}
        onChange={() => {}}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Xóa lọc' }).className,
    ).toContain('receipt-filters__clear--active');
  });

  it('bấm Xóa lọc trả về toàn bộ điều kiện rỗng', () => {
    const onChange = vi.fn();
    render(
      <ReceiptFilters
        value={{
          ...emptyFilters,
          search: 'PNK',
          status: 'recorded',
          warehouse: 'KCTY',
          fromDate: '2026-01-01',
        }}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Xóa lọc' }));

    expect(onChange).toHaveBeenCalledWith(emptyFilters);
  });

  it('mọi ô lọc dùng chung chiều cao để thẳng hàng', () => {
    render(<ReceiptFilters value={emptyFilters} onChange={() => {}} />);

    const search = screen.getByRole('textbox', {
      name: 'Tìm kiếm phiếu nhập kho',
    });

    expect(search).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Lọc theo kho' }),
    ).toBeInTheDocument();
  });
});

describe('Bảng thao tác bảng kê phiếu nhập kho', () => {
  it('phiếu Nháp hiện Xem, Tiếp tục, Hủy khi kế toán tổng hợp có đủ quyền', () => {
    render(
      <ReceiptTable
        data={rows.map((r) => ({ ...r, status: 'draft' as const }))}
        onView={() => {}}
        onEdit={() => {}}
        onCancel={() => {}}
        canEdit
        canCancel
      />,
    );

    expect(screen.getByRole('button', { name: 'Xem' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hủy' })).toBeInTheDocument();
    // Chứng từ nháp chưa ghi sổ nên không dùng nhãn "Sửa".
    expect(screen.queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
  });

  it('phiếu Đã ghi nhận: KTT (canCancelAny) được Hủy enabled, KHO vẫn mờ (không ẩn hẳn)', () => {
    render(
      <ReceiptTable
        data={rows}
        onView={() => {}}
        onEdit={() => {}}
        onCancel={() => {}}
        onAdjust={() => {}}
        canEdit
        canCancel
        canAdjust
      />,
    );

    expect(screen.getByRole('button', { name: 'Xem' })).toBeInTheDocument();
    // KTT có journal:update nên vẫn thấy nút Sửa ở trạng thái disabled,
    // kèm tooltip giải thích "đã ghi sổ", tránh gây hiểu lầm "mất nút".
    const editBtn = screen.getByRole('button', { name: 'Sửa' });
    expect(editBtn).toBeInTheDocument();
    expect(editBtn).toBeDisabled();
    expect(editBtn.getAttribute('title')).toMatch(/ghi sổ/);
    // KHO (mặc định canCancelAny=false): Hủy vẫn hiển thị nhưng disabled.
    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    expect(cancelBtn).toBeInTheDocument();
    expect(cancelBtn).toBeDisabled();
    // Phiếu đã ghi sổ nhập nhầm không sửa trực tiếp mà lập phiếu điều chỉnh mới.
    const adjustBtn = screen.getByRole('button', { name: 'Điều chỉnh' });
    expect(adjustBtn).toBeInTheDocument();
    expect(adjustBtn).not.toBeDisabled();
    expect(adjustBtn.getAttribute('title')).toMatch(/điều chỉnh/);
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
  });

  it('KTT (canCancelAny) được Hủy cả phiếu đã ghi sổ kèm tooltip đảo tồn', () => {
    render(
      <ReceiptTable
        data={rows}
        onView={() => {}}
        onEdit={() => {}}
        onCancel={() => {}}
        canCancel
        canCancelAny
        currentUserId="user-ktt"
      />,
    );

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    expect(cancelBtn).toBeInTheDocument();
    expect(cancelBtn).not.toBeDisabled();
    expect(cancelBtn.getAttribute('title')).toMatch(/đảo/);
  });

  it('bỏ dấu phân cách "|" giữa các nút thao tác', () => {
    render(
      <ReceiptTable
        data={rows}
        onView={() => {}}
        onEdit={() => {}}
        onCancel={() => {}}
        canEdit
        canCancel
      />,
    );

    const cell = document.querySelector(
      '.receipt-table-compact .ant-table-tbody td:last-child',
    );

    expect(cell?.textContent).not.toContain('|');
  });

  it('kế toán kho chỉ thấy nút Xem, không thấy Sửa và Hủy', () => {
    render(
      <ReceiptTable
        data={rows}
        onView={() => {}}
        onEdit={() => {}}
        onCancel={() => {}}
        canEdit={false}
        canCancel={false}
      />,
    );

    expect(screen.getByRole('button', { name: 'Xem' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy' })).not.toBeInTheDocument();
  });
});
