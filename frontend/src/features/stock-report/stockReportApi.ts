import { api } from '../../services/api';

/** Kho đọc từ GET /warehouses (UUID + mã + tên + loại). */
export interface WarehouseRef {
  id: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseType: string;
}

/** Một dòng báo cáo nhập – xuất – tồn, đúng contract của BE. */
export interface StockReportApiRow {
  materialCode: string;
  materialName: string;
  unit: string;
  warehouseCode: string;
  lotCode: string | null;
  lotId: string | null;
  stockType: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  opening: string;
  inbound: string;
  outbound: string;
  closing: string;
}

export interface StockReportApiResponse {
  items: StockReportApiRow[];
  total: number;
  page: number;
  pageSize: number;
  asOf: string;
  from: string | null;
  to: string;
}

/** Một dòng thẻ kho. */
export interface StockCardApiRow {
  id: string;
  documentDate: string;
  documentNumber: string;
  operationType: string;
  direction: 'IN' | 'OUT';
  quantity: string;
  materialCode: string;
  materialName: string;
  unit: string;
  lotCode: string | null;
  warehouseCode: string;
  projectCode: string | null;
  partnerCode: string | null;
  description: string | null;
  status: string;
  balance?: string | null;
}

export interface StockCardApiResponse {
  runningBalanceStatus?: string;
  orderStatus?: string;
  items: StockCardApiRow[];
  total: number;
  page: number;
  pageSize: number;
  asOf: string;
  opening?: string;
  inbound?: string;
  outbound?: string;
  closing?: string;
}

export interface StockQuery {
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
  lotCode?: string;
  stockType?: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  page?: number;
  pageSize?: number;
}

/** BE giới hạn pageSize 100 — vì vậy hàm này tự phân trang lấy hết. */
async function fetchAllPages<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  pageSize = 100,
): Promise<{
  items: T[];
  total: number;
  asOf?: string;
  from?: string | null;
  to?: string;
  opening?: string;
  inbound?: string;
  outbound?: string;
  closing?: string;
  runningBalanceStatus?: string;
  orderStatus?: string;
}> {
  const collected: T[] = [];
  let page = 1;
  let total = 0;
  let asOf = '';
  let from: string | null = null;
  let to = '';
  let opening: string | undefined;
  let inbound: string | undefined;
  let outbound: string | undefined;
  let closing: string | undefined;
  let runningBalanceStatus: string | undefined;
  let orderStatus: string | undefined;

  // Tối đa 50 trang để tránh vòng lặp vô hạn nếu BE trả total sai.
  for (let guard = 0; guard < 50; guard += 1) {
    const res = await api.get(path, {
      params: { ...params, page, pageSize },
    });
    const body = res.data as {
      items: T[];
      total: number;
      asOf?: string;
      from?: string | null;
      to?: string;
      opening?: string;
      inbound?: string;
      outbound?: string;
      closing?: string;
      runningBalanceStatus?: string;
      orderStatus?: string;
    };
    if (page === 1) {
      runningBalanceStatus = body.runningBalanceStatus;
      orderStatus = body.orderStatus;
    } else if (body.runningBalanceStatus !== runningBalanceStatus || body.orderStatus !== orderStatus) {
      // Conflicting/missing verification metadata on another page must fail closed.
      runningBalanceStatus = 'UNAVAILABLE_PENDING_POSTING_ORDER';
      orderStatus = 'DISPLAY_ONLY';
    }
    collected.push(...(body.items ?? []));
    total = body.total ?? collected.length;
    if (typeof body.asOf === 'string') asOf = body.asOf;
    if (body.from !== undefined) from = body.from ?? null;
    if (typeof body.to === 'string') to = body.to;
    if (typeof body.opening === 'string') opening = body.opening;
    if (typeof body.inbound === 'string') inbound = body.inbound;
    if (typeof body.outbound === 'string') outbound = body.outbound;
    if (typeof body.closing === 'string') closing = body.closing;
    if (collected.length >= total || !(body.items ?? []).length) break;
    page += 1;
  }

  return { items: collected, total, asOf, from, to, opening, inbound, outbound, closing, runningBalanceStatus, orderStatus };
}

export async function fetchStockReports(
  query: StockQuery = {},
): Promise<StockReportApiResponse> {
  const { items, total, asOf, from, to } = await fetchAllPages<StockReportApiRow>(
    '/stock-reports',
    {
      from: query.from,
      to: query.to,
      warehouseCode: query.warehouseCode,
      materialCode: query.materialCode,
      lotCode: query.lotCode,
      stockType: query.stockType,
    },
  );
  return {
    items,
    total,
    page: 1,
    pageSize: items.length,
    asOf: asOf ?? '',
    from: from ?? null,
    to: to ?? '',
  };
}

export async function fetchStockCard(
  materialCode: string,
  query: Omit<StockQuery, 'materialCode'> = {},
): Promise<StockCardApiResponse> {
  const { items, total, asOf, opening, inbound, outbound, closing, runningBalanceStatus, orderStatus } =
    await fetchAllPages<StockCardApiRow>(
      `/stock-cards/${encodeURIComponent(materialCode)}`,
      {
        from: query.from,
        to: query.to,
        warehouseCode: query.warehouseCode,
        lotCode: query.lotCode,
        stockType: query.stockType,
      },
    );
  return {
    items,
    total,
    page: 1,
    pageSize: items.length,
    asOf: asOf ?? '',
    opening: opening ?? '0',
    inbound: inbound ?? '0',
    outbound: outbound ?? '0',
    closing: closing ?? '0',
    runningBalanceStatus,
    orderStatus,
  };
}

export async function fetchWarehouses(): Promise<WarehouseRef[]> {
  const res = await api.get('/warehouses/all');
  const body = res.data as { items: WarehouseRef[] };
  return body.items ?? [];
}
