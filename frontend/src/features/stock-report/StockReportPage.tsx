import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import StockReport, {
  type StockReportRow,
} from './StockReport';
import {
  fetchStockReports,
  fetchWarehouses,
  type StockReportApiRow,
  type WarehouseRef,
} from './stockReportApi';
import { subscribeInventoryChanged } from '../inventory/inventoryRealtime';
import { useStablePolling } from '../notifications/polling';

/**
 * Báo cáo nhập – xuất – tồn đọc số THẬT từ GET /stock-reports.
 *
 * Trước Giai đoạn 2: màn hình này render `demoReportRows` tĩnh trong
 * StockReport.tsx — số hiển thị là số ảo, không phải tồn kho thật.
 * Component này thay nguồn dữ liệu bằng API và giữ nguyên phần trình bày.
 *
 * BA 2026-12-07: báo cáo là màn hình "gần realtime" —
 * - Poll 30s khi tab đang hiển thị (dùng `useStablePolling`: tự tắt khi tab
 *   ẩn, debounce focus, chống chồng request, chỉ setState khi số thay đổi).
 * - Nghe `subscribeInventoryChanged` để tự làm mới NGAY khi phiếu nhập/xuất
 *   được ghi sổ ở tab khác (BroadcastChannel + CustomEvent).
 * Không đổi endpoint, không đổi contract API, không đổi nghiệp vụ.
 */

/** Map stockType của BE sang nhóm hiển thị của FE. */
function toCategory(stockType: StockReportApiRow['stockType']): StockReportRow['category'] {
  if (stockType === 'TOOL') return 'TOOL';
  if (stockType === 'RECOVERED') return 'RECOVERED';
  return 'MATERIAL';
}

/**
 * BE đã tổng hợp theo cặp (kho, vật tư, lô, loại tồn) cho cả kỳ.
 * FE cần `date` để lọc theo kỳ — dùng ngày kết thúc kỳ đang xem.
 * `originalCode` = mã vật tư (BE không có khái niệm mã gốc; nhóm theo mã
 * hệ thống là hành vi đúng khi chưa có quyết định gom mã).
 */
function toRows(
  apiRows: StockReportApiRow[],
  periodTo: string,
): StockReportRow[] {
  return apiRows.map((row, index) => ({
    id: `${row.warehouseCode}::${row.materialCode}::${row.lotId ?? row.lotCode ?? 'NO_LOT'}::${row.stockType}::${index}`,
    date: periodTo,
    warehouse: row.warehouseCode,
    materialCode: row.materialCode,
    originalCode: row.materialCode,
    materialName: row.materialName,
    category: toCategory(row.stockType),
    unit: row.unit,
    opening: Number(row.opening ?? 0),
    inbound: Number(row.inbound ?? 0),
    outbound: Number(row.outbound ?? 0),
    /**
     * BA 2026-12-07: giữ chuỗi chính xác của BE. `Number` làm mất phần
     * thập phân (vd "200.920893" -> 200.920893 -> format "-95,443" thay vì
     * "-95.442,893") nên tồn cuối phải cộng trên chuỗi.
     */
    openingRaw: row.opening ?? undefined,
    inboundRaw: row.inbound ?? undefined,
    outboundRaw: row.outbound ?? undefined,
    closingRaw: row.closing ?? undefined,
    materialGroup:
      row.stockType === 'TOOL'
        ? 'Công cụ dụng cụ (CCDC)'
        : row.stockType === 'RECOVERED'
          ? 'Vật tư thu hồi'
          : 'Vật tư',
  }));
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Không thể tải báo cáo tồn kho.';
}

/**
 * So sánh 2 mảng dòng báo cáo theo giá trị — tránh re-render khi số không
 * đổi (poll mỗi 30s, dữ liệu thường không đổi).
 */
function sameRows(
  a: readonly StockReportRow[],
  b: readonly StockReportRow[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (!left || !right) return false;
    if (
      left.materialCode !== right.materialCode ||
      left.warehouse !== right.warehouse ||
      left.opening !== right.opening ||
      left.inbound !== right.inbound ||
      left.outbound !== right.outbound ||
      left.unit !== right.unit ||
      left.category !== right.category
    ) {
      return false;
    }
  }
  return true;
}

export default function StockReportPage() {
  const [rows, setRows] = useState<StockReportRow[]>([]);
  const [warehouses, setWarehouses] = useState<
    { code: string; name: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  /** Đếm số lần làm mới — dùng làm `refreshToken` cho component con. */
  const [refreshToken, setRefreshToken] = useState(0);
  const rowsRef = useRef<StockReportRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const refs: WarehouseRef[] = await fetchWarehouses();
        if (cancelled) return;
        setWarehouses(
          refs.map((w) => ({ code: w.warehouseCode, name: w.warehouseName })),
        );
      } catch {
        // Danh sách kho là phụ trợ; báo cáo vẫn chạy được nếu lỗi.
        if (!cancelled) setWarehouses([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const response = await fetchStockReports();
        if (cancelled) return;
        setRows(toRows(response.items, response.to || response.asOf.slice(0, 10)));
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setRows([]);
        setError(errorMessage(err));
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  /**
   * Nạp lại số liệu báo cáo (dùng cho poll + realtime).
   * - Không bật lại màn hình loading khi refresh nền -> tránh nháy giao diện.
   * - Chỉ `setRows` khi số thực sự đổi -> React bỏ qua lần render thừa.
   */
  const loadReport = useCallback(async () => {
    try {
      const response = await fetchStockReports();
      const next = toRows(
        response.items,
        response.to || response.asOf.slice(0, 10),
      );
      if (sameRows(rowsRef.current, next)) return;
      rowsRef.current = next;
      setRows(next);
      setError(null);
    } catch (err) {
      // Lỗi mạng/429 khi refresh nền -> giữ dữ liệu cũ, không chặn giao diện.
      setError((previous) => previous ?? errorMessage(err));
    }
  }, []);

  // Poll 30s — chỉ chạy khi tab hiển thị (useStablePolling tự lo).
  useStablePolling<true>(true, async () => {
    await loadReport();
    setRefreshToken((token) => token + 1);
    return true;
  }, () => undefined, { intervalMs: 30000, debounceMs: 800 });

  // Realtime: phiếu nhập/xuất ghi sổ ở tab khác -> báo cáo tự làm mới.
  useEffect(() => {
    const unsubscribe = subscribeInventoryChanged(() => {
      void loadReport();
      setRefreshToken((token) => token + 1);
    });
    return unsubscribe;
  }, [loadReport]);

  // Đồng bộ rowsRef sau mỗi lần setRows để so sánh chính xác.
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const onRetry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const warehouseOptions = useMemo(
    () =>
      warehouses.length
        ? warehouses
        : [{ code: 'KCTY', name: 'Kho công ty' }],
    [warehouses],
  );

  return (
    <StockReport
      data={rows}
      warehouses={warehouseOptions}
      loading={loading}
      error={error}
      onRetry={onRetry}
      refreshToken={refreshToken}
      onRefresh={loadReport}
    />
  );
}
