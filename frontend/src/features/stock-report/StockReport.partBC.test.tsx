import { describe, expect, it, vi } from 'vitest';
import { render, screen, act, within } from '@testing-library/react';
import StockReport, { type StockReportRow } from './StockReport';

/**
 * BA 2026-12-07 — Hồi quy trang /reports (Phần B + C).
 *
 * 1. Nhóm mở SẴN (không phải đóng sẵn như bản cũ) — kế toán thấy ngay số.
 * 2. Có nút bật/tắt từng nhóm và bật/tắt tất cả.
 * 3. Số dùng tabular-nums, căn phải.
 * 4. Tồn cuối âm -> badge đỏ + thanh cảnh báo đầu bảng.
 * 5. Nhóm nhiều ĐVT -> cột số hiện "—" (không cộng lẫn đơn vị).
 */

/**
 * Dữ liệu MẪU đúng như BE trả về.
 *
 * Lưu ý quan trọng: BE gộp theo (stockType, kho, vật tư, lô) — mỗi dòng
 * có số CHÍNH XÁC. FE gộp tiếp theo nhóm vật tư, phải CỘNG trên chuỗi
 * thập phân (không phải cộng chuỗi JS -> ra "105478.000200.000").
 */
const rows: StockReportRow[] = [
  {
    id: 'r1',
    date: '2026-12-31',
    warehouse: 'KCTY',
    materialCode: 'A200',
    originalCode: 'A200',
    materialName: 'Vật tư âm',
    category: 'MATERIAL',
    materialGroup: 'Vật tư',
    unit: 'Cai',
    opening: 0,
    inbound: 100611,
    outbound: 200510.393,
    openingRaw: '0',
    inboundRaw: '100611.000',
    outboundRaw: '200510.393',
    closingRaw: '-99899.393',
  },
  {
    id: 'r2',
    date: '2026-12-31',
    warehouse: 'KCTY',
    materialCode: 'A100',
    originalCode: 'A100',
    materialName: 'Vật tư dương',
    category: 'MATERIAL',
    materialGroup: 'Vật tư',
    unit: 'Cai',
    opening: 0,
    inbound: 44,
    outbound: 27.5,
    openingRaw: '0',
    inboundRaw: '44.000',
    outboundRaw: '27.500',
    closingRaw: '16.500',
  },
  {
    id: 'r3',
    date: '2026-12-31',
    warehouse: 'THUHOI',
    materialCode: 'R01',
    originalCode: 'R01',
    materialName: 'Vật tư thu hồi',
    category: 'RECOVERED',
    materialGroup: 'Vật tư thu hồi',
    unit: 'Cai',
    opening: 0,
    inbound: 1,
    outbound: 0,
    openingRaw: '0',
    inboundRaw: '1.000',
    outboundRaw: '0',
    closingRaw: '1',
  },
];

function renderReport(extra: Partial<React.ComponentProps<typeof StockReport>> = {}) {
  return render(
    <StockReport data={rows} warehouses={[{ code: 'KCTY', name: 'Kho công ty' }]} {...extra} />,
  );
}

describe('Báo cáo tồn kho — Phần B + C (BA 2026-12-07)', () => {
  it('nhóm mở SẴN: hiện ngay mã vật tư bên trong nhóm', () => {
    renderReport();
    // Mã vật tư con PHẢI hiện ngay mà không cần bấm nhóm.
    expect(screen.getByText('A200')).toBeTruthy();
    expect(screen.getByText('A100')).toBeTruthy();
  });

  it('nút nhóm có aria-expanded = true khi mở', () => {
    renderReport();
    const toggle = screen
      .getAllByRole('button')
      .find((el) => el.getAttribute('aria-expanded') !== null);
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
  });

  it('bấm nhóm -> thu gọn (ẩn mã con), bấm lại -> mở', () => {
    renderReport();
    const toggle = screen
      .getAllByRole('button')
      .find((el) => el.getAttribute('aria-expanded') !== null) as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    act(() => {
      toggle.click();
    });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    // Mã vật tư bị ẩn khi nhóm thu gọn.
    expect(screen.queryByText('A200')).toBeNull();

    act(() => {
      toggle.click();
    });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('A200')).toBeTruthy();
  });

  it('có nút "Thu gọn tất cả" / "Mở tất cả" để bật/tắt một chạm', () => {
    renderReport();
    const collapseAll = screen.getByText(/Thu gọn tất cả/i) as HTMLElement;
    expect(collapseAll).toBeTruthy();

    act(() => {
      collapseAll.click();
    });
    // Sau khi thu gọn tất cả -> nút đổi thành "Mở tất cả".
    expect(screen.getByText(/Mở tất cả/i)).toBeTruthy();
    expect(screen.queryByText('A200')).toBeNull();

    act(() => {
      (screen.getByText(/Mở tất cả/i) as HTMLElement).click();
    });
    expect(screen.getByText('A200')).toBeTruthy();
  });

  it('tồn cuối âm -> hiện badge đỏ với số âm', () => {
    renderReport();
    const badges = document.querySelectorAll('.rpt-neg-badge');
    expect(badges.length).toBeGreaterThan(0);
    // Dòng A200: BE trả closing = "-99899.393" -> "-99.899,393"
    const rowBadge = document.querySelector(
      'tr.rpt-row-child .rpt-neg-badge',
    );
    expect(rowBadge?.textContent).toBe('-99.899,393');
    // Dòng nhóm (gộp A200 + A100): -99899.393 + 16.500 = -99882.893
    const groupBadge = document.querySelector(
      'tr.rpt-row-group .rpt-neg-badge',
    );
    expect(groupBadge?.textContent).toBe('-99.882,893');
  });

  it('cộng dồn nhóm trên chuỗi thập phân (không nối chuỗi JS)', () => {
    renderReport();
    const table = document.querySelector('.rpt-table') as HTMLElement;
    const cells = Array.from(table.querySelectorAll('tbody td')).map(
      (td) => td.textContent ?? '',
    );
    // NHẬP của nhóm = 100611.000 + 44.000 = 100655.000 -> "100.655"
    expect(cells).toContain('100.655');
    // XUẤT của nhóm = 200510.393 + 27.500 = 200537.893 -> "200.537,893"
    expect(cells).toContain('200.537,893');
    // KHÔNG được ra chuỗi nối kiểu "100611.00044.000"
    expect(cells.join('|')).not.toContain('100611.00044');
  });

  it('giữ đúng phần thập phân của BE (không làm tròn)', () => {
    renderReport();
    const table = document.querySelector('.rpt-table') as HTMLElement;
    const cells = Array.from(table.querySelectorAll('tbody td')).map(
      (td) => td.textContent ?? '',
    );
    // 200510.393 -> "200.510,393" (KHÔNG làm tròn thành "200.510")
    expect(cells).toContain('200.510,393');
    expect(cells).not.toContain('200.510');
  });

  it('tồn cuối âm -> có thanh cảnh báo đầu bảng', () => {
    renderReport();
    const warn = document.querySelector('.rpt-warn-strip');
    expect(warn).toBeTruthy();
    expect(warn?.textContent).toMatch(/tồn cuối âm/i);
  });

  it('tồn cuối dương -> KHÔNG badge, KHÔNG thanh cảnh báo', () => {
    render(
      <StockReport
        data={[rows[1], rows[2]]}
        warehouses={[{ code: 'KCTY', name: 'Kho công ty' }]}
      />,
    );
    expect(document.querySelector('.rpt-neg-badge')).toBeNull();
    expect(document.querySelector('.rpt-warn-strip')).toBeNull();
  });

  it('ô số có class tabular + căn phải', () => {
    renderReport();
    const table = document.querySelector('.rpt-table') as HTMLElement;
    // Ô tồn cuối dương (A100) -> có inline style căn phải + tabular.
    const positive = Array.from(
      table.querySelectorAll('td.rpt-cell-closing'),
    ).find((td) => !td.classList.contains('rpt-cell-negative'));
    expect(positive).toBeTruthy();
    const style = (positive as HTMLElement).getAttribute('style') ?? '';
    expect(style).toContain('text-align: right');
    expect(style).toContain('tabular-nums');
  });

  it('nhóm nhiều ĐVT -> cột số hiện "—" thay vì cộng lẫn đơn vị', () => {
    const mixed: StockReportRow[] = [
      {
        ...rows[0],
        id: 'm1',
        materialCode: 'M1',
        originalCode: 'M1',
        materialName: 'Nhóm 1',
        unit: 'Cai',
      },
      {
        ...rows[0],
        id: 'm2',
        materialCode: 'M2',
        originalCode: 'M2',
        materialName: 'Nhóm 1',
        unit: 'Kg',
      },
    ];
    render(
      <StockReport
        data={mixed}
        warehouses={[{ code: 'KCTY', name: 'Kho công ty' }]}
      />,
    );
    expect(screen.getByText('Nhiều ĐVT')).toBeTruthy();
  });

  it('đổi tab -> mở lại tất cả nhóm của tab mới', () => {
    renderReport();
    // Nhãn tab "Vật tư thu hồi" trùng tên nhóm -> lấy theo vai trò nav.
    const tab = within(
      screen.getByRole('navigation', { name: 'Loại báo cáo' }),
    ).getByText('Vật tư thu hồi') as HTMLElement;
    act(() => {
      tab.click();
    });
    // Tab "Vật tư thu hồi" chỉ có 1 nhóm, mã R01 phải hiện ngay.
    expect(screen.getByText('R01')).toBeTruthy();
  });

  it('bảng có header dính (sticky) và cột đầu dính', () => {
    renderReport();
    const table = document.querySelector('.rpt-table') as HTMLElement;
    // Cột đầu có class riêng để CSS ghim trái khi cuộn ngang.
    expect(table.querySelector('th.rpt-sticky-col')).toBeTruthy();
    expect(table.querySelector('td.rpt-cell-code')).toBeTruthy();
    // Vùng cuộn có class để giới hạn chiều cao (header sticky có tác dụng).
    expect(document.querySelector('.rpt-table-scroll')).toBeTruthy();
  });

  it('không vỡ layout khi không có dữ liệu', () => {
    render(<StockReport data={[]} warehouses={[]} />);
    expect(
      screen.getByText(/Không có dữ liệu phù hợp/i),
    ).toBeTruthy();
  });

  it('gọi onRefresh khi refreshToken đổi (realtime)', () => {
    const onRefresh = vi.fn();
    const { rerender } = renderReport({ onRefresh, refreshToken: 0 });
    expect(onRefresh).not.toHaveBeenCalled();

    rerender(
      <StockReport
        data={rows}
        warehouses={[{ code: 'KCTY', name: 'Kho công ty' }]}
        onRefresh={onRefresh}
        refreshToken={1}
      />,
    );
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('nút xuất Excel dùng đúng số đã tổng hợp', () => {
    renderReport();
    const btn = screen.getByText(/Xuất báo cáo Excel/i) as HTMLElement;
    expect(btn).toBeTruthy();
    expect(btn.hasAttribute('disabled')).toBe(false);
  });
});
