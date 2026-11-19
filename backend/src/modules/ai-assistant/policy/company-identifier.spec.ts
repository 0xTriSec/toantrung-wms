import { hasCompanyIdentifier } from './company-identifier';

/**
 * GĐ1 — Test ĐỎ cho bộ phát hiện định danh công ty.
 * Câu chứa định danh nội bộ KHÔNG được vào T2.
 */
describe('company-identifier (định danh nội bộ)', () => {
  const POSITIVE = [
    'Tồn kho mã N_A35 là bao nhiêu?',
    'Mã R_B12 còn hàng không?',
    'Xóa phiếu nhập PN2601001',
    'Phiếu PX001234 đâu rồi?',
    'Xem phiếu MH2024 giúp tôi',
    'Số BH123 và CH456',
    'Giải thích hợp đồng 22512/2025/HĐCCTB',
    'hop dong 22512/2025/HDCCTB',
    'Mã khách hàng KH001234?',
    'Liên hệ ketoankho01@toantrung.vn',
    'Gọi 0912345678 giúp tôi',
    'Tóm tắt bảng này:\nN_A35 10\nR_B12 20\nPX001 5',
    'N_A35\tR_B12\tPX001',
  ];

  it.each(POSITIVE)('phát hiện định danh "%s"', (q) => {
    expect(hasCompanyIdentifier(q)).toBe(true);
  });

  const NEGATIVE = [
    'Thủ đô của Nhật Bản là gì?',
    'React là gì?',
    'SQL JOIN dùng thế nào?',
    'Công thức VLOOKUP trong Excel',
    'Dịch sang tiếng Anh: cảm ơn anh',
    'Giải thích lịch sử Chiến tranh thế giới thứ hai',
  ];

  it.each(NEGATIVE)('câu chung không dính định danh "%s"', (q) => {
    expect(hasCompanyIdentifier(q)).toBe(false);
  });
});
