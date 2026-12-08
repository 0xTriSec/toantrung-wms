import { api } from '../../services/api';

/**
 * API phiếu xuất — nguồn sự thật duy nhất (Giai đoạn 2, P0.1).
 *
 * Trước Giai đoạn 2: màn hình Xuất kho ghi phiếu và giao dịch tồn vào
 * `localStorage` (`OutboundManagement.tsx`), nên phiếu tạo trên UI không
 * vào hệ thống và không trừ tồn. Module này thay thế hoàn toàn nguồn
 * dữ liệu local bằng BE.
 */

/** Trạng thái phiếu xuất theo BE. */
export type OutboundApiStatus =
  | 'DRAFT'
  | 'APPROVED'
  | 'CONFIRMED'
  | 'CANCELLED'
  /** Giám đốc từ chối — có lý do bắt buộc trong `rejectedReason`. */
  | 'REJECTED';

export interface OutboundLineApi {
  id: string;
  materialCode: string;
  batchId: string | null;
  quantity: string;
  // G2 SALES (additive, optional): BE tra kem ten hien thi de FE khong can catalog:view.
  materialName?: string | null;
  materialUnit?: string | null;
  materialGroup?: string | null;
}

export interface OutboundVoucherApi {
  id: string;
  issueNumber: string | null;
  recipientId: string | null;
  recipientCode?: string | null;
  recipientName?: string | null;
  issueDate: string | null;
  createdAt: string;
  warehouseId: string;
  warehouseCode?: string | null;
  warehouseName?: string | null;
  projectId: string | null;
  projectCode?: string | null;
  projectName?: string | null;
  status: OutboundApiStatus;
  createdById: string;
  createdByName?: string | null;
  approvedById: string | null;
  approvedAt: string | null;
  cancelReason: string | null;
  /** Lý do Giám đốc từ chối (chỉ có khi status = REJECTED). */
  rejectedReason: string | null;
  /** Khóa lạc quan: bắt buộc gửi lại khi sửa hoặc hủy phiếu. */
  version: number;
  lines: OutboundLineApi[];
}

export interface OutboundVoucherPageApi {
  items: OutboundVoucherApi[];
  total: number;
  page: number;
  pageSize: number;
}

export interface OutboundRecipientApi {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface OutboundRecipientPageApi {
  items: OutboundRecipientApi[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectSiteApi {
  id: string;
  code: string;
  name: string;
  contractNumber?: string | null;
  isActive: boolean;
}

export interface ProjectSitePageApi {
  items: ProjectSiteApi[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateOutboundPayload {
  recipientId: string;
  issueDate: string;
  warehouseId: string;
  projectId?: string;
  lines: { materialCode: string; batchId?: string; quantity: string }[];
}

/** BE giới hạn pageSize 100 — tự phân trang lấy hết. */
async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = (err as { response?: { status?: number } })?.response?.status;
      // Host Nginx (limit_req) mặc định trả 503 khi vượt 100r/m + burst 50 nên
      // Dashboard/Danh mục ăn 503 hàng loạt và báo "mất connect server".
      // Thử lại cả 429 lẫn 503 để trang tự hồi phục mà không cần F5 tay.
      if ((status !== 429 && status !== 503) || attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function fetchAll<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  pageSize = 100,
): Promise<T[]> {
  const collected: T[] = [];
  let page = 1;
  let total = 0;

  for (let guard = 0; guard < 50; guard += 1) {
    const res = await withRetry(() => api.get(path, { params: { ...params, page, pageSize } }));
    const body = res.data as { items: T[]; total: number };
    collected.push(...(body.items ?? []));
    total = body.total ?? collected.length;
    if (collected.length >= total || !(body.items ?? []).length) break;
    page += 1;
  }
  return collected;
}

export async function fetchOutboundVouchersPage(
  page = 1,
  pageSize = 100,
): Promise<OutboundVoucherPageApi> {
  const res = await withRetry(() => api.get('/outbound-vouchers', { params: { page, pageSize } }));
  return res.data as OutboundVoucherPageApi;
}

export async function fetchOutboundVouchers(): Promise<OutboundVoucherApi[]> {
  return fetchAll<OutboundVoucherApi>('/outbound-vouchers', {});
}

export async function fetchOutboundVoucher(
  id: string,
): Promise<OutboundVoucherApi> {
  const res = await withRetry(() => api.get(`/outbound-vouchers/${id}`));
  return res.data as OutboundVoucherApi;
}

export async function fetchOutboundRecipients(): Promise<OutboundRecipientApi[]> {
  const rows = await fetchAll<OutboundRecipientApi>(
    '/outbound-vouchers/recipients',
    {},
  );
  return rows.filter((row) => row.isActive);
}

export async function fetchProjectSites(): Promise<ProjectSiteApi[]> {
  const rows = await fetchAll<ProjectSiteApi>('/project-sites', {});
  return rows.filter((row) => row.isActive);
}

export async function createOutboundVoucher(
  payload: CreateOutboundPayload,
): Promise<OutboundVoucherApi> {
  const res = await api.post('/outbound-vouchers', payload);
  return res.data as OutboundVoucherApi;
}

/** Sửa phiếu còn Nháp — bắt buộc gửi `version` để tránh ghi đè. */
export async function updateOutboundVoucher(
  id: string,
  payload: CreateOutboundPayload & { version: number },
): Promise<OutboundVoucherApi> {
  const res = await api.put(`/outbound-vouchers/${id}`, payload);
  return res.data as OutboundVoucherApi;
}

/** Hủy phiếu chưa ghi sổ (DRAFT/APPROVED) — bắt buộc gửi `version`. */
export async function cancelOutboundVoucher(
  id: string,
  payload: { cancelReason: string; version: number },
): Promise<OutboundVoucherApi> {
  const res = await api.post(`/outbound-vouchers/${id}/cancel`, payload);
  return res.data as OutboundVoucherApi;
}

export async function approveOutboundVoucher(
  id: string,
): Promise<OutboundVoucherApi> {
  const res = await api.post(`/outbound-vouchers/${id}/approve`);
  return res.data as OutboundVoucherApi;
}

/**
 * Từ chối phiếu xuất (chỉ Giám đốc) — bắt buộc gửi lý do + `version`.
 */
export async function rejectOutboundVoucher(
  id: string,
  payload: { rejectReason: string; version: number },
): Promise<OutboundVoucherApi> {
  const res = await api.post(`/outbound-vouchers/${id}/reject`, payload);
  return res.data as OutboundVoucherApi;
}

export async function confirmOutboundVoucher(
  id: string,
): Promise<OutboundVoucherApi> {
  const res = await api.post(`/outbound-vouchers/${id}/confirm`);
  return res.data as OutboundVoucherApi;
}

/** Trích mã lỗi chuẩn của BE để hiển thị cho người dùng. */
export function describeApiError(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const candidate = error as {
      response?: { status?: number; data?: { message?: unknown; code?: string } };
      message?: string;
    };
    const status = candidate.response?.status;
    const payload = candidate.response?.data;
    const code = payload?.code;
    const apiMessage = payload?.message;
    if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;
    if (Array.isArray(apiMessage) && apiMessage.length) return apiMessage.join('; ');
    if (code === 'OUTBOUND_NOT_DRAFT') return 'Phiếu không còn ở trạng thái nháp.';
    if (code === 'INVALID_REJECT_REASON')
      return 'Lý do từ chối phải có ít nhất 5 ký tự.';
    if (code === 'OUTBOUND_CHANGED')
      return 'Phiếu đã thay đổi, vui lòng tải lại danh sách.';
    if (status === 429)
      return 'Thử quá nhiều lần. Vui lòng đợi khoảng 1 phút rồi thử lại.';
    if (status === 403)
      return 'Bạn không có quyền duyệt phiếu này (thiếu quyền duyệt).';
    if (payload?.code) return payload.code;
    if (candidate.message) return candidate.message;
  }
  return 'Không thể thực hiện thao tác với phiếu xuất.';
}

/**
 * Mức độ hiển thị của một thông báo thao tác.
 *
 * - `error`   : lỗi chặn nghiệp vụ (tồn kho không đủ, không đủ quyền...) — UI
 *               hiển thị TO, ĐỎ, ĐẬM để kế toán không bỏ sót.
 * - `success` : thao tác thành công — dải xanh nhạt như hiện tại.
 * - `info`    : thông báo thường (không có quyền, phiếu đã đổi...).
 */
export type OutboundMessageKind = 'error' | 'success' | 'info';

export interface OutboundMessage {
  kind: OutboundMessageKind;
  text: string;
  /** Tiêu đề lớn cho lỗi chặn nghiệp vụ (vd: "Tồn kho không đủ"). */
  title?: string;
  /** Gợi ý xử lý cho kế toán (chỉ hiện với lỗi). */
  hint?: string;
}

/** Mã lỗi BE = tồn kho không đủ cho vật tư (409 INSUFFICIENT_STOCK). */
const INSUFFICIENT_STOCK_CODE = 'INSUFFICIENT_STOCK';

/**
 * Chuyển lỗi API thành thông báo có phân loại + tiêu đề lớn.
 *
 * Không đổi API, không đổi contract lỗi của BE: chỉ diễn giải lại nội dung
 * để kế toán dễ nhìn thấy lỗi "Tồn kho không đủ cho vật tư".
 */
export function describeApiIssue(error: unknown): OutboundMessage {
  const text = describeApiError(error);

  if (typeof error === 'object' && error !== null) {
    const candidate = error as {
      response?: { status?: number; data?: { message?: unknown; code?: string } };
    };
    const status = candidate.response?.status;
    const code = candidate.response?.data?.code;

    if (code === INSUFFICIENT_STOCK_CODE || status === 409) {
      return {
        kind: 'error',
        title: 'TỒN KHO KHÔNG ĐỦ',
        text: text || 'Tồn kho không đủ cho vật tư.',
        hint:
          'Số lượng trong phiếu vượt quá tồn kho hiện có. ' +
          'Vui lòng kiểm tra lại tồn kho và điều chỉnh số lượng trước khi xác nhận xuất.',
      };
    }

    if (status === 403) {
      return {
        kind: 'error',
        title: 'KHÔNG ĐỦ QUYỀN',
        text,
        hint: 'Liên hệ Quản trị viên nếu cần được cấp quyền thao tác này.',
      };
    }

    if (status === 429) {
      return {
        kind: 'error',
        title: 'QUÁ NHIỀU LẦN THỬ',
        text,
        hint: 'Vui lòng đợi khoảng 1 phút rồi thử lại.',
      };
    }
  }

  return { kind: 'error', text };
}

