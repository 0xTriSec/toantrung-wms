import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '../../routes/paths';
import TransactionJournalPage from './TransactionJournalPage';

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'warehouse-1',
      username: 'warehouse',
      fullName: 'Kế toán kho',
      role: 'WAREHOUSE_ACCOUNTANT',
      partnerId: null,
      permissions: ['journal:view', 'inbound:manage', 'outbound:view', 'outbound:create'],
      mustChangePassword: false,
    },
  }),
}));

vi.mock('../inventory/journalApi', () => ({
  fetchInventoryJournal: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 }),
}));

vi.mock('../inbound-voucher/inboundVoucherApi', () => ({
  fetchInboundVouchers: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 }),
}));

vi.mock('../outbound-voucher/outboundVoucherApi', () => ({
  fetchOutboundVouchers: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 }),
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}{location.search}</div>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[ROUTES.journal]}>
      <Routes>
        <Route path={ROUTES.journal} element={<TransactionJournalPage />} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('TransactionJournalPage', () => {
  beforeEach(() => localStorage.clear());

  it('hiển thị nhật ký theo chứng từ nhập/xuất thay vì nhật ký biến động tồn', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Nhật ký nhập – xuất' })).toBeInTheDocument();
    expect(screen.getByText('Số CT')).toBeInTheDocument();
    expect(screen.getByText('Chiều')).toBeInTheDocument();
    expect(screen.getAllByText('Loại nghiệp vụ')).not.toHaveLength(0);
    expect(screen.getByText('Đối tượng')).toBeInTheDocument();
    expect(screen.queryByText('Loại tồn')).not.toBeInTheDocument();
    expect(screen.queryByText('Mã lô')).not.toBeInTheDocument();
  });

  it('có đủ lệnh tạo/import nhập và tạo xuất, đồng thời giữ đường quay lại nhật ký', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByText('+ Tạo lệnh'));
    expect(screen.getByRole('button', { name: /Tạo lệnh nhập/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import phiếu nhập' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Tạo lệnh xuất/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/outbound?create=1&returnTo=%2Fjournal');
  });

  it('phân trang danh sách chứng từ khi có nhiều hơn 20 kết quả', async () => {
    const user = userEvent.setup();
    localStorage.setItem('toantrung_wms_outbound_demo_v1', JSON.stringify(
      Array.from({ length: 21 }, (_, index) => ({
        id: `PX-${index + 1}`,
        code: `PXK-${String(index + 1).padStart(3, '0')}`,
        date: '2026-11-15',
        warehouse: 'KCTY',
        type: 'INTERNAL',
        receiver: 'Bộ phận kỹ thuật',
        status: 'DRAFT',
        createdBy: 'Kế toán kho',
        items: [{ materialCode: 'VT-01', materialName: 'Vật tư', lotCode: '', quantity: 1, unit: 'Cái' }],
      })),
    ));

    renderPage();
    expect(screen.getAllByRole('button', { name: 'Xem' })).toHaveLength(20);
    await user.click(screen.getByRole('button', { name: '›' }));
    expect(screen.getAllByRole('button', { name: 'Xem' })).toHaveLength(1);
  });
});
