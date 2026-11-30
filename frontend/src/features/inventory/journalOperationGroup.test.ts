import { describe, expect, it } from 'vitest';
import {
  classifyInboundOperation,
  INBOUND_OPERATION_OPTIONS,
  matchesInboundOperation,
} from './journalOperationGroup';

describe('journalOperationGroup — BA 2026-11-30, 5 nhóm nghiệp vụ nhập', () => {
  it('dropdown có đúng 5 nhóm theo thứ tự BA', () => {
    expect(INBOUND_OPERATION_OPTIONS.map((option) => option.label)).toEqual([
      'Nhập mua',
      'Nhập thành phẩm',
      'Nhập bảo hành thay thế',
      'Nhập thu hồi',
      'Nhập khác',
    ]);
  });

  it('phiếu thu hồi (RETURN) lọc đúng nhóm Nhập thu hồi', () => {
    const row = {
      transactionType: 'RETURN',
      sourceType: 'MATERIAL_RETURN',
      projectCode: 'CT_DEMO_001',
      description: null,
    };
    expect(classifyInboundOperation(row)).toBe('RETURN');
    expect(matchesInboundOperation(row, 'RETURN')).toBe(true);
    expect(matchesInboundOperation(row, 'PURCHASE')).toBe(false);
  });

  it('nhập có NCC là Nhập mua, kể cả mua cho công trình', () => {
    expect(classifyInboundOperation({
      transactionType: 'IN',
      sourceType: 'INBOUND_VOUCHER',
      partnerCode: 'NCC-ABC',
      projectCode: 'CT_DEMO_001',
    })).toBe('PURCHASE');
  });

  it('diễn giải bảo hành / thay thế ưu tiên xếp vào Nhập bảo hành thay thế', () => {
    expect(classifyInboundOperation({
      transactionType: 'IN',
      description: 'Nhập bảo hành thay thế',
    })).toBe('WARRANTY');
    expect(classifyInboundOperation({
      transactionType: 'IN',
      description: 'nhap bao hanh',
    })).toBe('WARRANTY');
  });

  it('diễn giải thành phẩm xếp vào Nhập thành phẩm', () => {
    expect(classifyInboundOperation({
      transactionType: 'IN',
      description: 'Nhập thành phẩm sx',
    })).toBe('FINISHED');
  });

  it('dòng nhập không rõ nguồn xếp vào Nhập khác; dòng xuất không thuộc nhóm nào', () => {
    expect(classifyInboundOperation({ transactionType: 'IN' })).toBe('OTHER');
    expect(classifyInboundOperation({ transactionType: 'REVERSE_IN' })).toBe('OTHER');
    expect(classifyInboundOperation({ transactionType: 'OUT' })).toBeNull();
    expect(matchesInboundOperation({ transactionType: 'OUT' }, 'all')).toBe(true);
    expect(matchesInboundOperation({ transactionType: 'OUT' }, 'OTHER')).toBe(false);
  });

  it('hỗ trợ cả mã nghiệp vụ legacy của dữ liệu mẫu (PURCHASE_RECEIPT/PROJECT_RETURN)', () => {
    expect(classifyInboundOperation({ transactionType: 'PURCHASE_RECEIPT' })).toBe('PURCHASE');
    expect(classifyInboundOperation({ transactionType: 'PROJECT_RETURN' })).toBe('RETURN');
    expect(classifyInboundOperation({ transactionType: 'WARRANTY_ISSUE' })).toBeNull();
  });

  it('không phân biệt hoa thường khi đọc transactionType', () => {
    expect(classifyInboundOperation({ transactionType: 'return' })).toBe('RETURN');
    expect(classifyInboundOperation({ transactionType: 'In' })).toBe('OTHER');
  });
});
