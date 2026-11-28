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
    materials: ImportedReceipt['materials'];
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

  const locationState = location.state as PurchaseLocationState | null;
  const importedReceipt = locationState?.importedReceipt;
  const adjustmentSource = !id ? locationState?.adjustmentSource : undefined;

  // Nạp phiếu API thật khi id là UUID backend.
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

  const canAccessPage = permissions.canCreate;

  // ==========================================
  // LOAD PHIẾU ĐỂ SỬA
  // ==========================================

  useEffect(() => {
    if (!id) return;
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
        receiptType: local.receiptType,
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
  ]);

  // ==========================================
  // ĐỔ DỮ LIỆU EXCEL / PHIẾU ĐIỀU CHỈNH VÀO FORM
  // ==========================================

  useEffect(() => {
    if (
      id ||
      isEditMode ||
      !permissions.canCreate ||
      (!importedReceipt && !adjustmentSource)
    ) {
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
                {isEditMode ? 'Sửa đơn mua' : 'Tạo phiếu nhập'}
              </Title>
              <Text type="secondary" className="inbound-form-subtitle">
                {isEditMode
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

              {permissions.canSaveDraft && !isEditMode && (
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
              )}
            </Flex>
          </div>
        </div>
      </Form>
    </ConfigProvider>
  );
}
