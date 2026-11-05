
import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Table,
  Tag,
  Typography,
  message,
  Radio,
} from 'antd';

import {
  addSupplierRedelivery,
  getAcceptedRedeliveryQuantity,
  getRemainingRedeliveryQuantity,
} from './supplierReturnStorage';

import type {
  CreateRedeliveryInput,
  SupplierReturn,
} from './supplierReturn.types';

interface Props {
  open: boolean;
  supplierReturn: SupplierReturn | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function RedeliveryModal({
  open,
  supplierReturn,
  onClose,
  onSuccess,
}: Props) {
  const [form] =
    Form.useForm<CreateRedeliveryInput>();

  const [messageApi, contextHolder] =
    message.useMessage();

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      form.resetFields();
    }
  }, [open, supplierReturn?.id, form]);

  const handleSubmit = async () => {
    if (!supplierReturn) return;

    try {
      const values = await form.validateFields();

      setSaving(true);

      addSupplierRedelivery(
        supplierReturn.id,
        values,
      );

      messageApi.success(
        'Đã ghi nhận lần giao bù',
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
          : 'Không thể ghi nhận giao bù',
      );
    } finally {
      setSaving(false);
    }
  };

  const remaining = supplierReturn
    ? getRemainingRedeliveryQuantity(
        supplierReturn,
      )
    : 0;

  return (
    <>
      {contextHolder}

      <Modal
        open={open}
        title="Ghi nhận nhà cung cấp giao bù"
        onCancel={onClose}
        width={720}
        destroyOnHidden
        footer={
          <Space>
            <Button onClick={onClose}>
              Đóng
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={!supplierReturn || remaining <= 0}
              onClick={handleSubmit}
              style={{ background: '#06458e' }}
            >
              Lưu lần giao bù
            </Button>
          </Space>
        }
      >
        {supplierReturn && (
          <Space
            direction="vertical"
            size={18}
            style={{ width: '100%' }}
          >
            <Alert
              type="info"
              showIcon
              message={`Yêu cầu ${supplierReturn.returnCode}`}
              description={`Nhà cung cấp: ${supplierReturn.supplierName}`}
            />

            <Descriptions
              bordered
              size="small"
              column={2}
              items={[
                {
                  key: 'material',
                  label: 'Mã vật tư',
                  children:
                    supplierReturn.material.materialCode,
                },
                {
                  key: 'name',
                  label: 'Tên vật tư',
                  children:
                    supplierReturn.material.materialName,
                },
                {
                  key: 'required',
                  label: 'Cần giao lại',
                  children:
                    supplierReturn.material.returnQuantity,
                },
                {
                  key: 'accepted',
                  label: 'Đã giao đạt',
                  children:
                    getAcceptedRedeliveryQuantity(
                      supplierReturn,
                    ),
                },
                {
                  key: 'remaining',
                  label: 'Còn thiếu',
                  children: (
                    <Typography.Text
                      strong
                      type={
                        remaining > 0
                          ? 'danger'
                          : 'success'
                      }
                    >
                      {remaining}
                    </Typography.Text>
                  ),
                },
                {
                  key: 'unit',
                  label: 'Đơn vị tính',
                  children:
                    supplierReturn.material.unit || '—',
                },
              ]}
            />

            {remaining > 0 ? (
              <Form
                form={form}
                layout="vertical"
                initialValues={{
                  qualityResult: 'passed',
                  note: '',
                }}
              >
                <Form.Item
                  name="quantity"
                  label="Số lượng giao lại"
                  rules={[
                    {
                      required: true,
                      message:
                        'Vui lòng nhập số lượng',
                    },
                    {
                      type: 'number',
                      min: 1,
                      message:
                        'Số lượng phải lớn hơn 0',
                    },
                  ]}
                >
                  <InputNumber
                    min={1}
                    precision={0}
                    style={{ width: '100%' }}
                    placeholder="Số lượng thực tế nhận"
                  />
                </Form.Item>

                
<Form.Item
  name="qualityResult"
  label="Kết quả kiểm tra chất lượng"
  rules={[
    {
      required: true,
      message: 'Vui lòng chọn kết quả',
    },
  ]}
>
  <Radio.Group
    optionType="button"
    buttonStyle="solid"
    options={[
      {
        label: 'Đạt',
        value: 'passed',
      },
      {
        label: 'Không đạt',
        value: 'failed',
      },
    ]}
  />
</Form.Item>


                <Form.Item
                  name="note"
                  label="Ghi chú"
                >
                  <Input.TextArea
                    rows={3}
                    maxLength={500}
                    placeholder="Ghi chú tình trạng hàng giao lại..."
                  />
                </Form.Item>
              </Form>
            ) : (
              <Alert
                type="success"
                showIcon
                message="Nhà cung cấp đã giao đủ số lượng hàng đạt"
              />
            )}

            <Typography.Title level={5}>
              Lịch sử giao bù
            </Typography.Title>

            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={
                supplierReturn.redeliveries
              }
              columns={[
                {
                  title: 'THỜI GIAN',
                  dataIndex: 'deliveredAt',
                  render: (value: string) =>
                    new Date(
                      value,
                    ).toLocaleString('vi-VN'),
                },
                {
                  title: 'SỐ LƯỢNG',
                  dataIndex: 'quantity',
                },
                {
                  title: 'CHẤT LƯỢNG',
                  dataIndex: 'qualityResult',
                  render: (value: string) =>
                    value === 'passed' ? (
                      <Tag color="green">
                        Đạt
                      </Tag>
                    ) : (
                      <Tag color="red">
                        Không đạt
                      </Tag>
                    ),
                },
                {
                  title: 'GHI CHÚ',
                  dataIndex: 'note',
                },
              ]}
            />
          </Space>
        )}
      </Modal>
    </>
  );
}
