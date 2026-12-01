import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import StockCardPage from './StockCardPage';

const mocks = vi.hoisted(() => ({ card: vi.fn(), report: vi.fn() }));
vi.mock('../stock-report/stockReportApi', () => ({
  fetchStockCard: mocks.card, fetchStockReports: mocks.report,
}));

const movement = (balance?: string | null) => ({
  id: 'in', documentDate: '2026-11-01', documentNumber: 'PNK_TEST', operationType: 'IN',
  direction: 'IN', quantity: '5.125', materialCode: 'MAT1', materialName: 'Test material',
  unit: 'piece', lotCode: 'LOT1', warehouseCode: 'K1', projectCode: null,
  partnerCode: null, description: null, status: 'POSTED', balance,
});
const response = (overrides: Record<string, unknown> = {}) => ({
  items: [movement(null)], total: 1, page: 1, pageSize: 20, asOf: '2026-11-30T00:00:00Z',
  opening: '10.125', inbound: '5.125', outbound: '0', closing: '15.25',
  runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY', ...overrides,
});
function renderCard() { return render(<MemoryRouter initialEntries={['/inventory/stock-card?material=MAT1']}><StockCardPage /></MemoryRouter>); }

describe('Stock card pending posting order', () => {
  beforeEach(() => {
    cleanup(); vi.clearAllMocks();
    mocks.report.mockResolvedValue({ items: [{ materialCode: 'MAT1', materialName: 'Test material', unit: 'piece', warehouseCode: 'K1' }] });
  });
  it.each([null, undefined, '999.875'])('does not show an unverified row balance %s as zero or a trusted amount', async (balance) => {
    mocks.card.mockResolvedValue(response({ items: [movement(balance)] }));
    const { container } = renderCard();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Chưa có thứ tự ghi sổ đã xác minh'));
    const row = [...container.querySelectorAll('tbody tr')].find((element) => element.textContent?.includes('PNK_TEST'))!;
    expect(row).toBeDefined();
    expect(row.querySelectorAll('td')[7].textContent).toBe('—');
    expect(row.textContent).not.toContain('999.875');
    expect(container.querySelector('.balance-row')?.textContent).toContain('15.25');
  });
  it('suppresses legacy numeric balances when metadata is missing', async () => {
    mocks.card.mockResolvedValue(response({ items: [movement('999.875')], runningBalanceStatus: undefined, orderStatus: undefined }));
    const { container } = renderCard();
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    expect(container.textContent).not.toContain('999.875');
  });
  it('never converts null into zero even if an inconsistent response says VERIFIED', async () => {
    mocks.card.mockResolvedValue(response({ items: [movement(null)], runningBalanceStatus: 'VERIFIED', orderStatus: 'POSTING_ORDER' }));
    const { container } = renderCard();
    await waitFor(() => expect(screen.getByText('PNK_TEST')).toBeInTheDocument());
    const row = [...container.querySelectorAll('tbody tr')].find((element) => element.textContent?.includes('PNK_TEST'))!;
    expect(row.querySelectorAll('td')[7].textContent).toBe('—');
  });
});
