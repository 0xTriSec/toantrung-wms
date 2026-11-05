import type { DashboardData } from "./dashboardtypes";

export const dashboardMockData: DashboardData = {
  stats: {
    materialCount: 148,
    discrepancyCount: 12,
    unexplainedCount: 8,
    recoveredStock: 176,
    recoveredMaterialCount: 24,
    finishedStock: 18,
    finishedMaterialCount: 18,
    warehouseCount: 3,
  },

  chart: [
  { week: "Tuần 1", inbound: 11, outbound: 20 },
  { week: "Tuần 2", inbound: 35, outbound: 22 },
  { week: "Tuần 3", inbound: 30, outbound: 40 },
  { week: "Tuần 4", inbound: 65, outbound: 25 },
  { week: "Tuần 5", inbound: 40, outbound: 60 },
],
  pendingTasks: [
    {
      id: "pending-stocktake",
      title: "Đợt kiểm kê chưa hoàn tất",
      description: "2 đợt",
      type: "warning",
    },
    {
      id: "unexplained-discrepancy",
      title: "Chênh lệch chưa giải trình",
      description: "8 dòng",
      type: "danger",
    },
    {
      id: "asia-sync",
      title: "File tồn Asia chưa cập nhật quá 7 ngày",
      description: "File ngày 24/09/2026",
      type: "info",
    },
  ],

  transactions: [
    {
      id: "MH2610205",
      type: "inbound",
      date: "12/10/2026 · 09:24",
      description: "USB 3.0 LAN UG · Kho KCTY",
      createdBy: "Kế toán kho",
      status: "recorded",
    },
    {
      id: "PXK2601001",
      type: "outbound",
      date: "05/01/2026 · 08:40",
      description: "MHL Q5 Outdoor · 22512/2025/HĐCCTB",
      createdBy: "Kế toán kho",
      status: "recorded",
    },
    {
      id: "PNK2602012",
      type: "inbound",
      date: "06/02/2026 · 16:18",
      description: "Kéo dây mạng · Kho KHOTP",
      createdBy: "Kế toán kho",
      status: "draft",
    },
  ],
};