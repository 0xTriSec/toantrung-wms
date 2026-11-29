import { renderToStaticMarkup } from 'react-dom/server';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import InventoryPage, { type InventoryView } from './InventoryPage';
import InventoryJournalPage from './InventoryJournalPage';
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
    ['tools', 'Tồn theo công cụ dụng cụ'],
    ['recovered', 'Tồn theo vật tư thu hồi'],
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

  it('renders the journal and stock-card screens', () => {
    const journalMarkup = renderPage(<InventoryJournalPage />, ROUTES.inventoryJournal);
    expect(journalMarkup).toContain('Nhật Ký Nhập – Xuất');
    expect(journalMarkup).toContain('Từ ngày');
    expect(journalMarkup).toContain('Mã công trình');
    expect(journalMarkup).toContain('Loại nghiệp vụ');
    expect(journalMarkup).toContain('Mã HĐ');
    expect(journalMarkup).toContain('Mã BP');
    expect(journalMarkup).toContain('Chưa quản lý lô');
    expect(journalMarkup).not.toContain('Tồn sau GD');
    expect(journalMarkup).not.toContain('Đã ghi sổ');
    const stockCardMarkup = renderPage(<StockCardPage />, ROUTES.inventoryStockCard);
    expect(stockCardMarkup).toContain('Tồn cuối kỳ');
    expect(stockCardMarkup).toContain('Từ ngày');
    expect(stockCardMarkup).toContain('Xóa khoảng ngày');
  });

  it('opens a journal row rather than presenting it as the whole voucher', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<MemoryRouter><InventoryJournalPage /></MemoryRouter>);
    });
    const voucherButton = container.querySelector<HTMLButtonElement>('button.table-link');
    expect(voucherButton).not.toBeNull();
    await act(async () => voucherButton?.click());
    // Ant Design Modal render qua portal nên đọc từ document.body (đồng bộ
    // form 02-VT như inbound/outbound: width 1180, bỏ khối audit, Người lập = họ tên tài khoản).
    expect(document.body.textContent).toContain('Mẫu in 02-VT');
    expect(document.body.textContent).toContain('Đơn giá');
    expect(document.body.textContent).toContain('Người lập phiếu');
    expect(document.body.textContent).not.toContain('Đã ghi sổ');
    await act(async () => root.unmount());
    container.remove();
  });

  it('keeps every filter option selectable and shows the matching record count', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<MemoryRouter><InventoryJournalPage /></MemoryRouter>));

    // Không disable option nào: người dùng luôn có thể chọn mọi bộ lọc
    // (trước đây option "disabled" khiến con trỏ chuột bị kẹt ở mục đầu tiên).
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Mã lô"]')?.disabled).toBe(false);
    expect(container.querySelector<HTMLOptionElement>('option[value="TOOL"]')?.disabled).toBe(false);
    expect(container.querySelector<HTMLOptionElement>('option[value="THUHOI"]')?.disabled).toBe(false);
    expect(container.querySelector<HTMLOptionElement>('option[value="KHOTP"]')?.disabled).toBe(false);

    // Mỗi option hiển thị số bản ghi sẽ khớp để người dùng thấy trước khi chọn.
    const warehouseOptions = Array.from(
      container.querySelectorAll<HTMLOptionElement>('select[aria-label="Kho"] option'),
    );
    expect(warehouseOptions.map((option) => option.textContent)).toEqual([
      'Tất cả kho (9)',
      'KCTY · Kho công ty (9)',
      'KHOTP · Kho thành phẩm (0)',
      'THUHOI · Kho thu hồi (0)',
    ]);

    const operation = container.querySelector<HTMLSelectElement>('select[aria-label="Loại nghiệp vụ"]');
    expect(operation).not.toBeNull();
    await act(async () => {
      if (!operation) return;
      operation.value = 'WARRANTY_ISSUE';
      operation.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.textContent).toContain('PXK2609020');
    expect(container.textContent).toContain('Hiển thị 1 / 9 dòng');
    expect(container.textContent).not.toContain('PXK2608017');
    await act(async () => root.unmount());
  });

  it('highlights the clear-filters button only while a filter is active', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<MemoryRouter><InventoryJournalPage /></MemoryRouter>));

    const actions = container.querySelector('.journal-filter-actions');
    const clearButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent === 'Xóa lọc');
    expect(clearButton).toBeDefined();

    // Chưa có tiêu chí lọc: nút ở trạng thái nền trắng và bị vô hiệu hóa.
    expect(actions?.classList.contains('journal-filter-actions--active')).toBe(false);
    expect(clearButton?.classList.contains('journal-btn-clear')).toBe(false);
    expect(clearButton?.disabled).toBe(true);

    const warehouse = container.querySelector<HTMLSelectElement>('select[aria-label="Kho"]');
    await act(async () => {
      if (!warehouse) return;
      warehouse.value = 'KHOTP';
      warehouse.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Có tiêu chí lọc: nút nổi bật và sẵn sàng để xóa.
    expect(container.querySelector('.journal-filter-actions')?.classList.contains('journal-filter-actions--active')).toBe(true);
    expect(clearButton?.classList.contains('journal-btn-clear')).toBe(true);
    expect(clearButton?.disabled).toBe(false);
    expect(container.textContent).toContain('1 bộ lọc đang dùng');

    await act(async () => clearButton?.click());
    expect(container.querySelector('.journal-filter-actions')?.classList.contains('journal-filter-actions--active')).toBe(false);
    expect(clearButton?.classList.contains('journal-btn-clear')).toBe(false);
    expect(clearButton?.disabled).toBe(true);
    await act(async () => root.unmount());
  });

  it('explains why a filter combination returns no rows instead of showing a blank table', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<MemoryRouter><InventoryJournalPage /></MemoryRouter>));

    const warehouse = container.querySelector<HTMLSelectElement>('select[aria-label="Kho"]');
    expect(warehouse).not.toBeNull();
    await act(async () => {
      if (!warehouse) return;
      warehouse.value = 'THUHOI';
      warehouse.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(container.textContent).toContain('Không có giao dịch mẫu phù hợp với bộ lọc');
    expect(container.textContent).toContain('kho THUHOI');
    expect(container.textContent).toContain('Hiển thị 0 / 9 dòng');
    await act(async () => root.unmount());
  });

  it('shows distinct SPCT and contract codes from the source row', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<MemoryRouter><InventoryJournalPage /></MemoryRouter>));

    const voucherButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button.table-link'))
      .find((button) => button.textContent === 'PXK2608017');
    expect(voucherButton).toBeDefined();
    const headers = Array.from(container.querySelectorAll('thead th')).map((cell) => cell.textContent);
    const values = Array.from(voucherButton?.closest('tr')?.querySelectorAll('td') ?? []).map((cell) => cell.textContent);
    expect(headers.slice(11, 14)).toEqual(['Mã SPCT', 'Mã HĐ', 'Mã BP']);
    expect(values.slice(11, 14)).toEqual(['209-26/HĐ/MS–SSU', '209-26/HĐ/MS', '—']);
    await act(async () => voucherButton?.click());
    // Modal 02-VT đã bỏ khối audit thừa: SPCT/HĐ chỉ còn trên dòng bảng,
    // modal chỉ giữ đúng mẫu phiếu (không còn Người ghi/Trạng thái).
    expect(document.body.textContent).toContain('209-26/HĐ/MS–SSU');
    expect(document.body.textContent).toContain('209-26/HĐ/MS');
    // Đồng bộ 02-VT: chi tiết nhật ký render chung
    // VoucherPrint02VT nên tiền hiện dạng mẫu in, không kèm ký hiệu ₫.
    expect(document.body.textContent).toContain('PHIẾU XUẤT KHO');
    expect(document.body.textContent).toContain('2.500.000');
    expect(document.body.textContent).toContain('Hai triệu năm trăm nghìn đồng');
    expect(document.body.textContent).toContain('Kế toán kho');
    expect(document.body.textContent).not.toContain('Người ghi');
    await act(async () => root.unmount());
    container.remove();
  });

  it('rejects an inverted journal period and clears the filters', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<MemoryRouter><InventoryJournalPage /></MemoryRouter>));

    const dates = container.querySelectorAll<HTMLInputElement>('input[type="date"]');
    expect(dates).toHaveLength(2);
    const setDate = (input: HTMLInputElement, value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    await act(async () => {
      setDate(dates[0], '2026-10-01');
    });
    await act(async () => {
      setDate(dates[1], '2026-09-01');
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Ngày bắt đầu');
    expect(container.textContent).toContain('Hiển thị 0 / 9 dòng');

    const clear = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent === 'Xóa lọc');
    await act(async () => clear?.click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Hiển thị 9 / 9 dòng');
    await act(async () => root.unmount());
  });

  it('renders a material detail from its route parameter', () => {
    const path = ROUTES.inventoryMaterialDetail.replace(':materialCode', 'N_A35');
    const markup = renderPage(<MaterialDetailPage />, path, ROUTES.inventoryMaterialDetail);
    expect(markup).toContain('Bộ xử lý Colorlight A35');
    expect(markup).toContain('Dữ liệu mẫu 24/09/2026');
  });

  it('shows each of the 6 stock metrics in its own box', () => {
    const path = ROUTES.inventoryMaterialDetail.replace(':materialCode', 'N_A35');
    const markup = renderPage(<MaterialDetailPage />, path, ROUTES.inventoryMaterialDetail);
    // MỖI chỉ số 1 ô riêng: Tồn đầu / Tổng nhập / Tổng xuất / Tồn cuối /
    // Thực kiểm / Đối chiếu — không gộp 2 số vào 1 ô.
    for (const metric of ['Tồn đầu', 'Tổng nhập', 'Tổng xuất', 'Tồn cuối', 'Thực kiểm', 'Đối chiếu']) {
      expect(markup).toContain(`data-metric="${metric}"`);
    }
    expect(markup).not.toContain('Tổng nhập / xuất');
    expect(markup).not.toContain('Tồn cuối / thực kiểm');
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
    expect(container.textContent).toContain('Lịch sử giao dịch');
    expect(container.textContent).toContain('MH2609020');
    await act(async () => root.unmount());
  });

  it('keeps inventory routes under one module prefix', () => {
    expect([
      ROUTES.inventory,
      ROUTES.inventoryFinished,
      ROUTES.inventoryRecovered,
      ROUTES.inventoryJournal,
      ROUTES.inventoryStockCard,
      ROUTES.inventoryMaterialDetail,
    ].every((route) => route.startsWith('/inventory'))).toBe(true);
  });
});

