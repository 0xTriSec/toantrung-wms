import { api } from '../../services/api';

/**
 * API phiếu thu hồi vật tư về kho thu hồi (BA 2026-11-29).
 *
 * Vì sao KHÔNG dùng `/inbound-vouchers` cho kho thu hồi:
 *   Phiếu nhập kho BẮT BUỘC có `supplierId` (nhà cung cấp) — BE validate
 *   tra bảng `suppliers` và DB có FK NOT NULL. Nhưng vật tư thu hồi về từ
 *   CÔNG TRÌNH. `POST /recovery/returns` mô hình hóa đúng nghiệp vụ này:
 *   bắt buộc `projectId` (Mã SPCT), KHÔNG cần nhà cung cấp.
 */

export interface RecoveryReturnLine {
  materialCode: string;
  materialName?: string;
  unit?: string;
  lotCode?: string;
  quantity: string;
  materialCondition?: string;
  note?: string;
}

export interface RecoveryReturn {
  id: string;
  returnNumber?: string;
  returnDate: string;
  status: string;
  warehouseCode?: string;
  warehouseName?: string;
  projectCode?: string;
  projectName?: string;
  note?: string;
  /**
   * Thời điểm TẠO phiếu (ISO-8601) — BE bổ sung (BA 2026-11-29 lần 3).
   *
   * Dùng để sắp xếp "mới nhất lên đầu": `returnDate` chỉ là ngày nghiệp vụ
   * (nhiều phiếu cùng ngày) và số phiếu KHÔNG theo thứ tự tạo.
   */
  createdAt?: string;
  lines: RecoveryReturnLine[];
}

export interface RecoveryMaterialSuggestion {
  materialCode: string;
  materialName?: string;
  unit?: string;
  warehouseCode?: string;
  availableQuantity?: string;
  suggestedCondition?: string;
  projectCode?: string;
  projectName?: string;
}

/**
 * Gợi ý vật tư thu hồi THEO MỘT CÔNG TRÌNH (BA 2026-11-29).
 *
 * `issuedQuantity`  = tổng đã xuất cho công trình.
 * `returnedQuantity`= tổng đã thu hồi về từ công trình.
 * `recoverableQuantity` = còn thu hồi được (đã xuất − đã thu hồi).
 */
export interface RecoveryProjectMaterialSuggestion {
  materialCode: string;
  materialName?: string;
  unit?: string;
  issuedQuantity?: string;
  returnedQuantity?: string;
  recoverableQuantity?: string;
  availableQuantity?: string;
  suggestedCondition?: string;
  suggestedLotCode?: string;
}

export interface CreateRecoveryReturnPayload {
  returnNumber?: string;
  warehouseId: string;
  returnDate: string;
  projectId: string;
  note?: string;
  lines: Array<{
    materialCode: string;
    lotCode?: string;
    quantity: string;
    materialCondition?: string;
    note?: string;
  }>;
}

/**
 * Payload điều chỉnh phiếu thu hồi (BA 2026-11-29 lần 6).
 *
 * KHÔNG có `returnNumber` — số chứng từ là định danh nghiệp vụ, điều chỉnh
 * KHÔNG được đổi (đổi = sinh chứng từ khác).
 */
export interface UpdateRecoveryReturnPayload {
  returnDate?: string;
  warehouseId?: string;
  projectId?: string;
  note?: string;
  lines: Array<{
    materialCode: string;
    lotCode?: string;
    quantity: string;
    materialCondition?: string;
    note?: string;
  }>;
}

/** Tạo phiếu thu hồi + ghi tồn kho thu hồi trong cùng transaction BE. */
export async function createRecoveryReturn(
  payload: CreateRecoveryReturnPayload,
): Promise<RecoveryReturn> {
  const res = await api.post('/recovery/returns', payload);
  return res.data as RecoveryReturn;
}

/**
 * ĐIỀU CHỈNH phiếu thu hồi — sửa TẠI CHỖ phiếu gốc (BA 2026-11-29 lần 6).
 *
 * Vì sao KHÔNG gọi `createRecoveryReturn` cho thao tác "Điều chỉnh":
 *   Tạo mới sinh ra một phiếu khác (số chứng từ mới) -> bảng kê lệch với
 *   sổ cái, và kế toán không biết phiếu nào còn hiệu lực. Điều chỉnh phải
 *   SỬA chính phiếu đó, GIỮ NGUYÊN số chứng từ (TH12345).
 *
 * BE tự đảo bút toán tồn kho cũ rồi ghi lại theo dữ liệu mới, và ghi
 * `audit_logs` action `RECOVERY_RETURN_UPDATE` để `/audit-log` hiện đúng.
 */
export async function updateRecoveryReturn(
  id: string,
  payload: UpdateRecoveryReturnPayload,
): Promise<RecoveryReturn> {
  const res = await api.patch(`/recovery/returns/${id}`, payload);
  return res.data as RecoveryReturn;
}

/**
 * HỦY phiếu thu hồi — hủy TẠI CHỖ (BA 2026-11-30).
 *
 * BE đảo bút toán tồn kho trong cùng transaction, giữ nguyên `returnNumber`
 * và ghi audit `RECOVERY_RETURN_CANCEL`. Không có API tạo phiếu đỏ nào.
 */
export async function cancelRecoveryReturn(
  id: string,
  reason?: string,
): Promise<RecoveryReturn> {
  const res = await api.patch(`/recovery/returns/${id}/cancel`, {
    ...(reason ? { reason } : {}),
  });
  return res.data as RecoveryReturn;
}

/** Gợi ý vật tư có thể thu hồi (tồn kho thu hồi + vật tư đã xuất cho công trình). */
export async function fetchRecoveryMaterialSuggestions(params: {
  projectId?: string;
  q?: string;
} = {}): Promise<RecoveryMaterialSuggestion[]> {
  const res = await api.get('/recovery/returns/material-suggestions', { params });
  return res.data as RecoveryMaterialSuggestion[];
}

/**
 * Gợi ý vật tư thu hồi theo công trình (BA 2026-11-29).
 *
 * Trả về đúng những vật tư công trình đó đã nhập/xuất, kèm số lượng còn
 * thu hồi được — Kế toán kho chọn lại thay vì gõ tay.
 */
export async function fetchRecoveryProjectMaterials(
  projectId: string,
): Promise<RecoveryProjectMaterialSuggestion[]> {
  const res = await api.get('/recovery/returns/project-materials', {
    params: { projectId },
  });
  return res.data as RecoveryProjectMaterialSuggestion[];
}

export interface RecoveryReturnPage {
  items: RecoveryReturn[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Danh sách phiếu thu hồi (read-only).
 *
 * Dùng để gợi ý số phiếu tiếp theo (TH...) cho form kho thu hồi.
 */
export async function fetchRecoveryReturns(
  page = 1,
  pageSize = 100,
): Promise<RecoveryReturnPage> {
  const res = await api.get('/recovery/returns', { params: { page, pageSize } });
  return res.data as RecoveryReturnPage;
}

/**
 * Chi tiết 1 phiếu thu hồi (BA 2026-11-29 lần 3).
 *
 * Vì sao cần: Bảng kê phiếu nhập kho hiển thị CHUNG phiếu nhập kho + phiếu
 * thu hồi. Bấm "Xem" một dòng phiếu thu hồi phải mở đúng PHIẾU THU HỒI
 * (không phải `GET /inbound-vouchers/:id` — vốn trả 404 vì id khác bảng).
 */
export async function fetchRecoveryReturn(
  id: string,
): Promise<RecoveryReturn> {
  const res = await api.get(`/recovery/returns/${id}`);
  return res.data as RecoveryReturn;
}
