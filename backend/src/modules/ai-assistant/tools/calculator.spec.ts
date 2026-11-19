import { evaluateMathExpression, formatMathResult, tryExtractMathExpression } from './calculator';

describe('calculator (may tinh noi bo ke toan)', () => {
  it('1+1 = 2', () => {
    expect(tryExtractMathExpression('1+1=?')).toBe('1+1');
    expect(evaluateMathExpression('1+1')).toBe(2);
  });

  it('uu tien nhan chia truoc cong tru', () => {
    expect(evaluateMathExpression('2+3*4')).toBe(14);
    expect(evaluateMathExpression('(2+3)*4')).toBe(20);
  });

  it('ho tro tieng Viet va dau nhan chia', () => {
    expect(tryExtractMathExpression('tính 10×2+5 = ?')).toBe('10*2+5');
    expect(evaluateMathExpression('10*2+5')).toBe(25);
  });

  it('tu choi chia cho 0 va bieu thuc la', () => {
    expect(evaluateMathExpression('5/0')).toBeNull();
    expect(tryExtractMathExpression('xoa phieu PN001')).toBeNull();
    expect(tryExtractMathExpression('ton kho N_A35 bao nhieu?')).toBeNull();
  });

  it('format bo so 0 thua cua float', () => {
    expect(formatMathResult(0.1 + 0.2)).toBe('0.3');
    expect(formatMathResult(2)).toBe('2');
  });
});
