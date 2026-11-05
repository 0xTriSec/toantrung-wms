import { describe, expect, it } from 'vitest';
import { getDashboardData } from '../../services/dashboardservice';
import { getAuditLogData } from '../audit-log/auditLogservice';
import { getStocktakeAccess } from '../stocktake/Stocktake';
import { ROUTES } from '../../routes/paths';

describe('team 4 frontend modules', () => {
  it('supports dashboard success, empty and error states', async () => {
    const query = { startDate: '2026-09-01', endDate: '2026-09-30' };
    const success = await getDashboardData(query);
    const empty = await getDashboardData({ ...query, mode: 'empty' });

    expect(success.stats.warehouseCount).toBeGreaterThan(0);
    expect(empty.chart).toEqual([]);
    await expect(getDashboardData({ ...query, mode: 'error' })).rejects.toThrow();
  });

  it('supports audit-log success, empty and error states', async () => {
    expect((await getAuditLogData()).logs.length).toBeGreaterThan(0);
    expect((await getAuditLogData('empty')).logs).toEqual([]);
    await expect(getAuditLogData('error')).rejects.toThrow();
  });

  it('derives stocktake actions from real permission codes', () => {
    const warehouse = getStocktakeAccess(['stocktake:manage']);
    const general = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    const denied = getStocktakeAccess([]);

    expect(warehouse).toMatchObject({ canView: true, canCount: true, canAdjust: false });
    expect(general.canAdjust).toBe(true);
    expect(denied.canView).toBe(false);
  });

  it('exposes stocktake and settings routes through shared paths', () => {
    expect(ROUTES.stocktakeAsia).toBe('/stocktake/asia');
    expect(ROUTES.stocktakeDiscrepancies).toBe('/stocktake/discrepancies');
    expect(ROUTES.auditLog).toBe('/audit-log');
    expect(ROUTES.userPermissions).toBe('/audit-log/permissions');
  });
});
