import { describe, expect, it } from 'vitest';
import { formatViQty } from './format';
import { getPendingNotice } from './stocktakeNotice';

// RED: dinh dang vi-VN, so nguyen khong hien thap phan
describe('stocktake G2 format vi-VN', () => {
  it('20 hien thi 20, khong phai 20.000', () => {
    expect(formatViQty(20)).toBe('20');
  });
  it('1000 hien thi 1.000', () => {
    expect(formatViQty(1000)).toBe('1.000');
  });
  it('20.5 hien thi 20,5', () => {
    expect(formatViQty(20.5)).toBe('20,5');
  });
});

describe('stocktake G2 notice theo vai tro', () => {
  it('nguoi co quyen duyet thay loi nhac danh cho minh', () => {
    const n = getPendingNotice({ status: 'PENDING_APPROVAL', canApprove: true, canManage: true, isSubmitter: false });
    expect(n.title).toMatch(/chờ bạn duyệt/i);
  });
  it('nguoi khong quyen duyet thay cho Ke toan tong hop', () => {
    const n = getPendingNotice({ status: 'PENDING_APPROVAL', canApprove: false, canManage: true, isSubmitter: false });
    expect(n.title).toMatch(/Kế toán tổng hợp/i);
  });
});
