import { renderToStaticMarkup } from 'react-dom/server';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import InventoryPage, { type InventoryView } from './InventoryPage';
import MaterialDetailPage from './MaterialDetailPage';
import StockCardPage from './StockCardPage';
import Sidebar from '../../components/layout/Sidebar';
import { ROUTES } from '../../routes/paths';

function renderPage(page: ReactNode, path: string = ROUTES.inventory, routePath: string = path) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={routePath} element={page} /></Routes>
    </MemoryRouter>,
  );
}

describe('inventory pages', () => {
  const inventoryViews: Array<[InventoryView, string]> = [
    ['materials', 'Tồn kho theo mã vật tư'],
    ['lots', 'Tồn kho theo mã lô'],
  ];

  it.each(inventoryViews)('renders the %s inventory view', (view, title) => {
    expect(renderPage(<InventoryPage view={view} />)).toContain(title);
  });

  it('includes recovered and finished stock in the general material view', () => {
    const markup = renderPage(<InventoryPage view="materials" />);
    expect(markup).toContain('R_Q2HI_DEMO');
    expect(markup).toContain('20712/2025/HĐCCTB');
    expect(markup).toContain('Tất cả kho');
  });

  it('keeps only the consolidated material inventory item in the sidebar', () => {
    const markup = renderPage(<Sidebar />);
    expect(markup).toContain('Tồn kho theo mã vật tư');
    expect(markup).not.toContain('>Tồn thành phẩm<');
    expect(markup).not.toContain('>Tồn kho thu hồi<');
  });

  it('exposes merged outbound, project, and report modules through the sidebar', () => {
    expect(renderPage(<Sidebar />, ROUTES.outbound)).toContain('Danh sách phiếu xuất');
    expect(renderPage(<Sidebar />, ROUTES.materialCatalogProjects)).toContain('Danh mục công trình');
    expect(renderPage(<Sidebar />, ROUTES.reports)).toContain('Báo cáo nhập – xuất – tồn');
  });

  it('shows recovered materials when THUHOI is selected in the general view', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<MemoryRouter><InventoryPage view="materials" /></MemoryRouter>);
    });
    const warehouseSelect = container.querySelector<HTMLSelectElement>('select[aria-label="Kho"]');
    expect(warehouseSelect).not.toBeNull();
    await act(async () => {
      if (!warehouseSelect) return;
      warehouseSelect.value = 'THUHOI';
      warehouseSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.textContent).toContain('Kho thu hồi');
    expect(container.textContent).toContain('R_Q2HI_DEMO');
    expect(container.textContent).not.toContain('N_A35');
    await act(async () => root.unmount());
  });

  it('loads a warehouse directly from the URL while keeping the shared page title', () => {
    const markup = renderPage(
      <InventoryPage view="materials" />,
      `${ROUTES.inventory}?warehouse=KHOTP`,
      ROUTES.inventory,
    );
    expect(markup).toContain('Tồn kho theo mã vật tư');
    expect(markup).toContain('Kho thành phẩm');
    expect(markup).toContain('20712/2025/HĐCCTB');
    expect(markup).not.toContain('N_A35');
  });

  it('renders the stock-card screen', () => {
    const stockCardMarkup = renderPage(<StockCardPage />, ROUTES.inventoryStockCard);
    expect(stockCardMarkup).toContain('Tồn cuối kỳ');
    expect(stockCardMarkup).toContain('Từ ngày');
    expect(stockCardMarkup).toContain('Xóa khoảng ngày');
  });

  it('renders a material detail from its route parameter', () => {
    const path = ROUTES.inventoryMaterialDetail.replace(':materialCode', 'N_A35');
    const markup = renderPage(<MaterialDetailPage />, path, ROUTES.inventoryMaterialDetail);
    expect(markup).toContain('Bộ xử lý Colorlight A35');
    expect(markup).toContain('Dữ liệu giao dịch mẫu');
  });

  it('switches material detail tabs', async () => {
    const path = ROUTES.inventoryMaterialDetail.replace(':materialCode', 'N_A35');
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<MemoryRouter initialEntries={[path]}><Routes><Route path={ROUTES.inventoryMaterialDetail} element={<MaterialDetailPage />} /></Routes></MemoryRouter>);
    });
    const historyTab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find((button) => button.textContent?.includes('Lịch sử giao dịch'));
    expect(historyTab).toBeDefined();
    await act(async () => historyTab?.click());
    expect(container.textContent).toContain('Lịch sử nhập – xuất');
    expect(container.textContent).toContain('MH2609020');
    await act(async () => root.unmount());
  });

  it('keeps inventory routes under one module prefix', () => {
    expect([
      ROUTES.inventory,
      ROUTES.inventoryLots,
      ROUTES.inventoryFinished,
      ROUTES.inventoryRecovered,
      ROUTES.inventoryStockCard,
      ROUTES.inventoryMaterialDetail,
    ].every((route) => route.startsWith('/inventory'))).toBe(true);
  });
});

