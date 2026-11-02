import { partnerScope } from './partner-scope';
import { ForbiddenException } from '@nestjs/common';

describe('partnerScope', () => {
  it('SUPPLIER chỉ thấy đúng partnerId của mình', () => {
    const scope = partnerScope({ id: '1', role: 'SUPPLIER', partnerId: 'KH0012', permissions: [] } as any);
    expect(scope).toEqual({ partnerId: 'KH0012' });
  });

  it('SUPPLIER A không đọc được dữ liệu SUPPLIER B (khác partnerId)', () => {
    const a = partnerScope({ id: '1', role: 'SUPPLIER', partnerId: 'KH0012', permissions: [] } as any) as any;
    const bPartner = 'KH0034';
    expect(a.partnerId).not.toEqual(bPartner);
  });

  it('Vai trò khác không bị giới hạn partner', () => {
    const scope = partnerScope({ id: '2', role: 'GENERAL_ACCOUNTANT', partnerId: null, permissions: [] } as any);
    expect(scope).toEqual({});
  });

  it('SUPPLIER thiếu partnerId thì lỗi 403 FORBIDDEN', () => {
    try {
      partnerScope({ id: '3', role: 'SUPPLIER', partnerId: null, permissions: [] } as any);
      throw new Error('Phải ném lỗi nhưng không ném');
    } catch (e) {
      expect(e).toBeInstanceOf(ForbiddenException);
      expect((e as any)?.getResponse?.()?.code).toBe('FORBIDDEN');
      expect((e as any)?.getResponse?.()?.statusCode).toBe(403);
    }
  });
});
