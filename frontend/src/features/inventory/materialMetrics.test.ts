import { describe, it, expect } from 'vitest';
import {
  aggregateCounted,
  buildMaterialMetrics,
  resolveTotals,
  resolveVariance,
  summarizeReportRows,
  sumValues,
  toNumber,
} from './materialMetrics';
import type { StockReportApiRow } from '../stock-report/stockReportApi';
import type { StocktakeDoc } from '../stocktake/stocktakeApi';

function reportRow(overrides: Partial<StockReportApiRow> = {}): StockReportApiRow {
  return {
    materialCode: 'N_A35',
    materialName: 'Bo xu ly Colorlight A35',
    unit: 'Cai',
    warehouseCode: 'KCTY',
    lotCode: null,
    lotId: null,
    stockType: 'MATERIAL',
    opening: '0',
    inbound: '0',
    outbound: '0',
    closing: '0',
    ...overrides,
  };
}

function stocktake(overrides: Partial<StocktakeDoc> = {}): StocktakeDoc {
  return {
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
    lines: [],
    ...overrides,
  };
}

describe('materialMetrics — 6 chi so', () => {
  describe('toNumber / sumValues', () => {
    it('reads BE decimal strings safely', () => {
      expect(toNumber('12')).toBe(12);
      expect(toNumber('12.500')).toBe(12.5);
      expect(toNumber(null)).toBeNull();
      expect(toNumber(undefined)).toBeNull();
      expect(toNumber('')).toBeNull();
      expect(toNumber('abc')).toBeNull();
    });

    it('sums only valid values and keeps null when nothing valid', () => {
      expect(sumValues([1, 2, 3])).toBe(6);
      expect(sumValues([null, null])).toBeNull();
      expect(sumValues([])).toBeNull();
      expect(sumValues([null, 5])).toBe(5);
    });
  });

  describe('summarizeReportRows', () => {
    it('aggregates rows by warehouse and lot', () => {
      const rows = [
        reportRow({ warehouseCode: 'KCTY', opening: '10', inbound: '5', outbound: '3' }),
        reportRow({ warehouseCode: 'THUHOI', opening: '2', inbound: '1', outbound: '4' }),
      ];
      expect(summarizeReportRows(rows)).toEqual({
        opening: 12,
        inbound: 6,
        outbound: 7,
        closing: 11,
      });
    });

    it('returns nulls for an empty report', () => {
      expect(summarizeReportRows([])).toEqual({
        opening: null,
        inbound: null,
        outbound: null,
        closing: null,
      });
    });
  });

  describe('resolveTotals', () => {
    it('prefers the stock card (ledger) over the report rows', () => {
      const totals = resolveTotals({
        card: { opening: 10, inbound: 5, outbound: 3, closing: 12 },
        reportRows: [reportRow({ opening: '10', inbound: '5', outbound: '3' })],
        materialCode: 'N_A35',
      });
      expect(totals).toEqual({ opening: 10, inbound: 5, outbound: 3, closing: 12 });
    });

    it('falls back to the report rows when the stock card is missing', () => {
      const totals = resolveTotals({
        card: null,
        reportRows: [reportRow({ opening: '4', inbound: '2', outbound: '1' })],
        materialCode: 'N_A35',
      });
      expect(totals).toEqual({ opening: 4, inbound: 2, outbound: 1, closing: 5 });
    });

    it('keeps the accounting identity closing = opening + inbound - outbound', () => {
      const totals = resolveTotals({
        card: { opening: 10, inbound: 5, outbound: 3, closing: 12 },
        reportRows: [],
        materialCode: 'N_A35',
      });
      expect(totals.closing).toBe(12);
      expect(totals.opening).toBe(10);
    });

    it('uses the BE card closing as the real ledger balance', () => {
      // BE (card) trả closing = số dư sổ cái thật; opening = closing - nhập + xuất.
      const totals = resolveTotals({
        card: { opening: 0, inbound: 5, outbound: 3, closing: 12 },
        reportRows: [],
        materialCode: 'N_A35',
      });
      expect(totals.closing).toBe(12);
      expect(totals.opening).toBe(10);
      // Công thức kế toán vẫn đúng: 10 + 5 - 3 = 12.
      expect(totals.opening! + totals.inbound! - totals.outbound!).toBe(totals.closing);
    });

    it('suy ra ton dau that khi BE tra opening = 0 nhung ton cuoi khac 0', () => {
      // Vật tư có tồn dư có sẵn từ trước kỳ: BE trả opening=0 (vì không
      // truyền `from`) nhưng closing là số dư đầy đủ.
      const totals = resolveTotals({
        card: { opening: 0, inbound: 5, outbound: 3, closing: 100 },
        reportRows: [],
        materialCode: 'N_A35',
      });
      expect(totals.closing).toBe(100);
      expect(totals.opening).toBe(98);
    });

    it('giu opening = BE tra khi BE da tinh opening dung (co from)', () => {
      const totals = resolveTotals({
        card: { opening: 40, inbound: 5, outbound: 3, closing: 42 },
        reportRows: [],
        materialCode: 'N_A35',
      });
      expect(totals.opening).toBe(40);
      expect(totals.closing).toBe(42);
    });

    it('fills a missing card metric from the report rows', () => {
      const totals = resolveTotals({
        card: { opening: 10, inbound: null, outbound: null, closing: null },
        reportRows: [reportRow({ opening: '10', inbound: '5', outbound: '3' })],
        materialCode: 'N_A35',
      });
      expect(totals.inbound).toBe(5);
      expect(totals.outbound).toBe(3);
      expect(totals.closing).toBe(12);
    });
  });

  describe('resolveVariance', () => {
    it('is null without a physical count', () => {
      expect(resolveVariance(null, 10)).toBeNull();
    });

    it('is null without a book balance', () => {
      expect(resolveVariance(10, null)).toBeNull();
    });

    it('is counted minus book balance', () => {
      expect(resolveVariance(12, 10)).toBe(2);
      expect(resolveVariance(8, 10)).toBe(-2);
      expect(resolveVariance(10, 10)).toBe(0);
    });
  });

  describe('aggregateCounted', () => {
    it('is null when no stocktake counted the material', () => {
      expect(aggregateCounted([stocktake()], 'N_A35')).toEqual({
        counted: null,
        asOf: '',
        countedLines: 0,
      });
    });

    it('sums counted lines of the material only', () => {
      const docs = [
        stocktake({
          lines: [
            {
              id: 'l1', materialCode: 'N_A35', batchId: null, batchCode: null,
              systemQuantity: '10', isCounted: true, actualQuantity: '11',
              discrepancyQuantity: '1', discrepancyReason: null,
              countedById: 'u-1', countedAt: null,
            },
            {
              id: 'l2', materialCode: 'N_OTHER', batchId: null, batchCode: null,
              systemQuantity: '5', isCounted: true, actualQuantity: '5',
              discrepancyQuantity: '0', discrepancyReason: null,
              countedById: 'u-1', countedAt: null,
            },
          ],
        }),
      ];
      const agg = aggregateCounted(docs, 'N_A35');
      expect(agg.counted).toBe(11);
      expect(agg.countedLines).toBe(1);
      expect(agg.asOf).toBe('2026-11-20');
    });

    it('ignores lines that were not counted', () => {
      const docs = [
        stocktake({
          lines: [
            {
              id: 'l1', materialCode: 'N_A35', batchId: null, batchCode: null,
              systemQuantity: '10', isCounted: false, actualQuantity: null,
              discrepancyQuantity: null, discrepancyReason: null,
              countedById: null, countedAt: null,
            },
          ],
        }),
      ];
      expect(aggregateCounted(docs, 'N_A35').counted).toBeNull();
    });

    it('keeps only the newest stocktake per warehouse+material+lot', () => {
      const docs = [
        stocktake({
          id: 'old', stockTakeDate: '2026-09-01',
          lines: [{
            id: 'o1', materialCode: 'N_A35', batchId: null, batchCode: null,
            systemQuantity: '10', isCounted: true, actualQuantity: '7',
            discrepancyQuantity: '-3', discrepancyReason: null,
            countedById: 'u-1', countedAt: null,
          }],
        }),
        stocktake({
          id: 'new', stockTakeDate: '2026-11-20',
          lines: [{
            id: 'n1', materialCode: 'N_A35', batchId: null, batchCode: null,
            systemQuantity: '10', isCounted: true, actualQuantity: '11',
            discrepancyQuantity: '1', discrepancyReason: null,
            countedById: 'u-1', countedAt: null,
          }],
        }),
      ];
      const agg = aggregateCounted(docs, 'N_A35');
      expect(agg.counted).toBe(11);
      expect(agg.asOf).toBe('2026-11-20');
    });

    it('adds up different lots of the same material in the same warehouse', () => {
      const docs = [
        stocktake({
          lines: [
            {
              id: 'l1', materialCode: 'N_A35', batchId: 'b1', batchCode: 'LOT-1',
              systemQuantity: '5', isCounted: true, actualQuantity: '5',
              discrepancyQuantity: '0', discrepancyReason: null,
              countedById: 'u-1', countedAt: null,
            },
            {
              id: 'l2', materialCode: 'N_A35', batchId: 'b2', batchCode: 'LOT-2',
              systemQuantity: '3', isCounted: true, actualQuantity: '4',
              discrepancyQuantity: '1', discrepancyReason: null,
              countedById: 'u-1', countedAt: null,
            },
          ],
        }),
      ];
      const agg = aggregateCounted(docs, 'N_A35');
      expect(agg.counted).toBe(9);
      expect(agg.countedLines).toBe(2);
    });
  });

  describe('buildMaterialMetrics', () => {
    it('produces the 6 metrics from card + report + stocktake', () => {
      const metrics = buildMaterialMetrics({
        card: { opening: 10, inbound: 5, outbound: 3, closing: 12 },
        reportRows: [reportRow({ opening: '10', inbound: '5', outbound: '3' })],
        cardItems: [],
        stocktakes: [
          stocktake({
            lines: [{
              id: 'l1', materialCode: 'N_A35', batchId: null, batchCode: null,
              systemQuantity: '10', isCounted: true, actualQuantity: '12',
              discrepancyQuantity: '2', discrepancyReason: null,
              countedById: 'u-1', countedAt: null,
            }],
          }),
        ],
        materialCode: 'N_A35',
      });

      expect(metrics.opening).toBe(10);
      expect(metrics.inbound).toBe(5);
      expect(metrics.outbound).toBe(3);
      expect(metrics.closing).toBe(12);
      expect(metrics.counted).toBe(12);
      expect(metrics.variance).toBe(0);
      expect(metrics.warehouses).toEqual(['KCTY']);
    });

    it('never reconciles against a zero book balance', () => {
      const metrics = buildMaterialMetrics({
        card: null,
        reportRows: [],
        cardItems: [],
        stocktakes: [
          stocktake({
            lines: [{
              id: 'l1', materialCode: 'N_A35', batchId: null, batchCode: null,
              systemQuantity: '0', isCounted: true, actualQuantity: '5',
              discrepancyQuantity: '5', discrepancyReason: null,
              countedById: 'u-1', countedAt: null,
            }],
          }),
        ],
        materialCode: 'N_A35',
      });
      // Không có tồn sổ -> không đối chiếu được, không bịa chênh lệch.
      expect(metrics.closing).toBeNull();
      expect(metrics.counted).toBe(5);
      expect(metrics.variance).toBeNull();
    });

    it('lists every warehouse that has movements', () => {
      const metrics = buildMaterialMetrics({
        card: null,
        reportRows: [
          reportRow({ warehouseCode: 'KCTY', opening: '1' }),
          reportRow({ warehouseCode: 'THUHOI', opening: '2' }),
        ],
        cardItems: [],
        stocktakes: [],
        materialCode: 'N_A35',
      });
      expect(metrics.warehouses).toEqual(['KCTY', 'THUHOI']);
      expect(metrics.opening).toBe(3);
    });

    it('uses the real card balance and derives the opening from it', () => {
      // BE trả opening=0 (không truyền `from`) nhưng closing=100 là số dư
      // sổ cái thật -> tồn cuối phải là 100, tồn đầu suy ra = 98.
      const metrics = buildMaterialMetrics({
        card: { opening: 0, inbound: 5, outbound: 3, closing: 100 },
        reportRows: [reportRow({ opening: '0', inbound: '5', outbound: '3' })],
        cardItems: [],
        stocktakes: [],
        materialCode: 'N_A35',
      });
      expect(metrics.closing).toBe(100);
      expect(metrics.opening).toBe(98);
      expect(metrics.inbound).toBe(5);
      expect(metrics.outbound).toBe(3);
    });

    it('exposes the report-derived closing for the cross-check banner', () => {
      const metrics = buildMaterialMetrics({
        card: { opening: 10, inbound: 5, outbound: 3, closing: 12 },
        reportRows: [reportRow({ opening: '10', inbound: '5', outbound: '3' })],
        cardItems: [],
        stocktakes: [],
        materialCode: 'N_A35',
      });
      expect(metrics.reportClosing).toBe(12);
    });
  });
});
