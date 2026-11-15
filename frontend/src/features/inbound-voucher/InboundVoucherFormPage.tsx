import { assignConfirmedLot } from './lotAssignment';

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

import type {
  ReceiptFormValues,
  ReceiptMaterialFormValue,
  SavedReceipt,
} from './receiptForm.types';

const { Title, Text } = Typography;


interface GoodsReceiptLocationState {
  importedReceipt?: ImportedReceipt;
  returnTo?: string;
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
  const sourceReceipt = id ? getReceiptById(id) : undefined;
  // BA UC02: DRAFT được tiếp tục bởi người tạo (inbound:manage), CONFIRMED
  // chỉ sửa bởi Kế toán tổng hợp (journal:update). API + local dùng chung luật.
  const effectiveStatus = sourceReceipt?.status ?? (apiVoucher ? (apiVoucher.status === 'CONFIRMED' ? 'recorded' : 'draft') : undefined);
  const isEditMode = Boolean(id) && (effectiveStatus !== 'draft' || !permissions.canCreate);
  const workingId = useRef(id ?? crypto.randomUUID());
  useEffect(() => { workingId.current = id ?? crypto.randomUUID(); }, [id]);

  // Nạp phiếu API thật khi id là UUID backend (không có trong local/mock).
  // Giữ đúng luồng DRAFT -> CONFIRMED: DRAFT cho tiếp tục, CONFIRMED chỉ xem/sửa meta.
  useEffect(() => {
    if (!id || getReceiptById(id)) {
      setApiVoucher(null);
      return;
    }
    let cancelled = false;
    setApiLoading(true);
    void fetchInboundVoucher(id)
      .then((v) => {
        if (!cancelled) setApiVoucher(v);
      })
      .catch(() => {
        if (!cancelled) setApiVoucher(null);
      })
      .finally(() => {
        if (!cancelled) setApiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // ==========================================
  // 1. PHÂN QUYỀN
  // ==========================================

  const canAccessPage = isEditMode
    ? permissions.canEdit
    : permissions.canCreate;

  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [form] = Form.useForm<ReceiptFormValues>();
  const [messageApi, contextHolder] = message.useMessage();

  // ==========================================
  // 2. NHẬN DỮ LIỆU IMPORT EXCEL
  // ==========================================

  const locationState =
    location.state as GoodsReceiptLocationState | null;

  const importedReceipt = locationState?.importedReceipt;
  const returnTo = locationState?.returnTo;

  const navigateAfterSave = (successMessage: string) => {
    if (returnTo) {
      navigate(returnTo, { replace: true, state: { successMessage } });
      return;
    }
    navigate(INBOUND_PATH);
  };

  // ==========================================
  // 3. LOAD DỮ LIỆU KHI SỬA / TIẾP TỤC PHIẾU (LOCAL -> API)
  // BA UC02: DRAFT cho tiếp tục bởi người tạo; CONFIRMED chỉ Kế toán
  // tổng hợp sửa. API UUID không có trong local nên phải nạp qua
  // GET /inbound-vouchers/:id rồi đổ vào form, tránh báo "không tìm thấy".
  // ==========================================

  useEffect(() => {
    if (!id) return;
    const local = getReceiptById(id);
    const canContinueDraft =
      permissions.canEdit ||
      ((local?.status ?? (apiVoucher ? (apiVoucher.status === 'CONFIRMED' ? 'recorded' : 'draft') : undefined)) === 'draft' &&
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
        receiptType: local.receiptType,
        description: local.description,
        condition: local.condition,
        conditionNote: local.conditionNote,
        materials: local.materials?.length > 0 ? local.materials : [{}],
      });
      return;
    }

    // Phiếu API thật: chờ nạp xong mới đổ form.
    if (apiLoading) return;
    if (!apiVoucher) {
      // Chưa nạp được (404/offline) mới báo lỗi, tránh giật khi vừa vào trang.
      if (id) {
        messageApi.error('Không tìm thấy phiếu nhập kho cần sửa');
        navigate(INBOUND_PATH, { replace: true });
      }
      return;
    }
    if (apiVoucher.status === 'CONFIRMED' && !permissions.canEdit) {
      messageApi.warning('Bạn không có quyền sửa phiếu nhập kho');
      navigate(INBOUND_PATH, { replace: true });
      return;
    }
    form.setFieldsValue({
      documentNumber: apiVoucher.receiptNumber ?? apiVoucher.id.slice(0, 8).toUpperCase(),
      documentDate: apiVoucher.receivedDate ? dayjs(apiVoucher.receivedDate) : dayjs(),
      inboundParty: apiVoucher.supplierId,
      warehouseCode: apiVoucher.warehouseId,
      receiptType: 'Mua hàng',
      description: apiVoucher.note ?? '',
      materials:
        apiVoucher.lines.length > 0
          ? apiVoucher.lines.map((line: InboundApiLine) => ({
              materialCode: line.materialId,
              materialName: line.materialId,
              quantity: Number(line.quantity),
              // Phiếu DRAFT từ API chưa có kiểm đếm/chất lượng nên để trống
              // để luồng "tiếp tục" bắt buộc đếm + QC như phiếu local.
              countedQuantity: undefined,
              qualityResult: 'pending' as const,
              lotCode: line.lotId,
              unit: '',
              projectCode: apiVoucher.projectId,
            }))
          : [{}],
    });
  }, [
    id,
    apiVoucher,
    apiLoading,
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
      !importedReceipt
    ) {
      return;
    }

    form.setFieldsValue({
      documentNumber: importedReceipt.documentNumber,

      documentDate: importedReceipt.documentDate
        ? dayjs(importedReceipt.documentDate)
        : dayjs(),

      inboundParty: importedReceipt.inboundParty,
      warehouseCode: importedReceipt.warehouseCode,
      receiptType: /^MH/i.test(importedReceipt.documentNumber) ? 'purchase' : undefined,
      description: importedReceipt.description,

      materials: importedReceipt.materials.map(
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
    form,
    permissions.canCreate,
  ]);

  // ==========================================
  // 5. QUAY VỀ BẢNG KÊ
  // ==========================================

  const handleClose = () => {
    navigate(returnTo || INBOUND_PATH);
  };

  // ==========================================
  // 6. LƯU NHÁP (API THẬT -> FALLBACK LOCAL)
  // BA UC02: tạo phiếu DRAFT, chưa tăng tồn. DRAFT -> CONFIRMED ở bước xác nhận.
  // ==========================================

  const toApiPayload = (values: ReceiptFormValues) => {
    const codeOf = (v?: string) => (v ?? '').split('·')[0].trim() || (v ?? '').trim();
    const firstProject = (values.materials ?? []).map((m) => m.projectCode?.trim()).find(Boolean);
    return {
      warehouseId: codeOf(values.warehouseCode),
      receivedDate: values.documentDate ? dayjs(values.documentDate).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'),
      supplierId: codeOf(values.inboundParty),
      ...(firstProject ? { projectId: firstProject } : {}),
      ...(values.description ? { note: values.description } : {}),
      lines: (values.materials ?? []).filter(isValidMaterial).map((m) => ({
        materialId: (m.materialCode ?? '').trim(),
        ...(m.lotCode?.trim() ? { lotId: m.lotCode.trim() } : {}),
        quantity: String(m.quantity),
      })),
    };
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
        navigateAfterSave(`Đã lưu phiếu nhập ${values.documentNumber || apiVoucher.id} thành công.`);
        return;
      } catch {
        messageApi.error('Không thể lưu phiếu nháp');
        return;
      }
    }

    // Ưu tiên API thật: POST /api/v1/inbound-vouchers tạo DRAFT.
    try {
      const payload = toApiPayload(values);
      if (payload.lines.length) {
        await createInboundVoucher(payload);
        navigateAfterSave(`Đã lưu phiếu nhập ${values.documentNumber || 'ở trạng thái nháp'} thành công.`);
        return;
      }
    } catch {
      // Rơi xuống local khi API chưa sẵn sàng.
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

        const successMessage = `Đã lưu phiếu nhập ${next.documentNumber || 'ở trạng thái nháp'} thành công.`;
        if (returnTo) navigateAfterSave(successMessage);
        else messageApi.success('Đã lưu phiếu nhập ở trạng thái nháp');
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
            navigateAfterSave(`Đã xác nhận phiếu nhập ${updated.receiptNumber || values.documentNumber || updated.id} thành công.`);
            return;
          }
          // Chỉ phiếu mới (không id route) mới POST tạo DRAFT API.
          // Tiếp tục phiếu local/mock (có id local) rơi xuống local bên dưới,
          // không POST để tránh trùng 2 nguồn.
          if (!id) {
            const created = await createInboundVoucher(apiPayload);
            await confirmInboundVoucher(created.id, created.version);
            navigateAfterSave(`Đã xác nhận phiếu nhập ${created.receiptNumber || values.documentNumber || created.id} thành công.`);
            return;
          }
        }
      } catch {
        // Rơi xuống local khi API chưa sẵn sàng.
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

      navigateAfterSave(`Đã xác nhận phiếu nhập ${next.documentNumber} thành công.`);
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
        error instanceof Error && error.message
          ? error.message
          : 'Không thể xác nhận phiếu nhập',
      );
    }
  };

  // ==========================================
  // 8. CẬP NHẬT PHIẾU NHẬP KHO (LOCAL -> API DRAFT)
  // Backend PUT /:id chỉ cho DRAFT + đúng version; CONFIRMED đã over-post
  // tồn kho + nhật ký nên không cho sửa qua API ở GĐ này.
  // ==========================================

  const handleUpdateReceipt = async () => {
    if (!id || !permissions.canEdit) {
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
        } catch {
          messageApi.error('Có lỗi xảy ra khi cập nhật phiếu nhập kho');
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

      navigateAfterSave(`Đã cập nhật phiếu nhập ${updatedReceipt.documentNumber} thành công.`);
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
      componentSize="small"
      theme={{
        token: {
          fontSize: 13,
          borderRadius: 6,
          controlHeightSM: 30,
        },

        components: {
          Card: {
            bodyPadding: 16,
            headerHeight: 42,
          },

          Form: {
            itemMarginBottom: 12,
            labelFontSize: 12,
          },

          Table: {
            cellFontSizeSM: 12,
            cellPaddingBlockSM: 8,
            cellPaddingInlineSM: 10,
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
        initialValues={{
          documentDate: dayjs(),
          materials: [{}],
        }}
      >
        <div style={{ paddingBottom: 96 }}>
          {/* HEADER */}
          <Flex
            align="center"
            gap={10}
            style={{ marginBottom: 16 }}
          >
            <Button
              type="text"
              icon={<ArrowLeftOutlined />}
              aria-label="Quay lại"
              htmlType="button"
              onClick={handleClose}
            />

            <div>
              <Title
                level={4}
                style={{
                  margin: 0,
                  fontSize: 18,
                  lineHeight: '24px',
                }}
              >
                {isEditMode
                  ? 'Sửa phiếu nhập kho'
                  : id ? 'Tiếp tục tiếp nhận hàng' : 'Tạo phiếu nhập kho'}
              </Title>

              <Text type="secondary">
                {isEditMode
                  ? 'Chỉnh sửa thông tin chứng từ và danh sách vật tư'
                  : importedReceipt
                    ? 'Kiểm tra dữ liệu đã import từ Excel trước khi lưu'
                    : 'Nhập thông tin chứng từ và danh sách vật tư'}
              </Text>
            </div>
          </Flex>

          {/* THÔNG TIN CHUNG */}
          <Card
            title="Thông tin chung"
            style={{ marginBottom: 16 }}
          >
            <ReceiptGeneralInfo />
          </Card>

          {/* DANH SÁCH VẬT TƯ */}
          <Card title="Tiếp nhận hàng — danh sách vật tư">
            <p>Ghi nhận chất lượng và số lượng thực nhận. Lưu nháp để tiếp tục xử lý. Kế toán kho nhập mã lô trước khi xác nhận nhập kho.</p>
            <ReceiptMaterialList readOnly={sourceReceipt?.status === 'recorded'} />
          </Card>

          {/* FOOTER */}
          <div
            style={{
              position: 'sticky',
              bottom: 0,
              zIndex: 10,
              marginTop: 24,
              padding: '16px 0',
              background: '#fff',
              borderTop: '1px solid #e8edf3',
            }}
          >
            <Flex
              justify="flex-end"
              gap={12}
              wrap="wrap"
              vertical={isMobile}
            >
              <Button
                htmlType="button"
                onClick={handleClose}
              >
                Đóng
              </Button>

              {isEditMode ? (
                permissions.canEdit && (
                  <Button
                    type="primary"
                    htmlType="button"
                    onClick={handleUpdateReceipt}
                    style={{
                      backgroundColor: '#183b65',
                    }}
                  >
                    Lưu thay đổi
                  </Button>
                )
              ) : (
                <>
                  {permissions.canSaveDraft && (
                    <Button
                      htmlType="button"
                      onClick={handleSaveDraft}
                    >
                      Lưu nháp
                    </Button>
                  )}

                  {permissions.canConfirm && (
                    <Button
                      type="primary"
                      htmlType="button"
                      onClick={handleConfirm}
                      style={{
                        backgroundColor: '#183b65',
                      }}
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
