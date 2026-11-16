/**
 * Quy tắc nghiệp vụ thuần của màn hình Xuất kho (Giai đoạn 2, P0.1).
 *
 * Trước đây module này còn sinh giao dịch tồn giả cho `mockStockLedger`.
 * Nay mọi giao dịch tồn do BE ghi khi phiếu được xác nhận, nên FE chỉ còn
 * giữ quy tắc kiểm tra dữ liệu đầu vào thuần.
 */

/** Số lượng hợp lệ: hữu hạn và lớn hơn 0. */
export function isPositiveQuantity(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** Vượt tồn khả dụng — cảnh báo (không chặn), BE mới là nơi chốt. */
export function isOverAvailable(
  quantity: number,
  available: number
): boolean {
  return isPositiveQuantity(quantity) && quantity > available;
}

/**
 * Định dạng số lượng theo contract BE: chuỗi Decimal(18,3),
 * tối đa 3 chữ số thập phân, không dấu thừa.
 */
export function formatQuantity(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  return (
    value
      .toFixed(3)
      .replace(/0+$/, "")
      .replace(/\.$/, "") || "0"
  );
}

/**
 * Kiểm tra chuỗi số lượng trước khi gửi BE.
 * BE chấp nhận `^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$`.
 */
export function isValidQuantityString(value: string): boolean {
  return /^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(value.trim());
}
