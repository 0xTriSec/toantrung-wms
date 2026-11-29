import { fetchMaterialOptions } from './materialAdapter';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DeleteOutlined, PlusOutlined, ThunderboltOutlined } from '@ant-design/icons';
import {
  AutoComplete,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Table,
  Tooltip,
  Typography,
} from 'antd';

import type { ReceiptMaterialFormValue } from './receiptForm.types';
import {
  isRecoveryWarehouse,
  RECOVERY_CONDITION_OPTIONS,
} from './receiptTypes';
import {
  fetchRecoveryMaterialSuggestions,
  fetchRecoveryProjectMaterials,
} from './recoveryReturnApi';
import {
  buildRecoveryMaterialSuggestions,
  fillMaterialsFromSuggestions,
} from './recoverySuggestions';
import { fetchProjectSites } from '../material-catalog/catalogApi';

const { Text } = Typography;

interface MaterialOption {
  code: string;
  name: string;
  unit: string;
  category?: string;
  isActive?: boolean;
}

/** Hiển thị số tiền kiểu Việt Nam: dấu chấm sau mỗi 3 số (12.400.000). Chỉ UI, không đổi giá trị form. */
export const formatThousandVN = (v: number | string | undefined | null): string => {
  if (v === undefined || v === null || v === '') return '';
  const num = typeof v === 'string' ? Number(String(v).replace(/\./g, '').replace(/,/g, '.')) : v;
  if (typeof num !== 'number' || !Number.isFinite(num)) return '';
  return num.toLocaleString('vi-VN');
};

export const parseThousandVN = (display: string | undefined): number => {
  if (!display) return '' as unknown as number;
  // Bỏ dấu chấm phân cách nghìn, giữ dấu trừ và 1 dấu chấm thập phân.
  const noSpace = display.replace(/\s/g, '');
  const cleaned = noSpace.replace(/\./g, '').replace(/,/g, '.').replace(/[^0-9.\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return '' as unknown as number;
  const parts = cleaned.split('.');
  const normalized = parts.length <= 1 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
  const num = Number(normalized);
  return (Number.isFinite(num) ? num : '') as unknown as number;
};

/** Thành tiền = số lượng x đơn giá + chi phí phát sinh của dòng. */
export function lineAmount(line?: ReceiptMaterialFormValue): number {
  if (!line || typeof line.quantity !== 'number' || typeof line.unitPrice !== 'number') return 0;
  return line.quantity * line.unitPrice + (line.cost ?? 0);
}

/** Tổng tiền của cả phiếu. */
export function totalAmount(lines?: ReceiptMaterialFormValue[]): number {
  return (lines ?? []).reduce((sum, line) => sum + lineAmount(line), 0);
}

/**
 * Bảng vật tư cho ĐƠN MUA (kế toán kho tạo phiếu nhập).
 *
 * Không có các trường kiểm nhận (số lượng kiểm đếm, kết quả đếm, chất lượng,
 * tình trạng vật tư, mã lô) — những trường đó thuộc màn hình KIỂM NHẬN TẠI KHO
 * (ReceiptMaterialList). Ở đây chỉ có: mã, tên, đơn vị tính, số lượng,
 * đơn giá, thành tiền (tự tính) và tổng tiền.
 */
export default function PurchaseMaterialList({
  readOnly = false,
}: { readOnly?: boolean }) {
  const form = Form.useFormInstance();
  const watchedMaterials = Form.useWatch('materials', form) as
    | ReceiptMaterialFormValue[]
    | undefined;
  const materials = watchedMaterials ?? [];

  const [catalogMaterials, setCatalogMaterials] = useState<MaterialOption[]>([]);

  // ==========================================
  // KHO THU HỒI (BA 2026-11-29)
  // ==========================================
  //
  // Vật tư thu hồi về kho thu hồi đến TỪ CÔNG TRÌNH. Khi kho nhập = kho thu
  // hồi, ta:
  //  - gợi ý đúng những vật tư công trình đã nhập/đã xuất (kèm số lượng còn
  //    thu hồi được) để kế toán KHÔNG phải gõ tay;
  //  - ưu tiên các vật tư đó lên đầu dropdown;
  //  - cho chọn tình trạng theo từng dòng (usable/repair/discard).
  const warehouseCode = Form.useWatch('warehouseCode', form);
  const isRecovery = isRecoveryWarehouse(warehouseCode);
  // Mã SPCT đã chọn ở phần thông tin chung.
  const recoveryProjectCode = Form.useWatch('recoveryProjectCode', form);

  // Gợi ý vật tư đang còn tồn ở kho thu hồi.
  const [recoverySuggestions, setRecoverySuggestions] = useState<
    Array<{ code: string; name: string; unit: string; available: string }>
  >([]);
  // Gợi ý vật tư THU HỒI THEO CÔNG TRÌNH đã chọn (BE trả về đúng những
  // cái công trình đó đã nhập/đã xuất + số lượng còn thu hồi được).
  const [projectMaterialSuggestions, setProjectMaterialSuggestions] = useState<
    ReturnType<typeof buildRecoveryMaterialSuggestions>
  >([]);
  // Danh mục công trình — gợi ý cho ô Mã SPCT / MÃ CÔNG TRÌNH.
  const [projectOptions, setProjectOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    void fetchMaterialOptions()
      .then((rows) => {
        if (!cancelled) setCatalogMaterials(rows);
      })
      .catch(() => {
        // Danh mục lỗi không chặn nhập phiếu: dòng đã nhập vẫn hiển thị được.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // BA 2026-11-29: kho thu hồi -> nạp gợi ý vật tư + danh mục công trình.
  // Chỉ đọc; lỗi API không chặn người dùng nhập tay.
  useEffect(() => {
    if (!isRecovery) {
      setRecoverySuggestions([]);
      setProjectOptions([]);
      setProjectMaterialSuggestions([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      fetchRecoveryMaterialSuggestions(
        recoveryProjectCode ? { projectId: recoveryProjectCode } : {},
      ),
      fetchProjectSites({ isActive: true }),
    ])
      .then(([suggestions, projects]) => {
        if (cancelled) return;
        setRecoverySuggestions(
          suggestions.map((item) => ({
            code: item.materialCode,
            name: item.materialName ?? '',
            unit: item.unit ?? '',
            available: item.availableQuantity ?? '0',
          })),
        );
        setProjectOptions(
          projects.map((item) => ({
            value: item.code,
            label: `${item.code} · ${item.name}`,
          })),
        );
      })
      .catch(() => {
        // Danh mục lỗi không chặn nhập phiếu — kế toán vẫn nhập tay được.
      });
    return () => {
      cancelled = true;
    };
  }, [isRecovery, recoveryProjectCode]);

  // BA 2026-11-29: gợi ý vật tư THU HỒI THEO CÔNG TRÌNH đã chọn.
  // Nguồn: BE `GET /recovery/returns/project-materials`.
  useEffect(() => {
    if (!isRecovery || !recoveryProjectCode) {
      setProjectMaterialSuggestions([]);
      return;
    }
    let cancelled = false;
    void fetchRecoveryProjectMaterials(recoveryProjectCode)
      .then((rows) => {
        if (!cancelled) setProjectMaterialSuggestions(buildRecoveryMaterialSuggestions(rows));
      })
      .catch(() => {
        // Gợi ý lỗi KHÔNG chặn nhập tay — kế toán vẫn tự chọn vật tư.
        if (!cancelled) setProjectMaterialSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isRecovery, recoveryProjectCode]);

  /**
   * BA 2026-11-29: đồng bộ Mã SPCT từ thông tin chung xuống từng dòng vật tư.
   *
   * Kho thu hồi chỉ có MỘT nguồn công trình: ô "Mã SPCT (Công trình)" ở phần
   * thông tin chung. Cột "MÃ CÔNG TRÌNH" trong bảng chỉ hiển thị lại giá trị
   * đó — không bắt kế toán nhập lần thứ hai (tránh gõ tay và tránh mâu
   * thuẫn giữa 2 ô).
   *
   * KHÔNG ghi đè dòng đã có mã công trình khác (trường hợp phiếu cũ).
   */
  useEffect(() => {
    if (!isRecovery) return;
    const target = (recoveryProjectCode ?? '').trim();
    if (!target) return;
    const current = (form.getFieldValue('materials') ?? []) as Array<
      Record<string, unknown> | undefined
    >;
    let changed = false;
    const next = current.map((row) => {
      if (!row) return row;
      const existing = String(row.projectCode ?? '').trim();
      if (existing) return row; // đã có mã khác -> giữ nguyên (không ép đè)
      changed = true;
      return { ...row, projectCode: target };
    });
    // LƯU Ý kỹ thuật (AntD 5): ghi mảng vào Form.List phải dùng
    // `setFieldsValue({ materials: next })`. `setFieldValue('materials', ...)`
    // ghi đè đúng key nhưng KHÔNG kích hoạt lại Form.List -> dòng trong bảng
    // không re-render -> người dùng thấy trống dù form đã có giá trị.
    if (changed) form.setFieldsValue({ materials: next });
  }, [isRecovery, recoveryProjectCode, form]);

  /**
   * BA 2026-11-29: tự động điền dòng vật tư từ gợi ý công trình.
   *
   * Chỉ điền vào dòng TRỐNG đầu tiên, không ghi đè dòng đã nhập.
   *
   * Đọc giá trị ĐANG CÓ trong form (getFieldValue) chứ không dùng
   * `Form.useWatch` — useWatch có thể trả về giá trị cũ khi bấm nút ngay sau
   * khi vừa đồng bộ Mã SPCT xuống dòng.
   */
  const handleFillFromProject = () => {
    if (projectMaterialSuggestions.length === 0) return;
    const current = (form.getFieldValue('materials') ?? []) as ReceiptMaterialFormValue[];
    const next = fillMaterialsFromSuggestions(
      current,
      projectMaterialSuggestions,
      (recoveryProjectCode ?? '').trim() || undefined,
    );
    if (!next) return;
    // AntD 5: Form.List phải dùng setFieldsValue (xem giải thích ở trên).
    form.setFieldsValue({ materials: next });
  };

  /**
   * BA 2026-11-29: TỰ ĐỘNG điền vật tư khi gợi ý công trình vừa tải xong.
   *
   * BA yêu cầu "công trình đó đã nhập gì thì hiển thị gợi ý những cái đã
   * nhập đó để thu hồi lại, mình không cần điền thủ công" -> vật tư phải
   * tự xuất hiện, không bắt kế toán bấm thêm 1 nút.
   *
   * Cờ `autoFilledRef` để không điền lặp lại mỗi lần render: chỉ điền 1 lần
   * cho mỗi công trình; nếu kế toán xoá dòng thì bấm nút "Điền vật tư từ
   * công trình" để điền lại.
   */
  const autoFilledRef = useRef<string>('');
  useEffect(() => {
    if (!isRecovery || !recoveryProjectCode) return;
    if (projectMaterialSuggestions.length === 0) return;
    if (autoFilledRef.current === recoveryProjectCode) return;
    const current = (form.getFieldValue('materials') ?? []) as ReceiptMaterialFormValue[];
    const next = fillMaterialsFromSuggestions(
      current,
      projectMaterialSuggestions,
      recoveryProjectCode.trim(),
    );
    if (!next) return;
    autoFilledRef.current = recoveryProjectCode;
    form.setFieldsValue({ materials: next });
  }, [isRecovery, recoveryProjectCode, projectMaterialSuggestions, form]);

  const materialOptions = useMemo(() => {
    const materialMap = new Map<string, MaterialOption>();
    catalogMaterials
      .filter((item) => item.isActive)
      .forEach((item) => materialMap.set(item.code, item));
    materials.forEach((item) => {
      const code = item?.materialCode?.trim();
      if (!code) return;
      const existing = materialMap.get(code);
      materialMap.set(code, {
        code,
        name: item.materialName || existing?.name || '',
        unit: item.unit || existing?.unit || '',
        category: existing?.category ?? '',
        isActive: existing?.isActive ?? true,
      });
    });
    return Array.from(materialMap.values());
  }, [catalogMaterials, materials]);

  const selectOptions = useMemo(
    () => materialOptions.map((item) => ({ value: item.code, label: item.code })),
    [materialOptions],
  );

  /**
   * BA 2026-11-29: kho thu hồi — danh sách vật tư gợi ý được ưu tiên lên đầu.
   *
   * Thứ tự ưu tiên:
   *  1. Vật tư công trình đã chọn đã xuất/đã nhập và CÒN THU HỒI ĐƯỢC
   *     (đúng nhu cầu BA: gợi ý cái đã nhập để thu hồi lại).
   *  2. Vật tư đang còn tồn ở kho thu hồi.
   *  3. Toàn bộ danh mục vật tư (phía sau) để không chặn nhập tay.
   */
  const recoverySelectOptions = useMemo(() => {
    const suggestionMap = new Map(
      recoverySuggestions.map((item) => [item.code, item]),
    );
    const suggested = Array.from(suggestionMap.values()).map((item) => ({
      value: item.code,
      label: item.name
        ? `${item.code} · ${item.name}${item.available && item.available !== '0' ? ` (tồn ${item.available})` : ''}`
        : item.code,
    }));
    const suggestedCodes = new Set(suggestionMap.keys());

    // Ưu tiên 1: gợi ý theo công trình (có số lượng còn thu hồi được).
    const projectFirst = projectMaterialSuggestions.map((item) => ({
      value: item.code,
      label: item.label,
    }));
    const projectCodes = new Set(projectMaterialSuggestions.map((i) => i.code));

    const rest = selectOptions
      .filter((item) => !projectCodes.has(item.value) && !suggestedCodes.has(item.value))
      .map((item) => ({ value: item.value, label: item.value }));

    return [...projectFirst, ...suggested, ...rest];
  }, [selectOptions, recoverySuggestions, projectMaterialSuggestions]);

  const handleMaterialChange = (code: string, rowIndex: number) => {
    // Ưu tiên thông tin từ danh mục chính; nếu vật tư chỉ có trong gợi ý
    // thu hồi (chưa có trong danh mục vật tư) thì lấy từ gợi ý.
    const selected =
      materialOptions.find((item) => item.code === code) ??
      recoverySuggestions.find((item) => item.code === code);
    if (!selected) return;
    form.setFieldValue(['materials', rowIndex, 'materialName'], selected.name);
    form.setFieldValue(['materials', rowIndex, 'unit'], selected.unit);
    form.setFieldValue(
      ['materials', rowIndex, 'materialGroup'],
      'category' in selected ? (selected.category ?? '') : '',
    );
  };

  const sum = totalAmount(materials);

  return (
    <Form.List name="materials">
      {(fields, { add, remove }) => (
        <>
          <Table
            rowKey="key"
            dataSource={fields}
            pagination={false}
            scroll={{ x: 1180 }}
            size="small"
            columns={[
              {
                title: 'MÃ VẬT TƯ',
                dataIndex: 'materialCode',
                width: 170,
                render: (_, field) => (
                  <Form.Item
                    name={[field.name, 'materialCode']}
                    rules={[{ required: true, message: 'Chọn vật tư' }]}
                    style={{ marginBottom: 0 }}
                  >
                    <Select
                      disabled={readOnly}
                      showSearch
                      placeholder="Chọn mã vật tư"
                      optionFilterProp="label"
                      options={isRecovery ? recoverySelectOptions : selectOptions}
                      onChange={(code: string) => handleMaterialChange(code, field.name)}
                    />
                  </Form.Item>
                ),
              },
              {
                title: 'TÊN VẬT TƯ',
                dataIndex: 'materialName',
                width: 240,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'materialName']} style={{ marginBottom: 0 }}>
                    <Input placeholder="Tên vật tư" readOnly />
                  </Form.Item>
                ),
              },
              {
                title: 'ĐƠN VỊ TÍNH',
                dataIndex: 'unit',
                width: 110,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'unit']} style={{ marginBottom: 0 }}>
                    <Input readOnly />
                  </Form.Item>
                ),
              },
              {
                title: 'SỐ LƯỢNG',
                dataIndex: 'quantity',
                width: 140,
                render: (_, field) => (
                  <Form.Item
                    name={[field.name, 'quantity']}
                    rules={[
                      { required: true, message: 'Nhập số lượng' },
                      {
                        type: 'number',
                        validator: (_, value) =>
                          value == null || (Number.isFinite(value) && value > 0)
                            ? Promise.resolve()
                            : Promise.reject(new Error('Số lượng phải lớn hơn 0')),
                      },
                    ]}
                    style={{ marginBottom: 0 }}
                  >
                    <InputNumber
                      disabled={readOnly}
                      min={0}
                      placeholder="Số lượng"
                      controls={false}
                      formatter={formatThousandVN}
                      parser={parseThousandVN}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                ),
              },
              {
                title: 'ĐƠN GIÁ',
                width: 150,
                render: (_, field) => (
                  <Form.Item
                    name={[field.name, 'unitPrice']}
                    rules={[{ type: 'number', min: 0 }]}
                    style={{ marginBottom: 0 }}
                  >
                    <InputNumber
                      disabled={readOnly}
                      min={0}
                      placeholder="0"
                      controls={false}
                      formatter={formatThousandVN}
                      parser={parseThousandVN}
                      style={{ width: '100%', textAlign: 'right' }}
                    />
                  </Form.Item>
                ),
              },
              {
                title: 'THÀNH TIỀN',
                width: 165,
                render: (_, field) => {
                  const amount = lineAmount(materials[field.name]);
                  if (!amount) {
                    return (
                      <span className="material-cell-text material-amount-empty">—</span>
                    );
                  }
                  return (
                    <span className="material-cell-text material-amount">
                      {amount.toLocaleString('vi-VN')}
                    </span>
                  );
                },
              },
              {
                title: 'MÃ CÔNG TRÌNH',
                width: 155,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'projectCode']} style={{ marginBottom: 0 }}>
                    {isRecovery ? (
                      // Kho thu hồi: gợi ý mã công trình để chọn nhanh.
                      <AutoComplete
                        disabled={readOnly}
                        options={projectOptions}
                        placeholder="Chọn mã công trình"
                        allowClear
                        filterOption={(input, option) =>
                          String(option?.label ?? '')
                            .toLocaleLowerCase('vi')
                            .includes(input.toLocaleLowerCase('vi'))
                        }
                      />
                    ) : (
                      <Input disabled={readOnly} maxLength={100} />
                    )}
                  </Form.Item>
                ),
              },
              {
                // BA 2026-11-29: kho thu hồi cần tình trạng THEO TỪNG DÒNG
                // (vật tư dùng được / cần sửa / loại bỏ) — BE chỉ chấp nhận
                // usable | repair | discard.
                title: 'TÌNH TRẠNG VẬT TƯ',
                width: 160,
                render: (_, field) =>
                  isRecovery ? (
                    <Form.Item
                      name={[field.name, 'condition']}
                      style={{ marginBottom: 0 }}
                    >
                      <Select
                        disabled={readOnly}
                        allowClear
                        placeholder="Chọn tình trạng"
                        options={RECOVERY_CONDITION_OPTIONS.map((option) => ({
                          value: option.value,
                          label: option.label,
                        }))}
                      />
                    </Form.Item>
                  ) : (
                    <span className="material-cell-text">—</span>
                  ),
              },
              {
                title: 'GHI CHÚ',
                dataIndex: 'note',
                width: 200,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'note']} style={{ marginBottom: 0 }}>
                    <Input disabled={readOnly} placeholder="Nhập ghi chú" maxLength={255} />
                  </Form.Item>
                ),
              },
              {
                title: 'THAO TÁC',
                key: 'action',
                width: 80,
                align: 'center' as const,
                render: (_, field) => (
                  <Button
                    disabled={readOnly}
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    aria-label="Xóa vật tư"
                    onClick={() => remove(field.name)}
                  />
                ),
              },
            ]}
            locale={{ emptyText: 'Chưa có vật tư trong đơn mua' }}
          />

          <Button
            disabled={readOnly}
            type="dashed"
            icon={<PlusOutlined />}
            onClick={() => add({ quantity: 1 })}
            className="material-add-btn"
            style={{ marginTop: 16 }}
          >
            Thêm vật tư
          </Button>

          {isRecovery ? (
            <div className="material-recovery-hint">
              <Tooltip title="Điền dòng vật tư từ gợi ý công trình đã nhập/đã xuất — số lượng lấy theo phần còn thu hồi được.">
                <Button
                  type="primary"
                  ghost
                  icon={<ThunderboltOutlined />}
                  disabled={readOnly || projectMaterialSuggestions.length === 0}
                  onClick={handleFillFromProject}
                  className="material-recovery-fill-btn"
                >
                  Điền vật tư từ công trình
                </Button>
              </Tooltip>
              <Text type="secondary" className="material-hint">
                {projectMaterialSuggestions.length > 0
                  ? `Công trình đã nhập/đã xuất ${projectMaterialSuggestions.length} vật tư — bấm nút trên để điền tự động, không cần gõ tay.`
                  : 'Chọn Mã SPCT (Công trình) ở thông tin chung để xem gợi ý vật tư đã nhập/đã xuất và số lượng còn thu hồi được.'}
              </Text>
            </div>
          ) : null}

          <div className="material-summary-bar">
            <Text type="secondary">
              {fields.length} dòng · Tổng tiền:{' '}
              <strong>{sum.toLocaleString('vi-VN')} đ</strong>
            </Text>
            <Text type="secondary" className="material-hint">
              Đơn mua: số lượng và đơn giá do kế toán kho nhập. Số lượng thực nhận
              và kết quả chất lượng sẽ được ghi nhận ở bước kiểm nhận tại kho.
            </Text>
          </div>
        </>
      )}
    </Form.List>
  );
}
