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
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import ReceiptGeneralInfo from './ReceiptGeneralInfo';
import PurchaseMaterialList from './PurchaseMaterialList';
import { INBOUND_PATH } from './inboundPaths';
import { newLocalId } from '../../utils/newLocalId';
import {
  isRecoveryWarehouse,
  normalizeReceiptType,
  RECOVERY_CONDITION_OPTIONS,
} from './receiptTypes';
import { createRecoveryReturn, updateRecoveryReturn } from './recoveryReturnApi';

import type { ImportedReceipt } from './ReceiptExcelImportModal';
import { useReceiptPermissions } from './receiptPermissions';

import { getReceiptById, saveReceipt, updateReceipt } from './receiptStorage';
import {
  createInboundVoucher,
  fetchInboundVoucher,
  transitionInboundVoucher,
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

interface PurchaseLocationState {
  importedReceipt?: ImportedReceipt;
  adjustmentSource?: {
    sourceDocumentNumber: string;
    inboundParty: string;
    warehouseCode: string;
    description: string;
    /**
     * Dòng vật tư kế thừa từ phiếu gốc.
     *
     * Dùng `ReceiptMaterialFormValue[]` (thay vì `ImportedReceipt['materials']`)
     * để giữ thêm `condition` — BẮT BUỘC khi điều chỉnh phiếu thu hồi vì BE
     * `POST /recovery/returns` nhận `materialCondition` (usable/repair/discard)
     * theo từng dòng.
     */
    materials: ReceiptMaterialFormValue[];
    /**
     * Mã công trình (Mã SPCT) của phiếu gốc khi điều chỉnh PHIẾU THU HỒI
     * (BA 2026-11-29 lần 5).
     *
     * Vì sao cần: phiếu thu hồi đã ghi bút toán `RETURN` -> không sửa được,
     * chỉ lập phiếu MỚI ghi chênh lệch. Kho đích vẫn là THUHOI nên form
     * phải mở ở CHẾ ĐỘ THU HỒI (bắt buộc Mã SPCT, nút "Thu hồi SP công
     * trình") — không phải luồng mua hàng (trước đây điều chỉnh phiếu thu hồi
     * rơi vào dead-end "Không tìm thấy phiếu gốc để điều chỉnh").
     */
    recoveryProjectCode?: string;
    /** Cờ: điều chỉnh phiếu thu hồi -> giữ chế độ thu hồi dù form đổi kho. */
    isRecoveryAdjustment?: boolean;
  };
  /**
   * ĐIỀU CHỈNH PHIẾU THU HỒI — SỬA TẠI CHỖ (BA 2026-11-29 lần 6).
   *
   * Vì sao thêm state riêng (thay vì dùng lại `adjustmentSource`):
   *   `adjustmentSource` = LẬP PHIẾU ĐIỀU CHỈNH MỚI (bút toán đỏ) -> số chứng
   *   từ MỚI, gọi `POST /recovery/returns` (tạo phiếu mới).
   *   `recoveryAdjustment` = SỬA PHIẾU THU HỒI ĐANG CÓ -> GIỮ NGUYÊN số chứng
   *   từ, gọi `PATCH /recovery/returns/:id` (sửa tại chỗ).
   *
   * Trộn 2 khái niệm này là nguyên nhân gốc của lỗi BA phản ánh: bấm "Điều
   * chỉnh" phiếu TH12345 lại sinh ra TH12347.
   */
  recoveryAdjustment?: {
    /** Id phiếu thu hồi gốc (`material_returns.id`) — đích của PATCH. */
    recoveryId: string;
    /** Số chứng từ GỐC — giữ nguyên, KHÔNG gợi ý số mới. */
    sourceDocumentNumber: string;
    returnDate: string;
    projectCode?: string;
    warehouseCode: string;
    note?: string;
    materials: ReceiptMaterialFormValue[];
  };
}

const isValidMaterial = (material: ReceiptMaterialFormValue): boolean => {
  return (
    Boolean(material.materialCode?.trim()) &&
    typeof material.quantity === 'number' &&
    material.quantity > 0
  );
};

/**
 * TẠO PHIẾU NHẬP (KẾ TOÁN) — màn hình ĐƠN MUA.
 *
 * Theo định hướng BA 2026-11-22: phiếu nhập kho là 1 hoạt động ĐẶT MUA HÀNG.
 * Kế toán kho tạo phiếu nhập mới ở đây để mua hàng từ NCC, KHÔNG phải phiếu
 * xác nhận đã nhận hàng (các trường tình trạng / số lượng nhận / số lượng kiểm
 * thuộc màn hình kiểm nhận tại kho).
 *
 * Thông tin chung: số chứng từ, ngày, nhà cung cấp, kho nhập, loại nhập, diễn giải.
 * Danh sách vật tư: mã, tên, đơn vị tính, số lượng, đơn giá, thành tiền + tổng tiền.
 * Nút: Lưu nháp + Gửi nhà cung cấp (lưu rồi chuyển DRAFT -> ORDERED trong 1 lần bấm).
 */
export default function PurchaseOrderFormPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();

  const permissions = useReceiptPermissions();
  const [apiVoucher, setApiVoucher] = useState<InboundVoucher | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiFetchDone, setApiFetchDone] = useState(() =>
    Boolean(!id || getReceiptById(id)),
  );
  const sourceReceipt = id ? getReceiptById(id) : undefined;
  const apiLifecycle = apiVoucher ? apiVoucher.status : undefined;
  const effectiveStatus =
    sourceReceipt?.status ??
    (apiLifecycle
      ? apiLifecycle === 'CONFIRMED'
        ? 'recorded'
        : apiLifecycle === 'CANCELLED'
          ? 'cancelled'
          : apiLifecycle === 'DRAFT'
            ? 'draft'
            : apiLifecycle.toLowerCase()
      : undefined);
  // BA 2026-11-22: chỉ DRAFT được sửa nội dung đơn mua. ORDERED/DELIVERING
  // đã gửi NCC thì không sửa trực tiếp.
  const isEditMode = Boolean(id) && effectiveStatus !== 'draft';
  const workingId = useRef(id ?? newLocalId());
  useEffect(() => {
    workingId.current = id ?? newLocalId();
  }, [id]);

  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [form] = Form.useForm<ReceiptFormValues>();
  const [messageApi, contextHolder] = message.useMessage();
  // Gửi NCC ngay từ form (kỹ sư lâu năm: gom hành động chính vào chỗ tạo đơn,
  // bảng kê chỉ còn Xem/Tiếp tục/Kiểm nhận/Hủy nên hết "ma trận").
  const [sending, setSending] = useState(false);

  // ==========================================
  // KHO THU HỒI (BA 2026-11-29)
  // ==========================================
  //
  // Vật tư thu hồi về kho THUHOI đến TỪ CÔNG TRÌNH, không phải từ NCC.
  // Khi kho nhập = kho thu hồi:
  //  - Ẩn "Mã KH / Đối tượng nhập" + "Loại nhập" (ReceiptGeneralInfo tự xử lý
  //    theo `warehouseCode`), hiện "Mã SPCT (Công trình)".
  //  - 1 NÚT duy nhất "Thu hồi SP công trình": 1 lần bấm là ghi nhận xong
  //    (BE `POST /recovery/returns` ghi tồn trong cùng transaction).
  //  - KHÔNG đi qua luồng DRAFT -> ORDERED -> NCC xác nhận.
  //
  // useWatch để nút đổi NGAY khi kế toán đổi kho, không cần bấm lại.
  const watchedWarehouseCode = Form.useWatch('warehouseCode', form);
  const isRecoveryMode = isRecoveryWarehouse(watchedWarehouseCode);

  const locationState = location.state as PurchaseLocationState | null;
  const importedReceipt = locationState?.importedReceipt;
  const adjustmentSource = !id ? locationState?.adjustmentSource : undefined;
  /**
   * ĐIỀU CHỈNH PHIẾU THU HỒI (sửa tại chỗ) — BA 2026-11-29 lần 6.
   *
   * Khác `adjustmentSource`: đây là SỬA phiếu ĐANG CÓ (giữ số chứng từ,
   * submit gọi PATCH) chứ không phải lập phiếu mới (POST).
   */
  const recoveryAdjustment = locationState?.recoveryAdjustment;

  // Nạp phiếu API thật khi id là UUID backend.
  useEffect(() => {
    // BA 2026-11-29 lần 6: id của PHIẾU THU HỒI nằm ở bảng
    // `material_returns`, KHÔNG phải `goods_receipt_notes` -> gọi
    // `GET /inbound-vouchers/:id` sẽ trả 404 (và hiện lỗi giả cho kế toán).
    // Phiếu thu hồi đã có đầy đủ dữ liệu trong `location.state` -> không cần nạp.
    if (recoveryAdjustment) {
      setApiVoucher(null);
      setApiFetchDone(true);
      return;
    }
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
  }, [id, recoveryAdjustment]);

  const canAccessPage = permissions.canCreate;

  // ==========================================
  // LOAD PHIẾU ĐỂ SỬA
  // ==========================================

  useEffect(() => {
    if (!id) return;
    // BA 2026-11-29 lần 6: điều chỉnh PHIẾU THU HỒI không nạp theo `id`
    // từ `GET /inbound-vouchers/:id` (id nằm ở bảng `material_returns` ->
    // API trả 404). Dữ liệu phiếu đã có đầy đủ trong `location.state`.
    //
    // Nếu không chặn ở đây thì effect này báo "Không tìm thấy phiếu nhập kho
    // cần sửa" và ĐIỀU HƯỚNG về bảng kê -> mất form điều chỉnh.
    if (recoveryAdjustment) return;
    const local = getReceiptById(id);
    const apiStatus = apiVoucher
      ? apiVoucher.status === 'CONFIRMED'
        ? 'recorded'
        : apiVoucher.status === 'CANCELLED'
          ? 'cancelled'
          : 'draft'
      : undefined;
    const canContinueDraft =
      permissions.canEdit ||
      ((local?.status ?? apiStatus) === 'draft' && permissions.canCreate);
    if (!canContinueDraft) return;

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
        // Chuẩn hóa loại nhập đã bỏ ("recovered"/"return") về loại hợp lệ.
        receiptType: normalizeReceiptType(local.receiptType),
        description: local.description,
        materials: local.materials?.length > 0 ? local.materials : [{}],
      });
      return;
    }

    if (!apiFetchDone || apiLoading) return;
    if (!apiVoucher) {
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
          : 'Phiếu đã gửi NCC, không thể sửa nội dung đơn mua.',
      );
      navigate(INBOUND_PATH, { replace: true });
      return;
    }
    form.setFieldsValue({
      documentNumber:
        apiVoucher.receiptNumber ?? apiVoucher.id.slice(0, 8).toUpperCase(),
      documentDate: apiVoucher.receivedDate
        ? dayjs(apiVoucher.receivedDate)
        : dayjs(),
      inboundParty: apiVoucher.supplierName
        ? `${apiVoucher.supplierCode ?? apiVoucher.supplierId} · ${apiVoucher.supplierName}`
        : (apiVoucher.supplierCode ?? apiVoucher.supplierId),
      warehouseCode: apiVoucher.warehouseCode ?? apiVoucher.warehouseId,
      receiptType: 'purchase',
      description: apiVoucher.note ?? '',
      materials:
        apiVoucher.lines.length > 0
          ? apiVoucher.lines.map((line: InboundApiLine) => ({
              materialCode: line.materialId,
              materialName: line.materialName || line.materialId,
              quantity: Number(line.quantity),
              unit: line.unit ?? '',
              unitPrice: line.unitPrice !== undefined ? Number(line.unitPrice) : undefined,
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
    recoveryAdjustment,
  ]);

  // ==========================================
  // ĐỔ DỮ LIỆU EXCEL / PHIẾU ĐIỀU CHỈNH VÀO FORM
  // ==========================================

  useEffect(() => {
    // BA 2026-11-29 lần 6: ĐIỀU CHỈNH PHIẾU THU HỒI đi qua route
    // `/inbound-voucher/:id/edit` -> CÓ `id` và `isEditMode` = true. Nhưng đây
    // KHÔNG phải luồng sửa phiếu nhập kho (nạp theo `id` từ API/local), mà là
    // nạp dữ liệu phiếu thu hồi đã truyền sẵn qua `location.state`.
    //
    // Nếu chặn theo `id`/`isEditMode` như các nhánh kia thì form rỗng -> mất
    // số chứng từ gốc (đúng lỗi BA phản ánh).
    const isRecoveryAdjustment = Boolean(recoveryAdjustment);
    if (
      (!isRecoveryAdjustment && id) ||
      (!isRecoveryAdjustment && isEditMode) ||
      !permissions.canCreate ||
      (!importedReceipt && !adjustmentSource && !recoveryAdjustment)
    ) {
      return;
    }

    /**
     * ĐIỀU CHỈNH PHIẾU THU HỒI — SỬA TẠI CHỖ (BA 2026-11-29 lần 6).
     *
     * GIỮ NGUYÊN số chứng từ gốc (`TH12345`) — KHÔNG để trống để form gợi ý
     * `TH12347` (đó chính là lỗi BA phản ánh: bấm "Điều chỉnh" bắt nhập lại
     * số chứng từ mới).
     */
    if (recoveryAdjustment && !importedReceipt && !adjustmentSource) {
      form.setFieldsValue({
        documentNumber: recoveryAdjustment.sourceDocumentNumber,
        documentDate: recoveryAdjustment.returnDate
          ? dayjs(recoveryAdjustment.returnDate)
          : dayjs(),
        warehouseCode: recoveryAdjustment.warehouseCode,
        receiptType: undefined,
        description: recoveryAdjustment.note,
        ...(recoveryAdjustment.projectCode
          ? { recoveryProjectCode: recoveryAdjustment.projectCode }
          : {}),
        materials: recoveryAdjustment.materials.map((material) => ({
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
          condition: material.condition,
        })),
      });
      return;
    }

    if (adjustmentSource && !importedReceipt) {
      form.setFieldsValue({
        documentNumber: undefined as unknown as string,
        documentDate: dayjs(),
        inboundParty: adjustmentSource.inboundParty,
        warehouseCode: adjustmentSource.warehouseCode,
        receiptType: undefined,
        description: adjustmentSource.description,
        // BA 2026-11-29 lần 5: điều chỉnh PHIẾU THU HỒI -> nạp sẵn Mã SPCT
        // của phiếu gốc (bắt buộc cho `POST /recovery/returns`), và GIỮ
        // `condition` theo từng dòng (BE nhận `materialCondition`).
        ...(adjustmentSource.recoveryProjectCode
          ? { recoveryProjectCode: adjustmentSource.recoveryProjectCode }
          : {}),
        materials: adjustmentSource.materials.map((material) => ({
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
          condition: material.condition,
        })),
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
      receiptType: /^MH/i.test(importedReceipt!.documentNumber)
        ? 'purchase'
        : undefined,
      description: importedReceipt!.description,
      materials: importedReceipt!.materials.map((material) => ({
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
      })),
    });
  }, [
    isEditMode,
    importedReceipt,
    adjustmentSource,
    recoveryAdjustment,
    form,
    permissions.canCreate,
  ]);

  // ==========================================
  // LƯU NHÁP
  // ==========================================

  const toApiPayload = (values: ReceiptFormValues) => {
    const codeOf = (v?: string) => {
      const raw = (v ?? '').trim();
      if (!raw) return '';
      if (raw.includes('·')) return raw.split('·')[0].trim() || raw;
      const first = raw.split(/\s+/)[0]?.trim() ?? '';
      return first || raw;
    };
    const rawProject = (values.materials ?? [])
      .map((m) => m.projectCode?.trim())
      .find(Boolean);
    const cleanProject =
      rawProject && !/\s/.test(rawProject) ? rawProject : undefined;
    return {
      receiptNumber:
        (values.documentNumber ?? '').trim().toUpperCase() || undefined,
      warehouseId: codeOf(values.warehouseCode),
      receivedDate: values.documentDate
        ? dayjs(values.documentDate).format('YYYY-MM-DD')
        : dayjs().format('YYYY-MM-DD'),
      supplierId: codeOf(values.inboundParty),
      ...(cleanProject ? { projectId: cleanProject } : {}),
      ...(values.description ? { note: values.description } : {}),
      lines: (values.materials ?? [])
        .filter(isValidMaterial)
        .map((m) => ({
          materialId: (m.materialCode ?? '').trim(),
          ...(m.lotCode?.trim() ? { lotId: m.lotCode.trim() } : {}),
          quantity: String(m.quantity),
          ...(typeof m.unitPrice === 'number' && Number.isFinite(m.unitPrice) && m.unitPrice >= 0
            ? { unitPrice: m.unitPrice.toFixed(2) }
            : {}),
        })),
    };
  };

  const describeInboundError = (err: unknown): string => {
    const resp = (
      err as {
        response?: {
          status?: number;
          data?: { code?: string; message?: unknown };
        };
      }
    )?.response;
    const code = resp?.data?.code;
    const rawMsg = resp?.data?.message;
    const msg = Array.isArray(rawMsg)
      ? rawMsg.join('; ')
      : (rawMsg as string | undefined);
    if (resp?.status === 401)
      return 'Phiên đăng nhập hết hạn (401). Hãy đăng nhập lại rồi lưu.';
    if (resp?.status === 403)
      return 'Tài khoản chưa có quyền ghi phiếu nhập (403, cần inbound:manage).';
    if (resp?.status === 503) return 'Máy chủ chưa sẵn sàng (503). Hãy thử lại sau.';
    if (!resp) return 'Mất kết nối máy chủ. Kiểm tra mạng rồi thử lại.';
    if (code === 'DOCUMENT_EXISTS') {
      return `${msg || 'Số chứng từ đã tồn tại'} (${code}). Hãy đổi số chứng từ khác rồi thử lại.`;
    }
    return msg || `Không lưu được phiếu (mã ${resp.status}).`;
  };

  const isNetworkFallbackError = (err: unknown): boolean => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    return (
      status === 401 || status === 403 || status === 503 || status === undefined
    );
  };

  // ==========================================
  // PHIẾU THU HỒI (KHO THU HỒI) — BA 2026-11-29
  // ==========================================
  //
  // KHÁC `toApiPayload`: không có `supplierId` (vật tư thu hồi từ CÔNG TRÌNH),
  // BẮT BUỘC có `projectId` (Mã SPCT) để truy vết nguồn gốc, và dùng
  // `returnNumber` / `returnDate` thay cho `receiptNumber` / `receivedDate`.
  //
  // BE chỉ chấp nhận tình trạng usable | repair | discard — bộ "Tình trạng" của
  // phiếu nhập kho (good/damaged/other) phải quy đổi sang bộ thu hồi.
  const toRecoveryPayload = (values: ReceiptFormValues) => {
    const codeOf = (v?: string) => {
      const raw = (v ?? '').trim();
      if (!raw) return '';
      if (raw.includes('·')) return raw.split('·')[0].trim() || raw;
      const first = raw.split(/\s+/)[0]?.trim() ?? '';
      return first || raw;
    };
    const toRecoveryCondition = (raw?: string): string => {
      if (raw === 'usable' || raw === 'repair' || raw === 'discard') return raw;
      if (raw === 'damaged') return 'repair';
      if (raw === 'other') return 'discard';
      return 'usable';
    };
    // Mã công trình lấy từ ô "Mã SPCT (Công trình)" ở thông tin chung;
    // cột MÃ CÔNG TRÌNH trong bảng vật tư là nguồn dự phòng.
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

  /**
   * GHI NHẬN / ĐIỀU CHỈNH PHIẾU THU HỒI — 1 lần bấm là xong (BA 2026-11-29).
   *
   * BE `POST /recovery/returns` tạo phiếu + ghi tồn kho thu hồi trong CÙNG
   * transaction, nên KHÔNG cần bước confirm 2 lần như phiếu nhập kho thông
   * thường (DRAFT -> ORDERED -> NCC xác nhận -> kho xác nhận).
   *
   * BA 2026-11-29 lần 6: khi đang ĐIỀU CHỈNH (`recoveryAdjustment` có
   * `recoveryId`) thì gọi `PATCH /recovery/returns/:id` — SỬA TẠI CHỖ phiếu
   * gốc, GIỮ NGUYÊN số chứng từ. TUYỆT ĐỐI không gọi POST trong chế độ
   * này (POST = sinh phiếu mới = lỗi logic BA phản ánh).
   */
  const handleRecoveryReturn = async () => {
    let values: ReceiptFormValues;
    try {
      values = await form.validateFields();
    } catch {
      messageApi.warning('Vui lòng kiểm tra các trường bắt buộc');
      return;
    }
    const payload = toRecoveryPayload(values);
    if (!payload.projectId) {
      messageApi.warning(
        'Vui lòng nhập mã công trình (Mã SPCT) nguồn gốc của vật tư',
      );
      return;
    }
    if (!payload.lines.length) {
      messageApi.warning('Vui lòng thêm ít nhất một vật tư hợp lệ');
      return;
    }
    setSending(true);
    try {
      if (recoveryAdjustment?.recoveryId) {
        // ĐIỀU CHỈNH: sửa tại chỗ, KHÔNG đổi số chứng từ.
        await updateRecoveryReturn(recoveryAdjustment.recoveryId, {
          returnDate: payload.returnDate,
          warehouseId: payload.warehouseId,
          projectId: payload.projectId,
          ...(payload.note !== undefined ? { note: payload.note } : {}),
          lines: payload.lines,
        });
        messageApi.success(
          `Đã điều chỉnh phiếu thu hồi ${recoveryAdjustment.sourceDocumentNumber}`,
        );
      } else {
        await createRecoveryReturn(payload);
        messageApi.success('Đã ghi nhận phiếu thu hồi về kho thu hồi');
      }
      notifyInventoryChanged('inbound-changed');
      navigate(INBOUND_PATH);
    } catch (err) {
      messageApi.error(describeInboundError(err));
    } finally {
      setSending(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!permissions.canSaveDraft) {
      messageApi.warning('Bạn không có quyền lưu phiếu nháp');
      return;
    }
    if (isEditMode) {
      messageApi.warning('Phiếu đã gửi NCC, không thể sửa trực tiếp');
      return;
    }

    const values = form.getFieldsValue(true);

    // Tiếp tục phiếu DRAFT từ API: PUT thay toàn bộ, tránh POST tạo trùng.
    if (id && !getReceiptById(id) && apiVoucher) {
      if (apiLoading) {
        messageApi.warning('Phiếu đang tải, vui lòng thử lại');
        return;
      }
      if (apiVoucher.status !== 'DRAFT') {
        messageApi.warning('Phiếu đã gửi NCC, không thể sửa trực tiếp');
        return;
      }
      try {
        const payload = toApiPayload(values);
        if (!payload.lines.length) {
          messageApi.warning('Vui lòng thêm ít nhất một vật tư hợp lệ');
          return;
        }
        await updateInboundVoucher(id, {
          ...payload,
          version: apiVoucher.version,
        });
        messageApi.success('Đã lưu đơn mua ở trạng thái nháp');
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
        messageApi.success('Đã lưu đơn mua ở trạng thái nháp');
        navigate(INBOUND_PATH);
        return;
      }
    } catch (err) {
      if (!isNetworkFallbackError(err)) {
        messageApi.error(describeInboundError(err));
        return;
      }
    }

    // Fallback local khi mất mạng / 401 / 403 / 503.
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
        if (existing && existing.status !== 'draft')
          throw new Error('Phiếu đã được xử lý. Vui lòng tải lại.');
        const next = existing
          ? { ...existing, ...receipt, createdAt: existing.createdAt }
          : receipt;
        if (existing) {
          if (!updateReceipt(next))
            throw new Error('Không tìm thấy phiếu nháp.');
        } else saveReceipt(next);

        messageApi.success('Đã lưu đơn mua ở trạng thái nháp');
      } catch (error) {
        messageApi.error(
          error instanceof Error
            ? error.message
            : 'Không thể lưu phiếu nháp',
        );
      }
      return;
    }
    messageApi.error('Không tìm thấy phiếu nhập kho cần lưu');
  };

  // GỬI NCC ngay từ form tạo / tiếp tục đơn mua (kỹ sư lâu năm: 1 chỗ duy nhất).
  // - API thật: lưu (POST tạo mới / PUT khi tiếp tục DRAFT) rồi transition
  //   DRAFT -> ORDERED bằng đúng endpoint bảng kê đang dùng (không thêm API mới).
  // - Không ghi tồn ở đây: CONFIRMED mới postInbound (màn kiểm nhận tại kho).
  // - Phiếu local (mất mạng / chưa đồng bộ): chỉ giữ nháp local, báo rõ là
  //   CHƯA gửi được NCC để tránh tưởng đã gửi.
  const handleSaveAndSend = async () => {
    if (!permissions.canSaveDraft) {
      messageApi.warning('Bạn không có quyền gửi đơn cho NCC');
      return;
    }
    if (isEditMode) {
      messageApi.warning('Phiếu đã gửi NCC, không thể gửi lại');
      return;
    }
    let values: ReceiptFormValues;
    try {
      values = await form.validateFields();
    } catch {
      messageApi.warning('Vui lòng kiểm tra các trường bắt buộc');
      return;
    }
    const payload = toApiPayload(values);
    if (!payload.lines.length) {
      messageApi.warning('Vui lòng thêm ít nhất một vật tư hợp lệ');
      return;
    }
    // Tiếp tục phiếu DRAFT từ API: PUT đồng bộ rồi gửi (cùng version khóa).
    if (id && !getReceiptById(id) && apiVoucher) {
      if (apiLoading) {
        messageApi.warning('Phiếu đang tải, vui lòng thử lại');
        return;
      }
      if (apiVoucher.status !== 'DRAFT') {
        messageApi.warning('Phiếu đã gửi NCC, không thể gửi lại');
        return;
      }
      setSending(true);
      try {
        const updated = await updateInboundVoucher(id, {
          ...payload,
          version: apiVoucher.version,
        });
        await transitionInboundVoucher(updated.id, updated.version, 'ORDERED');
        messageApi.success('Đã gửi đơn cho NCC — chờ NCC xác nhận & giao hàng');
        notifyInventoryChanged('inbound-changed');
        navigate(INBOUND_PATH);
      } catch (err) {
        messageApi.error(describeInboundError(err));
      } finally {
        setSending(false);
      }
      return;
    }
    // Tạo mới: POST tạo DRAFT rồi gửi luôn trong cùng 1 lần bấm.
    setSending(true);
    try {
      const created = await createInboundVoucher(payload);
      await transitionInboundVoucher(created.id, created.version, 'ORDERED');
      messageApi.success('Đã gửi đơn cho NCC — chờ NCC xác nhận & giao hàng');
      notifyInventoryChanged('inbound-changed');
      navigate(INBOUND_PATH);
    } catch (err) {
      if (!isNetworkFallbackError(err)) {
        messageApi.error(describeInboundError(err));
      } else {
        // Mất mạng / 401 / 403 / 503: giữ nháp local, báo rõ CHƯA gửi NCC.
        await handleSaveDraft();
        messageApi.warning(
          'Mất kết nối máy chủ — phiếu mới chỉ lưu nháp local, CHƯA gửi được cho NCC. Hãy gửi lại khi có mạng.',
        );
      }
    } finally {
      setSending(false);
    }
  };

  // ==========================================
  // CHẶN TRUY CẬP KHÔNG ĐÚNG QUYỀN
  // ==========================================

  if (!canAccessPage) {
    return (
      <>
        {contextHolder}
        <Result
          status="403"
          title="Không có quyền truy cập"
          subTitle="Vai trò hiện tại không được phép tạo đơn mua."
          extra={
            <Button type="primary" onClick={() => navigate(INBOUND_PATH)}>
              Quay về bảng kê
            </Button>
          }
        />
      </>
    );
  }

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
          Card: { bodyPadding: 18, headerHeight: 48 },
          Form: { itemMarginBottom: 14, labelFontSize: 13.5 },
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
          receiptType: 'purchase',
          materials: [{}],
        }}
      >
        <div className="inbound-form-body" style={{ paddingBottom: 96 }}>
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
              onClick={() => navigate(INBOUND_PATH)}
            />
            <div className="page-head-main">
              <Title
                level={4}
                className="inbound-form-title"
                style={{ margin: 0, fontSize: 20, lineHeight: '26px' }}
              >
                {recoveryAdjustment
                  ? 'Điều chỉnh phiếu thu hồi'
                  : isEditMode
                    ? 'Sửa đơn mua'
                    : 'Tạo phiếu nhập'}
              </Title>
              <Text type="secondary" className="inbound-form-subtitle">
                {recoveryAdjustment
                  ? `Sửa tại chỗ phiếu ${recoveryAdjustment.sourceDocumentNumber} — số chứng từ giữ nguyên, sổ cái tồn kho được đồng bộ tự động.`
                  : isEditMode
                    ? 'Chỉnh sửa thông tin đơn mua và danh sách vật tư'
                    : 'Đơn mua hàng từ nhà cung cấp — số lượng thực nhận sẽ kiểm tại kho khi NCC giao hàng'}
              </Text>
            </div>
          </Flex>

          <Card
            title="Thông tin chung"
            className="inbound-glass-card"
            style={{ marginBottom: 16 }}
          >
            <ReceiptGeneralInfo mode="purchase" />
          </Card>

          <Card
            title="Danh sách vật tư mua"
            className="inbound-glass-card inbound-material-card"
          >
            <p className="inbound-material-desc">
              Khai báo vật tư cần mua, số lượng và đơn giá. Thành tiền và tổng
              tiền được hệ thống tự tính.
            </p>
            <PurchaseMaterialList
              readOnly={sourceReceipt?.status === 'recorded'}
            />
          </Card>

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
            <Flex justify="flex-end" gap={12} wrap="wrap" vertical={isMobile}>
              <Button
                className="inbound-btn inbound-btn-ghost"
                htmlType="button"
                onClick={() => navigate(INBOUND_PATH)}
              >
                Đóng
              </Button>

              {isRecoveryMode ? (
                // BA 2026-11-29: kho thu hồi — 1 NÚT, 1 lần bấm là xong.
                // BE `POST /recovery/returns` ghi tồn kho thu hồi ngay trong
                // cùng transaction nên KHÔNG cần bước "Lưu nháp" rồi
                // "Gửi nhà cung cấp" như phiếu nhập kho thông thường.
                permissions.canSaveDraft && (
                  <Button
                    type="primary"
                    className="inbound-btn inbound-btn-primary inbound-btn-confirm inbound-btn-recovery"
                    htmlType="button"
                    loading={sending}
                    title={
                      recoveryAdjustment
                        ? `Điều chỉnh phiếu ${recoveryAdjustment.sourceDocumentNumber} (giữ nguyên số chứng từ)`
                        : 'Ghi nhận phiếu thu hồi về kho thu hồi (1 lần bấm)'
                    }
                    onClick={handleRecoveryReturn}
                  >
                    {recoveryAdjustment
                      ? 'Lưu điều chỉnh'
                      : 'Thu hồi SP công trình'}
                  </Button>
                )
              ) : (
                permissions.canSaveDraft && !isEditMode && (
                  <>
                    <Button
                      className="inbound-btn inbound-btn-draft"
                      htmlType="button"
                      onClick={handleSaveDraft}
                    >
                      Lưu nháp
                    </Button>
                    <Button
                      type="primary"
                      className="inbound-btn inbound-btn-primary"
                      htmlType="button"
                      loading={sending}
                      title="Lưu đơn và gửi ngay cho NCC (DRAFT -> NCC đã nhận đơn)"
                      onClick={handleSaveAndSend}
                    >
                      Gửi nhà cung cấp
                    </Button>
                  </>
                )
              )}
            </Flex>
          </div>
        </div>
      </Form>
    </ConfigProvider>
  );
}
