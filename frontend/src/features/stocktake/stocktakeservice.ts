import { initialStocktakeData } from "./stocktakedata";
import type { StocktakeStore } from "./stocktaketypes";

const STORAGE_KEY = "toantrung-wms-stocktake-demo-v1";

const cloneInitialData = (): StocktakeStore =>
  structuredClone(initialStocktakeData);

export async function getStocktakeData(): Promise<StocktakeStore> {
  await new Promise<void>((resolve) => setTimeout(resolve, 500));

  const mode = new URLSearchParams(window.location.search).get("mock");

  if (mode === "error") {
    throw new Error("Không thể tải dữ liệu kiểm kê.");
  }

  if (mode === "empty") {
    const empty = cloneInitialData();
    return {
      ...empty,
      batches: [],
      countItems: [],
      differences: [],
      asia: {
        ...empty.asia,
        fileName: "",
        rowCount: 0,
        items: [],
      },
    };
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);

      if (
        parsed !== null &&
        typeof parsed === "object" &&
        "batches" in parsed &&
        "countItems" in parsed &&
        "differences" in parsed &&
        "asia" in parsed
      ) {
        return parsed as StocktakeStore;
      }
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }

  return cloneInitialData();
}

export function saveStocktakeData(data: StocktakeStore): void {
  // Mock persistence. Khi có backend, thay bằng API có xác thực.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}