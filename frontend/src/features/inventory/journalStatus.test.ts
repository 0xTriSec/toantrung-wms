import { describe, expect, it } from 'vitest';
import {
  inboundJournalStatusDisplay,
  outboundJournalStatusDisplay,
  outboundJournalStatusLabel,
  resolveJournalStatusDisplay,
} from './journalStatus';

describe('BA 2026-11-27: cột "Trạng thái" của Nhật ký nhập – xuất đồng bộ với phiếu gốc', () => {
  describe('phiếu NHẬP (đồng bộ với Bảng kê phiếu nhập /inbound-voucher)', () => {
    it('map đủ 6 nhãn theo vòng đời phiếu nhập', () => {
      expect(inboundJournalStatusDisplay('DRAFT', { hasLot: false }).label).toBe('Nháp');
      expect(inboundJournalStatusDisplay('ORDERED', { hasLot: false }).label).toBe('NCC đã nhận đơn');
      expect(inboundJournalStatusDisplay('DELIVERING', { hasLot: false }).label).toBe('Chờ kiểm nhận');
      expect(inboundJournalStatusDisplay('CANCELLED', { hasLot: false }).label).toBe('Đã hủy');
    });

    it('CONFIRMED thiếu lô hoặc thiếu người xác nhận -> "Đã ghi nhận"', () => {
      expect(inboundJournalStatusDisplay('CONFIRMED', { hasLot: false, confirmedBy: 'u1' }).label)
        .toBe('Đã ghi nhận');
      expect(inboundJournalStatusDisplay('CONFIRMED', { hasLot: true, confirmedBy: null }).label)
        .toBe('Đã ghi nhận');
      expect(inboundJournalStatusDisplay('CONFIRMED', { hasLot: false, confirmedBy: null }).label)
        .toBe('Đã ghi nhận');
    });

    it('CONFIRMED đủ lô + có người xác nhận -> "Hoàn thành"', () => {
      expect(inboundJournalStatusDisplay('CONFIRMED', { hasLot: true, confirmedBy: 'u1' }).label)
        .toBe('Hoàn thành');
    });

    it('PENDING legacy + trạng thái lạ -> "Nháp" (an toàn, không ném lỗi)', () => {
      expect(inboundJournalStatusDisplay('PENDING', { hasLot: false }).label).toBe('Nháp');
      expect(inboundJournalStatusDisplay('KHONG_CO', { hasLot: false }).label).toBe('Nháp');
      expect(inboundJournalStatusDisplay(null, { hasLot: false }).label).toBe('Nháp');
      expect(inboundJournalStatusDisplay(undefined, { hasLot: false }).label).toBe('Nháp');
    });
  });

  describe('phiếu XUẤT (đồng bộ với Danh sách phiếu xuất /outbound)', () => {
    it('map đủ 4 nhãn theo vòng đời phiếu xuất', () => {
      expect(outboundJournalStatusDisplay('DRAFT').label).toBe('Nháp');
      expect(outboundJournalStatusDisplay('APPROVED').label).toBe('Đã duyệt');
      expect(outboundJournalStatusDisplay('CONFIRMED').label).toBe('Hoàn thành');
      expect(outboundJournalStatusDisplay('CANCELLED').label).toBe('Đã hủy');
    });

    it('trạng thái lạ -> "Nháp" (an toàn)', () => {
      expect(outboundJournalStatusLabel('KHONG_CO')).toBe('Nháp');
      expect(outboundJournalStatusLabel(null)).toBe('Nháp');
      expect(outboundJournalStatusLabel('')).toBe('Nháp');
    });

    it('không dùng nhầm nhãn của phiếu nhập (CONFIRMED của xuất là "Hoàn thành", không phải "Nhập kho thành công")', () => {
      expect(outboundJournalStatusLabel('CONFIRMED')).not.toBe('Nhập kho thành công');
      expect(outboundJournalStatusLabel('CONFIRMED')).toBe('Hoàn thành');
    });
  });

  describe('điều phối theo loại nguồn (sourceType)', () => {
    it('RECEIPT -> quy tắc phiếu nhập', () => {
      const display = resolveJournalStatusDisplay({
        sourceType: 'RECEIPT',
        sourceStatus: 'ORDERED',
        hasLot: false,
      });
      expect(display.label).toBe('NCC đã nhận đơn');
      expect(display.fallback).toBe(false);
    });

    it('ISSUE -> quy tắc phiếu xuất', () => {
      const display = resolveJournalStatusDisplay({
        sourceType: 'ISSUE',
        sourceStatus: 'APPROVED',
      });
      expect(display.label).toBe('Đã duyệt');
      expect(display.fallback).toBe(false);
    });

    /**
     * HỒI QUY (BA 2026-11-29 lần 2): `PENDING_PROCESSING` (mã thô của DB)
     * phải hiển thị thành nhãn tiếng Việt **"Thu hồi"** — đồng bộ với
     * Bảng kê phiếu nhập kho (`/inbound-voucher`) + Nhật ký hoạt động
     * (`/audit-log`). Trước đây hiển thị mã thô -> kế toán không hiểu.
     */
    it('RETURN -> PENDING_PROCESSING hiển thị "Thu hồi" (không lộ mã thô)', () => {
      const display = resolveJournalStatusDisplay({
        sourceType: 'RETURN',
        sourceStatus: 'PENDING_PROCESSING',
      });
      expect(display.label).toBe('Thu hồi');
      expect(display.tone).toBe('orange');
      expect(display.fallback).toBe(false);
      expect(display.label).not.toContain('PENDING_PROCESSING');
    });

    it('RETURN -> giữ nguyên trạng thái phiếu thu hồi, không suy diễn nhầm', () => {
      expect(resolveJournalStatusDisplay({
        sourceType: 'RETURN',
        sourceStatus: 'COMPLETED',
      }).label).toBe('Hoàn thành');
      expect(resolveJournalStatusDisplay({
        sourceType: 'RETURN',
        sourceStatus: 'CANCELLED',
      }).label).toBe('Đã hủy');
    });

    /**
     * HỒI QUY: trạng thái phiếu thu hồi LẠ -> nhãn trung tính an toàn,
     * KHÔNG lộ mã thô của DB cho kế toán.
     */
    it('RETURN -> trạng thái lạ -> nhãn trung tính, KHÔNG lộ mã thô', () => {
      const display = resolveJournalStatusDisplay({
        sourceType: 'RETURN',
        sourceStatus: 'SOME_WEIRD_STATUS',
      });
      expect(display.label).toBe('Đã ghi sổ');
      expect(display.fallback).toBe(true);
      expect(display.label).not.toContain('SOME_WEIRD_STATUS');
    });

    it('LEDGER / không gắn phiếu gốc -> nhãn trung tính, KHÔNG bịa trạng thái', () => {
      const display = resolveJournalStatusDisplay({ sourceType: 'LEDGER', sourceStatus: null });
      expect(display.label).toBe('Đã ghi sổ');
      expect(display.tone).toBe('gray');
      expect(display.fallback).toBe(true);
    });

    it('thiếu sourceType nhưng có sourceStatus -> trung tính, an toàn', () => {
      const display = resolveJournalStatusDisplay({ sourceStatus: 'CONFIRMED' });
      expect(display.fallback).toBe(true);
      expect(display.label).toBe('Đã ghi sổ');
    });

    it('không bao giờ ném lỗi với dữ liệu rác', () => {
      expect(() => resolveJournalStatusDisplay({
        sourceType: 'RECEIPT',
        sourceStatus: null,
      })).not.toThrow();
      expect(() => resolveJournalStatusDisplay({
        sourceType: 'ISSUE',
        sourceStatus: '###',
      })).not.toThrow();
    });
  });
});
