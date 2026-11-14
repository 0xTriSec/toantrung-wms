import { canUseTool, AI_TOOL_PERMISSIONS } from './permission-gate';

describe('permission-gate (matrix 5 vai tro x tool)', () => {
  const perms: Record<string, string[]> = {
    WAREHOUSE_ACCOUNTANT: ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','stock:view','stocktake:manage','recovery:manage','ccdc:manage','report:export','ai:use'],
    GENERAL_ACCOUNTANT: ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','outbound:approve','journal:view','journal:update','journal:cancel','history:view','stock:view','stocktake:manage','stocktake:approve','recovery:manage','ccdc:manage','costing:adjust','report:export','user:manage','ai:use'],
    DIRECTOR: ['outbound:view','outbound:approve','stock:view','report:export'],
    SALES: ['outbound:view'],
    SUPPLIER: ['supplier-order:view-own'],
  };

  it('search_knowledge chi cho 2 vai ke toan co ai:use', () => {
    expect(canUseTool('search_knowledge', perms.WAREHOUSE_ACCOUNTANT)).toBe(true);
    expect(canUseTool('search_knowledge', perms.GENERAL_ACCOUNTANT)).toBe(true);
    expect(canUseTool('search_knowledge', perms.DIRECTOR)).toBe(false);
    expect(canUseTool('search_knowledge', perms.SALES)).toBe(false);
    expect(canUseTool('search_knowledge', perms.SUPPLIER)).toBe(false);
  });

  it('Giam doc duoc mo phong co ai:use van bi chan journal va kiem ke', () => {
    const directorWithAi = [...perms.DIRECTOR, 'ai:use'];
    expect(canUseTool('search_knowledge', directorWithAi)).toBe(true);
    expect(canUseTool('list_recent_transactions', directorWithAi)).toBe(false);
    expect(canUseTool('list_stocktake_differences', directorWithAi)).toBe(false);
    expect(canUseTool('get_stock_balance', directorWithAi)).toBe(true);
    expect(canUseTool('get_issued_by_project', directorWithAi)).toBe(true);
  });

  it('tool khong ton tai hoac thieu quyen deu bi chan', () => {
    expect(canUseTool('unknown_tool', perms.GENERAL_ACCOUNTANT)).toBe(false);
    expect(canUseTool('get_period_summary', perms.WAREHOUSE_ACCOUNTANT)).toBe(true);
    expect(canUseTool('get_period_summary', perms.SALES)).toBe(false);
  });

  it('bang tool GĐ1 dung quyen theo AI-03 muc 3', () => {
    expect(AI_TOOL_PERMISSIONS.search_knowledge).toEqual(['ai:use']);
    expect(AI_TOOL_PERMISSIONS.get_stock_balance).toEqual(['stock:view']);
    expect(AI_TOOL_PERMISSIONS.list_recent_transactions).toEqual(['journal:view']);
    expect(AI_TOOL_PERMISSIONS.list_stocktake_differences).toEqual(['stocktake:manage']);
  });
});
