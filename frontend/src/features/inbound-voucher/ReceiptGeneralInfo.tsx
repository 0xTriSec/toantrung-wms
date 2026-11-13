
import { AutoComplete, Col, DatePicker, Form, Input, Row, Select } from 'antd';
import dayjs from 'dayjs';
import { useMemo } from 'react';
import { getEntities } from '../material-catalog/materialStorage';

export interface ReceiptGeneralInfoValues {
  documentNumber: string;
  documentDate: dayjs.Dayjs;
  inboundParty: string;
  warehouseCode: string;
  receiptType: string;
  description?: string;
  condition?: string;
 conditionNote?: string;
}

export default function ReceiptGeneralInfo() {
  const receiptType = Form.useWatch('receiptType');
  const { supplierOptions, inboundPartyOptions, warehouseOptions } = useMemo(() => {
    try {
      const partners = getEntities('suppliers').filter((item) => item.isActive);
      return {
        supplierOptions: partners.filter((item) => item.partnerType === 'SUPPLIER').map((item) => ({
          value: `${item.code} · ${item.name}`,
          label: `${item.code} · ${item.name}`,
        })),
        inboundPartyOptions: partners.map((item) => ({
          value: `${item.code} · ${item.name}`,
          label: `${item.code} · ${item.name}`,
        })),
        warehouseOptions: getEntities('warehouses').filter((item) => item.isActive).map((item) => ({
          value: item.code,
          label: `${item.code} · ${item.name}`,
        })),
      };
    } catch {
      return { supplierOptions: [], inboundPartyOptions: [], warehouseOptions: [] };
    }
  }, []);
  return (
    <Row gutter={[12, 0]}>
      <Col xs={24} sm={12} lg={8}>
        <Form.Item
          label="Số chứng từ"
          name="documentNumber"
          rules={[
            {
              required: true,
              message: 'Vui lòng nhập số chứng từ',
            },
            { pattern: /^(MH|PNK)\d+$/i, message: 'Dùng tiền tố MH hoặc PNK, theo sau là phần số.' },
          ]}
        >
          <Input placeholder="MH hoặc PNK + năm, tháng, số thứ tự" />
        </Form.Item>
      </Col>

      <Col xs={24} md={12} xl={8}>
        <Form.Item
          label="Ngày chứng từ"
          name="documentDate"
          rules={[
            {
              required: true,
              message: 'Vui lòng chọn ngày chứng từ',
            },
          ]}
        >
          <DatePicker
            format="DD/MM/YYYY"
            style={{ width: '100%' }}
          />
        </Form.Item>
      </Col>

      <Col xs={24} md={12} xl={8}>
        <Form.Item
          label="Mã KH / Đối tượng nhập"
          name="inboundParty"
          rules={[
            {
              required: true,
              message: 'Vui lòng nhập mã đối tượng',
            },
          ]}
        >
          <AutoComplete
            options={receiptType === 'purchase' || receiptType === 'warranty' ? supplierOptions : inboundPartyOptions}
            placeholder="Chọn đối tác hoặc nhập mã nhân viên từ hệ thống"
            filterOption={(input, option) => String(option?.label ?? '').toLocaleLowerCase('vi').includes(input.toLocaleLowerCase('vi'))}
          />
        </Form.Item>
      </Col>

      <Col xs={24} md={12}>
        <Form.Item
          label="Kho nhập"
          name="warehouseCode"
          rules={[
            {
              required: true,
              message: 'Vui lòng chọn kho nhập',
            },
          ]}
        >
          <Select
            placeholder="Chọn kho nhập"
            options={warehouseOptions}
          />
        </Form.Item>
      </Col>

      <Col xs={24} md={12}>
        <Form.Item
          label="Loại nhập"
          name="receiptType"
          rules={[
            {
              required: true,
              message: 'Vui lòng chọn loại nhập',
            },
          ]}
        >
          <Select
            placeholder="Chọn loại nhập"
            options={[
              { value: 'purchase', label: 'Nhập mua' },
              { value: 'production', label: 'Nhập thành phẩm' },
              { value: 'return', label: 'Nhập vật tư dư trả lại' },
              { value: 'recovered', label: 'Nhập vật tư thu hồi' },
              { value: 'warranty', label: 'Nhập hàng bảo hành thay thế' },
              { value: 'other', label: 'Nhập khác' },
            ]}
          />
        </Form.Item>
      </Col>

      <Col span={24}>
        <Form.Item
          label="Diễn giải"
          name="description"
        >
          <Input.TextArea
            rows={3}
            placeholder="Nhập diễn giải cho phiếu nhập kho"
            maxLength={500}
            showCount
          />
        </Form.Item>
      </Col>

      <Col xs={24} md={12}>
      <Form.Item
        label="Tình trạng"
        name="condition"
        rules={[{ validator: (_, value) => receiptType !== 'recovered' ||
          ['usable', 'repair', 'discard'].includes(value)
          ? Promise.resolve()
          : Promise.reject(new Error('Chọn tình trạng vật tư thu hồi')) }]}
      >
        <Select
          placeholder="Chọn tình trạng"
          allowClear
          options={receiptType === 'recovered' ? [
            { value: 'usable', label: 'Dùng được' },
            { value: 'repair', label: 'Cần sửa' },
            { value: 'discard', label: 'Loại bỏ' },
          ] : [
            { value: 'good', label: 'Bình thường' },
            { value: 'damaged', label: 'Có hư hỏng' },
            { value: 'other', label: 'Khác' },
          ]}
        />
      </Form.Item>
    </Col>

    <Col xs={24} md={12}>
      <Form.Item
        label="Ghi chú tình trạng"
        name="conditionNote"
      >
        <Input.TextArea
          rows={2}
          placeholder="Nhập ghi chú tình trạng"
          maxLength={500}
          showCount
        />
      </Form.Item>
    </Col>
    </Row>
  );
}
