/** GĐ AI-report optimize: unit test bắt buộc theo file Excel BA.
 * Kiểm kho 24/09/2026 → 8.77 tháng. Dùng đúng computeThresholdRow production.
 */
import { computeThresholdRow, DEFAULT_MONTHS_OBSERVED } from '../ai-assistant/tools/threshold-rules';
import { resolveObservationWindow } from './observation';
import { buildPeriodNarrative, buildRestockNarrative } from './template';

const MONTHS = DEFAULT_MONTHS_OBSERVED; // 8.77

function row(overrides: Record<string, unknown>) {
  return {
    warehouseCode: 'KCTY',
    warehouseType: 'NORMAL',
    materialGroup: 'Vật tư thường',
    materialCode: 'TEST',
    monthsObserved: MONTHS,
    manualThreshold: null,
    closingStock: 0,
    outbound: null as number | null,
    hasStockData: true,
    ...overrides,
  };
}

describe('AI-report optimize — test case BA (Excel 24/09/2026 → 8.77 tháng)', () => {
  it('N_A35: xuất 4 → TB 0.456 → nhóm E → ngưỡng 2, tồn 1 → Dưới ngưỡng, thiếu 1', () => {
    const c = computeThresholdRow(row({ materialCode: 'N_A35', closingStock: 1, outbound: 4 }));
    expect(c.groupCode).toBe('E');
    expect(c.avgOutboundPerMonth).toBeCloseTo(4 / MONTHS, 6);
    expect(c.appliedThreshold).toBe(2);
    expect(c.status).toBe('Dưới ngưỡng');
    expect(c.shortage).toBe(1);
  });

  it('KR7512_2: xuất 528 → TB 60.2 → nhóm B → ngưỡng 61, tồn 188 → An toàn', () => {
    const c = computeThresholdRow(row({ materialCode: 'KR7512_2', closingStock: 188, outbound: 528 }));
    expect(c.groupCode).toBe('B');
    expect(c.avgOutboundPerMonth).toBeCloseTo(528 / MONTHS, 6);
    expect(c.appliedThreshold).toBe(61);
    expect(c.status).toBe('An toàn');
  });

  it('DAUDAYBUS: xuất 6720 → TB 766.2 → nhóm A → ngưỡng 767, tồn 1954 → An toàn', () => {
    const c = computeThresholdRow(row({ materialCode: 'DAUDAYBUS', closingStock: 1954, outbound: 6720 }));
    expect(c.groupCode).toBe('A');
    expect(c.avgOutboundPerMonth).toBeCloseTo(6720 / MONTHS, 6);
    expect(c.appliedThreshold).toBe(767);
    expect(c.status).toBe('An toàn');
  });

  it('N_A500_1: xuất 0 → nhóm F → Không xuất trong kỳ – theo dõi', () => {
    const c = computeThresholdRow(row({ materialCode: 'N_A500_1', closingStock: 10, outbound: 0 }));
    expect(c.groupCode).toBe('F');
    expect(c.status).toBe('Không xuất trong kỳ – theo dõi');
  });

  it('C10: không có SL xuất/nhập → nhóm G → Thiếu số liệu – cần bổ sung', () => {
    const c = computeThresholdRow(
      row({ materialCode: 'C10', closingStock: 0, outbound: null, hasStockData: false }),
    );
    expect(c.groupCode).toBe('G');
    expect(c.status).toBe('Thiếu số liệu – cần bổ sung');
  });

  it('Mã kho thu hồi → nhóm H → Thu hồi – theo dõi tồn', () => {
    const c = computeThresholdRow(
      row({ materialCode: 'R_VT01', warehouseCode: 'THUHOI', warehouseType: 'RETURNS', closingStock: 5, outbound: 100 }),
    );
    expect(c.groupCode).toBe('H');
    expect(c.status).toBe('Thu hồi – theo dõi tồn');
  });

  it('Cửa sổ quan sát: từ 01/01 đến nay; <60 ngày thì 90 ngày gần nhất', () => {
    const w = resolveObservationWindow('2026-02-10');
    expect(w.from).toBe('2025-11-13');
    expect(w.to).toBe('2026-02-10');
    expect(w.days).toBe(90);
    const w2 = resolveObservationWindow('2026-11-22');
    expect(w2.from).toBe('2026-01-01');
    expect(w2.monthsObserved).toBeGreaterThan(1);
  });

  it('Template 0 token: narrative không gọi LLM, nêu đúng số đã cho', () => {
    const text = buildPeriodNarrative(
      [
        { materialCode: 'M1', warehouseCode: 'KCTY', opening: '10', inbound: '5', outbound: '3', closing: '12' },
        { materialCode: 'M2', warehouseCode: 'KCTY', opening: '0', inbound: '0', outbound: '1', closing: '-1' },
      ],
      { from: '2026-11-16', to: '2026-11-22' },
    );
    expect(text).toContain('2 dòng');
    expect(text).toContain('Tồn cuối = Tồn đầu + Nhập − Xuất');
    const restock = buildRestockNarrative([], '8.77', { from: '2026-01-01', to: '2026-11-22' });
    expect(restock).toContain('không có mã nào dưới ngưỡng');
  });
});
