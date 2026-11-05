import { dashboardMockData } from "../features/dashboard/dashboarddata";
import type { DashboardData } from "../features/dashboard/dashboardtypes";

export type MockMode = "success" | "empty" | "error";

export interface DashboardQuery {
  startDate: string;
  endDate: string;
  warehouseCode?: string;
  mode?: MockMode;
}

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function getDashboardData(
  query: DashboardQuery
): Promise<DashboardData> {
  await delay(650);

  if (query.mode === "error") {
    throw new Error("Không thể tải dữ liệu Dashboard. Vui lòng thử lại.");
  }

  if (query.mode === "empty") {
    return {
      stats: {
        materialCount: 0,
        discrepancyCount: 0,
        unexplainedCount: 0,
        recoveredStock: 0,
        recoveredMaterialCount: 0,
        finishedStock: 0,
        finishedMaterialCount: 0,
        warehouseCount: 0,
      },
      chart: [],
      pendingTasks: [],
      transactions: [],
    };
  }

  // Mock contract: dữ liệu cố định theo Figma.
  // Backend thật sẽ lọc dữ liệu theo startDate và endDate.
  void query.startDate;
  void query.endDate;
  void query.warehouseCode;

  return structuredClone(dashboardMockData);
}
