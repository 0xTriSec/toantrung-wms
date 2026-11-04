export type AuditAction = "edit" | "cancel" | "adjust";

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
}

export interface PermissionRow {
  key: string;
  functionName: string;
  warehouseAccountant: boolean;
  generalAccountant: boolean;
  boardOfDirectors: boolean;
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