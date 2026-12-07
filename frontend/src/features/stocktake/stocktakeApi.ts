import { api } from '../../services/api';

export interface StocktakeApiLine {
  id: string;
  materialCode: string;
  materialName?: string | null;
  unit?: string | null;
  batchId: string | null;
  batchCode?: string | null;
  systemQuantity: string;
  isCounted: boolean;
  actualQuantity: string | null;
  discrepancyQuantity: string | null;
  discrepancyReason: string | null;
  countedById: string | null;
  countedAt: string | null;
  countedByName?: string | null;
}

export interface StocktakeDoc {
  id: string;
  stockTakeNumber: string;
  warehouseId: string;
  warehouseCode?: string | null;
  warehouseName?: string | null;
  stockTakePeriod: string;
  stockTakeDate: string;
  stockTakerId: string;
  stockTakerName?: string | null;
  stockTakerUsername?: string | null;
  status: 'IN_PROGRESS' | 'PENDING_APPROVAL' | 'APPROVED' | string;
  approvedById: string | null;
  approvedByName?: string | null;
  approvedAt: string | null;
  note: string | null;
  lines: StocktakeApiLine[];
}

export interface StocktakePage {
  items: StocktakeDoc[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateStocktakePayload {
  warehouseId: string;
  stockTakeNumber: string;
  stockTakePeriod: string;
  /** YYYY-MM-DD, ngày nghiệp vụ, không phải tra tồn lịch sử */
  stockTakeDate: string;
  note?: string;
  lines: Array<{ materialCode: string; batchId?: string }>;
}

export interface RecordCountsPayload {
  lines: Array<{ detailId: string; actualQuantity: string; discrepancyReason?: string }>;
}

export async function fetchStocktakes(page = 1, pageSize = 20): Promise<StocktakePage> {
  const res = await api.get('/stocktakes', { params: { page, pageSize } });
  return res.data as StocktakePage;
}

export async function fetchStocktake(id: string): Promise<StocktakeDoc> {
  const res = await api.get(`/stocktakes/${id}`);
  return res.data as StocktakeDoc;
}

export async function createStocktake(payload: CreateStocktakePayload): Promise<StocktakeDoc> {
  const res = await api.post('/stocktakes', payload);
  return res.data as StocktakeDoc;
}

export async function recordStocktakeCounts(id: string, payload: RecordCountsPayload): Promise<StocktakeDoc> {
  const res = await api.patch(`/stocktakes/${id}/counts`, payload);
  return res.data as StocktakeDoc;
}

export async function submitStocktake(id: string): Promise<StocktakeDoc> {
  const res = await api.post(`/stocktakes/${id}/submit`);
  return res.data as StocktakeDoc;
}

export async function approveStocktake(id: string): Promise<StocktakeDoc> {
  const res = await api.post(`/stocktakes/${id}/approve`);
  return res.data as StocktakeDoc;
}

/** G4: xóa mềm đợt kiểm kê kèm lý do (>= 5 ký tự), lưu vết, không đổi tồn. */
export async function cancelStocktake(id: string, reason: string): Promise<StocktakeDoc> {
  const res = await api.post(`/stocktakes/${id}/cancel`, { reason });
  return res.data as StocktakeDoc;
}

export function stocktakeErrorMessage(err: unknown): { status?: number; code?: string; message: string } {
  const resp = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response;
  const status = resp?.status;
  const code = resp?.data?.code;
  // BA 2026-12-06: mã lỗi mới của module kiểm kê.
  const known: Record<string, string> = {
    STOCKTAKE_LOCKED:
      "Đợt kiểm kê đã khóa (đã gửi duyệt hoặc đã chốt), không sửa được số thực kiểm.",
    STOCKTAKE_NOT_PENDING: "Đợt kiểm kê chưa gửi duyệt nên chưa thể duyệt.",
    STOCKTAKE_ALREADY_APPROVED:
      "Đợt đã duyệt, không thể hủy. Hãy lập đợt kiểm kê mới để điều chỉnh.",
    DISCREPANCY_REASON_REQUIRED: "Cần nhập lý do cho từng dòng chênh lệch.",
    STOCKTAKE_INCOMPLETE: "Cần kiểm đếm toàn bộ vật tư trước khi gửi duyệt.",
    ALREADY_COUNTED:
      "Dòng đã kiểm đếm; cần quy trình kiểm lại có lưu vết.",
    INSUFFICIENT_STOCK:
      "Tồn hiện tại không đủ để ghi bút toán điều chỉnh (đã xuất sau lúc kiểm kê).",
  };
  const message =
    resp?.data?.message ||
    (code && known[code]) ||
    (status === 503
      ? 'Chức năng kiểm kê chưa sẵn sàng, vui lòng thử lại sau.'
      : status === 403
        ? 'Tài khoản không có quyền kiểm kê.'
        : status === 401
          ? 'Phiên đăng nhập hết hạn.'
          : status === 404
            ? 'Không tìm thấy đợt kiểm kê.'
            : status === 409
              ? 'Dữ liệu kiểm kê xung đột, vui lòng tải lại.'
              : 'Không kết nối được dữ liệu kiểm kê. Vui lòng kiểm tra mạng và thử lại.');
  return { status, code, message };
}
