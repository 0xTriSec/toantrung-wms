export type BatchStatus =
  | "counting"
  | "completed"
  | "difference"
  | "waiting";

export interface StocktakeBatch {
  id: string;
  /** Số đợt hiển thị (stockTakeNumber từ backend). id vẫn là UUID để gọi API. */
  number?: string;
  warehouse: string;
  warehouseName: string;
  startDate: string;
  endDate: string | null;
  accountant: string;
  progress: number;
  status: BatchStatus;
}

export interface AsiaItem {
  id: string;
  code: string;
  name: string;
  lot: string;
  unit: string;
  warehouse: string;
  asia: number;
}

export interface AsiaSnapshot {
  fileName: string;
  warehouse: string;
  date: string;
  uploadedBy: string;
  rowCount: number;
  items: AsiaItem[];
}

export interface CountItem extends AsiaItem {
  web: number;
  counted: number | null;
  note: string;
}

export type DifferenceStatus =
  | "pending"
  | "recount"
  | "adjusted";

export interface DifferenceItem {
  id: string;
  code: string;
  name: string;
  lot: string;
  unit: string;
  warehouse: string;
  asia: number;
  web: number;
  counted: number;
  reason: string;
  handlingNote: string;
  status: DifferenceStatus;
}

export interface StocktakeStore {
  batches: StocktakeBatch[];
  asia: AsiaSnapshot;
  countItems: CountItem[];
  differences: DifferenceItem[];
}