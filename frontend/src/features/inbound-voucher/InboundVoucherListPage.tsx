
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { INBOUND_PATH } from './inboundPaths';
import {
  ExclamationOutlined,
  FileExcelOutlined,
  PlusOutlined,
} from '@ant-design/icons';

import {
  Alert,
  Button,
  Card,
  Flex,
  Grid,
  Input,
  Modal,
  Typography,
  message,
} from 'antd';

import ReceiptStats, {
  type ReceiptStat,
} from './ReceiptStats';
import { resolveApiLineDisplayStatus } from './receipt.types';

import ReceiptFilters, {
  type ReceiptFilterValues,
} from './ReceiptFilters';

import ReceiptTable from './ReceiptTable';
import ReceiptDetailModal from './ReceiptDetailModal';
import ReceiptExcelImportModal from './ReceiptExcelImportModal';

import type { ImportedReceipt } from './ReceiptExcelImportModal';

import {
  getReceiptById,
  getReceiptDocuments,
  getSavedReceipts,
  cancelReceipt,
} from './receiptStorage';
import type { SavedReceipt } from './receiptForm.types';
import {
  fetchInboundVouchers,
  fetchInboundVoucher,
  cancelInboundVoucher,
  confirmInboundVoucher,
  transitionInboundVoucher,
  type InboundVoucher,
} from './inboundVoucherApi';
import {
  fetchRecoveryReturn,
  fetchRecoveryReturns,
  cancelRecoveryReturn,
  type RecoveryReturn,
} from './recoveryReturnApi';
import { normalizeRecoveryReturnStatus } from './recoveryReturnStatus';
import { RECOVERY_STATUS_PREFIX } from './ReceiptFilters';

import { mapSavedReceiptsToRows } from './receiptMapper';
import { notifyInventoryChanged, subscribeInventoryChanged } from '../inventory/inventoryRealtime';
import { useStablePolling } from '../notifications/polling';


import type { GoodsReceipt } from './receipt.types';
import {
  useReceiptPermissions,
} from './receiptPermissions';
import { useAuth } from '../auth/AuthContext';
const { TextArea } = Input;

/**
 * Ngày chứng từ hiển thị trong BẢNG KÊ: luôn `DD/MM/YYYY` (ngày-tháng-năm),
 * đồng nhất với mọi dòng phiếu nhập kho (BA 2026-11-30).
 *
 * Lỗi đã sửa: phiếu thu hồi từng gán thẳng `returnDate` dạng `YYYY-MM-DD`
 * vào `documentDate` -> dòng thu hồi hiện `2026-11-30` cạnh các dòng
 * `30/11/2026` của phiếu nhập. `documentDateIso` vẫn giữ ISO để lọc/sort.
 */
function formatDocumentDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

/**
 * So sánh nội dung hai danh sách phiếu nhập (bao gồm cả `lines` lồng nhau).
 *
 * Vì sao cần: poll nền 5s luôn trả về object MỚI từ API nên so sánh tham
 * chiếu luôn thấy "khác" -> `setState` -> React re-render toàn bộ bảng -> giao
 * diện rung/dựt. Chỉ khi nội dung thực sự đổi mới cập nhật state.
 */
function sameVoucherList(a: InboundVoucher[], b: InboundVoucher[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (left.id !== right.id) return false;
    if (left.status !== right.status) return false;
    if (left.version !== right.version) return false;
    if (left.receiptNumber !== right.receiptNumber) return false;
    if (left.confirmedBy !== right.confirmedBy) return false;
    if (left.confirmedAt !== right.confirmedAt) return false;
    if (left.cancelReason !== right.cancelReason) return false;
    if (left.lines.length !== right.lines.length) return false;
    for (let j = 0; j < left.lines.length; j += 1) {
      const l = left.lines[j];
      const r = right.lines[j];
      if (l.materialId !== r.materialId) return false;
      if (Number(l.quantity) !== Number(r.quantity)) return false;
      if ((l.lotCode ?? l.lotId) !== (r.lotCode ?? r.lotId)) return false;
      if (l.unit !== r.unit) return false;
    }
  }
  return true;
}

/**
 * So 2 danh sách phiếu thu hồi (BA 2026-11-29 lần 3).
 *
 * Dùng để poll nền KHÔNG setState thừa (tránh giao diện rung/dựt) — cùng
 * nguyên tắc với `sameReceiptRows`.
 */
function sameRecoveryReturns(
  a: RecoveryReturn[],
  b: RecoveryReturn[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (left.id !== right.id) return false;
    if (left.status !== right.status) return false;
    if (left.returnNumber !== right.returnNumber) return false;
    if (left.returnDate !== right.returnDate) return false;
    if (left.createdAt !== right.createdAt) return false;
    if (left.lines.length !== right.lines.length) return false;
    for (let j = 0; j < left.lines.length; j += 1) {
      const l = left.lines[j];
      const r = right.lines[j];
      if (l.materialCode !== r.materialCode) return false;
      if (Number(l.quantity) !== Number(r.quantity)) return false;
      if ((l.lotCode ?? '') !== (r.lotCode ?? '')) return false;
      if ((l.unit ?? '') !== (r.unit ?? '')) return false;
    }
  }
  return true;
}

/**
 * So sánh 2 số phiếu theo PHẦN SỐ (BA 2026-11-29 lần 3).
 *
 * Vì sao KHÔNG dùng `localeCompare(..., { numeric: true })`:
 *   `Intl.Collator` với `numeric` chỉ coi là số khi toàn bộ chuỗi là chữ số.
 *   Với số phiếu có tiền tố CHỮ ("TH6789", "PNK233542436234324") thì
 *   collation so TỪNG KÝ TỰ -> "TH6789" < "TH12345" (vì '6' < '1') => phiếu
 *   MỚI HƠN lại bị đẩy XUỐNG. Đã kiểm chứng trên trình duyệt:
 *   `('TH6789').localeCompare('TH12345', 'vi', {numeric:true})` === -1.
 *
 * Cách đúng: tách tiền tố chữ + phần số, so số thật (Number) -> TH6789 >
 * TH12345 -> phiếu tạo sau lên trên.
 *
 * @returns <0 nếu `a` nhỏ hơn `b`, >0 nếu `a` lớn hơn `b`, 0 nếu bằng.
 */
function compareDocumentNumbers(a: string, b: string): number {
  const split = (value: string) => {
    const match = /^(\D*)(\d*)(.*)$/.exec(value.trim());
    if (!match) return { prefix: value, number: Number.NaN, suffix: '' };
    return {
      prefix: match[1] ?? '',
      number: match[2] ? Number(match[2]) : Number.NaN,
      suffix: match[3] ?? '',
    };
  };
  const left = split(a);
  const right = split(b);
  // 1. Tiền tố chữ (MH / PNK / TH / PX...) — so thường.
  const prefixCompare = left.prefix.localeCompare(right.prefix);
  if (prefixCompare !== 0) return prefixCompare;
  // 2. Phần số — so SỐ THẬT (6789 > 12345).
  const leftHasNumber = Number.isFinite(left.number);
  const rightHasNumber = Number.isFinite(right.number);
  if (leftHasNumber && rightHasNumber && left.number !== right.number) {
    return left.number - right.number;
  }
  if (leftHasNumber !== rightHasNumber) return leftHasNumber ? 1 : -1;
  // 3. Hậu tố chữ.
  const suffixCompare = left.suffix.localeCompare(right.suffix);
  if (suffixCompare !== 0) return suffixCompare;
  // 4. Chuỗi gốc -> ổn định tuyệt đối.
  return a.localeCompare(b);
}

/** So sánh nội dung hai danh sách dòng bảng kê (dữ liệu hiển thị). */
function sameReceiptRows(a: GoodsReceipt[], b: GoodsReceipt[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (left.id !== right.id) return false;
    if (left.status !== right.status) return false;
    if (left.lifecycleStatus !== right.lifecycleStatus) return false;
    // Trạng thái phiếu thu hồi -> badge TRẠNG THÁI đổi theo -> phải so sánh
    // để poll nền không bỏ sót thay đổi trạng thái (chống dựt/dựt).
    if (left.recoveryStatus !== right.recoveryStatus) return false;
    if (left.documentNumber !== right.documentNumber) return false;
    if (left.confirmedBy !== right.confirmedBy) return false;
    if (left.quantity !== right.quantity) return false;
    if (left.materialCode !== right.materialCode) return false;
    if (left.lotCode !== right.lotCode) return false;
    // Mốc tạo phiếu -> quyết định thứ tự hiển thị -> poll phải nhận biết.
    if (left.createdAt !== right.createdAt) return false;
  }
  return true;
}

export default function InboundVoucherListPage() {
  const navigate = useNavigate();
  const createPath = `${INBOUND_PATH}/create`;

  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [messageApi, contextHolder] =
    message.useMessage();

  // ==========================================
  // 1. DANH SÁCH PHIẾU
  // ==========================================

  const [savedRows, setSavedRows] = useState<
    GoodsReceipt[]
  >([]);
  const [apiVouchers, setApiVouchers] = useState<InboundVoucher[]>([]);
  /**
   * PHIẾU THU HỒI đã tải (BA 2026-11-29 lần 3).
   *
   * Giữ riêng để modal "Xem" nhận diện được phiếu thu hồi (id nằm ở bảng
   * `material_returns`) và mở đúng nội dung thay vì gọi nhầm
   * `GET /inbound-vouchers/:id` (luôn 404 với id này).
   */
  const [recoveryReturns, setRecoveryReturns] = useState<RecoveryReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  // BUG-R17-01: chi 401/403/503/mat mang moi duoc roi ve du lieu mau/local,
  // va khi do PHAI hien bieu ngu. API tra rong (200 + items: []) la trang thai
  // rong hop le, khong fallback.
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  // So sánh nội dung để tránh re-render thừa khi poll nền trả về dữ liệu y hệt.
  // Xem `frontend/src/features/notifications/polling.ts` (ghi chú về lỗi dựt).
  const apiVouchersRef = useRef<InboundVoucher[]>([]);
  const savedRowsRef = useRef<GoodsReceipt[]>([]);

  const [selectedReceiptId, setSelectedReceiptId] =
    useState<string | null>(null);

  // ==========================================
  // 2. HỦY PHIẾU
  // ==========================================

  const [cancelReceiptId, setCancelReceiptId] =
    useState<string | null>(null);

  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] =
    useState(false);

  // ==========================================
  // 3. BỘ LỌC
  // ==========================================

  const [filters, setFilters] =
    useState<ReceiptFilterValues>({
      search: '',
      status: undefined,
      recoveryStatus: undefined,
      materialGroup: undefined,
      supplier: undefined,
      warehouse: undefined,
      fromDate: undefined,
      toDate: undefined,
    });

  // ==========================================
  // 4. IMPORT EXCEL
  // ==========================================

  const fileInputRef =
    useRef<HTMLInputElement>(null);

  const [importModalOpen, setImportModalOpen] =
    useState(false);

  const [selectedExcelFile, setSelectedExcelFile] =
    useState<File | null>(null);

  const handleOpenFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleExcelFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];

    // Cho phép chọn lại cùng một file.
    event.target.value = '';

    if (!file) return;

    if (!/\.xlsx$/i.test(file.name)) {
      messageApi.warning(
        'Vui lòng chọn file Excel định dạng .xlsx',
      );
      return;
    }

    setSelectedExcelFile(file);
    setImportModalOpen(true);
  };

  const handleCloseImport = () => {
    setImportModalOpen(false);
    setSelectedExcelFile(null);
  };

  const handleImportReceipt = (
    receipt: ImportedReceipt,
  ) => {
    handleCloseImport();

    navigate(createPath, {
      state: {
        importedReceipt: receipt,
      },
    });
  };

  const permissions = useReceiptPermissions();
  const { user } = useAuth();
  // KTT (journal:cancel): hủy mọi trạng thái — DRAFT hủy trực tiếp,
  // CONFIRMED đã ghi sổ vẫn hủy được (backend tự đảo tồn bằng REVERSE_IN).
  // KHO (inbound:manage, không có journal:cancel) chỉ hủy DRAFT do mình tạo.
  const canCancelAny = user?.permissions?.includes('journal:cancel') ?? false;
  // ==========================================
  // 5. TẢI DỮ LIỆU: API THẬT -> FALLBACK LOCAL
  // BA UC04/UC05 + authorization-matrix: bảng kê thuộc journal:view.
  // Có journal:view thì gọi GET /api/v1/inbound-vouchers; lỗi thì rơi về
  // localStorage/mock để vẫn thao tác được.
  // ==========================================

  const mapApiToRows = (items: InboundVoucher[]): GoodsReceipt[] => {
    return items.flatMap((v) =>
      v.lines.map((line, index) => ({
        id: `${v.id}-${index}`,
        receiptId: v.id,
        createdById: v.createdBy,
        documentNumber: v.receiptNumber || v.id.slice(0, 8).toUpperCase(),
        documentDate: formatDocumentDate(v.receivedDate),
        documentDateIso: v.receivedDate,
        // Thời điểm TẠO phiếu nhập -> khóa ưu tiên khi sort "mới nhất lên đầu".
        createdAt: v.createdAt,
        inboundParty: v.supplierName ? `${v.supplierCode ?? v.supplierId} · ${v.supplierName}` : (v.supplierCode ?? v.supplierId),
        materialCode: line.materialId,
        materialName: line.materialName || line.materialId,
        lotCode: line.lotCode || line.lotId,
        materialGroup: '',
        quantity: Number(line.quantity),
        unit: line.unit ?? '',
        warehouseCode: v.warehouseCode ?? v.warehouseId,
        receiptType: 'Mua hàng',
        confirmedBy: v.confirmedBy ?? null,
        // 4 nhãn hiển thị: CONFIRMED đủ lô + người xác nhận => Hoàn thành, thiếu => Đã ghi nhận.
        // BE vẫn chỉ có DRAFT/CONFIRMED/CANCELLED, không thêm status mới.
        status: resolveApiLineDisplayStatus(v.status, {
          hasLot: Boolean(line.lotCode || line.lotId),
          confirmedBy: v.confirmedBy,
        }),
        // Trạng thái vòng đời thô để hiển thị nhãn đúng quy trình NCC.
        lifecycleStatus: v.status,
      })),
    );
  };

  /**
   * Sắp xếp dòng bảng kê: MỚI NHẤT LÊN TRÊN (BA 2026-11-29 lần 3).
   *
   * Vì sao cần sort lại (sửa lỗi "phiếu thu hồi tạo mới bị đẩy xuống"):
   *   Bảng kê gộp **2 nguồn API**: `GET /inbound-vouchers` (phiếu nhập) và
   *   `GET /recovery/returns` (phiếu thu hồi). Trước đây code nối thẳng
   *   `[...apiRows, ...recoveryRows]` -> mọi phiếu thu hồi **luôn nằm sau**
   *   toàn bộ phiếu nhập, dù phiếu thu hồi vừa tạo (mới nhất) thì sai thứ tự.
   *   Nay sort CHUNG theo ngày + thứ tự tạo -> phiếu mới nhất luôn lên đầu,
   *   đồng bộ với Nhật Ký Nhập – Xuất (BE sort `documentDate` + `sequence`).
   *
   * Ổn định (không random): khi cùng ngày + cùng thứ tự -> so `documentNumber`
   * rồi `id` để thứ tự KHÔNG nhảy giữa 2 lần render (tránh giao diện rung).
   */
  const sortRowsByNewest = (rows: GoodsReceipt[]): GoodsReceipt[] =>
    [...rows].sort((a, b) => {
      // 0. ƯU TIÊN CAO NHẤT: thời điểm TẠO phiếu (ISO-8601) -> phiếu tạo
      //    SAU lên trên. Đây là mốc duy nhất phản ánh đúng "cái mới" vì
      //    `documentDateIso` chỉ là ngày nghiệp vụ (nhiều phiếu cùng ngày)
      //    và số phiếu KHÔNG theo thứ tự tạo (TH6789 tạo sau TH12345 nhưng
      //    6789 < 12345). CHỈ so được khi CẢ HAI dòng đều có mốc tạo —
      //    dòng thiếu mốc (dữ liệu cũ / phiếu nhập ngoài hệ thống) vẫn
      //    phải hiển thị, không được đẩy xuống cuối bảng.
      const aCreated = a.createdAt ?? '';
      const bCreated = b.createdAt ?? '';
      if (aCreated && bCreated && aCreated !== bCreated) {
        return bCreated.localeCompare(aCreated);
      }
      // 1. Ngày chứng từ: mới hơn lên trước (ISO `YYYY-MM-DD` so sánh chuỗi).
      const dateCompare = (b.documentDateIso ?? '').localeCompare(
        a.documentDateIso ?? '',
      );
      if (dateCompare !== 0) return dateCompare;
      // 2. Cùng ngày -> số phiếu tự tăng lớn hơn lên trước (TH9 > TH8).
      //    `compareDocumentNumbers(a, b)` > 0 nghĩa là `a` LỚN hơn `b`; muốn
      //    số lớn lên TRƯỚC (giảm dần) -> trả về dấu ÂM của phép so sánh.
      const numberCompare = compareDocumentNumbers(
        a.documentNumber ?? '',
        b.documentNumber ?? '',
      );
      if (numberCompare !== 0) return -numberCompare;
      // 3. Vẫn bằng -> so `id` để thứ tự ổn định.
      return (a.id ?? '').localeCompare(b.id ?? '');
    });

  /**
   * PHIẾU THU HỒI -> dòng bảng kê (BA 2026-11-29 lần 2).
   *
   * Vật tư thu hồi về kho THUHOI từ CÔNG TRÌNH không phải phiếu nhập kho
   * (`material_returns`, khác `goods_receipt_notes`). Nhưng kế toán cần
   * thấy chúng ở CÙNG bảng kê để đối chiếu tồn kho thu hồi.
   *
   * - Đối tượng nhập = MÃ SPCT (công trình) -> dùng cột "Mã KH / Đối tượng".
   * - Trạng thái = `material_returns.status` -> cột TRẠNG THÁI hiển thị
   *   "Thu hồi" / "Hoàn thành" / "Đã hủy" (nguồn sự thật chung).
   * - `receiptType` = 'Thu hồi' -> phân biệt trong bộ lọc.
   */
  const mapRecoveryReturnsToRows = (items: RecoveryReturn[]): GoodsReceipt[] =>
    items.flatMap((r) =>
      r.lines.map((line, index) => ({
        id: `${r.id}-${index}`,
        receiptId: r.id,
        documentNumber: r.returnNumber || r.id.slice(0, 8).toUpperCase(),
        documentDate: formatDocumentDate(r.returnDate),
        documentDateIso: r.returnDate,
        // Thời điểm TẠO phiếu (BA 2026-11-29 lần 3) -> khóa ưu tiên khi sort
        // "mới nhất lên đầu". Không có thì sort rơi về ngày + số phiếu.
        createdAt: r.createdAt,
        // Phiếu thu hồi đến TỪ CÔNG TRÌNH -> đối tượng nhập là Mã SPCT.
        inboundParty: r.projectCode
          ? `${r.projectCode}${r.projectName ? ` · ${r.projectName}` : ''}`
          : (r.warehouseName ?? 'Kho thu hồi'),
        materialCode: line.materialCode,
        materialName: line.materialName || line.materialCode,
        lotCode: line.lotCode,
        materialGroup: '',
        quantity: Number(line.quantity ?? 0),
        unit: line.unit ?? '',
        warehouseCode: r.warehouseCode ?? 'THUHOI',
        receiptType: 'Thu hồi',
        confirmedBy: null,
        // Phiếu thu hồi đã ghi tồn ngay khi tạo. SAU KHI HỦY phải hiện
        // `status: 'cancelled'` như mọi phiếu nhập khác — nếu vẫn 'recorded'
        // thì bảng kê lọc/hành xử sai và phiếu trông như biến mất.
        status: r.status === 'CANCELLED' ? 'cancelled' : 'recorded',
        // Trạng thái thô của phiếu thu hồi -> ReceiptStatusTag hiển thị nhãn
        // đúng ("Thu hồi" / "Hoàn thành" / "Đã hủy").
        recoveryStatus: r.status,
      })),
    );

  const mapApiVoucherToSavedReceipt = (v: InboundVoucher): SavedReceipt => ({
    id: v.id,
    documentNumber:
      v.receiptNumber ||
      v.id.slice(0, 8).toUpperCase(),
    documentDate: v.receivedDate,
    inboundParty: v.supplierName ? `${v.supplierCode ?? v.supplierId} · ${v.supplierName}` : (v.supplierCode ?? v.supplierId),
    warehouseCode: v.warehouseCode ?? v.warehouseId,
    receiptType: 'Mua hàng',
    description: v.note ?? '',
    materials: v.lines.map((line) => ({
      materialCode: line.materialId,
      materialName: line.materialName || line.materialId,
      quantity: Number(line.quantity),
      lotCode: line.lotCode || line.lotId,
      unit: line.unit ?? '',
      unitPrice: line.unitPrice !== undefined ? Number(line.unitPrice) : undefined,
      projectCode: v.projectId,
    })),
    status: v.status === 'CONFIRMED' ? 'recorded' : v.status === 'CANCELLED' ? 'cancelled' : 'draft',
    lotCode: (v.lines[0]?.lotCode ?? v.lines[0]?.lotId) ?? null,
    createdAt: v.createdAt ?? `${v.receivedDate}T00:00:00.000Z`,
    createdById: v.createdBy,
    createdByName: v.createdByName,
    confirmedBy: v.confirmedBy,
    confirmedByName: v.confirmedByName,
    confirmedAt: v.confirmedAt,
  });

  /**
   * PHIẾU THU HỒI -> `SavedReceipt` để mở modal "Xem" (BA 2026-11-29 lần 3).
   *
   * Vì sao cần: bảng kê hiển thị CHUNG phiếu nhập kho + phiếu thu hồi. Bấm
   * "Xem" một dòng phiếu thu hồi phải ra ĐÚNG nội dung phiếu thu hồi, cùng
   * mẫu in 02-VT như phiếu nhập kho (đồng bộ trải nghiệm giữa các trang).
   * Trước đây modal gọi `GET /inbound-vouchers/:id` với id của `material_returns`
   * -> 404 -> "Không tìm thấy thông tin chi tiết phiếu nhập".
   */
  const mapRecoveryReturnToSavedReceipt = (r: RecoveryReturn): SavedReceipt => ({
    id: r.id,
    documentNumber: r.returnNumber || r.id.slice(0,  8).toUpperCase(),
    documentDate: formatDocumentDate(r.returnDate),
    // Đối tượng nhập của phiếu thu hồi là CÔNG TRÌNH (Mã SPCT), không phải NCC.
    inboundParty: r.projectCode
      ? `${r.projectCode}${r.projectName ? ` · ${r.projectName}` : ''}`
      : (r.warehouseName ?? 'Kho thu hồi'),
    warehouseCode: r.warehouseCode ?? 'THUHOI',
    receiptType: 'Thu hồi',
    description: r.note ?? '',
    materials: r.lines.map((line) => ({
      materialCode: line.materialCode,
      materialName: line.materialName || line.materialCode,
      quantity: Number(line.quantity ?? 0),
      lotCode: line.lotCode,
      unit: line.unit ?? '',
      projectCode: r.projectCode,
    })),
    // Phiếu thu hồi ghi tồn NGAY khi tạo -> không ở trạng thái nháp.
    status: r.status === 'CANCELLED' ? 'cancelled' : 'recorded',
    // Nhãn trạng thái thô -> modal hiện "Thu hồi" / "Hoàn thành" / "Đã hủy".
    recoveryStatus: r.status,
    lotCode: r.lines[0]?.lotCode ?? null,
    createdAt: r.createdAt ?? `${r.returnDate}T00:00:00.000Z`,
  });

  const isFallbackError = (err: unknown): boolean => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 401 || status === 403 || status === 503) return true;
    // Khong co response: mat mang / loi ket noi.
    if (status === undefined) return true;
    return false;
  };

  const describeFallback = (err: unknown): string => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 401) return 'Phiên đăng nhập hết hạn (401) — đang hiển thị dữ liệu mẫu.';
    if (status === 403) return 'Tài khoản không có quyền xem (403) — đang hiển thị dữ liệu mẫu.';
    if (status === 503) return 'Nguồn dữ liệu chưa sẵn sàng (503) — đang hiển thị dữ liệu mẫu.';
    return 'Mất kết nối máy chủ — đang hiển thị dữ liệu mẫu.';
  };

  const refreshReceipts = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchInboundVouchers(1, 100);
      const apiRows = mapApiToRows(res.items);
      // PHIẾU THU HỒI (BA 2026-11-29 lần 2): gộp vào CÙNG bảng kê để kế toán
      // đối chiếu tồn kho thu hồi. Lỗi riêng của API thu hồi KHÔNG được làm
      // hỏng cả bảng kê phiếu nhập -> bọc try/catch, thiếu quyền thì bỏ trống.
      let recoveryRows: GoodsReceipt[] = [];
      let recoveryItems: RecoveryReturn[] = [];
      try {
        const recoveryPage = await fetchRecoveryReturns(1, 100);
        recoveryItems = recoveryPage.items ?? [];
        recoveryRows = mapRecoveryReturnsToRows(recoveryItems);
      } catch {
        // Không có quyền `recovery:manage` / mất mạng -> bỏ trống nhóm thu hồi.
        recoveryRows = [];
        recoveryItems = [];
      }
      // Bảng kê gộp 3 nguồn: API thật (phiếu nhập) + API thật (phiếu thu hồi) +
      // phiếu local do người dùng tự lưu (offline/401/403/503). Phiếu local là
      // nguồn chưa đồng bộ nên luôn hiển thị kèm, tránh tạo xong trắng danh
      // sách. Dữ liệu mẫu mock chỉ dùng khi mất kết nối, không trộn vào khi
      // API sống.
      let localRows: GoodsReceipt[] = [];
      try {
        localRows = mapSavedReceiptsToRows(getSavedReceipts());
      } catch {
        localRows = [];
      }
      const nextRows = sortRowsByNewest([
        ...apiRows,
        ...recoveryRows,
        ...localRows,
      ]);
      // Chỉ setState khi nội dung THỰC SỰ khác — poll nền 5s không được làm
      // giao diện rung/dựt (xem `polling.ts`).
      if (!sameVoucherList(apiVouchersRef.current, res.items)) {
        apiVouchersRef.current = res.items;
        setApiVouchers(res.items);
      }
      if (!sameReceiptRows(savedRowsRef.current, nextRows)) {
        savedRowsRef.current = nextRows;
        setSavedRows(nextRows);
      }
      // Danh sách phiếu thu hồi -> modal "Xem" nhận diện & mở đúng phiếu.
      setRecoveryReturns((prev) =>
        sameRecoveryReturns(prev, recoveryItems)
          ? prev
          : recoveryItems,
      );
      setFallbackReason(null);
      setLoadError(false);
      return;
    } catch (err) {
      // BUG-R17-01: chi 401/403/503/mat mang moi duoc fallback + PHAI co bieu ngu.
      if (!isFallbackError(err)) {
        setApiVouchers([]);
        setSavedRows([]);
        setFallbackReason(null);
        setLoadError(true);
      } else {
        try {
          setApiVouchers([]);
          setSavedRows(mapSavedReceiptsToRows(getReceiptDocuments()));
          setFallbackReason(describeFallback(err));
          setLoadError(false);
        } catch {
          setApiVouchers([]);
          setSavedRows([]);
          setFallbackReason(null);
          setLoadError(true);
        }
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void refreshReceipts();
  }, []);

  // Realtime nhẹ kế toán <-> NCC: dùng chung kênh wms-inbound-lifecycle
  // (BroadcastChannel cross-tab tức thì + window event cùng-tab) + poll nền.
  //
  // BUG-DỰT-01 (2026-11-28): trước đây dùng `setInterval(..., 5000)` + `focus`
  // /`visibilitychange` **không debounce** -> khi người dùng chuyển tab là một
  // loạt request dồn dập; mỗi vòng poll lại `setState` vô điều kiện với mảng
  // MỚI -> React re-render toàn bộ bảng -> giao diện rung/dựt dù dữ liệu y hệt.
  // Sửa: poll qua `useStablePolling` (chỉ khi tab hiển thị, debounce 800ms,
  // bỏ qua request đang chạy) + so sánh nội dung trước khi `setState`.
  useEffect(() => {
    const unsubscribe = subscribeInventoryChanged(() => {
      void refreshReceipts(true);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  useStablePolling(
    true,
    async () => {
      await refreshReceipts(true);
    },
    () => {
      // Dữ liệu đã được áp dụng bên trong `refreshReceipts` (chỉ setState khi
      // nội dung thực sự khác) -> callback này giữ cho `useStablePolling` có
      // contract `onData` nhất quán với các hook khác.
    },
    { intervalMs: 5000, debounceMs: 800, immediate: false },
  );

  // ==========================================
  // 6. PHIẾU ĐANG XEM (LOCAL -> API LIST -> API DETAIL)
  // BA UC04/UC05: bảng kê gộp 2 nguồn; modal chi tiết phải mở được phiếu API
  // thật (UUID từ backend), không chỉ tra localStorage/mock.
  // ==========================================

  const [selectedApiReceipt, setSelectedApiReceipt] =
    useState<SavedReceipt | null>(null);
  const [selectedLoading, setSelectedLoading] = useState(false);

  useEffect(() => {
    if (!selectedReceiptId) {
      setSelectedApiReceipt(null);
      return;
    }
    if (getReceiptById(selectedReceiptId)) {
      setSelectedApiReceipt(null);
      return;
    }
    // PHIẾU THU HỒI (BA 2026-11-29 lần 3): id của phiếu thu hồi nằm ở
    // bảng `material_returns`, KHÔNG phải `goods_receipt_notes` -> gọi
    // `GET /inbound-vouchers/:id` sẽ luôn 404. Phải nhận diện qua danh sách
    // phiếu thu hồi đã tải và gọi đúng endpoint `GET /recovery/returns/:id`.
    const recovery = recoveryReturns.find((r) => r.id === selectedReceiptId);
    if (recovery) {
      setSelectedApiReceipt(mapRecoveryReturnToSavedReceipt(recovery));
      return;
    }
    const cached = apiVouchers.find((v) => v.id === selectedReceiptId);
    if (cached) {
      setSelectedApiReceipt(mapApiVoucherToSavedReceipt(cached));
      return;
    }
    let cancelled = false;
    setSelectedLoading(true);
    // Chưa biết loại phiếu -> thử phiếu nhập kho trước, nếu 404 thì thử
    // phiếu thu hồi (id có thể tới từ bộ lọc/điều hướng ngoài bảng).
    void fetchInboundVoucher(selectedReceiptId)
      .then((v) => {
        if (!cancelled) setSelectedApiReceipt(mapApiVoucherToSavedReceipt(v));
      })
      .catch(async () => {
        if (cancelled) return;
        try {
          const r = await fetchRecoveryReturn(selectedReceiptId);
          if (!cancelled) setSelectedApiReceipt(mapRecoveryReturnToSavedReceipt(r));
        } catch {
          if (!cancelled) setSelectedApiReceipt(null);
        }
      })
      .finally(() => {
        if (!cancelled) setSelectedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedReceiptId, apiVouchers, recoveryReturns]);

  const selectedReceipt = useMemo(() => {
    if (!selectedReceiptId) return null;

    // Phiếu thu hồi: dòng trong bảng kê đã có đủ thông tin (lines, đối
    // tượng, kho) -> dùng luôn để modal mở ngay, không phụ thuộc network.
    const recoveryRow = savedRows.find(
      (row) => row.receiptId === selectedReceiptId && row.recoveryStatus,
    );
    if (recoveryRow) {
      const recovery = recoveryReturns.find((r) => r.id === selectedReceiptId);
      return recovery
        ? mapRecoveryReturnToSavedReceipt(recovery)
        : selectedApiReceipt;
    }

    return (
      getReceiptById(selectedReceiptId) ?? selectedApiReceipt ?? null
    );
  }, [selectedReceiptId, selectedApiReceipt, savedRows, apiVouchers]);

  // ==========================================
  // 7. PHIẾU ĐANG HỦY
  // ==========================================

  const receiptToCancel = useMemo(() => {
    if (!cancelReceiptId) return null;

    const local = getReceiptById(cancelReceiptId);
    if (local) return local;
    const api = apiVouchers.find((v) => v.id === cancelReceiptId);
    return api ? mapApiVoucherToSavedReceipt(api) : null;
  }, [cancelReceiptId, savedRows, apiVouchers]);

  // ==========================================
  // 8. KẾT HỢP DỮ LIỆU
  // ==========================================

  const allReceipts = useMemo(
    () => savedRows,
    [savedRows],
  );

  const stats: ReceiptStat[] = [
    {key:'total',label:'Dòng dữ liệu',value:savedRows.length.toLocaleString('vi-VN'),color:'var(--primary)'},
    {key:'warehouses',label:'Kho nghiệp vụ',value:String(new Set(savedRows.map(row=>row.warehouseCode).filter(Boolean)).size),color:'#f59e0b'},
    {key:'receiptTypes',label:'Loại nhập',value:String(new Set(savedRows.map(row=>row.receiptType).filter(Boolean)).size),color:'var(--success)'},
    {key:'missingLots',label:'Thiếu mã lô',value:String(getReceiptDocuments().filter(receipt=>!receipt.lotCode).length),color:'#a0aec0'},
  ];

  // ==========================================
  // 9. LỌC DỮ LIỆU
  // ==========================================

  const filteredReceipts = useMemo(() => {
    const keyword = filters.search
      .trim()
      .toLocaleLowerCase('vi');

    return allReceipts.filter((receipt) => {
      const matchesSearch =
        !keyword ||
        [
          receipt.documentNumber,
          receipt.materialCode,
          receipt.materialName,
        ].some((text) =>
          (text ?? '')
            .toLocaleLowerCase('vi')
            .includes(keyword),
        );

      // Trạng thái phiếu thu hồi dùng MÃ RIÊNG (`recovery:<STATUS>`) để không
      // lẫn với trạng thái phiếu nhập kho (BA 2026-11-29 lần 2).
      const isRecoveryFilter = Boolean(
        filters.recoveryStatus?.startsWith(RECOVERY_STATUS_PREFIX),
      );
      const recoveryWanted = isRecoveryFilter
        ? filters.recoveryStatus!.slice(RECOVERY_STATUS_PREFIX.length)
        : null;

      const matchesStatus = recoveryWanted
        ? normalizeRecoveryReturnStatus(receipt.recoveryStatus) === recoveryWanted
        : !filters.status ||
          receipt.status === filters.status ||
          receipt.lifecycleStatus === filters.status;

      const matchesMaterialGroup =
        !filters.materialGroup ||
        receipt.materialGroup ===
          filters.materialGroup;

      const matchesSupplier =
        !filters.supplier ||
        receipt.inboundParty === filters.supplier;

      const matchesWarehouse =
        !filters.warehouse ||
        receipt.warehouseCode === filters.warehouse;

      const matchesPeriod =
        (!filters.fromDate || receipt.documentDateIso >= filters.fromDate) &&
        (!filters.toDate || receipt.documentDateIso <= filters.toDate);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesMaterialGroup &&
        matchesSupplier &&
        matchesWarehouse &&
        matchesPeriod
      );
    });
  }, [filters, allReceipts]);

  const supplierOptions = useMemo(() => Array.from(new Set(
    allReceipts.map((receipt) => receipt.inboundParty).filter(Boolean),
  )).sort().map((value) => ({ value, label: value })), [allReceipts]);

  const warehouseOptions = useMemo(() => Array.from(new Set(
    allReceipts.map((receipt) => receipt.warehouseCode).filter(Boolean),
  )).sort().map((value) => ({ value, label: value })), [allReceipts]);

  // ==========================================
  // 10. MỞ MODAL HỦY (LOCAL + API THẬT)
  // Vòng đời mới (BA 2026-11-22): DRAFT/ORDERED/DELIVERING chưa ghi tồn nên
  // KHO được tự hủy phiếu do mình tạo; CONFIRMED đã ghi sổ vẫn hủy được với
  // KTT (backend tự đảo tồn bằng REVERSE_IN + ghi INBOUND_CANCEL).
  // ==========================================

  // Vòng đời mới (BA 2026-11-30): DRAFT -> ORDERED (Gửi NCC) ->
  // DELIVERING (do NCC bấm "Xác nhận & giao hàng" trên cổng NCC) -> CONFIRMED
  // (kế toán/kho bấm "Xác nhận" 1 lần = nhập kho thành công, ghi tồn ngay).
  // BA quyết định BỎ bước kiểm đếm số lượng: confirm API chỉ cần {version},
  // backend đã dùng quantity gốc của phiếu -> KHÔNG gọi màn hình receiving
  // và KHÔNG gửi thêm field mới (zero API/schema change).
  const handleLifecycle = async (receiptId: string, lifecycleStatus: string) => {
    const api = apiVouchers.find((v) => v.id === receiptId);
    if (!api) {
      messageApi.warning('Phiếu local chưa đồng bộ máy chủ, không chuyển trạng thái vòng đời');
      return;
    }
    const current = (lifecycleStatus || api.status || '').toUpperCase();
    if (current === 'ORDERED') {
      messageApi.info('Đơn đã gửi NCC — chờ NCC xác nhận và bấm "Giao hàng" trên cổng NCC, kho không bấm hộ');
      return;
    }
    if (current === 'DELIVERING') {
      if (!permissions.canConfirm) {
        messageApi.warning('Bạn không có quyền xác nhận nhập kho');
        return;
      }
      try {
        await confirmInboundVoucher(api.id, api.version);
        messageApi.success('Nhập kho thành công — hàng đã tự ghi tăng tồn');
        notifyInventoryChanged();
        await refreshReceipts();
      } catch (err) {
        const resp = (err as { response?: { status?: number; data?: { message?: unknown; code?: string } } })?.response;
        const rawMsg = resp?.data?.message;
        const msg = Array.isArray(rawMsg) ? rawMsg.join('; ') : (rawMsg as string | undefined);
        messageApi.error(msg || 'Không thể xác nhận nhập kho');
      }
      return;
    }
    const target = current === 'DRAFT' ? 'ORDERED' : null;
    if (!target) {
      messageApi.warning('Phiếu đã kết thúc vòng đời, không chuyển tiếp được');
      return;
    }
    if (!permissions.canCreate && !permissions.canConfirm) {
      messageApi.warning('Bạn không có quyền chuyển trạng thái phiếu');
      return;
    }
    try {
      await transitionInboundVoucher(api.id, api.version, target as 'ORDERED');
      messageApi.success('Đã gửi đơn cho NCC — NCC xác nhận nhận đơn');
      notifyInventoryChanged('supplier-order-changed');
      await refreshReceipts();
    } catch (err) {
      const resp = (err as { response?: { status?: number; data?: { message?: unknown; code?: string } } })?.response;
      const rawMsg = resp?.data?.message;
      const msg = Array.isArray(rawMsg) ? rawMsg.join('; ') : (rawMsg as string | undefined);
      messageApi.error(msg || 'Không chuyển được trạng thái phiếu');
    }
  };

  const handleOpenCancel = (receiptId: string) => {
    // BA 2026-11-30: phiếu thu hồi nằm ở `material_returns`, KHÔNG phải
    // `goods_receipt_notes`. Nhận diện theo id trước khi rơi về nhánh phiếu
    // nhập/localStorage (nguyên nhân báo "Phiếu không tồn tại hoặc đã bị hủy").
    const recovery = recoveryReturns.find((r) => r.id === receiptId);
    if (recovery) {
      if (recovery.status === 'CANCELLED') {
        messageApi.warning('Phiếu thu hồi đã hủy');
        return;
      }
      if (!permissions.canCancel) {
        messageApi.warning('Bạn không có quyền hủy phiếu thu hồi');
        return;
      }
      setCancelReason('');
      setCancelReceiptId(receiptId);
      return;
    }
    const api = apiVouchers.find((v) => v.id === receiptId);
    if (api) {
      if (api.status === 'CANCELLED') {
        messageApi.warning('Phiếu đã hủy');
        return;
      }
      // Vòng đời mới (BA 2026-11-22): DRAFT/ORDERED/DELIVERING chưa ghi tồn nên
      // KHO được tự hủy phiếu do mình tạo; CONFIRMED đã ghi sổ chỉ KTT hủy
      // (backend tự đảo tồn bằng REVERSE_IN). Backend kiểm tra cuối cùng.
      if (!canCancelAny) {
        if (api.status !== 'DRAFT' && api.status !== 'ORDERED' && api.status !== 'DELIVERING') {
          messageApi.warning(
            'Phiếu đã ghi sổ, không thể hủy trực tiếp. Hãy liên hệ Kế toán tổng hợp.',
          );
          return;
        }
        if (api.createdBy !== user?.id) {
          messageApi.warning('Bạn chỉ được hủy phiếu nháp do chính mình tạo');
          return;
        }
      }
      setCancelReason('');
      setCancelReceiptId(receiptId);
      return;
    }
    const receipt = getReceiptById(receiptId);

    if (
      !receipt ||
      receipt.status === 'cancelled'
    ) {
      messageApi.warning(
        'Phiếu không tồn tại hoặc đã bị hủy',
      );
      return;
    }

    setCancelReason('');
    setCancelReceiptId(receiptId);
  };

  // ==========================================
  // 11. ĐÓNG MODAL HỦY
  // ==========================================

  const handleCloseCancel = () => {
    if (isCancelling) return;

    setCancelReceiptId(null);
    setCancelReason('');
  };

  // ==========================================
  // 12. XÁC NHẬN HỦY PHIẾU
  // ==========================================

  const handleConfirmCancel = async () => {
    if (
      !permissions.canCancel ||
      !cancelReceiptId ||
      !cancelReason.trim()
    ) {
      return;
    }

    setIsCancelling(true);

    try {
      // BA 2026-11-30: hủy phiếu thu hồi qua endpoint RIÊNG — BE đảo bút
      // toán RETURN trong cùng transaction, giữ số chứng từ và ghi audit.
      // Không gọi cancelInboundVoucher (id không tồn tại ở bảng nhập kho).
      const recovery = recoveryReturns.find((r) => r.id === cancelReceiptId);
      if (recovery) {
        try {
          await cancelRecoveryReturn(recovery.id, cancelReason.trim());
        } catch (err) {
          const response = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response;
          const status = response?.status;
          const serverMessage = response?.data?.message;
          if (status === 403) {
            messageApi.warning('Bạn không có quyền hủy phiếu thu hồi');
          } else if (status === 400 || status === 404 || status === 409) {
            messageApi.warning(serverMessage || 'Không thể hủy phiếu thu hồi');
          } else {
            messageApi.error('Không thể hủy phiếu thu hồi');
          }
          return;
        }
        // PHẢI dừng ở đây. Nếu rơi tiếp xuống nhánh phiếu nhập/localStorage,
        // `cancelReceipt` trả false (id thu hồi không có ở localStorage) ->
        // báo "Không thể hủy phiếu nhập kho" DÙ BE ĐÃ HỦY THÀNH CÔNG.
        await refreshReceipts();
        // BA 2026-11-30: nếu kế toán đang lọc "Thu hồi", phiếu vừa đổi sang
        // "Đã hủy" sẽ rời khỏi bộ lọc. Clear CHỈ filter trạng thái thu hồi
        // (giữ lại từ khoá/kho khác) để phiếu VẪN HIỆN trong bảng, ngay dưới
        // nhãn "Đã hủy" — cùng hành vi với hủy phiếu nhập kho.
        if (filters.recoveryStatus) {
          setFilters((prev) => ({ ...prev, recoveryStatus: undefined }));
        }
        notifyInventoryChanged('inbound-changed');
        setCancelReceiptId(null);
        setCancelReason('');
        messageApi.success('Đã hủy phiếu thu hồi, tồn kho đã được đảo lại');
        return;
      }
      const api = apiVouchers.find((v) => v.id === cancelReceiptId);
      if (api) {
        // Phiếu API thật: KTT hủy được cả CONFIRMED (backend tự đảo tồn
        // bằng REVERSE_IN + ghi INBOUND_CANCEL); KHO chỉ DRAFT của mình.
        try {
          await cancelInboundVoucher(api.id, api.version, cancelReason.trim());
        } catch (err) {
          const status = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response?.status;
          const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
          const serverMessage = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
          if (status === 409 || code === 'INBOUND_ALREADY_POSTED' || code === 'INSUFFICIENT_STOCK') {
            messageApi.warning(
              serverMessage ||
                'Không thể hủy: tồn kho không đủ để đảo (vật tư đã xuất đi nơi khác).',
            );
          } else if (status === 403) {
            messageApi.warning('Bạn không có quyền hủy phiếu nhập kho');
          } else {
            messageApi.error('Không thể hủy phiếu nhập kho');
          }
          return;
        }
      } else {
        const success = cancelReceipt(
          cancelReceiptId,
          cancelReason.trim(),
        );

        if (!success) {
          messageApi.error(
            'Không thể hủy phiếu nhập kho',
          );
          return;
        }
      }

      await refreshReceipts();

      notifyInventoryChanged('inbound-changed');
      setCancelReceiptId(null);
      setCancelReason('');

      messageApi.success('Đã hủy phiếu nhập kho thành công');
    } catch {
      messageApi.error(
        'Có lỗi xảy ra khi hủy phiếu nhập kho',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  // ==========================================
  // 13. GIAO DIỆN
  // ==========================================

  return (
    <section className="inbound-page">
      {contextHolder}

      {/* Input chọn file ẩn.
          Nút Import Excel sẽ kích hoạt input này. */}
      {permissions.canImport && <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx"
        onChange={handleExcelFileChange}
        style={{ display: 'none' }}
        aria-label="Chọn file Excel nhập kho"
      />}


      {/* =====================================
          HEADER
      ===================================== */}

      <div
        className="page-head"
        style={{
          display: 'flex',
          flexDirection: isMobile
            ? 'column'
            : 'row',
          justifyContent: 'space-between',
          alignItems: isMobile
            ? 'stretch'
            : 'center',
          gap: 16,
        }}
      >
        {/* Tiêu đề */}
        <div
          className="page-head-main"
          style={{
            minWidth: 0,
            flex: 1,
          }}
        >
          <h1
            className="page-title"
            style={{
              margin: 0,
            }}
          >
            Bảng kê phiếu nhập kho
          </h1>

          <p
            className="page-subtitle inbound-subtitle"
            style={{
              marginBottom: 0,
              marginTop: 6,
            }}
          >
            Kế toán kho xác nhận nhập; Kế toán
            tổng hợp được sửa thông tin phiếu
          </p>
        </div>

        {/* Nhóm nút thao tác */}
        <Flex
          className="inbound-actions"
          align="center"
          gap={10}
          wrap={isMobile ? 'wrap' : 'nowrap'}
          style={{
            flexShrink: 0,
            width: isMobile
              ? '100%'
              : undefined,
          }}
        >
          {/* Tạo phiếu nhập - Chỉ Kế toán kho */}
            {permissions.canCreate && (
              <Button
                type="primary"
                className="inbound-btn inbound-btn-primary"
                icon={<PlusOutlined />}
                onClick={() => navigate(createPath)}
                style={{
                  flex: isMobile ? '1 1 150px' : undefined,
                }}
              >
                Tạo phiếu nhập
              </Button>
            )}

            {/* Import Excel - Chỉ Kế toán kho */}
            {permissions.canImport && (
              <Button
                className="inbound-btn inbound-btn-excel"
                icon={
                  <FileExcelOutlined
                    style={{
                      color: '#16803c',
                      fontSize: 16,
                    }}
                  />
                }
                onClick={handleOpenFilePicker}
                style={{
                  flex: isMobile ? '1 1 130px' : undefined,
                }}
              >
                Import Excel
              </Button>
            )}

        </Flex>
      </div>

      {/* =====================================
          THỐNG KÊ
      ===================================== */}

      <ReceiptStats items={stats} />

      {/* =====================================
          BỘ LỌC VÀ BẢNG KÊ
      ===================================== */}

      <Card
        styles={{
          body: {
            padding: 0,
          },
        }}
        style={{
          marginTop: 16,
        }}
      >
        <div style={{ padding: 14 }}>
          <ReceiptFilters
            value={filters}
            onChange={setFilters}
            supplierOptions={supplierOptions}
            warehouseOptions={warehouseOptions}
          />
        </div>

        {loadError && (
          <Alert type="error" showIcon message="Không đọc được dữ liệu phiếu nhập."
            action={<Button onClick={() => void refreshReceipts()}>Thử lại</Button>} />
        )}
        {fallbackReason && !loadError && (
          <Alert type="warning" showIcon message="Dữ liệu mẫu" description={fallbackReason} style={{ margin: '12px 14px 0' }} />
        )}
        <ReceiptTable
            loading={loading}
            canResumeDraft={permissions.canCreate}
            data={filteredReceipts}
            onView={setSelectedReceiptId}
            onLifecycle={handleLifecycle}
            onEdit={(receiptId) => {
              const localStatus = getReceiptById(receiptId)?.status;
              const apiStatus = apiVouchers.find((v) => v.id === receiptId)?.status;
              const isDraft = localStatus
                ? localStatus === 'draft'
                : apiStatus === 'DRAFT';
              // Chứng từ đã ghi sổ (CONFIRMED/recorded) KHÔNG sửa trực tiếp.
              if (!isDraft) {
                messageApi.warning(
                  'Phiếu đã ghi sổ, không thể sửa trực tiếp. Hãy lập phiếu điều chỉnh.',
                );
                return;
              }
              if (!permissions.canEdit && !permissions.canCreate) {
                messageApi.warning(
                  'Bạn không có quyền sửa phiếu nhập kho',
                );
                return;
              }

              navigate(`${INBOUND_PATH}/${receiptId}/edit`);
            }}
            onCancel={(receiptId) => {
              if (!permissions.canCancel) {
                messageApi.warning(
                  'Bạn không có quyền hủy phiếu nhập kho',
                );
                return;
              }

              handleOpenCancel(receiptId);
            }}
            onAdjust={(receiptId) => {
              if (!permissions.canCreate) {
                messageApi.warning(
                  'Bạn không có quyền lập phiếu điều chỉnh',
                );
                return;
              }
              // PHIẾU THU HỒI (BA 2026-11-29 lần 6): ĐIỀU CHỈNH = SỬA TẠI CHỖ
              // phiếu gốc, GIỮ NGUYÊN số chứng từ (TH12345), KHÔNG lập phiếu
              // mới (TH12347).
              //
              // Vì sao: id nằm ở bảng `material_returns`, KHÔNG có trong
              // `apiVouchers` (phiếu nhập kho) cũng không có trong localStorage
              // -> trước đây rơi xuống nhánh cuối và báo "Không tìm thấy phiếu
              // gốc để điều chỉnh" (dead-end).
              //
              // Lần 5 đã sửa dead-end bằng cách LẬP PHIẾU MỚI (bút toán đỏ) —
              // nhưng BA phản ánh đúng là sai nghiệp vụ: bảng kê lệch với sổ
              // cái, và kế toán không biết phiếu nào còn hiệu lực. Nay mở
              // thẳng form SỬA (route `/:id/edit`) với `recoveryId` để submit
              // gọi `PATCH /recovery/returns/:id` — giữ nguyên số chứng từ.
              const recovery = recoveryReturns.find((r) => r.id === receiptId);
              if (recovery) {
                if (recovery.status === 'CANCELLED') {
                  messageApi.warning('Phiếu thu hồi đã hủy không cần điều chỉnh');
                  return;
                }
                const recoveryNumber =
                  recovery.returnNumber || recovery.id.slice(0, 8).toUpperCase();
                navigate(`${INBOUND_PATH}/${receiptId}/edit`, {
                  state: {
                    // BẢO TOÀN danh tính phiếu thu hồi để form biết:
                    //  - đây là PHIẾU THU HỒI (kho THUHOI) -> bắt buộc Mã SPCT
                    //    + nút "Thu hồi SP công trình", KHÔNG mở luồng mua hàng.
                    //  - đây là CHỈNH SỬA (không phải tạo mới) -> số chứng từ
                    //    giữ nguyên, submit gọi PATCH thay vì POST.
                    recoveryAdjustment: {
                      recoveryId: recovery.id,
                      sourceDocumentNumber: recoveryNumber,
                      returnDate: recovery.returnDate,
                      projectCode: recovery.projectCode,
                      warehouseCode: recovery.warehouseCode ?? 'THUHOI',
                      note: recovery.note,
                      materials: recovery.lines.map((line) => ({
                        materialCode: line.materialCode ?? '',
                        materialName: line.materialName || line.materialCode || '',
                        unit: line.unit ?? '',
                        quantity: Number(line.quantity) || 1,
                        lotCode: line.lotCode,
                        projectCode: recovery.projectCode,
                        condition: line.materialCondition,
                      })),
                    },
                  },
                });
                return;
              }
              const api = apiVouchers.find((v) => v.id === receiptId);
              if (api) {
                if (api.status !== 'CONFIRMED') {
                  messageApi.warning('Chỉ phiếu đã ghi sổ mới cần lập phiếu điều chỉnh');
                  return;
                }
                navigate(createPath, {
                  state: {
                    adjustmentSource: {
                      sourceDocumentNumber: api.receiptNumber || api.id.slice(0, 8).toUpperCase(),
                      inboundParty: api.supplierName
                        ? `${api.supplierCode ?? api.supplierId} · ${api.supplierName}`
                        : api.supplierId,
                      warehouseCode: api.warehouseCode ?? api.warehouseId,
                      description: `Điều chỉnh cho phiếu ${api.receiptNumber || api.id.slice(0, 8).toUpperCase()} đã ghi sổ — nhập số chênh lệch cần bổ sung, không sửa trực tiếp chứng từ gốc.`,
                      materials: api.lines.map((line) => ({
                        materialCode: line.materialId,
                        materialName: line.materialName || line.materialId,
                        unit: line.unit ?? '',
                        quantity: Number(line.quantity) || 1,
                        lotCode: line.lotCode || line.lotId,
                        projectCode: api.projectId,
                      })),
                    },
                  },
                });
                return;
              }
              const local = getReceiptById(receiptId);
              if (!local) {
                messageApi.warning('Không tìm thấy phiếu gốc để điều chỉnh');
                return;
              }
              if (local.status !== 'recorded') {
                messageApi.warning('Chỉ phiếu đã ghi sổ mới cần lập phiếu điều chỉnh');
                return;
              }
              navigate(createPath, {
                state: {
                  adjustmentSource: {
                    sourceDocumentNumber: local.documentNumber,
                    inboundParty: local.inboundParty,
                    warehouseCode: local.warehouseCode,
                    description: `Điều chỉnh cho phiếu ${local.documentNumber} đã ghi sổ — nhập số chênh lệch cần bổ sung, không sửa trực tiếp chứng từ gốc.`,
                    materials: (local.materials ?? []).map((m) => ({
                      materialCode: m.materialCode ?? '',
                      materialName: m.materialName ?? m.materialCode ?? '',
                      unit: m.unit ?? '',
                      quantity: m.quantity ?? 1,
                      unitPrice: m.unitPrice,
                      lotCode: m.lotCode ?? m.supplierLotCode,
                      projectCode: m.projectCode,
                      contractCode: m.contractCode,
                      sourceDocumentCode: m.sourceDocumentCode,
                      counterAccount: m.counterAccount,
                      cost: m.cost,
                      sourceAmount: m.sourceAmount,
                      foreignUnitPrice: m.foreignUnitPrice,
                      foreignAmount: m.foreignAmount,
                      groupName: m.groupName,
                      lineDescription: m.lineDescription,
                    })),
                  },
                },
              });
            }}
            canEdit={permissions.canEdit}
            canCancel={permissions.canCancel}
            canAdjust={permissions.canCreate}
            currentUserId={user?.id}
            currentUserName={user?.fullName || user?.username}
            canCancelAny={canCancelAny}
          />
      </Card>

      {/* =====================================
          MODAL XEM CHI TIẾT
      ===================================== */}

      <ReceiptDetailModal
        open={selectedReceiptId !== null}
        receipt={selectedReceipt}
        loading={selectedLoading}
        onClose={() =>
          setSelectedReceiptId(null)
        }
      />

      {/* =====================================
          MODAL HỦY PHIẾU
      ===================================== */}

      <Modal
        open={cancelReceiptId !== null}
        onCancel={handleCloseCancel}
        footer={null}
        centered
        width={554}
        closable={!isCancelling}
        maskClosable={false}
        destroyOnHidden
        styles={{
          body: {
            padding: '12px 5px 4px',
          },
        }}
      >
        <div>
          {/* Icon cảnh báo */}
          <Flex
            vertical
            align="center"
            style={{
              marginBottom: 20,
              paddingTop: 8,
            }}
          >
            <Flex
              align="center"
              justify="center"
              style={{
                width: 62,
                height: 62,
                borderRadius: '50%',
                background: '#fdebed',
                marginBottom: 18,
              }}
            >
              <ExclamationOutlined
                style={{
                  color: '#ff4d4f',
                  fontSize: 30,
                }}
              />
            </Flex>

            <Typography.Title
              level={4}
              style={{
                margin: 0,
                color: '#405a75',
                fontWeight: 700,
              }}
            >
              Hủy phiếu kho
            </Typography.Title>
          </Flex>

          {/* Thông báo */}
            <Typography.Paragraph
              style={{
                color: '#73849a',
                fontSize: 13,
                textAlign: 'center',
                marginBottom: 24,
              }}
            >
              {canCancelAny ? (
                <>
                  Kế toán tổng hợp được hủy{' '}
                  <strong
                    style={{
                      color: '#263a50',
                    }}
                  >
                    mọi trạng thái
                  </strong>
                  {' '}(kể cả phiếu đã ghi sổ — tồn kho sẽ được đảo và lưu vết
                  vào nhật ký). Bắt buộc nhập lý do hủy.
                </>
              ) : (
                <>
                  Bạn chỉ được hủy phiếu{' '}
                  <strong
                    style={{
                      color: '#263a50',
                    }}
                  >
                    nháp do chính mình tạo
                  </strong>
                  . Phiếu đã ghi sổ hãy liên hệ Kế toán tổng hợp. Thao tác này
                  được lưu vào lịch sử.
                </>
              )}
            </Typography.Paragraph>

          {/* Lý do hủy */}
          <div
            style={{
              marginBottom: 22,
            }}
          >
            <Typography.Text
              strong
              style={{
                display: 'block',
                color: '#506783',
                fontSize: 12,
                marginBottom: 8,
              }}
            >
              Lý do hủy{' '}
              <span
                style={{
                  color: '#ff4d4f',
                }}
              >
                *
              </span>
            </Typography.Text>

            <TextArea
              rows={3}
              value={cancelReason}
              onChange={(event) =>
                setCancelReason(
                  event.target.value,
                )
              }
              placeholder="Bắt buộc nhập lý do hủy phiếu..."
              maxLength={500}
              showCount={false}
              disabled={isCancelling}
              style={{
                borderRadius: 6,
                padding: 12,
                resize: 'vertical',
              }}
            />
          </div>

          {/* Nút thao tác */}
          <Flex
            justify="flex-end"
            align="center"
            gap={10}
          >
            <Button
              size="large"
              onClick={handleCloseCancel}
              disabled={isCancelling}
              style={{
                color: '#405a75',
                fontWeight: 600,
              }}
            >
              Quay lại
            </Button>

            <Button
              type="primary"
              danger
              size="large"
              loading={isCancelling}
              disabled={!cancelReason.trim()}
              onClick={handleConfirmCancel}
              style={{
                fontWeight: 600,
              }}
            >
              Xác nhận hủy
            </Button>
          </Flex>

          {/* Thông tin phiếu đang hủy */}
          {receiptToCancel && (
            <Typography.Text
              type="secondary"
              style={{
                display: 'block',
                textAlign: 'center',
                fontSize: 11,
                marginTop: 16,
              }}
            >
              Số chứng từ:{' '}
              {receiptToCancel.documentNumber}
            </Typography.Text>
          )}
        </div>
      </Modal>

      {/* =====================================
          MODAL IMPORT EXCEL
          QUAN TRỌNG:
          Nằm NGOÀI Modal hủy phiếu.
      ===================================== */}

        {permissions.canImport && <ReceiptExcelImportModal
        open={importModalOpen}
        initialFile={selectedExcelFile}
        onClose={handleCloseImport}
        onImport={handleImportReceipt}
      />}
    </section>
  );
}
