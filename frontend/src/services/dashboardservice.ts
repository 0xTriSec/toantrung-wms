import { dashboardMockData } from "../features/dashboard/dashboarddata";
import type { DashboardData, Transaction } from "../features/dashboard/dashboardtypes";
import { fetchStockReports } from "../features/stock-report/stockReportApi";
import { fetchInventoryJournal, type JournalMovement } from "../features/inventory/journalApi";
import { fetchInboundVouchers } from "../features/inbound-voucher/inboundVoucherApi";
import { fetchOutboundVouchersPage } from "../features/outbound-voucher/outboundVoucherApi";
import { fetchStocktakes } from "../features/stocktake/stocktakeApi";
import { fetchWarehouses } from "../features/stock-report/stockReportApi";

/** GĐ2: cờ cấu hình cho phép rơi về dữ liệu mẫu Dashboard (mặc định TẮT).
 * Chỉ bật khi VITE_DASHBOARD_SAMPLE_FALLBACK=true. Hỗ trợ ghi đè qua
 * globalThis.__DASHBOARD_SAMPLE_FALLBACK__ để kiểm thử. */
export function isDashboardSampleFallbackEnabled(): boolean {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string> }).env;
    if (env && typeof env.VITE_DASHBOARD_SAMPLE_FALLBACK === 'string') {
      return env.VITE_DASHBOARD_SAMPLE_FALLBACK === 'true';
    }
  } catch {
    /* bỏ qua, dùng fallback bên dưới */
  }
  try {
    const g = globalThis as unknown as { __DASHBOARD_SAMPLE_FALLBACK__?: unknown };
    return g.__DASHBOARD_SAMPLE_FALLBACK__ === 'true';
  } catch {
    return false;
  }
}

export type MockMode = "success" | "empty" | "error";

export interface DashboardQuery {
  startDate: string;
  endDate: string;
  warehouseCode?: string;
  mode?: MockMode;
  /** BA 2026-11-30: SALES có 4 quyền chỉ-đọc, KHÔNG có stocktake:manage.
   *  Khi truyền mảng này, service bỏ qua nguồn kiểm kê thay vì gọi API 403. */
  permissions?: string[];
}

/** 429/503 = throttle (BE 100 req/phut/IP; host Nginx mac dinh tra 503 khi vuot
 * 100r/m + burst 50). Dashboard goi ~10 request/lan tai (StrictMode goi 2 lan),
 * cong chuong thong bao poll 10s nen de cham tran khi reload don dap hoac mo
 * nhieu tab. Tu thu lai 2 lan voi backoff de banner tu het ma khong can F5 tay. */
async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = (err as { response?: { status?: number } })?.response?.status;
      if ((status !== 429 && status !== 503) || attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function toDisplayDateTime(isoDate: string): string {
  // Journal dùng YYYY-MM-DD, voucher dùng YYYY-MM-DD -> hiển thị DD/MM/YYYY
  const m = isoDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  const dd = d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const hh = d.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  return `${dd} · ${hh}`;
}

function bucketIndex(dateIso: string, start: string, end: string, buckets = 5): number {
  const t = new Date(dateIso).getTime();
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (Number.isNaN(t) || Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
  const ratio = (t - s) / (e - s);
  const idx = Math.floor(ratio * buckets);
  return Math.min(buckets - 1, Math.max(0, idx));
}

function shortId(id: string, fallback: string): string {
  if (!id) return fallback;
  const clean = id.replace(/-/g, "");
  // UUID 32 ký tự hex -> chỉ hiện 8 ký tự đầu cho gọn, tránh đè cột LOẠI.
  // Số chứng từ thật (PNK/PXK/...) giữ nguyên.
  if (/^[0-9a-fA-F]{32}$/.test(clean)) return clean.slice(0, 8).toUpperCase();
  if (id.length > 18) return clean.slice(0, 10).toUpperCase();
  return id;
}

function displayDocNumber(docNumber: string, fallbackId: string): string {
  if (!docNumber) return shortId(fallbackId, "CT");
  // BE fallback documentNumber = transaction UUID khi phiếu chưa có số CT.
  const clean = docNumber.replace(/-/g, "");
  if (/^[0-9a-fA-F]{32}$/.test(clean)) return clean.slice(0, 8).toUpperCase();
  return docNumber;
}

/** Gom nhật ký đã ghi sổ thành 5 điểm theo kỳ người dùng chọn. */
function buildChart(movements: JournalMovement[], start: string, end: string) {
  const buckets = Array.from({ length: 5 }, (_, i) => ({
    week: `Tuần ${i + 1}`,
    inbound: 0,
    outbound: 0,
  }));
  for (const m of movements) {
    if (!m.documentDate) continue;
    if (m.documentDate < start || m.documentDate > end) continue;
    const idx = bucketIndex(m.documentDate, start, end, 5);
    if (m.direction === "IN") buckets[idx].inbound += 1;
    else buckets[idx].outbound += 1;
  }
  return buckets;
}

async function collectJournal(
  from: string,
  to: string,
  warehouseCode?: string,
): Promise<JournalMovement[]> {
  const collected: JournalMovement[] = [];
  // Lấy tối đa 3 trang (300 dòng) đủ vẽ biểu đồ + giao dịch gần đây,
  // tránh quét toàn bộ sổ khi dữ liệu lớn.
  for (let page = 1; page <= 3; page += 1) {
    const res = await fetchInventoryJournal({
      from,
      to,
      ...(warehouseCode ? { warehouseCode } : {}),
      page,
      pageSize: 100,
    });
    collected.push(...(res.items ?? []));
    if (collected.length >= (res.total ?? 0) || !(res.items ?? []).length) break;
  }
  return collected;
}

export async function getDashboardData(query: DashboardQuery): Promise<DashboardData> {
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
      isMock: false,
    };
  }

  const warehouseFilter =
    query.warehouseCode && query.warehouseCode !== "ALL" ? query.warehouseCode : undefined;

  try {
    const [stockRes, journalRes, inboundRes, outboundRes, stocktakeRes, warehouseRes] =
      await Promise.allSettled([
        withRetry(() =>
          fetchStockReports({
            from: query.startDate,
            to: query.endDate,
            ...(warehouseFilter ? { warehouseCode: warehouseFilter } : {}),
          }),
        ),
        withRetry(() => collectJournal(query.startDate, query.endDate, warehouseFilter)),
        withRetry(() => fetchInboundVouchers(1, 20)),
        withRetry(() => fetchOutboundVouchersPage(1, 100)),
        // BA 2026-11-30: chỉ gọi /stocktakes khi có quyền. SALES không có
        // stocktake:manage -> trả fulfilled rỗng, KHÔNG báo lỗi 403 giả tạo
        // (đúng nguyên tắc: quyền mới không được tự cấp).
        query.permissions && !query.permissions.includes("stocktake:manage")
          ? Promise.resolve({ items: [], total: 0 })
          : withRetry(() => fetchStocktakes(1, 20)),
        withRetry(() => fetchWarehouses()),
      ]);

    const stockItems = stockRes.status === "fulfilled" ? stockRes.value.items : [];
    const movements = journalRes.status === "fulfilled" ? journalRes.value : [];
    const inboundVouchers = inboundRes.status === "fulfilled" ? inboundRes.value.items ?? [] : [];
    const outboundVouchers =
      outboundRes.status === "fulfilled" ? outboundRes.value.items ?? [] : [];
    const stocktakeDocs =
      stocktakeRes.status === "fulfilled" ? stocktakeRes.value.items ?? [] : [];
    const warehouseList = warehouseRes.status === "fulfilled" ? warehouseRes.value : [];

    // BUG-R8-01: loi tung nguon de UI hien trang thai loi rieng tung the, khong hien 0 gia.
    const describeSourceError = (r: PromiseSettledResult<unknown>, label: string): string | null => {
      if (r.status === "fulfilled") return null;
      const err = r.reason as { response?: { status?: number }; message?: string };
      const http = err?.response?.status;
      if (http === 401) return `${label}: phien dang nhap het han (401).`;
      if (http === 403) return `${label}: tai khoan chua co quyen (403).`;
      if (http === 429) return `${label}: qua nhieu yeu cau trong 1 phut (429), vui long doi chut roi tai lai.`;
      if (http === 503) return `${label}: nguon chua san sang (503).`;
      if (http !== undefined) return `${label}: khong tai duoc (ma ${http}).`;
      return `${label}: mat mang hoac loi khong xac dinh.`;
    };
    const errors: Record<string, string> = {};
    const stockErr = describeSourceError(stockRes, "Ton kho");
    if (stockErr) errors.stock = stockErr;
    const journalErr = describeSourceError(journalRes, "Nhat ky");
    if (journalErr) errors.journal = journalErr;
    const inboundErr = describeSourceError(inboundRes, "Phieu nhap");
    if (inboundErr) errors.inbound = inboundErr;
    const outboundErr = describeSourceError(outboundRes, "Phieu xuat");
    if (outboundErr) errors.outbound = outboundErr;
    const stocktakeErr = describeSourceError(stocktakeRes, "Kiem ke");
    if (stocktakeErr) errors.stocktake = stocktakeErr;
    const warehouseErr = describeSourceError(warehouseRes, "Kho");
    if (warehouseErr) errors.warehouses = warehouseErr;

    // GĐ2 vá rò rỉ NCC: 403 KHÔNG BAO GIỜ rơi về dữ liệu mẫu.
    // - 403/401 toàn bộ -> ném lỗi "Bạn chưa có quyền xem mục này" để UI hiện trạng thái 403.
    // - Dữ liệu mẫu chỉ khi 503/mất mạng VÀ cờ VITE_DASHBOARD_SAMPLE_FALLBACK=true (mặc định TẮT).
    const statusOf = (r: PromiseSettledResult<unknown>): number | null => {
      if (r.status === "fulfilled") return null;
      const s = (r.reason as { response?: { status?: number } })?.response?.status;
      return typeof s === "number" ? s : null;
    };
    const sampleFallbackEnabled = isDashboardSampleFallbackEnabled();
    const allFailed =
      stockRes.status === "rejected" &&
      journalRes.status === "rejected" &&
      inboundRes.status === "rejected" &&
      outboundRes.status === "rejected" &&
      stocktakeRes.status === "rejected";
    if (allFailed) {
      const statuses = [stockRes, journalRes, inboundRes, outboundRes, stocktakeRes].map(statusOf);
      if (statuses.some((s) => s === 403 || s === 401)) {
        throw new Error("Bạn chưa có quyền xem mục này (403). Tài khoản của bạn không có quyền dữ liệu Tổng quan.");
      }
      const onlyOffline = statuses.every((s) => s === null || s === 503);
      if (onlyOffline && sampleFallbackEnabled) {
        return { ...structuredClone(dashboardMockData), isMock: true, errors };
      }
      const first503 = statuses.some((s) => s === 503);
      throw new Error(
        first503
          ? "Nguồn số liệu tạm gián đoạn (503). Vui lòng thử lại."
          : "Mất kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.",
      );
    }

    const num = (v: string | number | null | undefined): number => {
      const n = Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };

    const withClosing = stockItems.filter((r) => num(r.closing) > 0);
    const isRecovered = (r: (typeof stockItems)[number]) =>
      r.warehouseCode === "THUHOI" || r.stockType === "RECOVERED";
    const isFinished = (r: (typeof stockItems)[number]) => r.warehouseCode === "KHOTP";

    const distinct = (rows: typeof stockItems): number =>
      new Set(rows.map((r) => r.materialCode)).size;
    const sumClosing = (rows: typeof stockItems): number =>
      Math.round(rows.reduce((s, r) => s + num(r.closing), 0));

    const normalRows = withClosing.filter((r) => !isRecovered(r));
    const recoveredRows = withClosing.filter((r) => isRecovered(r));
    const finishedRows = withClosing.filter((r) => isFinished(r));

    let discrepancyCount = 0;
    let unexplainedCount = 0;
    let openStocktakeCount = 0;
    for (const doc of stocktakeDocs) {
      if (doc.status === "IN_PROGRESS" || doc.status === "PENDING_APPROVAL") {
        openStocktakeCount += 1;
      }
      for (const line of doc.lines ?? []) {
        const diff = num(line.discrepancyQuantity);
        if (line.isCounted && line.actualQuantity !== null && diff !== 0) {
          discrepancyCount += 1;
          if (!line.discrepancyReason?.trim()) unexplainedCount += 1;
        }
      }
    }

    const inboundDrafts = inboundVouchers.filter((v) => v.status === "DRAFT").length;
    const outboundOpen = outboundVouchers.filter(
      (v) => v.status === "DRAFT" || v.status === "APPROVED",
    ).length;

    const warehouseCount =
      warehouseList.length > 0
        ? warehouseList.length
        : new Set(stockItems.map((r) => r.warehouseCode)).size || 3;

    const chart = buildChart(movements, query.startDate, query.endDate);

    // Giao dịch gần đây: ưu tiên nhật ký đã ghi sổ (số thật),
    // kèm phiếu nháp để kế toán thấy việc đang dở.
    const journalTx: Transaction[] = [...movements]
      .sort((a, b) => (a.documentDate < b.documentDate ? 1 : -1))
      .slice(0, 6)
      .map((m) => ({
        id: displayDocNumber(m.documentNumber, m.id),
        type: m.direction === "IN" ? ("inbound" as const) : ("outbound" as const),
        date: toDisplayDateTime(m.documentDate),
        description: `${m.materialName || m.materialCode} · Kho ${m.warehouseCode}`,
        createdBy: "Kế toán kho",
        status: "recorded" as const,
      }));

    const draftTx: Transaction[] = [
      ...inboundVouchers
        .filter((v) => v.status === "DRAFT")
        .slice(0, 2)
        .map(
          (v): Transaction => ({
            id: (v as unknown as { receiptNumber?: string }).receiptNumber || shortId(v.id, "PNK"),
            type: "inbound",
            date: toDisplayDateTime(v.receivedDate),
            description: `Phiếu nhập nháp · ${v.lines?.length ?? 0} dòng`,
            createdBy: "Kế toán kho",
            status: "draft",
          }),
        ),
      ...outboundVouchers
        .filter((v) => v.status === "DRAFT" || v.status === "APPROVED")
        .slice(0, 2)
        .map(
          (v): Transaction => ({
            id: v.issueNumber || shortId(v.id, "PXK"),
            type: "outbound",
            date: toDisplayDateTime(v.issueDate || v.createdAt),
            description: `Phiếu xuất ${v.status === "APPROVED" ? "đã duyệt" : "nháp"} · ${(v.lines ?? []).length} dòng`,
            createdBy: "Kế toán kho",
            status: "draft",
          }),
        ),
    ];

    const transactions = [...draftTx, ...journalTx]
      .slice(0, 8)
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    return {
      stats: {
        materialCount: distinct(normalRows),
        discrepancyCount,
        unexplainedCount,
        recoveredStock: sumClosing(recoveredRows),
        recoveredMaterialCount: distinct(recoveredRows),
        finishedStock: sumClosing(finishedRows),
        finishedMaterialCount: distinct(finishedRows),
        warehouseCount,
      },
      chart: movements.length ? chart : [],
      pendingTasks: [
        {
          id: "pending-stocktake",
          title: "Đợt kiểm kê chưa hoàn tất",
          description: `${openStocktakeCount} đợt`,
          type: "warning",
        },
        {
          id: "unexplained-discrepancy",
          title: "Chênh lệch chưa giải trình",
          description: `${unexplainedCount} dòng`,
          type: "danger",
        },
        {
          id: "open-vouchers",
          title: "Phiếu nhập – xuất chờ xử lý",
          description: `${inboundDrafts + outboundOpen} phiếu nháp/đã duyệt`,
          type: "info",
        },
      ],
      transactions,
      isMock: false,
      ...(Object.keys(errors).length ? { errors } : {}),
    };
  } catch (err) {
    // GĐ2 vá rò rỉ NCC — quy tắc ĐÃ SỬA (quy tắc cũ "401/403/503/mất mạng đều rơi về mẫu" là SAI):
    // - 403/401 -> ném tiếp để UI hiện "Bạn chưa có quyền xem mục này", TUYỆT ĐỐI không trả dữ liệu mẫu.
    // - 503/mất mạng -> chỉ trả dữ liệu mẫu khi cờ VITE_DASHBOARD_SAMPLE_FALLBACK=true (mặc định TẮT).
    //   Nếu cờ tắt thì ném lỗi rõ ràng, không được hiện số liệu giả.
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 401 || status === 403) {
      throw new Error("Bạn chưa có quyền xem mục này (403). Tài khoản của bạn không có quyền dữ liệu Tổng quan.");
    }
    if (err instanceof Error && /Bạn chưa có quyền xem mục này/.test(err.message)) throw err;
    const msg = err instanceof Error ? err.message : 'Đã xảy ra lỗi không xác định.';
    if (isDashboardSampleFallbackEnabled()) {
      return { ...structuredClone(dashboardMockData), isMock: true, errors: { all: msg } };
    }
    throw new Error(msg);
  }
}
