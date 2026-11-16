import { useCallback, useEffect, useMemo, useState } from 'react';
import StockReport, {
  type StockReportRow,
} from './StockReport';
import {
  fetchStockReports,
  fetchWarehouses,
  type StockReportApiRow,
  type WarehouseRef,
} from './stockReportApi';

/**
 * Báo cáo nhập – xuất – tồn đọc số THẬT từ GET /stock-reports.
 *
 * Trước Giai đoạn 2: màn hình này render `demoReportRows` tĩnh trong
 * StockReport.tsx — số hiển thị là số ảo, không phải tồn kho thật.
 * Component này thay nguồn dữ liệu bằng API và giữ nguyên phần trình bày.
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

export default function StockReportPage() {
  const [rows, setRows] = useState<StockReportRow[]>([]);
  const [warehouses, setWarehouses] = useState<
    { code: string; name: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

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
    />
  );
}
