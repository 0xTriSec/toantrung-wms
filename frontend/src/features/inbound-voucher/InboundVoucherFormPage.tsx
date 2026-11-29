import { assignConfirmedLot } from './lotAssignment';

/**
 * ⚠ DEPRECATED — KHÔNG dùng component này ở route mới.
 *
 * `/inbound-voucher/create` và `/inbound-voucher/:id/edit` đã trỏ sang
 * `PurchaseOrderFormPage` (đổi route ở commit 4bbc145 — luồng "đơn mua":
 * DRAFT -> ORDERED -> NCC xác nhận -> kiểm nhận tại kho).
 *
 * File này giữ lại luồng cũ "DRAFT -> CONFIRMED" và CHỈ còn được import
 * bởi test hồi quy. Mọi tính năng mới (VD: kho thu hồi BA 2026-11-29) phải
 * triển khai ở `PurchaseOrderFormPage` — sửa ở đây sẽ KHÔNG có tác dụng.
 *
 * TODO(BA-2026-11-29): gộp/xoá file này khi luồng DRAFT -> CONFIRMED được
 * thay thế hoàn toàn bằng luồng đơn mua.
 */
import { ArrowLeftOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  ConfigProvider,
  Flex,
  Form,
  Grid,
  Result,
  Typography,
  message,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';

import ReceiptGeneralInfo from './ReceiptGeneralInfo';
import ReceiptMaterialList from './ReceiptMaterialList';
import { INBOUND_PATH } from './inboundPaths';
import { newLocalId } from '../../utils/newLocalId';
import { normalizeReceiptType, normalizeCondition, isRecoveryWarehouse } from './receiptTypes';
import { createRecoveryReturn } from './recoveryReturnApi';

import type { ImportedReceipt } from './ReceiptExcelImportModal';
import { useReceiptPermissions } from './receiptPermissions';
import { useAuth } from '../auth/AuthContext';
import { hasPendingQuality, hasFailedQuality } from '../quality-inspection/qualityInspection';
import { recordInboundStock, syncInboundStockAfterEdit } from './inboundStockLedger';

import {
  getReceiptById,
  saveReceipt,
  updateReceipt,
} from './receiptStorage';
import {
  createInboundVoucher,
  confirmInboundVoucher,
  fetchInboundVoucher,
  updateInboundVoucher,
  type InboundApiLine,
  type InboundVoucher,
} from './inboundVoucherApi';
import { notifyInventoryChanged } from '../inventory/inventoryRealtime';

import type {
  ReceiptFormValues,
  ReceiptMaterialFormValue,
  SavedReceipt,
} from './receiptForm.types';

const { Title, Text } = Typography;


interface GoodsReceiptLocationState {
  importedReceipt?: ImportedReceipt;
  /** Phiếu điều chỉnh cho chứng từ đã ghi sổ nhập nhầm: tạo DRAFT mới kế thừa NCC/kho/vật tư. */
  adjustmentSource?: {
    sourceDocumentNumber: string;
    inboundParty: string;
    warehouseCode: string;
    description: string;
    materials: ImportedReceipt['materials'];
  };
}

// Kiểm tra vật tư có đủ thông tin cơ bản hay không.
const isValidMaterial = (
  material: ReceiptMaterialFormValue,
): boolean => {
  return (
    Boolean(material.materialCode?.trim()) &&
    typeof material.quantity === 'number' &&
    material.quantity > 0
  );
};

export default function InboundVoucherFormPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();

  const permissions = useReceiptPermissions();
  const { user } = useAuth();
  const [apiVoucher, setApiVoucher] = useState<InboundVoucher | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  // BUG-K3-EDIT-RACE: fetch effect + load effect cùng chạy sau mount.
  // setApiLoading(true) chưa kịp lan tới load effect trong cùng commit nên
  // load effect thấy apiLoading=false + apiVoucher=null và điều hướng nhầm
  // về danh sách. Cờ apiFetchDone chỉ true khi đã xong (local hoặc API xong).
  const [apiFetchDone, setApiFetchDone] = useState(() => Boolean(!id || getReceiptById(id)));
  const sourceReceipt = id ? getReceiptById(id) : undefined;
  // BA UC02: DRAFT được tiếp tục bởi người tạo (inbound:manage), CONFIRMED
  // đã ghi sổ nên KHÔNG sửa trực tiếp; CANCELLED không sửa. API + local dùng chung luật.
  const effectiveStatus = sourceReceipt?.status ?? (apiVoucher ? (apiVoucher.status === 'CONFIRMED' ? 'recorded' : apiVoucher.status === 'CANCELLED' ? 'cancelled' : 'draft') : undefined);
  const isEditMode = Boolean(id) && effectiveStatus !== 'draft';
  const workingId = useRef(id ?? newLocalId());
  useEffect(() => { workingId.current = id ?? newLocalId(); }, [id]);

  // Nạp phiếu API thật khi id là UUID backend (không có trong local/mock).
  // Giữ đúng luồng DRAFT -> CONFIRMED: DRAFT cho tiếp tục, CONFIRMED chỉ xem/sửa meta.
  useEffect(() => {
    if (!id || getReceiptById(id)) {
      setApiVoucher(null);
      setApiFetchDone(true);
      return;
    }
    let cancelled = false;
    setApiLoading(true);
    setApiFetchDone(false);
    void fetchInboundVoucher(id)
      .then((v) => {
        if (!cancelled) setApiVoucher(v);
      })
      .catch(() => {
        if (!cancelled) setApiVoucher(null);
      })
      .finally(() => {
        if (!cancelled) {
          setApiLoading(false);
          setApiFetchDone(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // ==========================================
  // 1. PHÂN QUYỀN
  // ==========================================

  const canAccessPage = isEditMode
    ? (permissions.canEdit || permissions.canCreate)
    : permissions.canCreate;

  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [form] = Form.useForm<ReceiptFormValues>();
  const [messageApi, contextHolder] = message.useMessage();
  // Kho nhập hiện tại — quyết định nút footer là "Gửi nhà cung cấp" hay
  // "THU HỒI SP CÔNG TRÌNH" (BA 2026-11-29). Dùng useWatch để nút đổi
  // NGAY khi kế toán đổi kho, không cần bấm lại.
  const watchedWarehouseCode = Form.useWatch('warehouseCode', form);
  const isRecoveryWarehouseSelected = isRecoveryWarehouse(watchedWarehouseCode);
  // Chế độ kho thu hồi: 1 nút = ghi nhận xong (BE ghi tồn ngay khi POST).
  const isRecoveryMode = isRecoveryWarehouseSelected;

  // ==========================================
  // 2. NHẬN DỮ LIỆU IMPORT EXCEL
  // ==========================================

  const locationState =
    location.state as GoodsReceiptLocationState | null;

  const importedReceipt = locationState?.importedReceipt;
  const adjustmentSource = !id ? locationState?.adjustmentSource : undefined;

  // ==========================================
  // 3. LOAD DỮ LIỆU KHI SỬA / TIẾP TỤC PHIẾU (LOCAL -> API)
  // BA UC02: DRAFT cho tiếp tục bởi người tạo; CONFIRMED chỉ Kế toán
  // tổng hợp sửa. API UUID không có trong local nên phải nạp qua
  // GET /inbound-vouchers/:id rồi đổ vào form, tránh báo "không tìm thấy".
  // ==========================================

  useEffect(() => {
    if (!id) return;
    const local = getReceiptById(id);
    const apiStatus = apiVoucher ? (apiVoucher.status === 'CONFIRMED' ? 'recorded' : apiVoucher.status === 'CANCELLED' ? 'cancelled' : 'draft') : undefined;
    const canContinueDraft =
      permissions.canEdit ||
      ((local?.status ?? apiStatus) === 'draft' &&
        permissions.canCreate);
    if (!canContinueDraft) return;

    // Ưu tiên local/mock để giữ hành vi cũ (kiểm đếm, chất lượng, mã lô).
    if (local) {
      if (local.status === 'cancelled') {
        messageApi.warning('Phiếu đã hủy không thể chỉnh sửa');
        navigate(INBOUND_PATH, { replace: true });
        return;
      }
      form.setFieldsValue({
        documentNumber: local.documentNumber,
        documentDate: local.documentDate ? dayjs(local.documentDate) : dayjs(),
        inboundParty: local.inboundParty,
        warehouseCode: local.warehouseCode,
        // Phiếu nháp cũ có thể còn loại nhập đã bỏ ("recovered"/"return") —
        // chuẩn hóa về loại hợp lệ để dropdown không hiển thị giá trị lạ.
        receiptType: normalizeReceiptType(local.receiptType),
        description: local.description,
        condition: normalizeCondition(local.condition),
        conditionNote: local.conditionNote,
        // Phiếu kho thu hồi: Mã SPCT nằm ở cột Mã công trình của dòng vật tư.
        recoveryProjectCode: (local.materials ?? [])
          .map((m) => m.projectCode?.trim())
          .find(Boolean),
        materials: local.materials?.length > 0 ? local.materials : [{}],
      });
      return;
    }

    // Phiếu API thật: chờ nạp xong mới đổ form.
    if (!apiFetchDone || apiLoading) return;
    if (!apiVoucher) {
      // Chưa nạp được (404/offline) mới báo lỗi, tránh giật khi vừa vào trang.
      if (id) {
        messageApi.error('Không tìm thấy phiếu nhập kho cần sửa');
        navigate(INBOUND_PATH, { replace: true });
      }
      return;
    }
    if (apiVoucher.status !== 'DRAFT') {
      messageApi.warning(
        apiVoucher.status === 'CANCELLED'
          ? 'Phiếu đã hủy, không thể chỉnh sửa'
          : 'Phiếu đã ghi sổ, không thể sửa trực tiếp. Hãy lập phiếu điều chỉnh.',
      );
      navigate(INBOUND_PATH, { replace: true });
      return;
    }
    form.setFieldsValue({
      documentNumber:
        apiVoucher.receiptNumber ??
        apiVoucher.id.slice(0, 8).toUpperCase(),
      documentDate: apiVoucher.receivedDate ? dayjs(apiVoucher.receivedDate) : dayjs(),
      inboundParty: apiVoucher.supplierName ? `${apiVoucher.supplierCode ?? apiVoucher.supplierId} · ${apiVoucher.supplierName}` : (apiVoucher.supplierCode ?? apiVoucher.supplierId),
      warehouseCode: apiVoucher.warehouseCode ?? apiVoucher.warehouseId,
      receiptType: 'Mua hàng',
      description: apiVoucher.note ?? '',
      materials:
        apiVoucher.lines.length > 0
          ? apiVoucher.lines.map((line: InboundApiLine) => ({
              materialCode: line.materialId,
              materialName: line.materialName || line.materialId,
              quantity: Number(line.quantity),
              // Phiếu DRAFT từ API chưa có kiểm đếm/chất lượng nên để trống
              // để luồng "tiếp tục" bắt buộc đếm + QC như phiếu local.
              countedQuantity: undefined,
              qualityResult: 'pending' as const,
              lotCode: line.lotCode || line.lotId,
              unit: line.unit ?? '',
              projectCode: apiVoucher.projectId,
            }))
          : [{}],
    });
  }, [
    id,
    apiVoucher,
    apiLoading,
    apiFetchDone,
    sourceReceipt,
    form,
    navigate,
    messageApi,
    permissions.canEdit,
    permissions.canCreate,
  ]);

  // ==========================================
  // 4. ĐỔ DỮ LIỆU EXCEL VÀO FORM
  // ==========================================

  useEffect(() => {
    // Không ghi đè dữ liệu khi sửa phiếu.
    if (
      id ||
      isEditMode ||
      !permissions.canCreate ||
      (!importedReceipt && !adjustmentSource)
    ) {
      return;
    }

    // Phiếu điều chỉnh cho chứng từ đã ghi sổ nhập nhầm: kế thừa NCC/kho/vật tư,
    // số CT để trống để BE cấp/sinh mới, diễn giải ghi rõ phiếu gốc để truy vết.
    // Số lượng giữ nguyên để KTT sửa thành số chênh lệch cần bổ sung rồi xác nhận.
    if (adjustmentSource && !importedReceipt) {
      form.setFieldsValue({
        documentNumber: undefined as unknown as string,
        documentDate: dayjs(),
        inboundParty: adjustmentSource.inboundParty,
        warehouseCode: adjustmentSource.warehouseCode,
        receiptType: undefined,
        description: adjustmentSource.description,
        materials: adjustmentSource.materials.map(
          (material) => ({
            materialCode: material.materialCode,
            materialName: material.materialName,
            unit: material.unit,
            quantity: material.quantity,
            unitPrice: material.unitPrice,
            projectCode: material.projectCode,
            contractCode: material.contractCode,
            sourceDocumentCode: material.sourceDocumentCode,
            counterAccount: material.counterAccount,
            cost: material.cost,
            sourceAmount: material.sourceAmount,
            foreignUnitPrice: material.foreignUnitPrice,
            foreignAmount: material.foreignAmount,
            groupName: material.groupName,
            lineDescription: material.lineDescription,
            supplierLotCode: material.lotCode,
            countedQuantity: undefined,
            qualityResult: 'pending' as const,
          }),
        ),
      });
      return;
    }

    form.setFieldsValue({
      documentNumber: importedReceipt!.documentNumber,

      documentDate: importedReceipt!.documentDate
        ? dayjs(importedReceipt!.documentDate)
        : dayjs(),

      inboundParty: importedReceipt!.inboundParty,
      warehouseCode: importedReceipt!.warehouseCode,
      receiptType: /^MH/i.test(importedReceipt!.documentNumber) ? 'purchase' : undefined,
      description: importedReceipt!.description,

      materials: importedReceipt!.materials.map(
        (material) => ({
          materialCode: material.materialCode,
          materialName: material.materialName,
          unit: material.unit,

          // Số lượng từ Excel được xem là
          // số lượng trên phiếu giao hàng.
          quantity: material.quantity,

          unitPrice: material.unitPrice,
          projectCode: material.projectCode,
          contractCode: material.contractCode,
          sourceDocumentCode: material.sourceDocumentCode,
          counterAccount: material.counterAccount,
          cost: material.cost,
          sourceAmount: material.sourceAmount,
          foreignUnitPrice: material.foreignUnitPrice,
          foreignAmount: material.foreignAmount,
          groupName: material.groupName,
          lineDescription: material.lineDescription,
          supplierLotCode: material.lotCode,

          // Chưa tự đánh dấu kiểm đếm đủ
          // hoặc chất lượng đạt sau khi import.
          countedQuantity: undefined,
          qualityResult: 'pending' as const,
        }),
      ),
    });
  }, [
    isEditMode,
    importedReceipt,
    adjustmentSource,
    form,
    permissions.canCreate,
  ]);

  // ==========================================
  // 5. QUAY VỀ BẢNG KÊ
  // ==========================================

  const handleClose = () => {
    navigate(INBOUND_PATH);
  };

  // ==========================================
  // 6. LƯU NHÁP (API THẬT -> FALLBACK LOCAL)
  // BA UC02: tạo phiếu DRAFT, chưa tăng tồn. DRAFT -> CONFIRMED ở bước xác nhận.
  // ==========================================

  const toApiPayload = (values: ReceiptFormValues) => {
    // Mã danh mục BE chỉ nhận id HOẶC code, không nhận cả cụm "mã · tên".
    // Ô NCC dùng AutoComplete cho gõ tay nên phải tách mã thật trước khi POST,
    // nếu không BE trả 400 INVALID_SUPPLIER dù kho/vật tư đúng.
    const codeOf = (v?: string) => {
      const raw = (v ?? '').trim();
      if (!raw) return '';
      if (raw.includes('·')) return raw.split('·')[0].trim() || raw;
      // Dự phòng người dùng gõ "MÃ - Tên" hoặc "MÃ Tên": lấy token đầu làm mã.
      const first = raw.split(/\s+/)[0]?.trim() ?? '';
      return first || raw;
    };
    const rawProject = (values.materials ?? []).map((m) => m.projectCode?.trim()).find(Boolean);
    // Mã công trình BE kiểm tra tồn tại + đang hoạt động. Text tự do như
    // "admin test" (có dấu cách) chắc chắn không phải mã thật nên không gửi,
    // tránh 400 INVALID_PROJECT oan; projectId là trường tùy chọn.
    const cleanProject = rawProject && !/\s/.test(rawProject) ? rawProject : undefined;
    return {
      receiptNumber: (values.documentNumber ?? '').trim().toUpperCase() || undefined,
      warehouseId: codeOf(values.warehouseCode),
      receivedDate: values.documentDate ? dayjs(values.documentDate).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'),
      supplierId: codeOf(values.inboundParty),
      ...(cleanProject ? { projectId: cleanProject } : {}),
      ...(values.description ? { note: values.description } : {}),
      lines: (values.materials ?? []).filter(isValidMaterial).map((m) => ({
        materialId: (m.materialCode ?? '').trim(),
        ...(m.lotCode?.trim() ? { lotId: m.lotCode.trim() } : {}),
        quantity: String(m.quantity),
      })),
    };
  };

  /**
   * Payload phiếu thu hồi (kho thu hồi) — BA 2026-11-29.
   *
   * KHÁC `toApiPayload`: không có `supplierId` (vật tư thu hồi từ công trình),
   * bắt buộc có `projectId` (Mã SPCT), và dùng `returnDate`/`returnNumber`.
   *
   * Tình trạng vật tư lấy theo TỪNG DÒNG (`line.condition`) — kho thu hồi
   * có thể thu hồi cả vật tư dùng được lẫn vật tư cần sửa/loại bỏ.
   * Nếu dòng không có, dùng tình trạng chung của phiếu, mặc định 'usable'.
   *
   * BE chỉ chấp nhận usable | repair | discard — bộ "Tình trạng" chung của
   * phiếu nhập kho (good/damaged/other) phải được quy đổi sang bộ thu hồi.
   */
  const toRecoveryPayload = (values: ReceiptFormValues) => {
    const codeOf = (v?: string) => {
      const raw = (v ?? '').trim();
      if (!raw) return '';
      if (raw.includes('·')) return raw.split('·')[0].trim() || raw;
      const first = raw.split(/\s+/)[0]?.trim() ?? '';
      return first || raw;
    };
    // Quy đổi tình trạng sang bộ mà BE chấp nhận.
    const toRecoveryCondition = (raw?: string): 'usable' | 'repair' | 'discard' => {
      if (raw === 'usable' || raw === 'repair' || raw === 'discard') return raw;
      if (raw === 'damaged') return 'repair';
      if (raw === 'other') return 'discard';
      return 'usable';
    };
    // Mã công trình lấy từ ô "Mã SPCT (Công trình)" ở thông tin chung.
    // Cột MÃ CÔNG TRÌNH trong bảng vật tư vẫn là nguồn dự phòng.
    const projectCode =
      codeOf(values.recoveryProjectCode) ||
      codeOf((values.materials ?? []).map((m) => m.projectCode).find(Boolean));
    return {
      returnNumber: (values.documentNumber ?? '').trim().toUpperCase() || undefined,
      warehouseId: codeOf(values.warehouseCode),
      returnDate: values.documentDate
        ? dayjs(values.documentDate).format('YYYY-MM-DD')
        : dayjs().format('YYYY-MM-DD'),
      projectId: projectCode,
      ...(values.description ? { note: values.description } : {}),
      lines: (values.materials ?? [])
        .filter(isValidMaterial)
        .map((m) => ({
          materialCode: (m.materialCode ?? '').trim(),
          ...(m.lotCode?.trim() ? { lotCode: m.lotCode.trim() } : {}),
          quantity: String(m.quantity),
          // Tình trạng theo từng dòng; fallback tình trạng chung của phiếu.
          materialCondition: toRecoveryCondition(m.condition ?? values.condition),
        })),
    };
  };

  const describeInboundError = (err: unknown): string => {
    const resp = (err as { response?: { status?: number; data?: { code?: string; message?: unknown } } })?.response;
    const code = resp?.data?.code;
    const rawMsg = resp?.data?.message;
    const msg = Array.isArray(rawMsg) ? rawMsg.join('; ') : (rawMsg as string | undefined);
    if (resp?.status === 401) return 'Phiên đăng nhập hết hạn (401). Hãy đăng nhập lại rồi lưu.';
    if (resp?.status === 403) return 'Tài khoản chưa có quyền ghi phiếu nhập (403, cần inbound:manage).';
    if (resp?.status === 503) return 'Máy chủ chưa sẵn sàng (503). Hãy thử lại sau.';
    if (!resp) return 'Mất kết nối máy chủ. Kiểm tra mạng rồi thử lại.';
    if (code === 'DOCUMENT_EXISTS') {
      return `${msg || 'Số chứng từ đã tồn tại'} (${code}). Hãy đổi số chứng từ khác rồi thử lại.`;
    }
    if (code === 'INVALID_SUPPLIER' || code === 'INVALID_WAREHOUSE' || code === 'INVALID_PROJECT' || code === 'INVALID_MATERIAL' || code === 'INVALID_BATCH' || code === 'INVALID_QUANTITY' || code === 'INVALID_INPUT' || code === 'INVALID_INVENTORY_CONTEXT' || code === 'VALIDATION_ERROR' || code === 'INVALID_RECOVERY_WAREHOUSE') {
      const hint = code === 'INVALID_SUPPLIER'
        ? 'Nhà cung cấp phải chọn trong danh sách, không gõ tay cả cụm tên.'
        : code === 'INVALID_MATERIAL'
          ? 'Vật tư phải chọn trong danh sách từ danh mục.'
          : code === 'INVALID_BATCH'
            ? 'Mã lô mới sẽ được tự tạo theo vật tư + nhà cung cấp; nếu nhập mã đã có thì phải thuộc đúng vật tư đó.'
            : code === 'INVALID_PROJECT'
              ? 'Mã công trình phải để trống hoặc nhập đúng mã đã có trong danh mục.'
              : code === 'INVALID_RECOVERY_WAREHOUSE'
                ? 'Chỉ kho thu hồi mới nhận vật tư thu hồi. Hãy chọn đúng kho (VD: THUHOI).'
                : '';
      return `${msg || 'Dữ liệu không hợp lệ'} (${code}). ${hint}`.trim();
    }
    return msg || `Không lưu được phiếu (mã ${resp.status}).`;
  };

  const isNetworkFallbackError = (err: unknown): boolean => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    return status === 401 || status === 403 || status === 503 || status === undefined;
  };

  const handleSaveDraft = async () => {
    if (!permissions.canSaveDraft) {
      messageApi.warning(
        'Bạn không có quyền lưu phiếu nháp',
      );
      return;
    }
    // Chế độ sửa CONFIRMED dùng nút "Lưu thay đổi", không dùng nút nháp.
    if (isEditMode) {
      messageApi.warning(
        'Phiếu đã xác nhận, vui lòng dùng chức năng sửa',
      );
      return;
    }

    const values = form.getFieldsValue(true);

    // ==========================================
    // KHO THU HỒI — lưu phiếu thu hồi (BA 2026-11-29)
    // Vật tư thu hồi về TỪ CÔNG TRÌNH: dùng POST /recovery/returns,
    // KHÔNG dùng /inbound-vouchers (bắt buộc có NCC ở đó).
    // ==========================================
    if (isRecoveryWarehouse(values.warehouseCode)) {
      const payload = toRecoveryPayload(values);
      if (!payload.projectId) {
        messageApi.warning('Vui lòng nhập mã công trình (Mã SPCT) nguồn gốc của vật tư');
        return;
      }
      if (!payload.lines.length) {
        messageApi.warning('Vui lòng thêm ít nhất một vật tư hợp lệ');
        return;
      }
      try {
        await createRecoveryReturn(payload);
        messageApi.success('Đã lưu phiếu thu hồi về kho thu hồi');
        notifyInventoryChanged('inbound-changed');
        navigate(INBOUND_PATH);
      } catch (err) {
        messageApi.error(describeInboundError(err));
      }
      return;
    }

    // Tiếp tục phiếu DRAFT từ API: PUT thay toàn bộ, tránh POST tạo trùng.
    // BA UC02: DRAFT chưa tăng tồn nên được sửa toàn bộ + version lock.
    if (id && !getReceiptById(id) && apiVoucher) {
      if (apiLoading) {
        messageApi.warning('Phiếu API đang tải, vui lòng thử lại');
        return;
      }
      if (apiVoucher.status !== 'DRAFT') {
        messageApi.warning('Phiếu đã xác nhận và ghi sổ, không thể lưu nháp');
        return;
      }
      try {
        const payload = toApiPayload(values);
        if (!payload.lines.length) {
          messageApi.warning('Vui lòng thêm ít nhất một vật tư hợp lệ');
          return;
        }
        await updateInboundVoucher(id, { ...payload, version: apiVoucher.version });
        messageApi.success('Đã lưu phiếu nhập ở trạng thái nháp');
        navigate(INBOUND_PATH);
        return;
      } catch (err) {
        messageApi.error(describeInboundError(err));
        return;
      }
    }

    // Ưu tiên API thật: POST /api/v1/inbound-vouchers tạo DRAFT.
    try {
      const payload = toApiPayload(values);
      if (payload.lines.length) {
        await createInboundVoucher(payload);
        messageApi.success('Đã lưu phiếu nhập ở trạng thái nháp');
        navigate(INBOUND_PATH);
        return;
      }
    } catch (err) {
      // Lỗi 400 kiểm tra dữ liệu (mã NCC / mã lô / mã công trình / vật tư)
      // phải báo rõ và dừng, không rơi xuống local gây 2 nguồn số liệu.
      if (!isNetworkFallbackError(err)) {
        messageApi.error(describeInboundError(err));
        return;
      }
      // Chỉ rơi xuống local khi mất mạng / 401 / 403 / 503.
    }

    // Tiếp tục phiếu local/mock: chỉ cập nhật local, không POST tạo trùng
    // trên máy chủ (id local khác UUID backend, 2 nguồn độc lập).
    // Chỉ phiếu mới (không id) mới POST tạo DRAFT API.
    if (!id || getReceiptById(id)) {
      const receipt: SavedReceipt = {
        id: workingId.current,

        documentNumber: values.documentNumber ?? '',

        documentDate: values.documentDate
          ? dayjs(values.documentDate).format('YYYY-MM-DD')
          : '',

        inboundParty: values.inboundParty ?? '',
        warehouseCode: values.warehouseCode ?? '',
        receiptType: values.receiptType ?? '',
        description: values.description ?? '',
        condition: values.condition ?? '',
        conditionNote: values.conditionNote ?? '',

        materials: values.materials ?? [],

        status: 'draft',
        lotCode: null,
        createdAt: new Date().toISOString(),
      };

      try {
        const existing = getReceiptById(receipt.id);
        if (existing && existing.status !== 'draft') throw new Error('Phiếu đã được xử lý. Vui lòng tải lại.');
        const next = existing ? { ...existing, ...receipt, createdAt: existing.createdAt } : receipt;
        if (existing) {
          if (!updateReceipt(next)) throw new Error('Không tìm thấy phiếu nháp.');
        } else saveReceipt(next);

        messageApi.success(
          'Đã lưu phiếu nhập ở trạng thái nháp',
        );
      } catch (error) {
        messageApi.error(error instanceof Error ? error.message : 'Không thể lưu phiếu nháp');
      }
      return;
    }
    // Không rơi vào nhánh nào (vd id lạ không thuộc local/API): báo lỗi rõ.
    messageApi.error('Không tìm thấy phiếu nhập kho cần lưu');
  };

  // ==========================================
  // 7. XÁC NHẬN NHẬP KHO
  // ==========================================

  const handleConfirm = async () => {
    if (isEditMode || !permissions.canConfirm) {
      messageApi.warning(
        'Bạn không có quyền xác nhận nhập kho',
      );
      return;
    }

    try {
      const values = await form.validateFields();

      const materials = values.materials ?? [];
      const saved = getReceiptById(workingId.current);
      if (saved && saved.status !== 'draft') {
        messageApi.warning('Phiếu đã được xử lý. Vui lòng tải lại.');
        return;
      }


      // Phải có ít nhất một vật tư.
      if (materials.length === 0) {
        messageApi.warning(
          'Vui lòng thêm ít nhất một vật tư',
        );
        return;
      }

      // Tất cả vật tư phải có mã và số lượng hợp lệ.
      const hasInvalidMaterial = materials.some(
        (material) => !isValidMaterial(material),
      );

      if (hasInvalidMaterial) {
        messageApi.warning(
          'Vui lòng kiểm tra mã vật tư và số lượng',
        );
        return;
      }

      // ======================================
      // KHO THU HỒI — ghi nhận phiếu thu hồi (BA 2026-11-29)
      // BE ghi tồn kho thu hồi ngay khi tạo phiếu (postReturn trong cùng
      // transaction) nên KHÔNG cần bước confirm 2 lần như phiếu nhập kho.
      // ======================================
      if (isRecoveryWarehouse(values.warehouseCode)) {
        const payload = toRecoveryPayload(values);
        if (!payload.projectId) {
          messageApi.warning('Vui lòng nhập mã công trình (Mã SPCT) nguồn gốc của vật tư');
          return;
        }
        if (!payload.lines.length) {
          messageApi.warning('Vui lòng thêm ít nhất một vật tư hợp lệ');
          return;
        }
        try {
          await createRecoveryReturn(payload);
          messageApi.success('Đã ghi nhận phiếu thu hồi về kho thu hồi');
          notifyInventoryChanged('inbound-changed');
          navigate(INBOUND_PATH);
        } catch (err) {
          messageApi.error(describeInboundError(err));
        }
        return;
      }

      // ======================================
      // KIỂM TRA KẾT QUẢ KIỂM ĐẾM
      // ======================================

      const hasMissingCount = materials.some(
        (material) =>
          !Number.isFinite(material.countedQuantity) || (material.countedQuantity ?? -1) < 0,
      );

      if (hasMissingCount) {
        messageApi.warning(
          'Vui lòng kiểm đếm số lượng tất cả vật tư',
        );
        return;
      }

      const hasQuantityDifference = materials.some(
        (material) =>
          material.countedQuantity !== material.quantity,
      );

      if (hasQuantityDifference) {
        messageApi.warning(
          'Có vật tư kiểm đếm thiếu hoặc thừa. Vui lòng xử lý chênh lệch trước khi xác nhận nhập kho.',
        );
        return;
      }

      // ======================================
      // KIỂM TRA CHẤT LƯỢNG
      // ======================================

      if (hasPendingQuality(materials)) {
        messageApi.warning(
          'Vui lòng cập nhật kết quả kiểm tra chất lượng',
        );
        return;
      }

      if (hasFailedQuality(materials)) {
        messageApi.warning(
          'Có vật tư không đạt chất lượng. Vui lòng xử lý trả hàng nhà cung cấp trước khi xác nhận.',
        );
        return;
      }

      const linkedReturns = JSON.parse(localStorage.getItem('wms_supplier_returns') ?? '[]') as Array<{id: string; receiptId: string; status: string}>;
      if (linkedReturns.some(item => item.receiptId === workingId.current &&
          (item.status !== 'completed' || !saved?.appliedReturnIds?.includes(item.id)))) {
        messageApi.warning('Hãy hoàn tất giao bù và xác nhận tiếp nhận trước khi ghi nhận phiếu.');
        return;
      }

      // ======================================
      // KIỂM TRA MÃ LÔ ĐÃ NHẬP
      // ======================================

      const confirmedLot = assignConfirmedLot(materials);

      // ======================================
      // TẠO PHIẾU NHẬP: API THẬT DRAFT -> CONFIRMED, FALLBACK LOCAL
      // BA UC02 + inventory-core-design §Transaction flow:
      // POST /inbound-vouchers tạo DRAFT (chưa tăng tồn),
      // POST /:id/confirm ghi tăng tồn + tự lên nhật ký.
      // ======================================

      const apiPayload = toApiPayload({ ...values, materials: confirmedLot.materials });
      try {
        if (apiPayload.lines.length) {
          // Tiếp tục phiếu DRAFT từ API: PUT đồng bộ dòng mới rồi CONFIRM,
          // tránh POST tạo phiếu trùng. BA UC02: cùng 1 id DRAFT -> CONFIRMED.
          if (id && !getReceiptById(id) && apiVoucher?.status === 'DRAFT') {
            const updated = await updateInboundVoucher(id, { ...apiPayload, version: apiVoucher.version });
            await confirmInboundVoucher(updated.id, updated.version);
            messageApi.success('Xác nhận nhập kho thành công');
            notifyInventoryChanged('inbound-changed');
            navigate(INBOUND_PATH);
            return;
          }
          // Chỉ phiếu mới (không id route) mới POST tạo DRAFT API.
          // Tiếp tục phiếu local/mock (có id local) rơi xuống local bên dưới,
          // không POST để tránh trùng 2 nguồn.
          if (!id) {
            const created = await createInboundVoucher(apiPayload);
            await confirmInboundVoucher(created.id, created.version);
            messageApi.success('Xác nhận nhập kho thành công');
            notifyInventoryChanged('inbound-changed');
            navigate(INBOUND_PATH);
            return;
          }
        }
      } catch (err) {
        // Lỗi 400 kiểm tra dữ liệu phải báo rõ và dừng; chỉ mất mạng /
        // 401 / 403 / 503 mới rơi local. Tránh ghi local trùng khi BE từ chối.
        if (!isNetworkFallbackError(err)) {
          messageApi.error(describeInboundError(err));
          return;
        }
        // Nếu đang tiếp tục phiếu API thật thì không rơi local để tránh
        // 2 nguồn 2 số liệu: báo lỗi để user thử lại thay vì ghi local trùng.
        if (id && !getReceiptById(id) && apiVoucher) {
          messageApi.error('Không thể xác nhận phiếu nhập trên máy chủ');
          return;
        }
      }

      const receipt: SavedReceipt = {
        id: workingId.current,

        documentNumber: values.documentNumber ?? '',

        documentDate: values.documentDate
          ? dayjs(values.documentDate).format('YYYY-MM-DD')
          : '',

        inboundParty: values.inboundParty ?? '',
        warehouseCode: values.warehouseCode ?? '',
        receiptType: values.receiptType ?? '',
        description: values.description ?? '',
        condition: values.condition ?? '',
        conditionNote: values.conditionNote ?? '',

        materials: confirmedLot.materials,

        status: 'recorded',
        confirmedBy: user?.fullName || user?.username || 'Kế toán kho',
        confirmedAt: new Date().toISOString(),
        lotCode: confirmedLot.lotCode,
        createdAt: new Date().toISOString(),
      };

      const existing = getReceiptById(receipt.id);
      if (existing && existing.status !== 'draft') throw new Error('Phiếu đã được xử lý. Vui lòng tải lại.');
      const next = existing ? { ...existing, ...receipt, createdAt: existing.createdAt } : receipt;
      if (existing) {
        if (!updateReceipt(next)) throw new Error('Không tìm thấy phiếu nháp.');
      } else saveReceipt(next);

      recordInboundStock(next);

      messageApi.success(
        'Xác nhận nhập kho thành công',
      );

      navigate(INBOUND_PATH);
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'errorFields' in error
      ) {
        messageApi.warning(
          'Vui lòng kiểm tra các trường bắt buộc',
        );
        return;
      }

      messageApi.error(
        'Không thể xác nhận phiếu nhập',
      );
    }
  };

  // ==========================================
  // 8. CẬP NHẬT PHIẾU NHẬP KHO (LOCAL -> API DRAFT)
  // Backend PUT /:id chỉ cho DRAFT + đúng version; CONFIRMED đã ghi tăng tồn
  // + tự lên nhật ký nên KHÔNG cho sửa (giữ nguyên tắc kế toán: chứng từ đã
  // ghi sổ không sửa trực tiếp, phải lập phiếu điều chỉnh).
  // Quyền: DRAFT được sửa bởi người tạo (inbound:manage); CONFIRMED (nếu mở
  // rộng trong tương lai) mới cần journal:update của Kế toán tổng hợp.
  // ==========================================

  const handleUpdateReceipt = async () => {
    if (!id || (!permissions.canEdit && !permissions.canCreate)) {
      messageApi.warning(
        'Bạn không có quyền sửa phiếu nhập kho',
      );
      return;
    }

    try {
      const values = await form.validateFields();

      const materials = values.materials ?? [];

      if (
        materials.length === 0 ||
        materials.some(
          (material) => !isValidMaterial(material),
        )
      ) {
        messageApi.warning(
          'Vui lòng thêm ít nhất một vật tư hợp lệ',
        );
        return;
      }

      // Phiếu API thật: chỉ DRAFT được PUT thay toàn bộ.
      if (!getReceiptById(id) && (apiVoucher || apiLoading)) {
        if (apiLoading || !apiVoucher) {
          messageApi.warning('Phiếu API đang tải, vui lòng thử lại');
          return;
        }
        if (apiVoucher.status !== 'DRAFT') {
          messageApi.warning(
            'Phiếu đã xác nhận và ghi sổ, chưa hỗ trợ sửa trên máy chủ',
          );
          return;
        }
        try {
          const payload = toApiPayload(values);
          await updateInboundVoucher(id, { ...payload, version: apiVoucher.version });
          messageApi.success('Cập nhật phiếu nhập kho thành công');
          navigate(INBOUND_PATH);
          return;
        } catch (err) {
          messageApi.error(describeInboundError(err));
          return;
        }
      }

      const originalReceipt = getReceiptById(id);

      if (!originalReceipt) {
        messageApi.error(
          'Không tìm thấy phiếu nhập kho cần sửa',
        );
        return;
      }

      if (originalReceipt.status === 'cancelled') {
        messageApi.warning(
          'Phiếu đã hủy không thể chỉnh sửa',
        );
        return;
      }

      // Giữ nguyên ID, trạng thái, mã lô
      // và ngày tạo của phiếu gốc.
      const updatedReceipt: SavedReceipt = {
        ...originalReceipt,

        documentNumber: values.documentNumber ?? '',

        documentDate: values.documentDate
          ? dayjs(values.documentDate).format('YYYY-MM-DD')
          : '',

        inboundParty: values.inboundParty ?? '',
        warehouseCode: values.warehouseCode ?? '',
        receiptType: values.receiptType ?? '',
        description: values.description ?? '',
        condition: values.condition ?? '',
        conditionNote: values.conditionNote ?? '',

        materials: originalReceipt.status === 'recorded' ? originalReceipt.materials : materials,
      };

      const updated = updateReceipt(updatedReceipt);

      if (!updated) {
        messageApi.error(
          'Không thể cập nhật phiếu nhập kho',
        );
        return;
      }

      if (originalReceipt.status === 'recorded') {
        syncInboundStockAfterEdit(originalReceipt, updatedReceipt);
      }

      messageApi.success(
        'Cập nhật phiếu nhập kho thành công',
      );

      navigate(INBOUND_PATH);
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'errorFields' in error
      ) {
        messageApi.warning(
          'Vui lòng kiểm tra các trường bắt buộc',
        );
        return;
      }

      messageApi.error(
        'Có lỗi xảy ra khi cập nhật phiếu nhập kho',
      );
    }
  };

  // ==========================================
  // 9. CHẶN TRUY CẬP KHÔNG ĐÚNG QUYỀN
  // ==========================================

  if (!canAccessPage) {
    return (
      <>
        {contextHolder}

        <Result
          status="403"
          title="Không có quyền truy cập"
          subTitle="Vai trò hiện tại không được phép thực hiện thao tác này."
          extra={
            <Button
              type="primary"
              onClick={() => navigate(INBOUND_PATH)}
            >
              Quay về bảng kê
            </Button>
          }
        />
      </>
    );
  }

  // ==========================================
  // 10. GIAO DIỆN
  // ==========================================

  return (
    <ConfigProvider
      componentSize="middle"
      theme={{
        token: {
          fontSize: 14,
          borderRadius: 10,
          controlHeight: 40,
        },

        components: {
          Card: {
            bodyPadding: 18,
            headerHeight: 48,
          },

          Form: {
            itemMarginBottom: 14,
            labelFontSize: 13.5,
          },

          Table: {
            cellFontSizeSM: 13,
            cellPaddingBlockSM: 9,
            cellPaddingInlineSM: 12,
            headerBg: '#f3f5f8',
            headerColor: '#687789',
          },
        },
      }}
    >
      {contextHolder}

      <Form
        form={form}
        layout="vertical"
        className="inbound-form"
        initialValues={{
          documentDate: dayjs(),
          materials: [{}],
        }}
      >
        <div className="inbound-form-body" style={{ paddingBottom: 96 }}>
          {/* HEADER */}
          <Flex
            className="inbound-form-head page-head"
            align="center"
            gap={10}
            style={{ marginBottom: 14 }}
          >
            <Button
              type="text"
              className="inbound-back-btn"
              icon={<ArrowLeftOutlined />}
              aria-label="Quay lại"
              htmlType="button"
              onClick={handleClose}
            />

            <div className="page-head-main">
              <Title
                level={4}
                className="inbound-form-title"
                style={{
                  margin: 0,
                  fontSize: 20,
                  lineHeight: '26px',
                }}
              >
                {isEditMode
                  ? 'Sửa phiếu nhập kho'
                  : id ? 'Tiếp tục tiếp nhận hàng' : adjustmentSource ? 'Lập phiếu điều chỉnh nhập kho' : 'Tạo phiếu nhập kho'}
              </Title>

              <Text type="secondary" className="inbound-form-subtitle">
                {isEditMode
                  ? 'Chỉnh sửa thông tin chứng từ và danh sách vật tư'
                  : adjustmentSource
                    ? `Điều chỉnh cho phiếu ${adjustmentSource.sourceDocumentNumber} đã ghi sổ — chứng từ gốc giữ nguyên để giữ sổ, phiếu mới ghi số chênh lệch cần bổ sung. Nhập thừa (ghi tăng quá) thì lập thêm phiếu xuất tương ứng.`
                    : importedReceipt
                    ? 'Kiểm tra dữ liệu đã import từ Excel trước khi lưu'
                    : 'Nhập thông tin chứng từ và danh sách vật tư'}
              </Text>
            </div>
          </Flex>

          {/* THÔNG TIN CHUNG */}
          <Card
            title="Thông tin chung"
            className="inbound-glass-card"
            style={{ marginBottom: 16 }}
          >
            <ReceiptGeneralInfo />
          </Card>

          {/* DANH SÁCH VẬT TƯ */}
          <Card title="Tiếp nhận hàng — danh sách vật tư" className="inbound-glass-card inbound-material-card">
            <p className="inbound-material-desc">Ghi nhận chất lượng và số lượng thực nhận. Lưu nháp để tiếp tục xử lý. Kế toán kho nhập mã lô trước khi xác nhận nhập kho.</p>
            <ReceiptMaterialList readOnly={sourceReceipt?.status === 'recorded'} />
          </Card>

          {/* FOOTER */}
          <div
            className="inbound-form-footer"
            style={{
              position: 'sticky',
              bottom: 0,
              zIndex: 10,
              marginTop: 24,
              padding: '16px 0',
            }}
          >
            <Flex
              justify="flex-end"
              gap={12}
              wrap="wrap"
              vertical={isMobile}
            >
              <Button
                className="inbound-btn inbound-btn-ghost"
                htmlType="button"
                onClick={handleClose}
              >
                Đóng
              </Button>

              {isEditMode ? (
                permissions.canEdit && (
                  <Button
                    type="primary"
                    className="inbound-btn inbound-btn-primary"
                    htmlType="button"
                    onClick={handleUpdateReceipt}
                  >
                    Lưu thay đổi
                  </Button>
                )
              ) : isRecoveryMode ? (
                // BA 2026-11-29: kho thu hồi — 1 nút, 1 lần bấm.
                // BE `POST /recovery/returns` ghi tồn kho thu hồi ngay trong
                // cùng transaction nên KHÔNG cần bước "Lưu nháp" rồi
                // "Xác nhận" như phiếu nhập kho thông thường.
                permissions.canConfirm && (
                  <Button
                    type="primary"
                    className="inbound-btn inbound-btn-primary inbound-btn-confirm inbound-btn-recovery"
                    htmlType="button"
                    onClick={handleConfirm}
                  >
                    Thu hồi SP công trình
                  </Button>
                )
              ) : (
                <>
                  {permissions.canSaveDraft && (
                    <Button
                      className="inbound-btn inbound-btn-draft"
                      htmlType="button"
                      onClick={handleSaveDraft}
                    >
                      Lưu nháp
                    </Button>
                  )}

                  {permissions.canConfirm && (
                    <Button
                      type="primary"
                      className="inbound-btn inbound-btn-primary inbound-btn-confirm"
                      htmlType="button"
                      onClick={handleConfirm}
                    >
                      Xác nhận nhập kho
                    </Button>
                  )}
                </>
              )}
            </Flex>
          </div>
        </div>
      </Form>
    </ConfigProvider>
  );
}
