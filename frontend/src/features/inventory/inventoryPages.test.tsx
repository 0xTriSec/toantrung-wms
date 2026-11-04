import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import InventoryPage, { type InventoryView } from './InventoryPage';
import InventoryJournalPage from './InventoryJournalPage';
import MaterialDetailPage from './MaterialDetailPage';
import StockCardPage from './StockCardPage';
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
    ['finished', 'Tồn thành phẩm'],
    ['recovered', 'Tồn kho thu hồi'],
  ];

  it.each(inventoryViews)('renders the %s inventory view', (view, title) => {
    expect(renderPage(<InventoryPage view={view} />)).toContain(title);
  });

  it('renders the journal and stock-card screens', () => {
    expect(renderPage(<InventoryJournalPage />, ROUTES.inventoryJournal)).toContain('Nhật ký nhập – xuất');
    expect(renderPage(<StockCardPage />, ROUTES.inventoryStockCard)).toContain('Tồn cuối kỳ');
  });

  it('renders a material detail from its route parameter', () => {
    const path = ROUTES.inventoryMaterialDetail.replace(':materialCode', 'N_Q5PO_11');
    expect(renderPage(<MaterialDetailPage />, path, ROUTES.inventoryMaterialDetail)).toContain('Module Q5 Pro outdoor đợt 11');
  });

  it('keeps inventory routes under one module prefix', () => {
    expect([
      ROUTES.inventory,
      ROUTES.inventoryLots,
      ROUTES.inventoryFinished,
      ROUTES.inventoryRecovered,
      ROUTES.inventoryJournal,
      ROUTES.inventoryStockCard,
      ROUTES.inventoryMaterialDetail,
    ].every((route) => route.startsWith('/inventory'))).toBe(true);
  });
});

