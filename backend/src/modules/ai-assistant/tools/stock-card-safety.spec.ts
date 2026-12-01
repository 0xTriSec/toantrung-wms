import { PrismaInventoryAdapter } from './adapters/prisma-inventory.adapter';
import { PrismaInventoryQuerySource } from '../../inventory-journal/prisma-inventory-query.source';
import { MockInventoryAdapter } from './adapters/mock-inventory.adapter';
import { AiToolExecutor } from './data-executor';
import { PrismaService } from '../../../common/prisma.service';
import type { StockCardResult } from './data-ports';

describe('AI stock card pending official posting order', () => {
  afterEach(() => jest.restoreAllMocks());

  it('uses the shared scoped card totals and never emits a calculated per-row balance', async () => {
    const read = jest.spyOn(PrismaInventoryQuerySource.prototype, 'read').mockResolvedValue({
      asOf: 'snapshot', movements: [
        { id: 'opening', sequence: '1', documentDate: '2026-10-31', documentNumber: 'OPEN', operationType: 'OPENING', direction: 'IN', quantity: '10.125', materialCode: 'VT001', materialName: 'Test', unit: 'piece', lotId: 'lot1', lotCode: 'LOT1', warehouseCode: 'K1', projectCode: null, stockType: 'MATERIAL', partnerCode: null, spctCode: null, description: null, status: 'POSTED' },
        { id: 'out', sequence: '2', documentDate: '2026-11-01', documentNumber: 'OUT', operationType: 'OUT', direction: 'OUT', quantity: '0.125', materialCode: 'VT001', materialName: 'Test', unit: 'piece', lotId: 'lot1', lotCode: 'LOT1', warehouseCode: 'K1', projectCode: null, stockType: 'MATERIAL', partnerCode: null, spctCode: null, description: null, status: 'POSTED' },
      ],
    });
    const result = await new PrismaInventoryAdapter({} as PrismaService).getStockCard({ materialCode: 'VT001', from: '2026-11-01', to: '2026-11-30', warehouseCode: 'K1', lotCode: 'LOT1' });
    expect(result).toMatchObject({ opening: '10.125', inbound: '0', outbound: '0.125', closing: '10', asOf: 'snapshot', runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY' });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ documentNumber: 'OUT', quantity: '0.125', balance: null });
    expect(read).toHaveBeenCalledWith(expect.objectContaining({ materialCode: 'VT001', warehouseCode: 'K1', lotCode: 'LOT1' }), '2026-11-30');
  });

  it('renders unavailable row balances explicitly for AI and tables even if an old adapter returns a numeric value', async () => {
    jest.spyOn(PrismaInventoryAdapter.prototype, 'getStockCard').mockResolvedValue({
      materialCode: 'VT001', opening: '10.125', inbound: '0', outbound: '0.125', closing: '10', asOf: 'snapshot', from: '2026-11-01', to: '2026-11-30',
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY',
      rows: [{ documentDate: '2026-11-01', documentNumber: 'PX1', operationType: 'OUT', direction: 'OUT', quantity: '0.125', balance: '999.999', warehouseCode: 'K1' }],
    } as unknown as StockCardResult);
    const result = await new AiToolExecutor({} as PrismaService).execute([{ tool: 'get_stock_card', args: { materialCode: 'VT001' }, reason: 'test' }], ['stock:view']);
    expect(result.executed[0].ok).toBe(true);
    expect(result.executed[0].block).toContain('Chưa xác minh thứ tự ghi sổ');
    expect(result.executed[0].block).toContain('tồn cuối=10');
    expect(result.executed[0].block).not.toContain('999.999');
    expect(result.executed[0].table?.rows[0][4]).toBe('—');
    expect((result.executed[0].raw as StockCardResult).rows[0].balance).toBeNull();
  });

  it('marks the empty fallback as unverified rather than fabricating a posting order', async () => {
    expect(await new MockInventoryAdapter().getStockCard({ materialCode: 'VT001' })).toMatchObject({
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY', rows: [],
    });
  });
});
