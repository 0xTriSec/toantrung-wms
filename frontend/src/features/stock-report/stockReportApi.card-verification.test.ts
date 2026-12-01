import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/api', () => ({ api: { get: mocks.get } }));
import { fetchStockCard } from './stockReportApi';
describe('Stock card response verification metadata', () => {
  beforeEach(() => vi.clearAllMocks());
  it('preserves unavailable status and null balances when collecting pages', async () => {
    mocks.get.mockResolvedValueOnce({ data: { items: [{ id: 'one', balance: null }], total: 2, opening: '10', closing: '12',
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY' } })
      .mockResolvedValueOnce({ data: { items: [{ id: 'two', balance: null }], total: 2,
        runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY' } });
    const result = await fetchStockCard('MAT1');
    expect(result).toMatchObject({ total: 2, runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY', closing: '12' });
    expect(result.items.map(row => row.balance)).toEqual([null, null]);
  });
  it('fails closed if later pages omit verification metadata', async () => {
    mocks.get.mockResolvedValueOnce({ data: { items: [{ id: 'one', balance: '1' }], total: 2,
      runningBalanceStatus: 'VERIFIED', orderStatus: 'POSTING_ORDER' } })
      .mockResolvedValueOnce({ data: { items: [{ id: 'two', balance: '2' }], total: 2 } });
    expect(await fetchStockCard('MAT1')).toMatchObject({ runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY' });
  });
});
