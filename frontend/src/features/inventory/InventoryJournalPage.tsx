import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ROUTES } from '../../routes/paths';
import { getAllStockTransactions, getMaterial, inventoryAsOf, type StockTransaction } from './inventoryData';
import { fetchInventoryJournal, type JournalMovement } from './journalApi';
import { resolveJournalStatusDisplay } from './journalStatus';
import { normalizeRecoveryReturnStatus } from '../inbound-voucher/recoveryReturnStatus';
import {
  INBOUND_OPERATION_OPTIONS,
  classifyInboundOperation,
  matchesInboundOperation,
  type InboundOperationGroup,
} from './journalOperationGroup';
import { subscribeInventoryChanged } from './inventoryRealtime';
import { useStablePolling } from '../notifications/polling';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox } from './components';
import VoucherPrint02VT from '../../components/VoucherPrint02VT';
import { Button, Modal, Space } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';

// BA 2026-11-30: dropdown "Loại nghiệp vụ" dùng 5 nhóm NHẬP do BA chốt,
// định nghĩa tại journalOperationGroup.ts (không đụng transaction_type thô).
type JournalOperationType = InboundOperationGroup;
type JournalStockType = 'all' | StockTransaction['stockType'];
type JournalTransactionType = 'all' | StockTransaction['type'];

/**
 * So sánh NỘI DUNG hai danh sách dòng nhật ký.
 *
 * Poll nền (10s) trả về mảng MỚI mỗi lần dù dữ liệu y hệt. `setApiItems`
 * vô điều kiện -> React re-render toàn bộ bảng -> giao diện "dựt dựt" mỗi
 * chu kỳ poll. So sánh nội dung giữ nguyên mảng cũ -> React bỏ qua render.
 */
function sameJournalItems(
  a: readonly JournalMovement[] | null,
  b: readonly JournalMovement[],
): boolean {
  if (a === b) return true;
  if (!a) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (
      left.id !== right.id ||
      left.documentDate !== right.documentDate ||
      left.documentNumber !== right.documentNumber ||
      left.operationType !== right.operationType ||
      left.direction !== right.direction ||
      left.quantity !== right.quantity ||
      left.materialCode !== right.materialCode ||
      left.materialName !== right.materialName ||
      left.unit !== right.unit ||
      left.lotCode !== right.lotCode ||
      left.warehouseCode !== right.warehouseCode ||
      left.projectCode !== right.projectCode ||
      left.stockType !== right.stockType ||
      left.partnerCode !== right.partnerCode ||
      left.status !== right.status ||
      left.sourceStatus !== right.sourceStatus ||
      left.sourceConfirmedBy !== right.sourceConfirmedBy
    ) {
      return false;
    }
  }
  return true;
}

const operationLabels: Record<StockTransaction['operationType'], string> = {
  PURCHASE_RECEIPT: 'Nhập mua',
  PROJECT_ISSUE: 'Xuất cho công trình',
  WARRANTY_ISSUE: 'Xuất gửi bảo hành',
  PROJECT_RETURN: 'Nhập hàng trả từ công trình',
  CANCELLATION_REVERSAL: 'Hoàn tồn do hủy phiếu xuất',
  RECEIPT_CANCELLATION: 'Đảo tồn do hủy phiếu nhập',
};

// Mã nghiệp vụ thật từ Inventory Core (transaction_type IN/OUT/RECEIPT/ISSUE...).
// Dùng riêng cho dòng API đã ghi sổ để hiển thị tiếng Việt thay vì mã thô.
const apiOperationLabels: Record<string, string> = {
  IN: 'Nhập kho',
  OUT: 'Xuất kho',
  RECEIPT: 'Nhập kho',
  ISSUE: 'Xuất kho',
  OPENING: 'Tồn đầu kỳ',
  RETURN: 'Nhập trả hàng',
  REVERSE_IN: 'Đảo tồn',
};

function operationGroupLabel(
  row: Parameters<typeof classifyInboundOperation>[0],
): string {
  const group = classifyInboundOperation(row);
  return (
    INBOUND_OPERATION_OPTIONS.find((option) => option.value === group)?.label ??
    operationLabel(row.transactionType ?? '')
  );
}

function operationLabel(code: string): string {
  return (
    (operationLabels as Record<string, string>)[code] ??
    apiOperationLabels[code] ??
    code
  );
}

/**
 * Bộ lọc TRẠNG THÁI PHIẾU (BA 2026-11-29 lần 2).
 *
 * Lọc CLIENT-SIDE trên `sourceStatus` mà BE đã trả kèm trong mỗi dòng sổ
 * cái -> KHÔNG đụng API/BE.
 *
 * Mã lọc:
 * - `all`                     -> tất cả
 * - `receipt:<STATUS>`        -> trạng thái phiếu NHẬP (DRAFT/ORDERED/...)
 * - `issue:<STATUS>`          -> trạng thái phiếu XUẤT (DRAFT/APPROVED/...)
 * - `return:<STATUS>`         -> trạng thái PHIẾU THU HỒI (PENDING_PROCESSING/...)
 *
 * Chuỗi `:` tách nhóm để KHÔNG lẫn `PENDING_PROCESSING` (thu hồi) với
 * `PENDING` (phiếu nhập legacy).
 */
export type JournalVoucherStatusFilter =
  | 'all'
  | `receipt:${string}`
  | `issue:${string}`
  | `return:${string}`;

/** Tách mã lọc trạng thái phiếu -> [nhóm nguồn, mã trạng thái]. */
function parseVoucherStatusFilter(
  filter: string,
): { group: 'RECEIPT' | 'ISSUE' | 'RETURN'; status: string } | null {
  if (!filter || filter === 'all') return null;
  const separator = filter.indexOf(':');
  if (separator < 0) return null;
  const group = filter.slice(0, separator).toUpperCase();
  const status = filter.slice(separator + 1).trim().toUpperCase();
  if (!status) return null;
  if (group === 'RECEIPT' || group === 'ISSUE' || group === 'RETURN') {
    return { group, status };
  }
  return null;
}

/** Dòng sổ cái có khớp bộ lọc trạng thái phiếu không. */
export function matchesVoucherStatusFilter(
  movement: JournalMovement | null,
  filter: string,
): boolean {
  const parsed = parseVoucherStatusFilter(filter);
  if (!parsed) return true;
  if (!movement) return false;
  const sourceType = (movement.sourceType ?? '').trim().toUpperCase();
  if (sourceType !== parsed.group) return false;
  const sourceStatus = (movement.sourceStatus ?? '').trim().toUpperCase();
  if (!sourceStatus) return false;
  if (parsed.group === 'RETURN') {
    // Phiếu thu hồi: chuẩn hóa qua nguồn sự thật chung để `PENDING`/`IN_PROGRESS`
    // cũng khớp `PENDING_PROCESSING`.
    return (
      normalizeRecoveryReturnStatus(sourceStatus) === parsed.status
    );
  }
  return sourceStatus === parsed.status;
}

interface JournalRecord {
  transaction: StockTransaction;
  /** Dòng sổ cái gốc khi dữ liệu đến từ API (null với dữ liệu mẫu). */
  movement: JournalMovement | null;
  searchText: string;
  materialName: string;
  unit: string;
  dateValue: number;
  dateIso: string;
}

function parseVietnameseDate(value: string): number {
  const [day, month, year] = value.split('/').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function toIsoDate(value: string): string {
  const [day, month, year] = value.split('/');
  return `${year}-${month}-${day}`;
}

function toDisplayDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

function toDisplayDateTime(asOf: string): string {
  if (!asOf) return '';
  const d = new Date(asOf);
  if (Number.isNaN(d.getTime())) {
    const dateOnly = asOf.slice(0, 10);
    return toDisplayDate(dateOnly);
  }
  const date = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
  const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  return `${date} · ${time}`;
}

function buildJournalRecords(transactions: StockTransaction[]): JournalRecord[] {
  return transactions.map((transaction) => {
    const material = getMaterial(transaction.materialCode);
    return {
      transaction,
      movement: null,
      searchText: [
        transaction.voucher,
        transaction.materialCode,
        material?.name,
        transaction.projectCode,
        transaction.spctCode,
        transaction.contractCode,
        transaction.departmentCode,
        transaction.lotCode,
        transaction.partner,
        transaction.description,
        operationLabels[transaction.operationType],
      ].filter(Boolean).join(' '),
      materialName: material?.name ?? '—',
      unit: material?.unit ?? '—',
      dateValue: parseVietnameseDate(transaction.date),
      dateIso: toIsoDate(transaction.date),
    };
  }).sort((a, b) => b.dateValue - a.dateValue);
}

function toMockTransaction(m: JournalMovement): StockTransaction {
  const direction = m.direction === 'IN' ? 'in' : 'out';
  return {
    date: toDisplayDate(m.documentDate),
    voucher: m.documentNumber,
    materialCode: m.materialCode,
    type: direction,
    // Giữ nguyên mã nghiệp vụ thật từ Inventory Core (IN/OUT/RECEIPT/ISSUE/OPENING...).
    // Không ép về PURCHASE_RECEIPT để nhãn tiếng Việt hiển thị đúng qua operationLabel().
    operationType: m.operationType as StockTransaction['operationType'],
    stockType: m.stockType,
    quantity: Number(m.quantity),
    unitPrice: 0,
    amount: 0,
    warehouse: m.warehouseCode as StockTransaction['warehouse'],
    projectCode: m.projectCode ?? undefined,
    spctCode: m.spctCode ?? undefined,
    contractCode: undefined,
    departmentCode: undefined,
    lotCode: m.lotCode ?? undefined,
    description: m.description ?? `${operationLabel(m.operationType)} · ${m.documentNumber}`,
    partner: m.partnerCode ?? undefined,
  };
}

function toApiRecord(m: JournalMovement): JournalRecord {
  const tx = toMockTransaction(m);
  const rawLabel = operationLabel(m.operationType);
  return {
    transaction: { ...tx, description: tx.description },
    movement: m,
    searchText: [
      m.documentNumber,
      m.materialCode,
      m.materialName,
      m.projectCode,
      m.spctCode,
      m.partnerCode,
      m.lotCode,
      m.description,
      rawLabel,
    ].filter(Boolean).join(' '),
    materialName: m.materialName,
    unit: m.unit,
    dateValue: new Date(`${m.documentDate}T00:00:00+07:00`).getTime(),
    dateIso: m.documentDate,
  };
}

/**
 * Một ô bộ lọc trong lưới `.journal-filter-details`.
 *
 * `wide` -> ôm 2 cột (dùng cho ô cần nhiều chỗ, vd "Mã công trình / SPCT").
 * Dùng CLASS thay vì `:nth-child` để thêm/bớt ô lọc sau này KHÔNG làm
 * vỡ layout (bug 2026-11-29 lần 3: thêm ô "Trạng thái phiếu" làm cụm
 * "Xóa lọc" lệch xuống hàng).
 */
function JournalField({
  label,
  children,
  wide,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label
      className={
        wide
          ? 'journal-filter-field journal-filter-field--wide'
          : 'journal-filter-field'
      }
    >
      <span>{label}</span>
      {children}
    </label>
  );
}

const PAGE_SIZE = 20;

export default function InventoryJournalPage() {
  const nav = useNavigate();
  let permissions: string[] = [];
  let accountName = '';
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { user } = useAuth();
    permissions = user?.permissions ?? [];
    accountName = user?.fullName?.trim() || user?.username?.trim() || '';
  } catch {
    permissions = [];
  }
  const canCreateInbound = permissions.includes('inbound:manage');
  const canCreateOutbound = permissions.includes('outbound:create');
  const canViewJournal = permissions.includes('journal:view');
  const allTransactions = useMemo(() => getAllStockTransactions(), []);
  const journalRecords = useMemo(() => buildJournalRecords(allTransactions), [allTransactions]);
  const warehouseCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allTransactions.forEach((item) => counts.set(item.warehouse, (counts.get(item.warehouse) ?? 0) + 1));
    return counts;
  }, [allTransactions]);
  const stockTypeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allTransactions.forEach((item) => counts.set(item.stockType, (counts.get(item.stockType) ?? 0) + 1));
    return counts;
  }, [allTransactions]);
  const operationCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allTransactions.forEach((item) => counts.set(item.operationType, (counts.get(item.operationType) ?? 0) + 1));
    return counts;
  }, [allTransactions]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [warehouse, setWarehouse] = useState('all');
  const [stockType, setStockType] = useState<JournalStockType>('all');
  // BA 2026-11-24 15h40: gộp Nhập/Xuất thành 1 trang "Nhật Ký Nhập – Xuất" —
  // mặc định thấy cả 2 chiều, lọc bằng dropdown Chiều giao dịch.
  const [type, setType] = useState<JournalTransactionType>('all');
  const [operationType, setOperationType] = useState<JournalOperationType>('all');
  // Trạng thái PHIẾU (BA 2026-11-29 lần 2): lọc theo trạng thái phiếu gốc
  // (nhập / xuất / thu hồi). Lọc CLIENT-SIDE trên `sourceStatus` mà BE đã trả
  // kèm -> KHÔNG đụng API/BE.
  const [voucherStatus, setVoucherStatus] = useState('all');
  const [lotCode, setLotCode] = useState('');
  const [projectCode, setProjectCode] = useState('');
  const [materialCode, setMaterialCode] = useState('');
  const [page, setPage] = useState(1);
  const [selectedRecord, setSelectedRecord] = useState<JournalRecord | null>(null);
  const [selectedApi, setSelectedApi] = useState<JournalMovement | null>(null);
  const [apiItems, setApiItems] = useState<JournalMovement[] | null>(null);
  const [apiTotal, setApiTotal] = useState(0);
  const [apiAsOf, setApiAsOf] = useState('');
  const [apiError, setApiError] = useState('');
  const [apiIsFallback, setApiIsFallback] = useState(false);
  const [apiLoading, setApiLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  // Ref giữ dữ liệu hiện tại để SO SÁNH NỘI DUNG trước khi setState.
  // Poll nền 10s trả về mảng MỚI mỗi lần dù dữ liệu y hệt -> setState vô
  // điều kiện -> React re-render toàn bộ bảng -> giao diện "dựt dựt".
  const apiItemsRef = useRef<JournalMovement[] | null>(null);
  // Đánh dấu đã tải lần đầu -> poll nền sau KHÔNG bật spinner.
  const loadedOnceRef = useRef(false);
  const invalidPeriod = Boolean(from && to && from > to);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [from, to, warehouse, stockType, type, operationType, lotCode, projectCode, materialCode, debouncedQuery]);

  // Realtime: phiếu nhập/xuất vừa CONFIRMED ở tab khác hiện ngay, không cần F5.
  // BroadcastChannel cross-tab + window event cùng-tab + focus/visibility + poll 10s.
  // Dùng hook poll dùng chung: chỉ chạy khi tab hiển thị, focus/visibility
  // được debounce (không bắn một loạt request khi chuyển tab).
  useStablePolling(
    canViewJournal && !invalidPeriod,
    async () => {
      setRefreshTick((t) => t + 1);
    },
    () => undefined,
    { intervalMs: 10000, immediate: false },
  );

  useEffect(() => {
    if (!canViewJournal || invalidPeriod) return;
    const unsubscribe = subscribeInventoryChanged(() =>
      setRefreshTick((t) => t + 1)
    );
    return () => unsubscribe();
  }, [canViewJournal, invalidPeriod]);

  useEffect(() => {
    if (!canViewJournal || invalidPeriod) return;
    let cancelled = false;
    // LẦN TẢI ĐẦU: hiện "Đang tải..."; LẦN ĐỒNG BỘ NỀN: KHÔNG bật
    // spinner -> chữ "Đang tải nhật ký trực tiếp..." không nhấp nháy mỗi 10s.
    const isBackground = loadedOnceRef.current;
    if (!isBackground) setApiLoading(true);
    setApiError('');
    setApiIsFallback(false);
    void fetchInventoryJournal({
      from: from || undefined,
      to: to || undefined,
      warehouseCode: warehouse === 'all' ? undefined : warehouse,
      stockType: stockType === 'all' ? undefined : stockType,
      // BA 2026-11-30 lần 2: BE đã hỗ trợ nhóm BA trong `operationType`
      // (additive — mã thô cũ vẫn chạy) để tổng + phân trang khớp dữ liệu lọc.
      operationType: operationType === 'all' ? undefined : `BA:${operationType}`,
      direction: type === 'all' ? undefined : type === 'in' ? 'IN' : 'OUT',
      lotCode: lotCode.trim() || undefined,
      projectCode: projectCode.trim() || undefined,
      materialCode: materialCode.trim() || undefined,
      q: debouncedQuery || undefined,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        loadedOnceRef.current = true;
        // CHỈ setState khi nội dung thực sự khác -> không re-render thừa.
        if (!sameJournalItems(apiItemsRef.current, res.items)) {
          apiItemsRef.current = res.items;
          setApiItems(res.items);
        }
        setApiTotal((prev) => (prev === res.total ? prev : res.total));
        setApiAsOf((prev) => (prev === res.asOf ? prev : res.asOf));
        setApiIsFallback(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response;
        const http = (status as unknown as { status?: number })?.status;
        const isFallback = http === 401 || http === 403 || http === 503 || http === undefined;
        if (!isFallback) {
          // BUG-R17-01: loi nghiep vu (400/404/500...): KHONG roi ve du lieu mau.
          // Hien trang thai rong + bao loi that, khong gan nhan "du lieu mau".
          setApiError(`Không tải được nhật ký trực tiếp (mã ${http ?? 'lỗi mạng'}). Vui lòng thử lại.`);
          apiItemsRef.current = [];
          setApiItems([]);
          setApiTotal(0);
          setApiIsFallback(false);
          return;
        }
        if (http === 503) {
          setApiError(`Nguồn sổ cái chưa sẵn sàng (${(status as unknown as { data?: { code?: string } })?.data?.code ?? 'INVENTORY_SOURCE_UNAVAILABLE'}). Đang hiển thị dữ liệu mẫu.`);
        } else if (http === 403) {
          setApiError('Tài khoản chưa có quyền xem nhật ký. Đang hiển thị dữ liệu mẫu.');
        } else if (http === 401) {
          setApiError('Phiên đăng nhập hết hạn. Đang hiển thị dữ liệu mẫu.');
        } else {
          setApiError('Không tải được nhật ký trực tiếp. Đang hiển thị dữ liệu mẫu.');
        }
        setApiIsFallback(true);
        apiItemsRef.current = null;
        setApiItems(null);
      })
      .finally(() => {
        if (!cancelled) setApiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewJournal, invalidPeriod, from, to, warehouse, stockType, type, operationType, lotCode, projectCode, materialCode, debouncedQuery, page, refreshTick]);

  const useApi = canViewJournal && apiItems !== null && !apiError;
  const isBusinessError = Boolean(apiError) && !apiIsFallback;

  const apiRecords = useMemo(() => {
    if (!apiItems) return [];
    // BE đã lọc server-side (q, direction, kho, loại tồn, nghiệp vụ...) + phân trang.
    // Không lọc lại client để Tìm nhanh tìm xuyên trang.
    return apiItems.map(toApiRecord);
  }, [apiItems]);

  const records = useMemo(() => {
    if (invalidPeriod) return [];
    if (useApi) {
      // Lọc TRẠNG THÁI PHIẾU client-side trên `sourceStatus` mà BE đã trả kèm
      // (BA 2026-11-29 lần 2) -> KHÔNG đụng API/BE.
      // Nhóm nghiệp vụ BA đã được BE lọc (xem params fetch) -> KHÔNG lọc lại
      // ở đây; nếu lọc lại chỉ trên trang hiện tại thì tổng/phân trang lệch.
      if (voucherStatus === 'all') return apiRecords;
      return apiRecords.filter((record) =>
        matchesVoucherStatusFilter(record.movement, voucherStatus),
      );
    }
    if (isBusinessError) return [];
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    const normalizedLot = lotCode.trim().toLocaleLowerCase('vi');
    const normalizedProject = projectCode.trim().toLocaleLowerCase('vi');
    const normalizedMaterial = materialCode.trim().toLocaleLowerCase('vi');

    return journalRecords.filter((record) => (
      (!from || record.dateIso >= from)
      && (!to || record.dateIso <= to)
      && (warehouse === 'all' || record.transaction.warehouse === warehouse)
      && (stockType === 'all' || record.transaction.stockType === stockType)
      && (type === 'all' || record.transaction.type === type)
      && matchesInboundOperation(
        record.movement
          ? {
              transactionType: record.movement.operationType,
              sourceType: record.movement.sourceType,
              partnerCode: record.movement.partnerCode,
              projectCode: record.movement.projectCode,
              description: record.movement.description,
            }
          : {
              transactionType: record.transaction.operationType,
              description: record.transaction.description,
              projectCode: record.transaction.projectCode,
            },
        operationType,
      )
      && (!normalizedLot || record.transaction.lotCode?.toLocaleLowerCase('vi').includes(normalizedLot))
      && (!normalizedProject || record.transaction.projectCode?.toLocaleLowerCase('vi').includes(normalizedProject))
      && (!normalizedMaterial || record.transaction.materialCode.toLocaleLowerCase('vi').includes(normalizedMaterial))
      && (!normalizedQuery || record.searchText.toLocaleLowerCase('vi').includes(normalizedQuery))
    ));
  }, [from, invalidPeriod, lotCode, operationType, projectCode, materialCode, query, stockType, to, type, warehouse, journalRecords, apiRecords, useApi, isBusinessError, voucherStatus]);

  const directionOptions = [
    { value: 'all', label: 'Nhập và xuất' },
    { value: 'in', label: 'Nhập kho' },
    { value: 'out', label: 'Xuất kho' },
  ];
  const activeFilterCount = [from, to, warehouse !== 'all', stockType !== 'all', type !== 'all', operationType !== 'all', voucherStatus !== 'all', lotCode, projectCode, materialCode, query]
    .filter(Boolean)
    .length;

  const emptyMessage = useMemo(() => {
    if (isBusinessError) return apiError || 'Không tải được nhật ký trực tiếp. Vui lòng thử lại.';
    if (invalidPeriod) return 'Khoảng ngày không hợp lệ. Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.';
    if (!activeFilterCount) {
      return useApi ? 'Chưa có giao dịch nào trong hệ thống.' : 'Chưa có giao dịch trong dữ liệu mẫu.';
    }
    const reasons: string[] = [];
    if (warehouse !== 'all') reasons.push(`kho ${warehouse}`);
    if (stockType !== 'all') reasons.push(`loại tồn ${stockType}`);
    if (operationType !== 'all') reasons.push(`nghiệp vụ ${operationType}`);
    if (voucherStatus !== 'all') {
      const voucherStatusLabels: Record<string, string> = {
        'receipt:DRAFT': 'trạng thái phiếu nhập Nháp',
        'receipt:ORDERED': 'trạng thái phiếu nhập NCC đã nhận đơn',
        'receipt:DELIVERING': 'trạng thái phiếu nhập Chờ kiểm nhận',
        'receipt:CONFIRMED': 'trạng thái phiếu nhập Đã ghi nhận',
        'receipt:CANCELLED': 'trạng thái phiếu nhập Đã hủy',
        'issue:DRAFT': 'trạng thái phiếu xuất Nháp',
        'issue:APPROVED': 'trạng thái phiếu xuất Đã duyệt',
        'issue:CONFIRMED': 'trạng thái phiếu xuất Hoàn thành',
        'issue:REJECTED': 'trạng thái phiếu xuất Đã từ chối',
        'issue:CANCELLED': 'trạng thái phiếu xuất Đã hủy',
        'return:PENDING_PROCESSING': 'trạng thái phiếu thu hồi Thu hồi',
        'return:COMPLETED': 'trạng thái phiếu thu hồi Hoàn thành',
        'return:CANCELLED': 'trạng thái phiếu thu hồi Đã hủy',
      };
      reasons.push(voucherStatusLabels[voucherStatus] ?? `trạng thái phiếu ${voucherStatus}`);
    }
    if (type !== 'all') reasons.push(type === 'in' ? 'chiều nhập kho' : 'chiều xuất kho');
    if (materialCode.trim()) reasons.push(`mã vật tư “${materialCode.trim()}”`);
    if (lotCode.trim()) reasons.push(`mã lô “${lotCode.trim()}”`);
    if (projectCode.trim()) reasons.push(`công trình/SPCT “${projectCode.trim()}”`);
    if (query.trim()) reasons.push(`từ khóa “${query.trim()}”`);
    const scope = reasons.length ? ` (${reasons.join(', ')})` : '';
    return useApi
      ? `Không có giao dịch đã ghi sổ phù hợp với bộ lọc${scope}.`
      : `Không có giao dịch mẫu phù hợp với bộ lọc${scope}. Dữ liệu mẫu hiện chỉ có ${allTransactions.length} giao dịch tại kho KCTY.`;
  }, [activeFilterCount, allTransactions.length, invalidPeriod, lotCode, materialCode, operationType, projectCode, query, stockType, type, useApi, warehouse, isBusinessError, apiError, voucherStatus]);

  const clearFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setFrom('');
    setTo('');
    setWarehouse('all');
    setStockType('all');
    setType('all');
    setOperationType('all');
    setVoucherStatus('all');
    setLotCode('');
    setProjectCode('');
    setMaterialCode('');
    setPage(1);
  };

  const totalPages = useApi ? Math.max(1, Math.ceil(apiTotal / PAGE_SIZE)) : 1;
  const totalLabel = useApi ? apiTotal : journalRecords.length;

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const rows = records.map((record) => {
    const transaction = record.transaction;
    const apiRow = record.movement;
    // BA 2026-11-27: cột "Trạng thái" đồng bộ với trạng thái vòng đời của PHIẾU
    // GỐC (BE join sẵn trong snapshot sổ cái) thay cho nhãn chung "Đã ghi sổ".
    // Ánh xạ nhãn nằm trong `journalStatus.ts` — dùng chung với Bảng kê phiếu
    // nhập và Danh sách phiếu xuất để không lệch nhãn giữa các màn hình.
    const statusDisplay = apiRow
      ? resolveJournalStatusDisplay({
        sourceType: apiRow.sourceType,
        sourceStatus: apiRow.sourceStatus,
        hasLot: Boolean(apiRow.lotCode || apiRow.lotId),
        confirmedBy: apiRow.sourceConfirmedBy,
      })
      : null;
    return [
      transaction.date,
      <button className="table-link" type="button" onClick={() => {
        setSelectedRecord(record);
        setSelectedApi(apiRow ?? null);
      }} aria-label={`Xem chi tiết dòng ${transaction.voucher} ${transaction.materialCode}`}>
        {transaction.voucher}
      </button>,
      <span className={`type ${transaction.type}`}>{transaction.type === 'in' ? 'Nhập' : 'Xuất'}</span>,
      apiRow
        ? operationGroupLabel({
            transactionType: apiRow.operationType,
            sourceType: apiRow.sourceType,
            partnerCode: apiRow.partnerCode,
            projectCode: apiRow.projectCode,
            description: apiRow.description,
          })
        : operationLabel(transaction.operationType),
      transaction.description,
      transaction.materialCode,
      record.materialName,
      record.unit,
      transaction.lotCode || 'Chưa quản lý lô',
      transaction.warehouse,
      transaction.partner || '—',
      transaction.spctCode || '—',
      apiRow?.partnerCode ? '—' : (transaction.contractCode || '—'),
      '—',
      transaction.type === 'in' ? <b className="positive">+{transaction.quantity}</b> : '—',
      transaction.type === 'out' ? <b className="negative">−{transaction.quantity}</b> : '—',
      statusDisplay ? <Badge tone={statusDisplay.tone}>{statusDisplay.label}</Badge> : '—',
    ];
  });

  return (
    <div className="journal-page">
      <PageHeader
        title="Nhật Ký Nhập – Xuất"
        description={
          useApi ? (
            <span className="journal-subtitle-live">
              <span aria-hidden="true" className="live-dot" />
              <span>Số liệu đã ghi sổ <b>{apiAsOf ? toDisplayDateTime(apiAsOf) : 'đang đồng bộ...'}</b> · Chỉ hiển thị phiếu đã hoàn thành</span>
            </span>
          ) : (
            `Giao dịch mẫu từ bảng kê nhập và xuất đến ngày ${inventoryAsOf}`
          )
        }
      />
      <div className="journal-toolbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 32, margin: '0 0 12px' }}>
        {canCreateInbound && (
          <button type="button" className="btn btn-secondary journal-btn journal-btn-inbound" onClick={() => nav(ROUTES.inboundCreate)}>+ Tạo lệnh nhập</button>
        )}
        {canCreateOutbound && (
          <button type="button" className="btn btn-primary journal-btn" style={{ marginLeft: 32 }} onClick={() => nav(ROUTES.outbound)}>+ Tạo lệnh xuất</button>
        )}
      </div>
      <section className="card table-card">
        <div className="filters journal-filters">
          <SearchBox label="Tìm nhanh" value={query} onChange={setQuery} placeholder="Mã vật tư, chứng từ, đối tượng..." />
          <JournalField label="Từ ngày"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></JournalField>
          <JournalField label="Đến ngày"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></JournalField>
          <FilterSelect
            label="Kho"
            showLabel
            value={warehouse}
            onChange={setWarehouse}
            options={[
              { value: 'all', label: 'Tất cả kho', count: useApi ? undefined : allTransactions.length },
              { value: 'KCTY', label: 'KCTY · Kho công ty', count: useApi ? undefined : warehouseCounts.get('KCTY') ?? 0 },
              { value: 'KHOTP', label: 'KHOTP · Kho thành phẩm', count: useApi ? undefined : warehouseCounts.get('KHOTP') ?? 0 },
              { value: 'THUHOI', label: 'THUHOI · Kho thu hồi', count: useApi ? undefined : warehouseCounts.get('THUHOI') ?? 0 },
            ]}
          />
          <FilterSelect
            label="Chiều giao dịch"
            showLabel
            value={type}
            onChange={(value) => setType(value as JournalTransactionType)}
            options={directionOptions}
          />
        </div>
        <div className="journal-filter-details">
          <JournalField label="Loại tồn">
            <select value={stockType} onChange={(event) => setStockType(event.target.value as JournalStockType)} aria-label="Loại tồn">
              <option value="all">Tất cả loại tồn{useApi ? '' : ` (${allTransactions.length})`}</option>
              <option value="MATERIAL">Vật tư{useApi ? '' : ` (${stockTypeCounts.get('MATERIAL') ?? 0})`}</option>
              <option value="TOOL">Công cụ dụng cụ{useApi ? '' : ` (${stockTypeCounts.get('TOOL') ?? 0})`}</option>
              <option value="RECOVERED">Vật tư thu hồi{useApi ? '' : ` (${stockTypeCounts.get('RECOVERED') ?? 0})`}</option>
            </select>
          </JournalField>
          <JournalField label="Loại nghiệp vụ">
            <select value={operationType} onChange={(event) => setOperationType(event.target.value as JournalOperationType)} aria-label="Loại nghiệp vụ">
              <option value="all">Tất cả nghiệp vụ</option>
              {INBOUND_OPERATION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </JournalField>
          {/* Trạng thái PHIẾU (BA 2026-11-29 lần 2): gồm trạng thái phiếu
              THU HỒI ("Thu hồi") — đồng bộ với Bảng kê phiếu nhập kho
              và Nhật ký hoạt động. Lọc client-side trên `sourceStatus` (BE đã
              trả kèm) -> KHÔNG đụng API/BE. */}
          <JournalField label="Trạng thái phiếu">
            <select value={voucherStatus} onChange={(event) => setVoucherStatus(event.target.value)} aria-label="Trạng thái phiếu">
              <option value="all">Tất cả trạng thái phiếu</option>
              <optgroup label="Phiếu nhập">
                <option value="receipt:DRAFT">Nháp</option>
                <option value="receipt:ORDERED">NCC đã nhận đơn</option>
                <option value="receipt:DELIVERING">Chờ kiểm nhận</option>
                <option value="receipt:CONFIRMED">Đã ghi nhận</option>
                <option value="receipt:CANCELLED">Đã hủy</option>
              </optgroup>
              <optgroup label="Phiếu xuất">
                <option value="issue:DRAFT">Nháp</option>
                <option value="issue:APPROVED">Đã duyệt</option>
                <option value="issue:CONFIRMED">Hoàn thành</option>
                <option value="issue:REJECTED">Đã từ chối</option>
                <option value="issue:CANCELLED">Đã hủy</option>
              </optgroup>
              <optgroup label="Phiếu thu hồi">
                <option value="return:PENDING_PROCESSING">Thu hồi</option>
                <option value="return:COMPLETED">Hoàn thành</option>
                <option value="return:CANCELLED">Đã hủy</option>
              </optgroup>
            </select>
          </JournalField>
          <JournalField label="Mã vật tư">
            <input value={materialCode} onChange={(event) => setMaterialCode(event.target.value)} placeholder="Nhập mã vật tư" aria-label="Mã vật tư" />
          </JournalField>
          <JournalField label="Mã lô" wide>
            <input value={lotCode} onChange={(event) => setLotCode(event.target.value)} placeholder="Chưa quản lý lô" aria-label="Mã lô" />
          </JournalField>
          <JournalField label="Mã công trình / SPCT">
            <input value={projectCode} onChange={(event) => setProjectCode(event.target.value)} placeholder="Nhập mã công trình hoặc SPCT" aria-label="Mã công trình" />
          </JournalField>
          <div className={activeFilterCount ? 'journal-filter-actions journal-filter-actions--active' : 'journal-filter-actions'}>
            <span>{activeFilterCount ? `${activeFilterCount} bộ lọc đang dùng` : 'Chưa áp dụng bộ lọc'}</span>
            <button
              type="button"
              className={activeFilterCount ? 'btn journal-btn-clear' : 'btn btn-secondary'}
              onClick={clearFilters}
              disabled={activeFilterCount === 0}
            >
              Xóa lọc
            </button>
          </div>
        </div>
        {invalidPeriod && <div className="journal-validation" role="alert">Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.</div>}
        {apiLoading && <div className="journal-result-summary">Đang tải nhật ký trực tiếp...</div>}
        {!apiLoading && apiError && <div className="journal-validation" role="alert">{apiError}</div>}
        {!apiLoading && !apiError && (
          <div className="journal-result-summary">
            {            useApi
              ? `Hiển thị ${records.length} / ${apiTotal} dòng đã ghi sổ, mới nhất lên đầu. Dấu “—” là trường chưa có trong nguồn.`
              : `Hiển thị ${records.length} / ${totalLabel} dòng giao dịch mẫu. Dấu “—” là trường chưa có trong dữ liệu nguồn; trạng thái và người ghi chưa được xác nhận.`}
          </div>
        )}
        <DataTable
          headers={['Ngày CT', 'Số CT', 'Chiều', 'Loại nghiệp vụ', 'Diễn giải', 'Mã VT', 'Tên VT', 'ĐVT', 'Mã lô', 'Kho', 'Mã KH / Đối tượng', 'Mã SPCT', 'Mã HĐ', 'Mã BP', 'SL nhập', 'SL xuất', 'Trạng thái']}
          rows={rows}
          emptyMessage={emptyMessage}
        />
        {useApi ? (
          <Pagination count={apiTotal} page={page} totalPages={totalPages} onPageChange={setPage} />
        ) : (
          <Pagination count={records.length} />
        )}
      </section>

      {selectedRecord && (() => {
        // Chi tiết nhật ký dùng đúng mẫu 02-VT như phiếu nhập/xuất:
        // Ant Design Modal rộng 1180 + VoucherPrint02VT — pure UI, KHÔNG đụng API/BE.
        const isOutbound = selectedRecord.transaction.type === 'out';
        const auditParty = selectedRecord.transaction.partner || selectedApi?.partnerCode || undefined;
        // Người lập phiếu = HỌ tên tài khoản đăng nhập (không hiện id thô).
        const creatorLabel = accountName || '—';
        const auditDescription = selectedApi?.description ?? selectedRecord.transaction.description;
        const closeDetail = () => { setSelectedRecord(null); setSelectedApi(null); };
        // BA 2026-11-27: badge trạng thái trong modal dùng CHUNG hàm ánh xạ với
        // cột "Trạng thái" của bảng -> không còn nhãn chung "Đã ghi sổ".
        const detailStatus = selectedRecord.movement
          ? resolveJournalStatusDisplay({
            sourceType: selectedRecord.movement.sourceType,
            sourceStatus: selectedRecord.movement.sourceStatus,
            hasLot: Boolean(selectedRecord.movement.lotCode || selectedRecord.movement.lotId),
            confirmedBy: selectedRecord.movement.sourceConfirmedBy,
          })
          : null;
        const detailStatusLabel = detailStatus?.label ?? 'Chưa có trạng thái nguồn';
        return (
          <Modal
            title={
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div style={{ lineHeight: 1.3 }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#0e3a62' }}>
                    {isOutbound ? 'Phiếu xuất kho' : 'Phiếu nhập kho'} · {selectedRecord.transaction.voucher}
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: '#6b879e', marginTop: 2 }}>
                    Mẫu in 02-VT — chi tiết dòng nhật ký {useApi ? 'đã ghi sổ' : 'dữ liệu mẫu'}
                  </div>
                </div>
                <Space className="voucher-no-print">
                  <span style={{ padding: '5px 12px', borderRadius: 999, background: useApi ? '#e7f6ee' : '#eef1f4', color: useApi ? '#10815b' : '#64748b', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' }}>
                    {detailStatusLabel}
                  </span>
                  <Button size="small" icon={<PrinterOutlined />} onClick={() => window.print()}>
                    In phiếu
                  </Button>
                </Space>
              </div>
            }
            open={!!selectedRecord}
            onCancel={closeDetail}
            footer={null}
            width={1180}
            centered
            styles={{
              body: {
                maxHeight: '78vh',
                overflowY: 'auto',
                overflowX: 'hidden',
                padding: 16,
                background: '#eef3f8',
              },
            }}
          >
            <style>{`
              @media print {
                body * { visibility: hidden; }
                .voucher-02vt, .voucher-02vt * { visibility: visible; }
                .voucher-02vt { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
                .voucher-no-print { display: none !important; }
              }
            `}</style>
            <div style={{ background: '#fff', borderRadius: 24, padding: 24, boxShadow: '0 1px 6px rgb(15 60 107 / 8%)', overflowX: 'auto' }}>
              <VoucherPrint02VT
                kind={isOutbound ? 'outbound' : 'inbound'}
                documentNumber={selectedRecord.transaction.voucher}
                documentDate={selectedRecord.dateIso}
                partyName={auditParty}
                warehouse={selectedRecord.transaction.warehouse}
                reason={auditDescription || undefined}
                location={selectedRecord.transaction.lotCode || selectedApi?.lotCode || undefined}
                creatorName={creatorLabel}
                lines={[{
                  materialName: selectedRecord.materialName,
                  materialCode: selectedRecord.transaction.materialCode,
                  unit: selectedRecord.unit,
                  quantityOrdered: selectedRecord.transaction.quantity,
                  quantityActual: selectedRecord.transaction.quantity,
                  unitPrice: selectedRecord.transaction.unitPrice,
                  amount: selectedRecord.transaction.amount,
                }]}
              />
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
