import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import MaterialDetailPage from './MaterialDetailPage';
import { ROUTES } from '../../routes/paths';

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__mdUser ?? null }),
}));

vi.mock('../stock-report/stockReportApi', () => ({
  fetchStockReports: (...args: unknown[]) => (globalThis as any).__mdStockReports(...args),
  fetchStockCard: (...args: unknown[]) => (globalThis as any).__mdStockCard(...args),
}));

vi.mock('../material-catalog/catalogApi', () => ({
  fetchMaterials: (...args: unknown[]) => (globalThis as any).__mdMaterials(...args),
}));

vi.mock('../stocktake/stocktakeApi', () => ({
  fetchStocktakes: (...args: unknown[]) => (globalThis as any).__mdStocktakes(...args),
}));

const G = globalThis as any;

function renderDetail(code: string, permissions: string[]) {
  G.__mdUser = { permissions };
  const path = ROUTES.inventoryMaterialDetail.replace(':materialCode', code);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={ROUTES.inventoryMaterialDetail} element={<MaterialDetailPage />} /></Routes>
    </MemoryRouter>,
  );
}

const liveRow = {
  materialCode: 'N_A35',
  materialName: 'Bo xu ly Colorlight A35',
  unit: 'Cai',
  warehouseCode: 'KCTY',
  lotCode: null,
  stockType: 'MATERIAL',
  opening: '10',
  inbound: '5',
  outbound: '3',
  closing: '12',
};

const cardItem = {
  id: 'c1',
  documentDate: '2026-11-10',
  documentNumber: 'PNK001',
  operationType: 'PURCHASE_RECEIPT',
  direction: 'IN',
  quantity: '5',
  materialCode: 'N_A35',
  materialName: 'Bo xu ly Colorlight A35',
  unit: 'Cai',
  lotCode: null,
  warehouseCode: 'KCTY',
  projectCode: null,
  partnerCode: null,
  description: 'Nhap mua',
  status: 'POSTED',
};

describe('MaterialDetailPage live (BUG-R17-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    G.__mdUser = null;
    G.__mdMaterials = async () => [];
    G.__mdStocktakes = async () => ({ items: [] });
  });

  it('API co phat sinh hien thi du lieu truc tiep', async () => {
    G.__mdStockReports = async () => ({ items: [liveRow], asOf: '2026-11-17T00:00:00.000Z' });
    G.__mdStockCard = async () => ({ items: [cardItem], asOf: '2026-11-17T00:00:00.000Z', opening: '10', inbound: '5', outbound: '3', closing: '12' });
    renderDetail('N_A35', ['stock:view']);
    await waitFor(() => expect(screen.getAllByText('Dữ liệu trực tiếp').length).toBeGreaterThan(0));
    expect(screen.queryByText('Không tìm thấy vật tư')).not.toBeInTheDocument();
  });

  it('API thanh cong nhung rong thi trang thai rong that, khong du lieu mau', async () => {
    G.__mdStockReports = async () => ({ items: [], asOf: '2026-11-17T00:00:00.000Z' });
    G.__mdStockCard = async () => ({ items: [], asOf: '2026-11-17T00:00:00.000Z', opening: '0', inbound: '0', outbound: '0', closing: '0' });
    renderDetail('QA-EMPTY-01', ['stock:view']);
    await waitFor(() => expect(screen.getByText('Chưa có phát sinh đã ghi sổ')).toBeInTheDocument());
    expect(screen.queryByText(/dữ liệu mẫu/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/24\/09\/2026/)).not.toBeInTheDocument();
  });

  it('403 thi bieu ngu mau', async () => {
    G.__mdStockReports = async () => { throw { response: { status: 403 } }; };
    G.__mdStockCard = async () => ({ items: [], asOf: '' });
    renderDetail('N_A35', ['stock:view']);
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('alert').textContent).toMatch(/403/);
  });

  it('500 thi trang thai loi nghiep vu khong roi mau', async () => {
    G.__mdStockReports = async () => { throw { response: { status: 500 } }; };
    G.__mdStockCard = async () => { throw { response: { status: 500 } }; };
    renderDetail('N_A35', ['stock:view']);
    await waitFor(() => expect(screen.getByText('Không tải được chi tiết vật tư trực tiếp')).toBeInTheDocument());
    expect(screen.queryByText(/Dữ liệu mẫu/)).not.toBeInTheDocument();
  });

  it('the kho khac bao cao thi canh bao', async () => {
    G.__mdStockReports = async () => ({ items: [liveRow], asOf: '2026-11-17T00:00:00.000Z' });
    G.__mdStockCard = async () => ({ items: [cardItem], asOf: '2026-11-17T00:00:00.000Z', opening: '10', inbound: '5', outbound: '3', closing: '999' });
    renderDetail('N_A35', ['stock:view']);
    await waitFor(() => expect(screen.getByText(/Lệch số liệu/)).toBeInTheDocument());
  });

  it('thieu stock:view thi khong goi API', async () => {
    const spy = vi.fn(async () => ({ items: [liveRow], asOf: '' }));
    G.__mdStockReports = spy;
    G.__mdStockCard = async () => ({ items: [], asOf: '' });
    renderDetail('N_A35', ['outbound:view']);
    await waitFor(() => expect(screen.queryByText('Dữ liệu trực tiếp')).not.toBeInTheDocument());
    expect(spy).not.toHaveBeenCalled();
  });
});
