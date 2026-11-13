import { planDataTools } from './tool-planner';

describe('tool-planner GĐ2 (quy tac, khong de mo hinh tu quyet)', () => {
  it('the kho uu tien hon ton kho', () => {
    const plans = planDataTools('Cho xem the kho cua ma VT001 tu 2026-11-01 den 2026-11-30');
    expect(plans[0]?.tool).toBe('get_stock_card');
    expect(plans[0]?.args).toMatchObject({ materialCode: 'VT001', from: '2026-11-01', to: '2026-11-30' });
  });

  it('ton kho mot ma', () => {
    const plans = planDataTools('Ton kho VT002 hien tai bao nhieu?');
    expect(plans[0]?.tool).toBe('get_stock_balance');
    expect(plans[0]?.args).toMatchObject({ materialCode: 'VT002' });
  });

  it('xuat theo cong trinh', () => {
    const plans = planDataTools('Vat tu da xuat cho cong trinh CT01 gom nhung gi?');
    expect(plans[0]?.tool).toBe('get_issued_by_project');
    expect(plans[0]?.args).toMatchObject({ projectCode: 'CT01' });
  });

  it('nhat ky giao dich', () => {
    const plans = planDataTools('Nhat ky giao dich gan day cua kho la gi?');
    expect(plans[0]?.tool).toBe('list_recent_transactions');
  });

  it('chenh lech kiem ke', () => {
    const plans = planDataTools('Chenh lech kiem ke hien tai co gi?');
    expect(plans[0]?.tool).toBe('list_stocktake_differences');
  });

  it('bao cao ky hoac reportContext', () => {
    const plans = planDataTools('Tom tat bao cao dang xem', { type: 'stock', from: '2026-11-01', to: '2026-11-30' });
    expect(plans[0]?.tool).toBe('get_period_summary');
    expect(plans[0]?.args).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
  });

  it('cau hoi tai lieu thuan tuy khong lap tool', () => {
    const plans = planDataTools('Module P2.5 co nhung kich thuoc nao?');
    expect(plans).toHaveLength(0);
  });

  it('goi y nhap kho duoi nguong', () => {
    const plans = planDataTools('Ma nao duoi nguong can nhap them?');
    expect(plans[0]?.tool).toBe('get_low_stock_alerts');
  });

  it('goi y xuat thu hoi tai su dung', () => {
    const plans = planDataTools('Vat tu thu hoi nao tai su dung duoc?');
    expect(plans[0]?.tool).toBe('list_reusable_recovered');
  });

  it('nhat ky hoat dong tao lenh', () => {
    const plans = planDataTools('Nhat ky hoat dong da tao lenh nao?');
    expect(plans[0]?.tool).toBe('search_audit');
  });
});
