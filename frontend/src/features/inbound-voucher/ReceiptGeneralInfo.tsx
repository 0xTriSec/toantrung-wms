
import { AutoComplete, Button, Col, DatePicker, Form, Input, Row, Select } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchSuppliers, fetchWarehouses } from '../material-catalog/catalogApi';
import {
  pickDocumentNumberSuggestion,
  suggestNextDocumentNumbers,
} from './documentNumberSuggestion';
import { getReceiptDocuments } from './receiptStorage';
import { fetchInboundVouchers } from './inboundVoucherApi';
import {
  RECEIPT_TYPE_OPTIONS,
  isAllowedReceiptType,
  CONDITION_OPTIONS,
  isRecoveryWarehouse,
  RECOVERY_CONDITION_OPTIONS,
} from './receiptTypes';
import { fetchProjectSites } from '../material-catalog/catalogApi';
import { fetchRecoveryReturns } from './recoveryReturnApi';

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
  // Kho nhập hiện tại — quyết định có hỏi Mã KH hay Mã SPCT (BA 2026-11-29).
  const warehouseCode = Form.useWatch('warehouseCode');
  // Vật tư thu hồi về TỪ CÔNG TRÌNH, không từ nhà cung cấp.
  const isRecovery = isRecoveryWarehouse(warehouseCode);
  /**
   * Cờ "đang ở chế độ thu hồi" dùng TRONG CALLBACK bất đồng bộ (BA 2026-11-29
   * lần 5).
   *
   * Vì sao cần ref: effect nạp gợi ý số chứng từ của PHIẾU NHẬP (`[]`) và
   * effect nạp gợi ý của PHIẾU THU HỒI (`[isRecovery]`) có thể hoàn tất
   * theo bất kỳ thứ tự nào. Nếu effect phiếu nhập set state SAU CÙNG lúc
   * effect thu hồi, nó **ghi đè** danh sách `TH` -> kế toán thấy gợi ý
   * `PNK...` cho một phiếu thu hồi -> lập nhầm loại chứng từ.
   * `ref` cho phép callback async đọc trạng thái HIỆN TẠI (không stale).
   */
  const isRecoveryRef = useRef(isRecovery);
  isRecoveryRef.current = isRecovery;
  const [suppliers, setSuppliers] = useState<
    { code: string; name: string; isActive: boolean }[]
  >([]);
  const [warehouses, setWarehouses] = useState<
    { warehouseCode: string; warehouseName: string }[]
  >([]);
  // Danh mục công trình — gợi ý Mã SPCT khi nhập vật tư về kho thu hồi
  // (BA 2026-11-29). Chỉ đọc; danh mục lỗi không chặn nhập tay.
  const [projects, setProjects] = useState<
    { code: string; name: string; isActive: boolean }[]
  >([]);
  // Gợi ý số CT tiếp theo (UX thuần túy, không đụng API/validation):
  // PNK003 -> PNK004, MH20260001 -> MH20260002. Chỉ đọc danh sách hiện có,
  // không tự sinh mã phía backend, không ép trùng (BE vẫn chặn DOCUMENT_EXISTS).
  const [docSuggestions, setDocSuggestions] = useState<
    { prefix: string; next: string }[]
  >([]);

  // BA 2026-11-29: kho thu hồi -> xóa Mã KH/ĐT nhập (vật tư thu hồi không
  // có NCC) và ngược lại -> xóa Mã SPCT để không gửi nhầm sang API khác.
  //
  // Chỉ chạy khi kho THỰC SỰ đổi (so với lần render trước), để không xóa
  // Mã SPCT vừa được nạp khi mở phiếu nháp kho thu hồi để sửa.
  const prevIsRecovery = useRef(isRecovery);
  useEffect(() => {
    if (prevIsRecovery.current === isRecovery) return;
    prevIsRecovery.current = isRecovery;
    if (isRecovery) {
      form.setFieldValue('inboundParty', undefined);
    } else {
      form.setFieldValue('recoveryProjectCode', undefined);
    }
  }, [isRecovery, form]);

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

  // Nạp danh mục công trình — chỉ khi kho nhập là kho thu hồi (BA 2026-11-29).
  // Chỉ đọc; lỗi danh mục không chặn người dùng nhập tay mã công trình.
  useEffect(() => {
    if (!isRecovery) {
      setProjects([]);
      return;
    }
    let cancelled = false;
    void fetchProjectSites({ isActive: true })
      .then((rows) => {
        if (cancelled) return;
        setProjects(
          rows.map((row) => ({
            code: row.code,
            name: row.name,
            isActive: row.isActive,
          })),
        );
      })
      .catch(() => {
        // Danh mục lỗi không chặn nhập phiếu — người dùng vẫn nhập tay được.
      });
    return () => {
      cancelled = true;
    };
  }, [isRecovery]);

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
        setDocSuggestions((prev) => {
          // BA 2026-11-29 lần 5: nếu đã ở CHẾ ĐỘ THU HỒI thì gợi ý số
          // chứng từ phải theo prefix `TH` — KHÔNG trộn PNK/MH của phiếu nhập
          // kho vào (gợi ý sai loại phiếu -> kế toán lập nhầm chứng từ).
          // Không đồng bộ được: giữ gợi ý TH đã nạp.
          if (isRecoveryRef.current) return prev;
          return suggestNextDocumentNumbers([...apiCodes, ...localCodes]);
        });
      })
      .catch(() => {
        // Mất mạng/quyền xem: giữ gợi ý từ local, không chặn nhập tay.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // BA 2026-11-29: kho thu hồi -> gợi ý số phiếu TH theo phiếu thu hồi đã có
  // (GET /recovery/returns). Chỉ đọc, lỗi không chặn nhập tay.
  //
  // BA 2026-11-29 lần 5: khi ở CHẾ ĐỘ THU HỒI, danh sách gợi ý phải là của
  // PHIẾU THU HỒI (prefix `TH`) — THAY THẾ gợi ý PNK/MH của phiếu nhập kho,
  // không trộn lẫn (gợi ý sai loại phiếu -> kế toán lập nhầm chứng từ).
  useEffect(() => {
    isRecoveryRef.current = isRecovery;
    if (!isRecovery) return;
    let cancelled = false;
    void fetchRecoveryReturns(1, 100)
      .then((page) => {
        if (cancelled) return;
        const codes = (page.items ?? [])
          .map((item) => item.returnNumber)
          .filter((code): code is string => Boolean(code));
        if (!codes.length) return;
        setDocSuggestions((prev) =>
          suggestNextDocumentNumbers([
            ...codes,
            ...prev
              .filter((item) => item.prefix === 'TH')
              .map((item) => item.next),
          ]),
        );
      })
      .catch(() => {
        // Không có quyền xem / mất mạng: giữ gợi ý hiện có, không chặn nhập tay.
      });
    return () => {
      cancelled = true;
    };
  }, [isRecovery]);

  const suggestedNext = pickDocumentNumberSuggestion(
    docSuggestions,
    documentNumber,
    isRecovery ? 'TH' : undefined,
  );
  /**
   * Danh sách gợi ý số chứng từ — LỌC THEO LOẠI PHIẾU (BA 2026-11-29 lần 5).
   *
   * Phiếu thu hồi chỉ gợi ý prefix `TH`; phiếu nhập kho không gợi ý `TH`.
   * Trước đây gợi ý trộn LẪN hai loại -> kế toán mở form điều chỉnh phiếu
   * thu hồi mà thấy `PNK...` -> dễ lập nhầm loại chứng từ.
   */
  const documentNumberOptions = docSuggestions
    .filter((s) => (isRecovery ? s.prefix === 'TH' : s.prefix !== 'TH'))
    .map((s) => ({
      value: s.next,
      label: s.next,
    }));

  const { supplierOptions, inboundPartyOptions, warehouseOptions, projectOptions } = useMemo(() => {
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
      // Gợi ý Mã SPCT (danh mục công trình) — dùng khi kho nhập là kho thu hồi.
      projectOptions: projects
        .filter((item) => item.isActive)
        .map((item) => ({
          value: item.code,
          label: `${item.code} · ${item.name}`,
        })),
    };
  }, [suppliers, warehouses, projects]);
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
            {
              // BA 2026-11-29: kho thu hồi dùng tiền tố TH (phiếu thu hồi),
              // còn phiếu nhập kho dùng MH / PNK.
              pattern: isRecovery
                ? /^TH\d+$/i
                : /^(MH|PNK)\d+$/i,
              message: isRecovery
                ? 'Dùng tiền tố TH, theo sau là phần số. VD: TH2026000001.'
                : 'Dùng tiền tố MH hoặc PNK, theo sau là phần số.',
            },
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
              isRecovery
                ? 'Ví dụ: TH2026000001 — tiền tố TH + dãy số (phiếu thu hồi).'
                : 'Ví dụ: MH20260001 — tiền tố MH/PNK + dãy số.'
            )
          }
        >
          <AutoComplete
            options={documentNumberOptions}
            placeholder={
              suggestedNext
                ? `VD: ${suggestedNext}`
                : isRecovery
                  ? 'VD: TH2026000001'
                  : 'VD: MH20260001'
            }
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
        {isRecovery ? (
          // BA 2026-11-29: vật tư thu hồi về TỪ CÔNG TRÌNH, không từ NCC.
          // Ô "Mã KH / Đối tượng nhập" bị ẩn (rỗng) — chỉ hỏi Mã SPCT.
          <Form.Item
            label="Mã SPCT (Công trình)"
            name="recoveryProjectCode"
            rules={[
              {
                required: true,
                message: 'Vui lòng nhập mã công trình nguồn gốc',
              },
            ]}
            extra="Kho thu hồi nhận vật tư từ công trình — chọn mã SPCT để truy vết nguồn gốc."
          >
            <AutoComplete
              options={projectOptions}
              placeholder="VD: CT_DEMO_001 — gõ để tìm công trình"
              allowClear
              filterOption={(input, option) =>
                String(option?.label ?? '')
                  .toLocaleLowerCase('vi')
                  .includes(input.toLocaleLowerCase('vi'))
              }
            />
          </Form.Item>
        ) : (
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
        )}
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

      {/*
        BA 2026-11-29: kho thu hồi KHÔNG có "Loại nhập".
        Lý do: vật tư thu hồi về TỪ CÔNG TRÌNH, không phải mua/nhập hàng
        theo loại nhập kho. Giữ field bắt buộc sẽ chặn người dùng vô ích.
        `receiptType` là thuần FE (không gửi lên BE) nên ẩn đi không ảnh
        hưởng hợp đồng API.
      */}
      {isRecovery ? null : (
        <Col xs={24} md={12}>
          <Form.Item
            label="Loại nhập"
            name="receiptType"
            rules={[
              {
                required: true,
                message: 'Vui lòng chọn loại nhập',
              },
              {
                // Chặn cả giá trị không nằm trong danh mục hợp lệ (VD: phiếu
                // nháp cũ đã lưu "recovered"/"return" trước khi bỏ 2 loại này).
                validator: (_, value) =>
                  !value || isAllowedReceiptType(value)
                    ? Promise.resolve()
                    : Promise.reject(new Error('Loại nhập không hợp lệ, vui lòng chọn lại')),
              },
            ]}
          >
            <Select
              placeholder="Chọn loại nhập kho"
              allowClear
              options={RECEIPT_TYPE_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              }))}
            />
          </Form.Item>
        </Col>
      )}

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
              rules={[{ validator: (_, value) => !value ||
                (isRecovery
                  ? RECOVERY_CONDITION_OPTIONS.some((option) => option.value === value)
                  : CONDITION_OPTIONS.some((option) => option.value === value))
                ? Promise.resolve()
                : Promise.reject(new Error('Tình trạng không hợp lệ, vui lòng chọn lại')) }]}
            >
              <Select
                placeholder={
                  isRecovery
                    ? 'Dùng được / Cần sửa / Loại bỏ…'
                    : 'Bình thường / Có hư hỏng…'
                }
                allowClear
                options={(isRecovery ? RECOVERY_CONDITION_OPTIONS : CONDITION_OPTIONS).map(
                  (option) => ({
                    value: option.value,
                    label: option.label,
                  }),
                )}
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
