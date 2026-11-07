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
  Space,
  Typography,
  message,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef } from 'react';
import {
  Link,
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
import { recordInboundStock, syncInboundStockAfterEdit } from './inboundStockLedger';

import {
  getSavedReceipts,
  getReceiptById,
  saveReceipt,
  updateReceipt,
} from './receiptStorage';

import type {
  ReceiptFormValues,
  ReceiptMaterialFormValue,
  SavedReceipt,
} from './receiptForm.types';

const { Title, Text } = Typography;


interface GoodsReceiptLocationState {
  importedReceipt?: ImportedReceipt;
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

function mergeDraftResults(next: SavedReceipt, previous?: SavedReceipt): SavedReceipt {
  return {
    ...next,
    materials: next.materials.map((line, index) => {
      const source = previous?.materials[index];
      const sameLine = source && source.materialCode === line.materialCode &&
        source.quantity === line.quantity && source.supplierLotCode === line.supplierLotCode &&
        previous?.warehouseCode === next.warehouseCode && previous.inboundParty === next.inboundParty;
      return {
        ...line,
        countedQuantity: sameLine ? source.countedQuantity : undefined,
        qualityResult: sameLine ? source.qualityResult : 'pending',
      };
    }),
  };
}

export default function InboundVoucherFormPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();

  const permissions = useReceiptPermissions();
  const { user } = useAuth();
  const sourceReceipt = id ? getReceiptById(id) : undefined;
  const isEditMode = Boolean(id) && (sourceReceipt?.status !== 'draft' || !permissions.canCreate);
  const workingId = useRef(id ?? crypto.randomUUID());
  useEffect(() => { workingId.current = id ?? crypto.randomUUID(); }, [id]);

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

  // ==========================================
  // 3. LOAD DỮ LIỆU KHI SỬA PHIẾU
  // ==========================================

  useEffect(() => {
    if (!id || !(permissions.canEdit || (sourceReceipt?.status === 'draft' && permissions.canCreate))) {
      return;
    }

    const receipt = getReceiptById(id);

    if (!receipt) {
      messageApi.error(
        'Không tìm thấy phiếu nhập kho cần sửa',
      );

      navigate(INBOUND_PATH, { replace: true });
      return;
    }

    if (receipt.status === 'cancelled') {
      messageApi.warning(
        'Phiếu đã hủy không thể chỉnh sửa',
      );

      navigate(INBOUND_PATH, { replace: true });
      return;
    }

    form.setFieldsValue({
      documentNumber: receipt.documentNumber,

      documentDate: receipt.documentDate
        ? dayjs(receipt.documentDate)
        : dayjs(),

      inboundParty: receipt.inboundParty,
      warehouseCode: receipt.warehouseCode,
      receiptType: receipt.receiptType,
      description: receipt.description,
      condition: receipt.condition,
      conditionNote: receipt.conditionNote,

      materials:
        receipt.materials?.length > 0
          ? receipt.materials
          : [{}],
    });
  }, [
    id,
    isEditMode,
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
    navigate(INBOUND_PATH);
  };

  // ==========================================
  // 6. LƯU NHÁP
  // ==========================================

  const handleSaveDraft = () => {
    if (isEditMode || !permissions.canSaveDraft) {
      messageApi.warning(
        'Bạn không có quyền lưu phiếu nháp',
      );
      return;
    }

    const values = form.getFieldsValue(true);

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
      const next = mergeDraftResults(
        existing ? { ...existing, ...receipt, createdAt: existing.createdAt } : receipt,
        existing,
      );
      if (existing) {
        if (!updateReceipt(next)) throw new Error('Không tìm thấy phiếu nháp.');
      } else saveReceipt(next);

      messageApi.success(
        'Đã lưu phiếu nhập ở trạng thái nháp',
      );
    } catch (error) {
      messageApi.error(error instanceof Error ? error.message : 'Không thể lưu phiếu nháp');
    }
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

      const enteredMaterials = values.materials ?? [];
      const saved = getSavedReceipts().find(item => item.id === workingId.current);
      if (saved?.status !== 'draft' || saved.materials.length !== enteredMaterials.length ||
          saved.materials.some((line, index) =>
            line.materialCode !== enteredMaterials[index]?.materialCode ||
            line.quantity !== enteredMaterials[index]?.quantity ||
            line.supplierLotCode !== enteredMaterials[index]?.supplierLotCode
          ) || saved.warehouseCode !== values.warehouseCode || saved.inboundParty !== values.inboundParty) {
        messageApi.warning('Hãy lưu nháp phiếu và hoàn tất các bước xử lý trước khi xác nhận.');
        return;
      }

      const materials = enteredMaterials.map((line, index) => ({
        ...line,
        countedQuantity: saved.materials[index].countedQuantity,
        qualityResult: saved.materials[index].qualityResult,
      }));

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
          typeof material.countedQuantity !== 'number',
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
          'Có vật tư không đủ số lượng. Vui lòng xử lý với nhà cung cấp trước khi xác nhận nhập kho.',
        );
        return;
      }

      // ======================================
      // KIỂM TRA CHẤT LƯỢNG
      // ======================================

      const hasPendingQuality = materials.some(
        (material) =>
          material.qualityResult !== 'passed' && material.qualityResult !== 'failed',
      );

      if (hasPendingQuality) {
        messageApi.warning(
          'Vui lòng cập nhật kết quả kiểm tra chất lượng',
        );
        return;
      }

      const hasFailedQuality = materials.some(
        (material) =>
          material.qualityResult === 'failed',
      );

      if (hasFailedQuality) {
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
      // TẠO MÃ LÔ TẠM THỜI
      // ======================================
      // Backend sẽ xử lý khi tích hợp API.

      const confirmedLot = assignConfirmedLot(materials);

      // ======================================
      // TẠO PHIẾU NHẬP
      // ======================================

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
  // 8. CẬP NHẬT PHIẾU NHẬP KHO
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

      const updated = updateReceipt(originalReceipt.status === 'draft'
        ? mergeDraftResults(updatedReceipt, originalReceipt)
        : updatedReceipt);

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
            <p>Ghi nhận chất lượng và số lượng thực nhận. Lưu nháp để tiếp tục xử lý; mã lô WMS chỉ sinh sau khi xác nhận nhập kho.</p>
            <ReceiptMaterialList readOnly={sourceReceipt?.status === 'recorded'} />
            {sourceReceipt?.status !== 'recorded' && (
                <Space wrap style={{ marginTop: 12 }}>
                  <Link to="/quality-inspection">Kiểm tra chất lượng</Link>
                  <Link to="/goods-receipt/receiving">Tiếp nhận và kiểm đếm</Link>
                  <Link to="/supplier-return">Trả hàng và theo dõi giao bù</Link>
                </Space>
            )}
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
