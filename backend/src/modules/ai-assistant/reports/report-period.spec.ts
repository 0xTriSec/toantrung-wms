import { monthRangeOf, resolveReportPeriod, weekRangeOf } from './report-period';

describe('report-period GĐ3', () => {
  it('daily lay dung ngay', () => {
    expect(resolveReportPeriod({ type: 'daily', from: '2026-11-11' })).toEqual({
      type: 'daily', from: '2026-11-11', to: '2026-11-11',
    });
  });

  it('weekly tinh Thu 2..Chu nhat', () => {
    // 2026-11-11 la Thu 4 -> tuan 2026-11-09..2026-11-15
    expect(weekRangeOf('2026-11-11')).toEqual({ from: '2026-11-09', to: '2026-11-15' });
    expect(resolveReportPeriod({ type: 'weekly', today: '2026-11-11' })).toEqual({
      type: 'weekly', from: '2026-11-09', to: '2026-11-15',
    });
  });

  it('monthly tinh dau..cuoi thang', () => {
    expect(monthRangeOf('2026-11-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(resolveReportPeriod({ type: 'monthly', today: '2026-02-10' })).toEqual({
      type: 'monthly', from: '2026-02-01', to: '2026-02-28',
    });
  });

  it('custom bat buoc from/to', () => {
    expect(() => resolveReportPeriod({ type: 'custom', from: '2026-11-01' })).toThrow();
    expect(resolveReportPeriod({ type: 'custom', from: '2026-11-01', to: '2026-11-05' })).toEqual({
      type: 'custom', from: '2026-11-01', to: '2026-11-05',
    });
  });

  it('from > to thi loi VALIDATION_ERROR', () => {
    try {
      resolveReportPeriod({ type: 'custom', from: '2026-11-05', to: '2026-11-01' });
      fail('phai nem loi');
    } catch (e: any) {
      expect(e.code).toBe('VALIDATION_ERROR');
    }
  });
});
