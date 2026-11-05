
import { Col, DatePicker, Form, Input, Row, Select } from 'antd';
import dayjs from 'dayjs';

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
          ]}
        >
          <Input placeholder="Nhập số chứng từ" />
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
          label="Nhà cung cấp"
          name="inboundParty"
          rules={[
            {
              required: true,
              message: 'Vui lòng nhập nhà cung cấp',
            },
          ]}
        >
          <Input placeholder="Nhập nhà cung cấp" />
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
            options={[
              { value: 'KHOTP', label: 'KHOTP' },
              { value: 'KCTY', label: 'KCTY' },
              { value: 'KHO01', label: 'KHO01' },
            ]}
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
              { value: 'return', label: 'Nhập trả lại' },
              { value: 'transfer', label: 'Nhập điều chuyển' },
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
      >
        <Select
          placeholder="Chọn tình trạng"
          allowClear
          options={[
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
