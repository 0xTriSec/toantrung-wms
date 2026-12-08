import { api } from '../../services/api';

/**
 * API danh mục dùng chung cho FE (Giai đoạn 2, P0.1 + P0.2).
 *
 * Trước Giai đoạn 2, màn hình Danh mục đọc/ghi `localStorage`
 * (`features/material-catalog/materialStorage.ts`) và màn hình Xuất kho
 * tự chế danh sách kho / vật tư / công trình. Module này là nguồn sự thật
 * duy nhất lấy từ BE.
 *
 * Lưu ý mô hình dữ liệu: BE chỉ lưu các trường có thật trong DB
 * (`materials`: code, name, category, unit, spctCode, description, isActive).
 * FE không tự thêm trường "ảo" — mọi trường hiển thị phải ánh xạ được về DB.
 */

export interface WarehouseApi {
  id: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseType: string;
}

export interface MaterialApi {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  category: string;
  unit: string;
  spctCode: string | null;
  /**
   * H1 (BA 2026-12-06): loại số lượng — 'INTEGER' (mặc định) | 'DECIMAL'.
   * FE dùng để đặt precision/step cho ô nhập số lượng.
   */
  quantityType?: 'INTEGER' | 'DECIMAL';
}

export interface SupplierApi {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  taxCode: string | null;
  address: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
}

export interface ProjectSiteApi {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  address: string | null;
  contractNumber: string | null;
  isInternal: boolean;
  status: string | null;
}

export interface OutboundRecipientApi {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdAt: string;
}

interface CatalogPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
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
  params: Record<string, string | number | boolean | undefined> = {},
  pageSize = 100,
): Promise<T[]> {
  const collected: T[] = [];
  let page = 1;
  let total = 0;

  for (let guard = 0; guard < 50; guard += 1) {
    const res = await withRetry(() => api.get(path, { params: { ...params, page, pageSize } }));
    const body = res.data as CatalogPage<T>;
    collected.push(...(body.items ?? []));
    total = body.total ?? collected.length;
    if (collected.length >= total || !(body.items ?? []).length) break;
    page += 1;
  }
  return collected;
}

/** Kho: endpoint riêng, không phân trang. */
export async function fetchWarehouses(): Promise<WarehouseApi[]> {
  const res = await withRetry(() => api.get('/warehouses/all'));
  const body = res.data as { items: WarehouseApi[] };
  return body.items ?? [];
}

export async function fetchMaterials(params: {
  q?: string;
  isActive?: boolean;
} = {}): Promise<MaterialApi[]> {
  return fetchAll<MaterialApi>('/materials', params);
}

export async function fetchSuppliers(params: {
  q?: string;
  isActive?: boolean;
} = {}): Promise<SupplierApi[]> {
  return fetchAll<SupplierApi>('/suppliers', params);
}

export async function fetchProjectSites(params: {
  q?: string;
  isActive?: boolean;
} = {}): Promise<ProjectSiteApi[]> {
  return fetchAll<ProjectSiteApi>('/project-sites', params);
}

/**
 * Vật tư đã nhập/xuất của một công trình (BA 2026-11-29).
 *
 * Read-only — cho kế toán thấy công trình này họ nhập/xuất gì và còn bao
 * nhiêu có thể thu hồi về kho thu hồi.
 */
export interface ProjectMaterialApi {
  materialCode: string;
  materialName?: string;
  unit?: string;
  issuedQuantity: string;
  receivedQuantity: string;
  returnedQuantity: string;
  recoverableQuantity: string;
  issueCount?: number;
  receiptCount?: number;
}

export async function fetchProjectMaterials(
  projectId: string,
): Promise<ProjectMaterialApi[]> {
  const res = await api.get(`/project-sites/${projectId}/materials`);
  const body = res.data as { items?: ProjectMaterialApi[] };
  return body?.items ?? [];
}

export async function fetchOutboundRecipients(params: {
  q?: string;
  isActive?: boolean;
} = {}): Promise<OutboundRecipientApi[]> {
  return fetchAll<OutboundRecipientApi>('/outbound-vouchers/recipients', params);
}

/* ------------------------------------------------------------------ */
/* Ghi danh mục                                                         */
/* ------------------------------------------------------------------ */

/** Payload tạo mới vật tư — chỉ gồm trường có thật trong bảng `materials`. */
export interface MaterialInput {
  code: string;
  name: string;
  category: string;
  unit: string;
  spctCode?: string | null;
  description?: string | null;
  isActive?: boolean;
}

export async function createMaterial(input: MaterialInput): Promise<MaterialApi> {
  const res = await api.post('/materials', input);
  return res.data as MaterialApi;
}

/** Mã vật tư đã tạo được giữ cố định nên payload sửa không gửi `code`. */
export async function updateMaterial(
  id: string,
  input: Omit<MaterialInput, 'code'> & { code?: string },
): Promise<MaterialApi> {
  const payload = { ...input };
  delete payload.code;
  const res = await api.patch(`/materials/${id}`, payload);
  return res.data as MaterialApi;
}

/** Ngừng sử dụng — giữ dữ liệu và tham chiếu, không xóa cứng. */
export async function deactivateMaterial(id: string): Promise<MaterialApi> {
  const res = await api.delete(`/materials/${id}`);
  return res.data as MaterialApi;
}

export interface SupplierInput {
  code: string;
  name: string;
  taxCode?: string | null;
  address?: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  description?: string | null;
  isActive?: boolean;
}

export async function createSupplier(input: SupplierInput): Promise<SupplierApi> {
  const res = await api.post('/suppliers', input);
  return res.data as SupplierApi;
}

/** Mã nhà cung cấp là `Account.partnerId` nên BE cấm sửa mã. */
export async function updateSupplier(
  id: string,
  input: Omit<SupplierInput, 'code'> & { code?: string },
): Promise<SupplierApi> {
  const payload = { ...input };
  delete payload.code;
  const res = await api.patch(`/suppliers/${id}`, payload);
  return res.data as SupplierApi;
}

export async function deactivateSupplier(id: string): Promise<SupplierApi> {
  const res = await api.delete(`/suppliers/${id}`);
  return res.data as SupplierApi;
}

export interface ProjectSiteInput {
  code: string;
  name: string;
  address?: string | null;
  description?: string | null;
  contractNumber?: string | null;
  isInternal?: boolean;
  status?: string | null;
  isActive?: boolean;
}

export async function createProjectSite(
  input: ProjectSiteInput,
): Promise<ProjectSiteApi> {
  const res = await api.post('/project-sites', input);
  return res.data as ProjectSiteApi;
}

export async function updateProjectSite(
  id: string,
  input: Omit<ProjectSiteInput, 'code'> & { code?: string },
): Promise<ProjectSiteApi> {
  const payload = { ...input };
  delete payload.code;
  const res = await api.patch(`/project-sites/${id}`, payload);
  return res.data as ProjectSiteApi;
}

export async function deactivateProjectSite(id: string): Promise<ProjectSiteApi> {
  const res = await api.delete(`/project-sites/${id}`);
  return res.data as ProjectSiteApi;
}

export async function createOutboundRecipient(input: {
  code: string;
  name: string;
}): Promise<OutboundRecipientApi> {
  const res = await api.post('/outbound-vouchers/recipients', input);
  return res.data as OutboundRecipientApi;
}

export async function updateOutboundRecipient(
  id: string,
  input: { name?: string; isActive?: boolean },
): Promise<OutboundRecipientApi> {
  const res = await api.patch(`/outbound-vouchers/recipients/${id}`, input);
  return res.data as OutboundRecipientApi;
}

export async function deactivateOutboundRecipient(id: string): Promise<OutboundRecipientApi> {
  const res = await api.delete(`/outbound-vouchers/recipients/${id}`);
  return res.data as OutboundRecipientApi;
}

/** Trích mã lỗi chuẩn của BE để hiển thị cho người dùng. */
export function describeCatalogError(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const candidate = error as {
      response?: { data?: { message?: unknown; code?: string } };
      message?: string;
    };
    const payload = candidate.response?.data;
    const message = payload?.message;
    if (typeof message === 'string' && message.trim()) return message;
    if (Array.isArray(message) && message.length) return message.join('; ');
    if (payload?.code) return payload.code;
    if (candidate.message) return candidate.message;
  }
  return 'Không thực hiện được thao tác với danh mục.';
}
