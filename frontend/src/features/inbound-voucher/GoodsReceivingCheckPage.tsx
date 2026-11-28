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
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import ReceiptMaterialList from './ReceiptMaterialList';
import { INBOUND_PATH } from './inboundPaths';
import { notifyInventoryChanged } from '../inventory/inventoryRealtime';
import { useReceiptPermissions } from './receiptPermissions';
import { hasFailedQuality, hasPendingQuality } from '../quality-inspection/qualityInspection';
import { inboundStatusLabel, normalizeInboundStatus } from './inboundLifecycle';

import { getReceiptById } from './receiptStorage';
import {
  confirmInboundVoucher,
  fetchInboundVoucher,
  transitionInboundVoucher,
  type InboundApiLine,
  type InboundVoucher,
} from './inboundVoucherApi';

import type { ReceiptFormValues } from './receiptForm.types';

const { Title, Text } = Typography;

/**
 * KIỂM NHẬN TẠI KHO — màn hình của kho kiểm tra hàng khi NCC giao.
 *
 * Vòng đời (BA 2026-11-22):
 *   DRAFT -> ORDERED (NCC nhận đơn) -> DELIVERING (NCC giao hàng / kho kiểm tra)
 *     -> CONFIRMED (Nhập kho thành công -> tự vào tồn)
 *
 * Tại đây kho ghi số lượng thực nhận + chất lượng NGAY TẠI KHO (không cần
 * nhập liệu lại trên hệ thống sau đó). Nếu đủ số lượng và chất lượng đạt thì
 * bấm "Nhập kho thành công" để ghi tăng tồn. Nếu chưa đủ số lượng hoặc chất
 * lượng chưa đạt thì phiếu vẫn ở trạng thái nháp (không ghi tồn).
 */
export default function GoodsReceivingCheckPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const permissions = useReceiptPermissions();
  const [voucher, setVoucher] = useState<InboundVoucher | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [form] = Form.useForm<ReceiptFormValues>();
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    void fetchInboundVoucher(id)
      .then((v) => {
        if (cancelled) return;
        setVoucher(v);
        form.setFieldsValue({
          documentNumber: v.receiptNumber ?? v.id.slice(0, 8).toUpperCase(),
          documentDate: v.receivedDate ? dayjs(v.receivedDate) : dayjs(),
          inboundParty: v.supplierName
            ? `${v.supplierCode ?? v.supplierId} · ${v.supplierName}`
            : (v.supplierCode ?? v.supplierId),
          warehouseCode: v.warehouseCode ?? v.warehouseId,
          description: v.note ?? '',
          materials:
            v.lines.length > 0
              ? v.lines.map((line: InboundApiLine) => ({
                  materialCode: line.materialId,
                  materialName: line.materialName || line.materialId,
                  quantity: Number(line.quantity),
                  unit: line.unit ?? '',
                  countedQuantity: undefined,
                  qualityResult: 'pending' as const,
                  lotCode: line.lotCode || line.lotId,
                }))
              : [{}],
        });
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, form]);

  const status = normalizeInboundStatus(voucher?.status);
  // Chỉ mở màn hình kiểm nhận khi NCC đã giao (DELIVERING).
  // ORDERED = kho đã gửi đơn, đang chờ NCC bấm "Giao hàng" bên cổng NCC —
  // kho KHÔNG kiểm nhận hộ, KHÔNG mở màn hình này.
  const canCheck = status === 'DELIVERING';
  const canAccessPage = permissions.canConfirm || permissions.canCreate;

  const handleReturnToDraft = async () => {
    if (!voucher) return;
    if (!permissions.canConfirm && !permissions.canCreate) {
      messageApi.warning('Bạn không có quyền trả phiếu về nháp');
      return;
    }
    // BA 2026-11-22: thiếu SL / QC chưa đạt -> phiếu vẫn ở trạng thái nháp,
    // KHÔNG ghi tồn. DELIVERING trả về ORDERED, ORDERED trả về DRAFT.
    const target: 'DRAFT' | 'ORDERED' | 'DELIVERING' =
      status === 'DELIVERING' ? 'ORDERED' : status === 'ORDERED' ? 'DRAFT' : 'DRAFT';
    if (status !== 'DELIVERING' && status !== 'ORDERED') {
      messageApi.warning('Phiếu đã kết thúc vòng đời, không trả về được');
      return;
    }
    setSubmitting(true);
    try {
      await transitionInboundVoucher(voucher.id, voucher.version, target);
      messageApi.success('Đã trả phiếu về nháp để xử lý tiếp — chưa ghi tồn');
      notifyInventoryChanged('inbound-changed');
      navigate(INBOUND_PATH);
    } catch (err) {
      const resp = (err as { response?: { data?: { message?: unknown } } })?.response;
      const rawMsg = resp?.data?.message;
      const msg = Array.isArray(rawMsg) ? rawMsg.join('; ') : (rawMsg as string | undefined);
      messageApi.error(msg || 'Không trả được phiếu về nháp');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReceipt = async () => {
    if (!voucher) return;
    if (!permissions.canConfirm) {
      messageApi.warning('Bạn không có quyền xác nhận nhập kho');
      return;
    }
    try {
      const values = await form.validateFields();
      const materials = values.materials ?? [];

      if (!materials.length) {
        messageApi.warning('Vui lòng thêm ít nhất một vật tư');
        return;
      }
      const hasMissingCount = materials.some(
        (m) => !Number.isFinite(m.countedQuantity) || (m.countedQuantity ?? -1) < 0,
      );
      if (hasMissingCount) {
        messageApi.warning('Vui lòng kiểm đếm số lượng tất cả vật tư');
        return;
      }
      const hasQuantityDifference = materials.some(
        (m) => m.countedQuantity !== m.quantity,
      );
      if (hasQuantityDifference) {
        messageApi.warning(
          'Có vật tư kiểm đếm thiếu hoặc thừa. Hãy bấm "Trả về nháp" để xử lý chênh lệch, phiếu chưa ghi tồn.',
        );
        return;
      }
      if (hasPendingQuality(materials)) {
        messageApi.warning('Vui lòng cập nhật kết quả kiểm tra chất lượng');
        return;
      }
      if (hasFailedQuality(materials)) {
        messageApi.warning(
          'Có vật tư không đạt chất lượng. Hãy bấm "Trả về nháp" để xử lý, phiếu chưa ghi tồn.',
        );
        return;
      }

      setSubmitting(true);
      await confirmInboundVoucher(voucher.id, voucher.version);
      messageApi.success('Nhập kho thành công — hàng đã tự ghi tăng tồn');
      notifyInventoryChanged();
      navigate(INBOUND_PATH);
    } catch (err) {
      if (err && typeof err === 'object' && 'errorFields' in err) {
        messageApi.warning('Vui lòng kiểm tra các trường bắt buộc');
        return;
      }
      const resp = (err as { response?: { status?: number; data?: { code?: string; message?: unknown } } })?.response;
      const code = resp?.data?.code;
      const rawMsg = resp?.data?.message;
      const msg = Array.isArray(rawMsg) ? rawMsg.join('; ') : (rawMsg as string | undefined);
      if (code === 'INBOUND_NOT_DRAFT') {
        messageApi.error(msg ?? 'Phiếu đã thay đổi trạng thái, vui lòng tải lại');
      } else if (resp?.status === 403) {
        messageApi.error('Bạn không có quyền xác nhận nhập kho');
      } else {
        messageApi.error(msg ?? 'Không thể nhập kho thành công');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (notFound) {
    return (
      <>
        {contextHolder}
        <Result
          status="404"
          title="Không tìm thấy phiếu nhập"
          extra={
            <Button type="primary" onClick={() => navigate(INBOUND_PATH)}>
              Quay về bảng kê
            </Button>
          }
        />
      </>
    );
  }

  if (!canAccessPage) {
    return (
      <>
        {contextHolder}
        <Result
          status="403"
          title="Không có quyền truy cập"
          subTitle="Vai trò hiện tại không được phép kiểm nhận hàng."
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
        token: { fontSize: 14, borderRadius: 10, controlHeight: 40 },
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

      <Form form={form} layout="vertical" className="inbound-form">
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
                Kiểm nhận tại kho
              </Title>
              <Text type="secondary" className="inbound-form-subtitle">
                {voucher
                  ? `Phiếu ${voucher.receiptNumber ?? voucher.id.slice(0, 8).toUpperCase()} · ${inboundStatusLabel(status)}`
                  : 'Đang tải phiếu…'}
              </Text>
            </div>
          </Flex>

          <Card
            title="Thông tin chung"
            className="inbound-glass-card"
            style={{ marginBottom: 16 }}
          >
            <Form.Item label="Số chứng từ" style={{ marginBottom: 0 }}>
              <InputReadonlyValue
                value={
                  voucher?.receiptNumber ?? voucher?.id.slice(0, 8).toUpperCase() ?? ''
                }
              />
            </Form.Item>
            <Form.Item label="Nhà cung cấp" style={{ marginBottom: 0, marginTop: 12 }}>
              <InputReadonlyValue
                value={
                  voucher?.supplierName
                    ? `${voucher.supplierCode ?? voucher.supplierId} · ${voucher.supplierName}`
                    : (voucher?.supplierCode ?? voucher?.supplierId ?? '')
                }
              />
            </Form.Item>
          </Card>

          <Card
            title="Kiểm nhận — danh sách vật tư"
            className="inbound-glass-card inbound-material-card"
          >
            <p className="inbound-material-desc">
              Kiểm tra ngay tại kho: nhập số lượng thực nhận và kết quả chất
              lượng. Nếu đủ số lượng và chất lượng đạt, bấm “Nhập kho thành công”
              để hàng tự vào tồn.
            </p>
            {loading ? (
              <Text type="secondary">Đang tải dữ liệu phiếu…</Text>
            ) : (
              <ReceiptMaterialList readOnly={!canCheck} />
            )}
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
              {(permissions.canConfirm || permissions.canCreate) && canCheck && (
                <Button
                  className="inbound-btn inbound-btn-draft"
                  htmlType="button"
                  loading={submitting}
                  onClick={handleReturnToDraft}
                >
                  Trả về nháp
                </Button>
              )}
              {permissions.canConfirm && canCheck && (
                <Button
                  type="primary"
                  className="inbound-btn inbound-btn-primary inbound-btn-confirm"
                  htmlType="button"
                  loading={submitting}
                  onClick={handleConfirmReceipt}
                >
                  Nhập kho thành công
                </Button>
              )}
            </Flex>
          </div>
        </div>
      </Form>
    </ConfigProvider>
  );
}

/** Ô hiển thị giá trị chỉ đọc (tránh kéo thêm Input vào form). */
function InputReadonlyValue({ value }: { value: string }) {
  return (
    <div
      style={{
        padding: '6px 11px',
        border: '1px solid #d9d9d9',
        borderRadius: 8,
        background: '#fafafa',
      }}
    >
      {value || '—'}
    </div>
  );
}
