import {
  classifyInboundOperation,
  parseInboundOperationGroup,
} from './inbound-operation-group';

const row = (values: Record<string, unknown>) =>
  ({
    operationType: 'IN',
    direction: 'IN',
    partnerCode: null,
    description: null,
    ...values,
  }) as any;

describe('inbound operation group (BA 2026-11-30)', () => {
  it('only BA:-prefixed values are group codes; legacy raw codes keep old meaning', () => {
    expect(parseInboundOperationGroup('BA:RETURN')).toBe('RETURN');
    expect(parseInboundOperationGroup('RETURN')).toBeNull();
    expect(parseInboundOperationGroup('PURCHASE')).toBeNull();
    expect(parseInboundOperationGroup('BA:BOGUS')).toBeNull();
  });

  it('classifies warranty/finished BEFORE supplier, matching FE helper', () => {
    expect(classifyInboundOperation(row({ description: 'chuẩn bị bảo hành', partnerCode: 'NCC1' }))).toBe('WARRANTY');
    expect(classifyInboundOperation(row({ description: 'nhập thành phẩm', partnerCode: 'NCC1' }))).toBe('FINISHED');
    expect(classifyInboundOperation(row({ partnerCode: 'NCC1' }))).toBe('PURCHASE');
  });

  it('classifies return and rejects outbound rows', () => {
    expect(classifyInboundOperation(row({ operationType: 'RETURN' }))).toBe('RETURN');
    expect(classifyInboundOperation(row({ operationType: 'OUT' }))).toBeNull();
  });
});
