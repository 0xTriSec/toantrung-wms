import { BadRequestException } from '@nestjs/common';
import { validated } from '../../common/validation';
import { CreateInboundVoucherDto, UpdateInboundVoucherDto } from './inbound-voucher.dto';

const input = {
  warehouseId: 'KHTP',
  supplierId: 'NCC_TEST',
  receivedDate: '2026-11-27',
  lines: [{ materialId: 'VT_TEST', lotId: 'LO_TEST', quantity: '10.125' }],
};

describe('Inbound receipt type validation', () => {
  it.each(['purchase', 'production', 'return', 'recovered', 'warranty', 'other'])(
    'accepts %s on create and update without replacing it',
    (receiptType) => {
      expect(validated(CreateInboundVoucherDto, { ...input, receiptType })).toMatchObject({ receiptType });
      expect(validated(UpdateInboundVoucherDto, { ...input, receiptType, version: 1 })).toMatchObject({ receiptType });
    },
  );

  it.each(['', 'Mua hàng', 'PURCHASE', 'unknown', null, 42, {}, ['purchase']])(
    'rejects an invalid receipt type: %p',
    (receiptType) => {
      expect(() => validated(CreateInboundVoucherDto, { ...input, receiptType })).toThrow(BadRequestException);
      expect(() => validated(UpdateInboundVoucherDto, { ...input, receiptType, version: 1 })).toThrow(BadRequestException);
    },
  );

  it('accepts legacy create requests that omit the receipt type without guessing a value', () => {
    expect(validated(CreateInboundVoucherDto, input)).not.toHaveProperty('receiptType');
  });

  it('accepts legacy update requests that omit the receipt type', () => {
    expect(validated(UpdateInboundVoucherDto, { ...input, version: 1 })).not.toHaveProperty('receiptType');
  });
});
