
import { AutoComplete, Button, Col, DatePicker, Form, Input, Row, Select } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { fetchSuppliers, fetchWarehouses } from '../material-catalog/catalogApi';
import {
  pickDocumentNumberSuggestion,
  suggestNextDocumentNumbers,
} from './documentNumberSuggestion';
import { getReceiptDocuments } from './receiptStorage';
import { fetchInboundVouchers } from './inboundVoucherApi';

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

export default function ReceiptGeneralInfo({
  mode = 'full',
}: {
  /**
   * - full: hiển thị đầy đủ (màn kiểm nhận / phiếu cũ).
   * - purchase: màn ĐƠN MUA (BA 2026-11-22) — ẩn Tình trạng / Ghi chú tình trạng
   *   vì phiếu lúc tạo là hoạt động đặt mua, không phải xác nhận đã nhận hàng.
   */
  mode?: 'full' | 'purchase';
}) {
  const receiptType = Form.useWatch('receiptType');
  const form = Form.useFormInstance();
  const documentNumber = Form.useWatch('documentNumber');
  const [suppliers, setSuppliers] = useState<
    { code: string; name: string; isActive: boolean }[]
  >([]);
  const [warehouses, setWarehouses] = useState<
    { warehouseCode: string; warehouseName: string }[]
  >([]);
  // Gợi ý số CT tiếp theo (UX thuần túy, không đụng API/validation):
  // PNK003 -> PNK004, MH20260001 -> MH20260002. Chỉ đọc danh sách hiện có,
  // không tự sinh mã phía backend, không ép trùng (BE vẫn chặn DOCUMENT_EXISTS).
  const [docSuggestions, setDocSuggestions] = useState<
    { prefix: string; next: string }[]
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

  // Nạp gợi ý số CT tiếp theo từ local + API (chỉ đọc, không ghi).
  useEffect(() => {
    let cancelled = false;
    try {
      const localCodes = getReceiptDocuments().map((r) => r.documentNumber);
      setDocSuggestions(suggestNextDocumentNumbers(localCodes));
    } catch {
      // local hỏng không chặn form.
    }
    void fetchInboundVouchers(1, 100)
      .then((page) => {
        if (cancelled) return;
        const apiCodes = (page.items ?? [])
          .map((v) => v.receiptNumber)
          .filter((c): c is string => Boolean(c));
        let localCodes: string[] = [];
        try {
          localCodes = getReceiptDocuments().map((r) => r.documentNumber);
        } catch {
          localCodes = [];
        }
        setDocSuggestions(suggestNextDocumentNumbers([...apiCodes, ...localCodes]));
      })
      .catch(() => {
        // Mất mạng/quyền xem: giữ gợi ý từ local, không chặn nhập tay.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestedNext = pickDocumentNumberSuggestion(docSuggestions, documentNumber);
  const documentNumberOptions = docSuggestions.map((s) => ({
    value: s.next,
    label: s.next,
  }));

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
  void form;
  const applySuggestedNext = () => {
    if (suggestedNext) form.setFieldsValue({ documentNumber: suggestedNext });
  };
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
          extra={
            suggestedNext ? (
              <span>
                Gợi ý số tiếp theo:{' '}
                <Button
                  type="link"
                  size="small"
                  style={{ padding: 0, height: 'auto' }}
                  onClick={applySuggestedNext}
                >
                  {suggestedNext}
                </Button>{' '}
                — bấm để điền. Vẫn kiểm tra trùng khi lưu.
              </span>
            ) : (
              'Ví dụ: MH20260001 — tiền tố MH/PNK + dãy số.'
            )
          }
        >
          <AutoComplete
            options={documentNumberOptions}
            placeholder={suggestedNext ? `VD: ${suggestedNext}` : 'VD: MH20260001'}
            allowClear
            filterOption={(input, option) =>
              String(option?.value ?? '')
                .toLowerCase()
                .includes(input.toLowerCase())
            }
          />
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

      {mode === 'purchase' ? null : (
        <>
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
        </>
      )}
    </Row>
  );
}
