// Bảng ánh xạ tên tiếng Việt dùng chung cho quản lý tài khoản (Giai đoạn 2B).
// Không sửa quyền ở đây — vai trò cố định bằng seed ở backend.

export const ROLE_LABELS: Record<string, string> = {
  WAREHOUSE_ACCOUNTANT: 'Kế toán kho',
  GENERAL_ACCOUNTANT: 'Kế toán tổng hợp',
  DIRECTOR: 'Giám đốc',
  SALES: 'Bộ phận kinh doanh',
  SUPPLIER: 'Nhà cung cấp',
};

export const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Đang hoạt động',
  LOCKED: 'Đã khóa',
  DISABLED: 'Ngừng sử dụng',
};

export const ROLE_CODES = Object.keys(ROLE_LABELS);
export const ACCOUNT_STATUSES = Object.keys(STATUS_LABELS);

// Nhóm nhạy cảm cần xác nhận mật khẩu — khớp SENSITIVE_ROLES ở backend.
export const SENSITIVE_ROLES = ['GENERAL_ACCOUNTANT', 'DIRECTOR'];

export function roleLabel(code: string): string {
  return ROLE_LABELS[code] ?? code;
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function isSensitiveRole(code?: string | null): boolean {
  return !!code && SENSITIVE_ROLES.includes(code);
}
