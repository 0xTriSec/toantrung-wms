/**
 * Tính 6 chỉ số tồn kho của 1 vật tư — mỗi chỉ số 1 ô riêng biệt.
 *
 * NGUYÊN TẮC (kỹ sư 20 năm):
 * 1. MỘT nguồn sự thật cho mỗi chỉ số — không trộn số thẻ kho với số báo cáo.
 * 2. Tồn cuối luôn = Tồn đầu + Tổng nhập - Tổng xuất (công thức kế toán).
 * 3. Đối chiếu luôn cùng phạm vi (scope) với số nó đối chiếu.
 * 4. Số nào không có dữ liệu -> null (hiển thị "—"), KHÔNG bịa ra 0.
 * 5. Không đụng API, không đổi contract BE.
 */

import type { StockCardApiRow, StockReportApiRow } from '../stock-report/stockReportApi';
import type { StocktakeApiLine, StocktakeDoc } from '../stocktake/stocktakeApi';

/** Chỉ số hiển thị, mỗi chỉ số 1 ô. */
export interface MaterialMetrics {
  /** Tồn đầu kỳ. */
  opening: number | null;
  /** Tổng lượng nhập trong kỳ. */
  inbound: number | null;
  /** Tổng lượng xuất trong kỳ. */
  outbound: number | null;
  /** Tồn cuối kỳ = opening + inbound - outbound. */
  closing: number | null;
  /** Thực kiểm (số thực tế đếm được từ đợt kiểm kê gần nhất). */
  counted: number | null;
  /** Đối chiếu = thực kiểm - tồn sổ. null khi chưa có thực kiểm. */
  variance: number | null;
  /** Số dòng giao dịch đã ghi sổ. */
  movementCount: number;
  /** Kho có phát sinh của vật tư này. */
  warehouses: string[];
  /** Ngày của đợt kiểm kê đã dùng cho số "Thực kiểm". */
  countedAsOf: string;
  /**
   * Tồn cuối TÍNH RIÊNG từ các dòng báo cáo (kho/lô).
   * Dùng để đối chiếu chéo với tồn cuối lấy từ thẻ kho — nếu lệch thì
   * sổ cái và báo cáo đang không đồng bộ, cần báo người dùng.
   */
  reportClosing: number | null;
}

/** Đọc số từ chuỗi Decimal của BE; trả về null nếu không phải số hợp lệ. */
export function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Cộng dồn các số khác null; null nếu không có số nào hợp lệ. */
export function sumValues(values: Array<number | null>): number | null {
  let total = 0;
  let found = false;
  for (const value of values) {
    if (value === null || !Number.isFinite(value)) continue;
    total += value;
    found = true;
  }
  return found ? total : null;
}

/**
 * Chọn nguồn số liệu chính cho 6 chỉ số.
 *
 * - `card`: thẻ kho theo MÃ VẬT TƯ (`/stock-cards/:code`) — đã gộp mọi kho,
 *   là số dư sổ cái, dùng làm nguồn chuẩn cho tồn đầu/nhập/xuất/cuối.
 * - `report`: báo cáo nhập-xuất-tồn (`/stock-reports`) — theo kho + lô,
 *   là nguồn CHI TIẾT (mỗi dòng 1 kho/lô) và là nguồn dự phòng khi
 *   không có thẻ kho (403/404 hoặc BE chưa trả).
 *
 * Ưu tiên thẻ kho cho tổng hợp vì đó là số dư thực của sổ cái.
 */
export type MetricSource = 'card' | 'report';

export interface MetricInputs {
  /** Số tổng hợp từ thẻ kho (nếu có). */
  card?: {
    opening: number | null;
    inbound: number | null;
    outbound: number | null;
    closing: number | null;
  } | null;
  /** Các dòng báo cáo chi tiết theo kho/lô. */
  reportRows: StockReportApiRow[];
  /** Mã vật tư đang xem. */
  materialCode: string;
}

/**
 * Tính tổng hợp từ các dòng báo cáo (fallback khi không có thẻ kho).
 * - opening = tổng tồn đầu của các dòng.
 * - inbound/outbound = tổng phát sinh trong kỳ.
 * - closing = opening + inbound - outbound.
 */
export function summarizeReportRows(rows: StockReportApiRow[]): {
  opening: number | null;
  inbound: number | null;
  outbound: number | null;
  closing: number | null;
} {
  const opening = sumValues(rows.map((row) => toNumber(row.opening)));
  const inbound = sumValues(rows.map((row) => toNumber(row.inbound)));
  const outbound = sumValues(rows.map((row) => toNumber(row.outbound)));
  const closing =
    opening === null && inbound === null && outbound === null
      ? null
      : (opening ?? 0) + (inbound ?? 0) - (outbound ?? 0);
  return { opening, inbound, outbound, closing };
}

/**
 * Chọn số tổng hợp theo thứ tự ưu tiên:
 * thẻ kho (sổ cái) -> báo cáo (chi tiết kho/lô).
 *
 * ⚠ HỢP ĐỒNG BE (`InventoryQueryService.card`):
 * - `closing` = số dư sổ cái THẬT (tổng dấu mọi phát sinh từ đầu đến `to`).
 * - `opening` = số dư trước `from`; nếu KHÔNG truyền `from` thì BE trả
 *   `opening = "0"` nhưng `closing` vẫn là số dư đầy đủ.
 *
 * Vì vậy:
 * 1. `closing` phải lấy NGUYÊN từ BE, không tự tính lại từ opening+nhập-xuất
 *    (nếu không sẽ SAI với vật tư có tồn dư có sẵn từ trước kỳ).
 * 2. `opening` phải SUY RA lại = closing - inbound + outbound để công thức
 *    kế toán "Tồn đầu + Nhập - Xuất = Tồn cuối" luôn đúng và 3 ô khớp nhau.
 * 3. Khi BE không có thẻ kho -> dùng báo cáo, lúc đó closing của báo cáo
 *    đã là opening + inbound - outbound nên không cần suy ra opening.
 */
export function resolveTotals(inputs: MetricInputs): {
  opening: number | null;
  inbound: number | null;
  outbound: number | null;
  closing: number | null;
} {
  const fromReport = summarizeReportRows(inputs.reportRows);
  const card = inputs.card;

  const pick = (cardValue: number | null | undefined, reportValue: number | null) =>
    cardValue === null || cardValue === undefined ? reportValue : cardValue;

  const inbound = pick(card?.inbound, fromReport.inbound);
  const outbound = pick(card?.outbound, fromReport.outbound);

  // Ưu tiên số dư thật của sổ cái (thẻ kho) cho tồn cuối.
  const closing = pick(card?.closing, fromReport.closing);

  // Tồn đầu: ưu tiên số BE trả; nếu BE không có (hoặc trả 0 do không truyền
  // `from` trong khi tồn cuối khác 0) thì suy ra từ tồn cuối cho đúng nghiệp vụ.
  let opening = pick(card?.opening, fromReport.opening);
  const impliedOpening =
    closing === null || inbound === null || outbound === null
      ? null
      : closing - inbound + outbound;

  if (impliedOpening !== null && (opening === null || opening === 0)) {
    // BE trả opening = 0 khi không có `from`: suy ra tồn đầu thật từ số dư cuối.
    // (Trường hợp opening = 0 và implied = 0 thì giữ nguyên 0 — không sai.)
    opening = impliedOpening;
  }

  return { opening, inbound, outbound, closing };
}

/** Khóa nhận diện 1 dòng kiểm kê: kho + mã vật tư (+ mã lô nếu có). */
function stocktakeLineKey(warehouseCode: string, materialCode: string, lotCode?: string | null): string {
  return `${warehouseCode}::${materialCode}::${lotCode ?? ''}`;
}

/** Nhóm dòng kiểm kê theo kho + vật tư, giữ đợt kiểm kê MỚI NHẤT. */
export interface CountedAggregate {
  /** Tổng thực kiểm theo kho (chỉ gồm dòng đã đếm). */
  counted: number | null;
  /** Ngày kiểm kê tương ứng (ISO yyyy-mm-dd). */
  asOf: string;
  /** Số dòng đã đếm. */
  countedLines: number;
}

/**
 * Tổng hợp "Thực kiểm" từ các đợt kiểm kê.
 *
 * Quy tắc: với mỗi (kho, vật tư, lô) chỉ lấy đợt kiểm kê MỚI NHẤT có
 * dòng đã đếm — tránh cộng dồn nhiều đợt kiểm kê của cùng 1 vật tư.
 * Chỉ tính dòng `isCounted === true` và `actualQuantity !== null`.
 */
export function aggregateCounted(
  docs: StocktakeDoc[],
  materialCode: string,
): CountedAggregate {
  // key -> { date, quantity }  (giữ đợt mới nhất)
  const latest = new Map<string, { date: string; quantity: number }>();

  const sorted = [...docs].sort((a, b) =>
    (b.stockTakeDate ?? '').localeCompare(a.stockTakeDate ?? ''),
  );

  for (const doc of sorted) {
    const warehouseCode = (doc.warehouseCode ?? '').trim();
    const date = (doc.stockTakeDate ?? '').slice(0, 10);
    for (const line of doc.lines ?? []) {
      if (line.materialCode !== materialCode) continue;
      if (!line.isCounted || line.actualQuantity === null) continue;
      const key = stocktakeLineKey(warehouseCode, line.materialCode, line.batchCode);
      // Đã có bản ghi mới hơn -> giữ bản ghi cũ (sort desc đã bảo đảm).
      if (latest.has(key)) continue;
      const quantity = toNumber(line.actualQuantity);
      if (quantity === null) continue;
      latest.set(key, { date, quantity });
    }
  }

  if (!latest.size) {
    return { counted: null, asOf: '', countedLines: 0 };
  }

  const values = [...latest.values()];
  const counted = sumValues(values.map((item) => item.quantity));
  // Ngày đại diện = ngày kiểm kê MỚI NHẤT trong nhóm đã dùng.
  const asOf = values.map((item) => item.date).filter(Boolean).sort().reverse()[0] ?? '';
  return { counted, asOf, countedLines: latest.size };
}

/**
 * Tính "Đối chiếu" (chênh lệch thực kiểm so với tồn sổ).
 *
 * - Có thực kiểm + có tồn sổ -> counted - closing.
 * - Có thực kiểm nhưng CHƯA có tồn sổ -> null (không đối chiếu được với 0).
 * - Chưa có thực kiểm -> null.
 */
export function resolveVariance(counted: number | null, closing: number | null): number | null {
  if (counted === null || closing === null) return null;
  return counted - closing;
}

/** Tổng hợp toàn bộ 6 chỉ số cho 1 vật tư. */
export function buildMaterialMetrics(inputs: {
  card?: { opening: number | null; inbound: number | null; outbound: number | null; closing: number | null } | null;
  reportRows: StockReportApiRow[];
  cardItems: StockCardApiRow[];
  stocktakes: StocktakeDoc[];
  materialCode: string;
}): MaterialMetrics {
  const rows = inputs.reportRows.filter((row) => row.materialCode === inputs.materialCode);
  const totals = resolveTotals({ card: inputs.card, reportRows: rows, materialCode: inputs.materialCode });
  const reportTotals = summarizeReportRows(rows);

  const countedAgg = aggregateCounted(inputs.stocktakes, inputs.materialCode);

  const warehouses: string[] = [];
  for (const row of rows) {
    if (row.warehouseCode && !warehouses.includes(row.warehouseCode)) warehouses.push(row.warehouseCode);
  }

  return {
    opening: totals.opening,
    inbound: totals.inbound,
    outbound: totals.outbound,
    closing: totals.closing,
    counted: countedAgg.counted,
    variance: resolveVariance(countedAgg.counted, totals.closing),
    movementCount: inputs.cardItems.length,
    warehouses,
    countedAsOf: countedAgg.asOf,
    reportClosing: reportTotals.closing,
  };
}
