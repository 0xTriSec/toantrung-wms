export type AuditAction = "create" | "edit" | "confirm" | "cancel" | "reject" | "adjust" | "stocktake-create" | "stocktake-count" | "stocktake-submit" | "stocktake-approve" | "stocktake-cancel";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: AuditAction;
  target: string;
  reference: string;
  oldValue: string;
  newValue: string;
  reason: string;
  materialGroup?: string;
  // Trường thật từ BE để truy vết, không hiển thị trực tiếp.
  rawAction?: string;
  actorUsername?: string | null;
}

export interface PermissionRow {
  key: string;
  functionName: string;
  /** Nhóm chức năng để kế toán quét nhanh (Danh mục, Xuất kho, ...). */
  group?: string;
  warehouseAccountant: boolean;
  generalAccountant: boolean;
  boardOfDirectors: boolean;
  /** Bộ phận kinh doanh — chỉ xem đơn xuất đã duyệt. */
  sales: boolean;
  /** Nhà cung cấp — chỉ xem đơn của chính mình. */
  supplier: boolean;
}

export interface RoleInfo {
  key: string;
  name: string;
  description: string;
}

export interface AuditLogData {
  logs: AuditLogEntry[];
  roles: RoleInfo[];
  permissions: PermissionRow[];
}

export type MockMode = "success" | "empty" | "error";