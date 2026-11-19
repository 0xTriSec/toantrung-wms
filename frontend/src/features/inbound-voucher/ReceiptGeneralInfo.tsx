
import { AutoComplete, Col, DatePicker, Form, Input, Row, Select } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { fetchSuppliers, fetchWarehouses } from '../material-catalog/catalogApi';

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
  const [suppliers, setSuppliers] = useState<
    { code: string; name: string; isActive: boolean }[]
  >([]);
  const [warehouses, setWarehouses] = useState<
    { warehouseCode: string; warehouseName: string }[]
  >([]);

  // Danh mục lấy từ API BE (Giai đoạn 2, P0.2) — không đọc localStorage.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchSuppliers(), fetchWarehouses()])
      .then(([partnerRows, warehouseRows]) => {
        if (cancelled) return;
        setSuppliers(
          partnerRows.map((row) => ({
            code: row.code,
            name: row.name,
            isActive: row.isActive,
          })),
        );
        setWarehouses(
          warehouseRows.map((row) => ({
            warehouseCode: row.warehouseCode,
            warehouseName: row.warehouseName,
          })),
        );
      })
      .catch(() => {
        // Danh mục lỗi không chặn nhập phiếu — người dùng vẫn nhập tay được.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const { supplierOptions, inboundPartyOptions, warehouseOptions } = useMemo(() => {
    const partners = suppliers.filter((item) => item.isActive);
    return {
      supplierOptions: partners.map((item) => ({
        value: `${item.code} · ${item.name}`,
        label: `${item.code} · ${item.name}`,
      })),
      inboundPartyOptions: partners.map((item) => ({
        value: `${item.code} · ${item.name}`,
        label: `${item.code} · ${item.name}`,
      })),
      warehouseOptions: warehouses.map((item) => ({
        value: item.warehouseCode,
        label: `${item.warehouseCode} · ${item.warehouseName}`,
      })),
    };
  }, [suppliers, warehouses]);
  return (
    <Row gutter={[16, 4]} className="receipt-general-grid">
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
          extra="Ví dụ: MH20260001 — tiền tố MH/PNK + dãy số."
        >
          <Input placeholder="VD: MH20260001" allowClear autoComplete="off" />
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
            placeholder="Chọn ngày"
            style={{ width: '100%' }}
            allowClear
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
          extra="Gõ để tìm NCC, hoặc nhập mã nhân viên nội bộ."
        >
          <AutoComplete
            options={receiptType === 'purchase' || receiptType === 'warranty' ? supplierOptions : inboundPartyOptions}
            placeholder="VD: KH034 · Tên NCC — gõ để tìm nhanh"
            allowClear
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
            showSearch
            allowClear
            optionFilterProp="label"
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
            placeholder="Chọn loại nhập kho"
            allowClear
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
          extra="Diễn giải rõ lý do nhập để đối chiếu sổ cái sau này."
        >
          <Input.TextArea
            rows={2}
            placeholder="VD: Mua thêm cho dự án A — theo HĐ 123…"
            maxLength={500}
            showCount
            autoSize={{ minRows: 2, maxRows: 4 }}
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
          placeholder="Bình thường / Có hư hỏng…"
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
          placeholder="Ghi chú thêm về tình trạng (nếu có)"
          maxLength={500}
          showCount
          autoSize={{ minRows: 2, maxRows: 3 }}
        />
      </Form.Item>
    </Col>
    </Row>
  );
}
