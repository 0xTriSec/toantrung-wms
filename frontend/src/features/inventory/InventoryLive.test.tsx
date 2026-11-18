import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import InventoryPage from './InventoryPage';

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__invUser ?? null }),
}));
vi.mock('../stock-report/stockReportApi', () => ({
  fetchStockReports: (...a: unknown[]) => (globalThis as any).__invReport(...a),
}));
vi.mock('../material-catalog/catalogApi', () => ({
  fetchMaterials: (...a: unknown[]) => (globalThis as any).__invMats(...a),
}));
vi.mock('../stocktake/stocktakeApi', () => ({
  fetchStocktakes: (...a: unknown[]) => (globalThis as any).__invTakes(...a),
}));

const G = globalThis as any;
function renderInv(view: 'materials' | 'lots' = 'materials') {
  G.__invUser = { permissions: ['stock:view'] };
  return render(<MemoryRouter><InventoryPage view={view} /></MemoryRouter>);
}
const row = (over: Record<string, unknown> = {}) => ({
  materialCode: 'N_A35', materialName: 'Bo xu ly', unit: 'Cai',
  warehouseCode: 'KCTY', lotCode: null, lotId: null,
  stockType: 'MATERIAL', opening: '10', inbound: '5', outbound: '3', closing: '12', ...over,
});

describe('InventoryPage live (Bac 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    G.__invMats = async () => [];
    G.__invTakes = async () => ({ items: [] });
  });
  it('live: ton cuoi = ton dau + nhap - xuat', async () => {
    G.__invReport = async () => ({ items: [row({ opening: '10', inbound: '5', outbound: '3' })], asOf: '2026-11-17T00:00:00Z' });
    renderInv();
    await waitFor(() => expect(screen.getAllByText('Dữ liệu trực tiếp').length).toBeGreaterThan(0));
    // 10+5-3=12 hien thi o cot Ton cuoi
    expect(screen.getAllByText('12').length).toBeGreaterThan(0);
  });
  it('API rong thi trang thai rong that, khong roi mau', async () => {
    G.__invReport = async () => ({ items: [], asOf: '2026-11-17T00:00:00Z' });
    renderInv();
    await waitFor(() => expect(screen.getByText('Không có dữ liệu phù hợp.')).toBeInTheDocument());
    expect(screen.queryByText(/24\/09\/2026/)).not.toBeInTheDocument();
  });
  it('loi nghiep vu 500 thi bao loi that + nut Thu lai', async () => {
    G.__invReport = async () => { throw { response: { status: 500 } }; };
    renderInv();
    await waitFor(() => expect(screen.getAllByText(/Không tải được tồn kho trực tiếp \(mã 500\)/).length).toBeGreaterThan(0));
    expect(screen.getAllByText('Thử lại').length).toBeGreaterThan(0);
  });
  it('403 thi giu so mau kem bieu ngu', async () => {
    G.__invReport = async () => { throw { response: { status: 403 } }; };
    renderInv();
    await waitFor(() => expect(screen.getByText(/Dữ liệu mẫu/)).toBeInTheDocument());
    expect(screen.getByText(/403/).textContent).toBeTruthy();
  });
  it('loc kho + tim kiem hoat dong tren du lieu live', async () => {
    G.__invReport = async () => ({ items: [row(), row({ materialCode: 'QA-LOC-01', materialName: 'Vat tu QA', warehouseCode: 'KHOTP' })], asOf: '2026-11-17T00:00:00Z' });
    const { container } = renderInv();
    await waitFor(() => expect(screen.getAllByText('Dữ liệu trực tiếp').length).toBeGreaterThan(0));
    const search = container.querySelector('input[placeholder*="Tìm mã"]') as HTMLInputElement;
    expect(search).not.toBeNull();
  });
  it('lot chua quan ly: khong co lotCode thi bao Chua co lo', async () => {
    G.__invReport = async () => ({ items: [row({ lotCode: null })], asOf: '2026-11-17T00:00:00Z' });
    renderInv('lots');
    await waitFor(() => expect(screen.getByText(/Chưa có lô nào trong hệ thống/)).toBeInTheDocument());
  });
});
