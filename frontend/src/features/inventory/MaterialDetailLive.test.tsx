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

  it('hien thi 6 chi so trong 6 o rieng biet', async () => {
    G.__mdStockReports = async () => ({ items: [liveRow], asOf: '2026-11-17T00:00:00.000Z' });
    G.__mdStockCard = async () => ({ items: [cardItem], asOf: '2026-11-17T00:00:00.000Z', opening: '10', inbound: '5', outbound: '3', closing: '12' });
    const { container } = renderDetail('N_A35', ['stock:view']);
    await waitFor(() => expect(screen.getAllByText('Dữ liệu trực tiếp').length).toBeGreaterThan(0));

    const metrics = Array.from(container.querySelectorAll<HTMLElement>('[data-metric]'));
    expect(metrics.map((m) => m.getAttribute('data-metric'))).toEqual([
      'Tồn đầu',
      'Tổng nhập',
      'Tổng xuất',
      'Tồn cuối',
      'Thực kiểm',
      'Đối chiếu',
    ]);
    // Tồn cuối bám công thức kế toán: 10 + 5 - 3 = 12.
    const closing = metrics.find((m) => m.getAttribute('data-metric') === 'Tồn cuối');
    expect(closing?.textContent).toContain('12');
  });

  it('thuc kiem tu dot kiem ke dua vao o Thuc kiem va Doi chieu', async () => {
    G.__mdStockReports = async () => ({ items: [liveRow], asOf: '2026-11-17T00:00:00.000Z' });
    G.__mdStockCard = async () => ({ items: [cardItem], asOf: '2026-11-17T00:00:00.000Z', opening: '10', inbound: '5', outbound: '3', closing: '12' });
    G.__mdStocktakes = async () => ({
      items: [{
        id: 'st-1',
        stockTakeNumber: 'KK-01',
        warehouseId: 'wh-1',
        warehouseCode: 'KCTY',
        warehouseName: 'Kho KCTY',
        stockTakePeriod: '2026-11',
        stockTakeDate: '2026-11-20',
        stockTakerId: 'u-1',
        stockTakerName: 'Ke toan kho',
        status: 'APPROVED',
        approvedById: null,
        approvedByName: null,
        approvedAt: null,
        note: null,
        lines: [{
          id: 'l1',
          materialCode: 'N_A35',
          materialName: 'Bo xu ly Colorlight A35',
          unit: 'Cai',
          batchId: null,
          batchCode: null,
          systemQuantity: '10',
          isCounted: true,
          actualQuantity: '15',
          discrepancyQuantity: '5',
          discrepancyReason: null,
          countedById: 'u-1',
          countedAt: null,
          countedByName: 'Ke toan kho',
        }],
      }],
    });
    const { container } = renderDetail('N_A35', ['stock:view']);
    await waitFor(() => expect(screen.getAllByText('Dữ liệu trực tiếp').length).toBeGreaterThan(0));

    const metrics = Array.from(container.querySelectorAll<HTMLElement>('[data-metric]'));
    const counted = metrics.find((m) => m.getAttribute('data-metric') === 'Thực kiểm');
    const variance = metrics.find((m) => m.getAttribute('data-metric') === 'Đối chiếu');
    // Thực kiểm = 15; đối chiếu = 15 - 12 = +3 (thừa).
    expect(counted?.textContent).toContain('15');
    expect(variance?.textContent).toContain('+3');
    expect(variance?.textContent).toContain('Thừa');
  });

  it('chua co dot kiem ke thi Doi chieu hien — chu bia chenh lech', async () => {
    G.__mdStockReports = async () => ({ items: [liveRow], asOf: '2026-11-17T00:00:00.000Z' });
    G.__mdStockCard = async () => ({ items: [cardItem], asOf: '2026-11-17T00:00:00.000Z', opening: '10', inbound: '5', outbound: '3', closing: '12' });
    const { container } = renderDetail('N_A35', ['stock:view']);
    await waitFor(() => expect(screen.getAllByText('Dữ liệu trực tiếp').length).toBeGreaterThan(0));
    const variance = container.querySelector<HTMLElement>('[data-metric="Đối chiếu"]');
    expect(variance?.textContent).toContain('—');
    expect(variance?.textContent).toContain('Cần thực kiểm để đối chiếu');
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
