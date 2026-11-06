
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Typography,
  message,
} from 'antd';

import {
  getSavedReceipts,
} from './supplierReturnReceiptAdapter';

import {
  createSupplierReturn,
  needsRedeliveryAcceptance,
} from './supplierReturnStorage';

import type {
  SupplierReturnReason,
  SupplierReturn,
} from './supplierReturn.types';

interface Props {
  open: boolean;
  returns: SupplierReturn[];
  onClose: () => void;
  onSuccess: () => void;
}

interface FormValues {
  receiptId: string;
  materialCode: string;
  returnQuantity: number;
  reason: SupplierReturnReason;
  reasonNote?: string;
}

export default function SupplierReturnFormModal({
  open,
  returns,
  onClose,
  onSuccess,
}: Props) {
  const [form] = Form.useForm<FormValues>();

  const [messageApi, contextHolder] =
    message.useMessage();

  const [saving, setSaving] = useState(false);

  const receipts = useMemo(
    () => getSavedReceipts(),
    [open],
  );

  const selectedReceiptId =
    Form.useWatch('receiptId', form);

  const selectedMaterialCode =
    Form.useWatch('materialCode', form);

  const selectedReceipt = receipts.find(
    (item) => item.id === selectedReceiptId,
  );

  const selectedMaterial =
    selectedReceipt?.materials.find(
      (item) =>
        item.materialCode === selectedMaterialCode,
    );

  const activeMaterialCodes = new Set(
    returns
      .filter(item => item.receiptId === selectedReceiptId &&
        (item.status !== 'completed' ||
          needsRedeliveryAcceptance(item, selectedReceipt?.appliedReturnIds)))
      .map((item) => item.material.materialCode),
  );

  const materialOptions = (
    selectedReceipt?.materials ?? []
  )
    .filter(
      (item) =>
        item.materialCode &&
        selectedReceipt?.materials.filter(line => line.materialCode === item.materialCode).length === 1 &&
        !activeMaterialCodes.has(item.materialCode),
    )
    .map((item) => ({
      value: item.materialCode!,
      label: `${item.materialCode} - ${
        item.materialName ?? ''
      }`,
    }));

  useEffect(() => {
    if (open) {
      form.resetFields();
    }
  }, [open, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();

      if (!selectedReceipt || !selectedMaterial) {
        messageApi.error(
          'Vui lòng chọn phiếu nhập và vật tư hợp lệ',
        );
        return;
      }

      const expectedQuantity =
        selectedMaterial.quantity ?? 0;

      const countedQuantity =
        selectedMaterial.countedQuantity ?? 0;

      if (
        values.reason === 'quantity_shortage' &&
        countedQuantity >= expectedQuantity
      ) {
        messageApi.warning(
          'Số lượng kiểm đếm không thiếu so với chứng từ',
        );
        return;
      }

      if (
        values.reason === 'quality_failed' &&
        selectedMaterial.qualityResult !== 'failed'
      ) {
        messageApi.warning(
          'Vật tư chưa được đánh dấu không đạt chất lượng',
        );
        return;
      }

      setSaving(true);

      createSupplierReturn({
        receiptId: selectedReceipt.id,
        documentNumber:
          selectedReceipt.documentNumber,
        supplierName:
          selectedReceipt.inboundParty || 'Chưa xác định',

        material: {
          materialCode:
            selectedMaterial.materialCode ?? '',
          materialName:
            selectedMaterial.materialName ?? '',
          unit: selectedMaterial.unit ?? '',
          expectedQuantity,
          countedQuantity,
          returnQuantity:
            values.returnQuantity,
        },

        reason: values.reason,
        reasonNote: values.reasonNote ?? '',
      });

      messageApi.success(
        'Đã tạo yêu cầu trả hàng nhà cung cấp',
      );

      form.resetFields();
      onSuccess();
      onClose();
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'errorFields' in error
      ) {
        return;
      }

      messageApi.error(
        error instanceof Error
          ? error.message
          : 'Không thể tạo yêu cầu trả hàng',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {contextHolder}

      <Modal
        open={open}
        title="Tạo yêu cầu trả hàng nhà cung cấp"
        onCancel={onClose}
        width={650}
        destroyOnHidden
        footer={
          <Space>
            <Button onClick={onClose}>
              Hủy
            </Button>
            <Button
              type="primary"
              loading={saving}
              onClick={handleSubmit}
              style={{
                background: '#06458e',
              }}
            >
              Xác nhận trả hàng
            </Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 20 }}
          message="Trả hàng nhà cung cấp"
          description="Chọn phiếu nhập đã lưu và vật tư cần trả. Yêu cầu trả hàng được quản lý riêng, không làm hủy phiếu nhập."
        />

        <Form
          form={form}
          layout="vertical"
          requiredMark
        >
          <Form.Item
            name="receiptId"
            label="Phiếu nhập"
            rules={[
              {
                required: true,
                message: 'Vui lòng chọn phiếu nhập',
              },
            ]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Chọn phiếu nhập"
              options={receipts
                .filter(
                  (item) =>
                    item.status === 'draft',
                )
                .map((item) => ({
                  value: item.id,
                  label:
                    item.documentNumber ||
                    'Phiếu chưa có số chứng từ',
                }))}
              onChange={() => {
                form.setFieldsValue({
                  materialCode: undefined,
                  returnQuantity: undefined,
                });
              }}
            />
          </Form.Item>

          <Form.Item
            name="materialCode"
            label="Vật tư cần trả"
            rules={[
              {
                required: true,
                message: 'Vui lòng chọn vật tư',
              },
            ]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Chọn vật tư"
              disabled={!selectedReceipt}
              options={materialOptions}
            />
          </Form.Item>

          {selectedMaterial && (
            <Alert
              style={{ marginBottom: 16 }}
              type="warning"
              showIcon
              message={
                selectedMaterial.materialName ||
                selectedMaterial.materialCode
              }
              description={
                <Space
                  direction="vertical"
                  size={2}
                >
                  <Typography.Text>
                    Số lượng chứng từ:{' '}
                    <strong>
                      {selectedMaterial.quantity ?? 0}
                    </strong>
                  </Typography.Text>

                  <Typography.Text>
                    Số lượng kiểm đếm:{' '}
                    <strong>
                      {selectedMaterial.countedQuantity ??
                        'Chưa nhập'}
                    </strong>
                  </Typography.Text>

                  <Typography.Text>
                    Chất lượng:{' '}
                    <strong>
                      {selectedMaterial.qualityResult ===
                      'failed'
                        ? 'Không đạt'
                        : selectedMaterial.qualityResult ===
                            'passed'
                          ? 'Đạt'
                          : 'Chưa kiểm tra'}
                    </strong>
                  </Typography.Text>
                </Space>
              }
            />
          )}

          <Form.Item
            name="reason"
            label="Lý do trả hàng"
            rules={[
              {
                required: true,
                message: 'Vui lòng chọn lý do',
              },
            ]}
          >
            <Select
              placeholder="Chọn lý do"
              options={[
                {
                  value: 'quality_failed',
                  label: 'Không đạt chất lượng',
                },
                {
                  value: 'quantity_shortage',
                  label: 'Không đủ số lượng',
                },
                {
                  value: 'other',
                  label: 'Lý do khác',
                },
              ]}
            />
          </Form.Item>

          <Form.Item
            name="returnQuantity"
            label="Số lượng cần giao lại"
            rules={[
              {
                required: true,
                message: 'Vui lòng nhập số lượng',
              },
              {
                type: 'number',
                min: 1,
                message: 'Số lượng phải lớn hơn 0',
              },
            ]}
          >
            <InputNumber
              min={1}
              precision={0}
              style={{ width: '100%' }}
              placeholder="Nhập số lượng"
            />
          </Form.Item>

          <Form.Item
            name="reasonNote"
            label="Ghi chú"
          >
            <Input.TextArea
              rows={3}
              maxLength={500}
              showCount
              placeholder="Mô tả tình trạng hàng và yêu cầu nhà cung cấp xử lý..."
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
