// Hằng số thương hiệu dùng chung cho các trang xác thực.
// Đổi tên công ty / sản phẩm chỉ cần sửa ở một chỗ.
export const BRAND = {
  companyName: 'Công ty Cổ phần Điện tử Viễn thông Toàn Trung',
  productName: 'Toàn Trung WMS',
  // Tiêu đề hiển thị ở cột trái: không lặp lại chữ trong logo.
  // Logo ảnh đã có chữ TOÀN TRUNG nên H1 chỉ nêu công năng.
  heroEyebrow: 'NỘI BỘ • KHO VẬN HÀNH',
  heroTitle: 'Hệ thống quản lý kho',
  heroSubtitle: 'Nền tảng quản trị nhập – xuất – tồn của Toàn Trung.',
  copyright: '© 2026 Công ty Cổ phần Điện tử Viễn thông Toàn Trung',
  loginTitle: 'Đăng nhập',
  loginSubtitle: 'Dùng tài khoản do Kế toán tổng hợp cấp.',
  contactLine: 'Chưa có tài khoản? Liên hệ Kế toán tổng hợp.',
} as const;

// Ba ý giới thiệu lấy từ yêu cầu nghiệp vụ (không dùng khẩu hiệu quảng cáo).
export const AUTH_POINTS: readonly string[] = [
  'Nhật ký nhập, xuất tập trung, tra cứu theo mã vật tư, mã lô và công trình.',
  'Theo dõi tồn kho và thẻ kho theo thời gian thực.',
  'Kiểm kê, đối chiếu chênh lệch và lưu vết người thực hiện.',
] as const;

// Màu thương hiệu: xanh đậm chủ đạo, hổ phách đậm làm điểm nhấn, xanh lơ phụ.
// Ghi chú đổi màu: cam gốc #F8B14A quá nhạt (tương phản thấp trên nền trắng,
// nhìn kém sang khi làm chữ/viền focus). #D97706 giữ tông ấm nhưng đủ đậm
// để đạt WCAG AA, hài hòa với xanh đậm #0C4CA3 theo cặp bổ túc lam-cam.
export const AUTH_COLORS = {
  primary: '#0C4CA3',
  accent: '#D97706',
  sky: '#11B6E7',
} as const;
