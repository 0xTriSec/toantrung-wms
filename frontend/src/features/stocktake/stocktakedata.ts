import type { StocktakeStore } from "./stocktaketypes";

// Logic thật: không có số demo. Backend rỗng thì hiện rỗng.
// Asia chỉ là file đối chiếu độc lập do người dùng tải lên, mặc định chưa có.
export const initialStocktakeData: StocktakeStore = {
  batches: [],

  asia: {
    fileName: "",
    warehouse: "KCTY",
    date: "",
    uploadedBy: "",
    rowCount: 0,
    items: [],
  },

  countItems: [],

  differences: [],
};