import { initialStocktakeData } from "./stocktakedata";
import type { StocktakeStore } from "./stocktaketypes";

// Logic thật: chỉ lưu bản đối chiếu Asia cục bộ (file Excel do người dùng tải lên).
// Toàn bộ nghiệp vụ kiểm kê (đợt, snapshot, thực kiểm, duyệt) gọi backend thật,
// không có dữ liệu mẫu, không có chế độ mock.
const STORAGE_KEY = "toantrung-wms-stocktake-asia-v1";

const cloneInitialData = (): StocktakeStore =>
  structuredClone(initialStocktakeData);

export async function getStocktakeData(): Promise<StocktakeStore> {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (
        parsed !== null &&
        typeof parsed === "object" &&
        "asia" in parsed
      ) {
        const asia = (parsed as { asia?: unknown }).asia;
        if (asia !== null && typeof asia === "object") {
          return { ...cloneInitialData(), asia: asia as StocktakeStore["asia"] };
        }
      }
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }

  return cloneInitialData();
}

export function saveStocktakeData(data: StocktakeStore): void {
  // Chỉ persist bản đối chiếu Asia cục bộ. Nghiệp vụ kiểm kê luôn gọi API backend.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ asia: data.asia }));
  } catch {
    // Bỏ qua lỗi quota localStorage, không chặn nghiệp vụ thật.
  }
}
