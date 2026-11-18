export interface DashboardStats {
  materialCount: number;
  discrepancyCount: number;
  unexplainedCount: number;
  recoveredStock: number;
  recoveredMaterialCount: number;
  finishedStock: number;
  finishedMaterialCount: number;
  warehouseCount: number;
}

export interface ChartData {
  week: string;
  inbound: number;
  outbound: number;
}

export type TransactionType = "inbound" | "outbound";

export type TransactionStatus = "recorded" | "draft";

export interface Transaction {
  id: string;
  type: TransactionType;
  date: string;
  description: string;
  createdBy: string;
  status: TransactionStatus;
}

export interface PendingTask {
  id: string;
  title: string;
  description: string;
  type: "warning" | "danger" | "info";
}

export interface DashboardData {
  stats: DashboardStats;
  chart: ChartData[];
  transactions: Transaction[];
  pendingTasks: PendingTask[];
  /** BUG-R8-01: true khi service roi ve du lieu mau (allFailed / catch). UI phai hien bieu ngu. */
  isMock?: boolean;
  /** BUG-R8-01: loi tung nguon (stock/journal/inbound/outbound/stocktake/warehouses). The do hien trang thai loi rieng, khong hien 0 gia. */
  errors?: Record<string, string>;
}

export type DashboardPermission =
  | "dashboard:view"
  | "stocktake:view"
  | "audit-log:view";