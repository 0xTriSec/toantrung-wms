export type OutboundType =
  | "PROJECT"
  | "INTERNAL"
  | "LOAN"
  | "WARRANTY"
  | "DISPLAY";

export type OutboundStatus =
  | "DRAFT"
  | "PENDING"
  | "APPROVED"
  | "COMPLETED"
  | "CANCELLED";

export interface OutboundItem {
  materialCode: string;
  materialName: string;
  lotCode: string;
  quantity: number;
  unit: string;
  materialGroup?: string;
}

export interface OutboundVoucher {
  id: string;
  code: string;
  date: string;
  warehouse: string;
  type: OutboundType;
  receiver: string;
  projectCode?: string;
  status: OutboundStatus;
  createdBy: string;
  items: OutboundItem[];
}

export type ReturnCondition =
  | "GOOD"
  | "DAMAGED"
  | "NEED_INSPECTION";

export interface OutboundReturnRecord {
  id: string;
  returnCode: string;
  voucherId: string;
  voucherCode: string;
  projectCode?: string;
  materialCode: string;
  materialName: string;
  lotCode: string;
  unit: string;
  quantity: number;
  condition: ReturnCondition;
  receivingWarehouse?: "KCTY" | "KHOTP" | "THUHOI";
  returnDate: string;
  reason: string;
  receiver: string;
  createdAt: string;
}

// Du lieu fallback de kiem thu giao dien
export const demoOutboundVouchers: OutboundVoucher[] = [
  {
    id: "1",
    code: "PX-2026-001",
    date: "2026-11-01",
    warehouse: "KCTY",
    type: "PROJECT",
    receiver: "Công trình LED Quận 1",
    projectCode: "CT-001",
    status: "COMPLETED",
    createdBy: "Kế toán kho",
    items: [
      {
        materialCode: "LED-P3",
        materialName: "Module LED P3",
        lotCode: "LO-001",
        quantity: 20,
        unit: "Tấm",
        materialGroup: "Module LED",
      },
      {
        materialCode: "PSU-5V",
        materialName: "Nguồn LED 5V",
        lotCode: "LO-002",
        quantity: 10,
        unit: "Cái",
        materialGroup: "Nguồn LED",
      },
    ],
  },
  {
    id: "2",
    code: "PX-2026-002",
    date: "2026-11-02",
    warehouse: "KCTY",
    type: "INTERNAL",
    receiver: "Bộ phận kỹ thuật",
    status: "PENDING",
    createdBy: "Kế toán kho",
    items: [
      {
        materialCode: "PSU-5V",
        materialName: "Nguồn LED 5V",
        lotCode: "LO-002",
        quantity: 10,
        unit: "Cái",
        materialGroup: "Nguồn LED",
      },
    ],
  },
  {
    id: "3",
    code: "PX-2026-003",
    date: "2026-11-03",
    warehouse: "KHOTP",
    type: "WARRANTY",
    receiver: "Bộ phận bảo hành",
    status: "DRAFT",
    createdBy: "Kế toán tổng hợp",
    items: [
      {
        materialCode: "CARD-RV",
        materialName: "Card nhận tín hiệu",
        lotCode: "LO-003",
        quantity: 5,
        unit: "Cái",
        materialGroup: "Card",
      },
    ],
  },
];
