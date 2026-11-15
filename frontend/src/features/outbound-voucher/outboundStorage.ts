import { demoOutboundVouchers, type OutboundVoucher } from './OutboundList';

export const OUTBOUND_VOUCHER_STORAGE_KEY = 'toantrung_wms_outbound_demo_v1';

function parseOutboundVouchers(raw: string): OutboundVoucher[] {
  const parsed: unknown = JSON.parse(raw);
  if (
    !Array.isArray(parsed)
    || parsed.some((item) => (
      !item
      || typeof item !== 'object'
      || typeof (item as OutboundVoucher).id !== 'string'
      || typeof (item as OutboundVoucher).code !== 'string'
      || !Array.isArray((item as OutboundVoucher).items)
    ))
  ) {
    throw new Error('Dữ liệu phiếu xuất không hợp lệ.');
  }

  return parsed as OutboundVoucher[];
}

export function getPersistedOutboundVoucherDocuments(): OutboundVoucher[] {
  const raw = localStorage.getItem(OUTBOUND_VOUCHER_STORAGE_KEY);
  return raw === null ? [] : parseOutboundVouchers(raw);
}

export function getOutboundVoucherDocuments(): OutboundVoucher[] {
  const raw = localStorage.getItem(OUTBOUND_VOUCHER_STORAGE_KEY);
  return raw === null ? structuredClone(demoOutboundVouchers) : parseOutboundVouchers(raw);
}

export function saveOutboundVoucherDocuments(vouchers: OutboundVoucher[]): void {
  localStorage.setItem(OUTBOUND_VOUCHER_STORAGE_KEY, JSON.stringify(vouchers));
}
