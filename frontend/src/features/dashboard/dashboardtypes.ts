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
}

export type DashboardPermission =
  | "dashboard:view"
  | "stocktake:view"
  | "audit-log:view";