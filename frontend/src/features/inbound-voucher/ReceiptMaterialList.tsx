import { fetchMaterialOptions } from './materialAdapter';
import { QUALITY_OPTIONS } from '../quality-inspection/qualityInspection';
import { useEffect, useMemo, useState } from 'react';
import { DeleteOutlined, PlusOutlined, ThunderboltOutlined } from '@ant-design/icons';
import {
  AutoComplete,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';

import type { ReceiptMaterialFormValue } from './receiptForm.types';
import { isRecoveryWarehouse, RECOVERY_CONDITION_OPTIONS } from './receiptTypes';
import {
  fetchRecoveryMaterialSuggestions,
  fetchRecoveryProjectMaterials,
} from './recoveryReturnApi';
import {
  buildRecoveryMaterialSuggestions,
  fillMaterialsFromSuggestions,
} from './recoverySuggestions';
import { fetchProjectSites } from '../material-catalog/catalogApi';
import {
  isQuantityAllowed,
  normalizeQuantityType,
  quantityErrorMessage,
  quantityPrecision,
} from '../quantity-type';

const { Text } = Typography;

interface MaterialOption {
  code: string;
  name: string;
  unit: string;
  category?: string;
  isActive?: boolean;
  /**
   * H1 (BA 2026-12-06): loại số lượng — 'INTEGER' (mặc định) | 'DECIMAL'.
   */
  quantityType?: 'INTEGER' | 'DECIMAL';
}


function getCountingStatus(material?: ReceiptMaterialFormValue) {
  const expected = material?.quantity;
  const counted = material?.countedQuantity;
  if (typeof expected !== 'number' || typeof counted !== 'number') {
    return <span className="material-cell-text"><Tag>Chưa kiểm đếm</Tag></span>;
  }
  if (counted === expected) return <span className="material-cell-text"><Tag color="success">Đủ</Tag></span>;
  if (counted < expected) return <span className="material-cell-text"><Tag color="error">Thiếu {expected - counted}</Tag></span>;
  return <span className="material-cell-text"><Tag color="warning">Thừa {counted - expected}</Tag></span>;
}

/** Hiển thị số tiền kiểu Việt Nam: dấu chấm sau mỗi 3 số (12.400.000). Chỉ UI, không đổi giá trị form. */
const formatThousandVN = (v: number | string | undefined | null): string => {
  if (v === undefined || v === null || v === '') return '';
  const num = typeof v === 'string' ? Number(String(v).replace(/\./g, '').replace(/,/g, '.')) : v;
  if (typeof num !== 'number' || !Number.isFinite(num)) return '';
  return num.toLocaleString('vi-VN');
};

const parseThousandVN = (display: string | undefined): number => {
  if (!display) return '' as unknown as number;
  // Bỏ dấu chấm phân cách nghìn, giữ dấu trừ và 1 dấu chấm thập phân.
  const noSpace = display.replace(/\s/g, '');
  const cleaned = noSpace.replace(/\./g, '').replace(/,/g, '.').replace(/[^0-9.\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return '' as unknown as number;
  const parts = cleaned.split('.');
  const normalized = parts.length <= 1 ? cleaned : `${parts[0]}.${parts.slice(1).join('')}`;
  const num = Number(normalized);
  return (Number.isFinite(num) ? num : '' ) as unknown as number;
};

export default function ReceiptMaterialList({ readOnly = false }: { readOnly?: boolean }) {
  const form = Form.useFormInstance();
  const receiptType = Form.useWatch('receiptType', form);
  const needsProject = ['production', 'return', 'recovered'].includes(receiptType);
  // Kho nhập hiện tại — kho thu hồi thì gợi ý vật tư thu hồi sẵn có
  // và bắt nhập Mã SPCT (BA 2026-11-29).
  const warehouseCode = Form.useWatch('warehouseCode', form);
  const isRecovery = isRecoveryWarehouse(warehouseCode);
  // Mã công trình đã chọn ở phần thông tin chung (kho thu hồi).
  const recoveryProjectCode = Form.useWatch('recoveryProjectCode', form);
  const watchedMaterials = Form.useWatch('materials', form) as
    | ReceiptMaterialFormValue[]
    | undefined;
  const materials = watchedMaterials ?? [];

  const [catalogMaterials, setCatalogMaterials] = useState<MaterialOption[]>([]);
  // Gợi ý vật tư có thể thu hồi (tồn kho thu hồi + vật tư đã xuất cho công trình).
  const [recoverySuggestions, setRecoverySuggestions] = useState<
    Array<{ code: string; name: string; unit: string; available: string }>
  >([]);
  // BA 2026-11-29: gợi ý vật tư THU HỒI THEO CÔNG TRÌNH đã chọn —
  // "Công trình đó đã nhập gì? hiển thị gợi ý những cái đã nhập đó để
  // thu hồi lại, không cần điền thủ công".
  const [projectMaterialSuggestions, setProjectMaterialSuggestions] = useState<
    ReturnType<typeof buildRecoveryMaterialSuggestions>
  >([]);
  // Danh mục công trình — gợi ý cho ô Mã Công trình.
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

  // BA 2026-11-29: kho thu hồi -> gợi ý vật tư thu hồi sẵn có + danh mục công trình.
  // Chỉ đọc; lỗi API không chặn nhập tay.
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
        // Danh mục lỗi không chặn nhập phiếu — người dùng vẫn nhập tay được.
      });
    return () => {
      cancelled = true;
    };
  }, [isRecovery, recoveryProjectCode]);

  // BA 2026-11-29: gợi ý vật tư thu hồi THEO CÔNG TRÌNH đã chọn.
  // Nguồn: BE `GET /recovery/returns/project-materials` — đúng những vật tư
  // công trình đã nhập/xuất, kèm số lượng còn thu hồi được.
  useEffect(() => {
    if (!isRecovery || !recoveryProjectCode) {
      setProjectMaterialSuggestions([]);
      return;
    }
    let cancelled = false;
    void fetchRecoveryProjectMaterials(recoveryProjectCode)
      .then((rows) => {
        if (cancelled) return;
        setProjectMaterialSuggestions(buildRecoveryMaterialSuggestions(rows));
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
   * BA 2026-11-29: tự động điền dòng vật tư từ gợi ý công trình.
   *
   * Chỉ điền vào dòng TRỐNG đầu tiên, không ghi đè dòng đã nhập.
   */
  const handleFillFromProject = () => {
    if (projectMaterialSuggestions.length === 0) return;
    const next = fillMaterialsFromSuggestions(
      materials,
      projectMaterialSuggestions,
      (recoveryProjectCode ?? '').trim() || undefined,
    );
    if (!next) return;
    form.setFieldValue('materials', next);
  };

  /**
   * BA 2026-11-29: đồng bộ Mã SPCT từ thông tin chung xuống từng dòng vật tư.
   *
   * Kho thu hồi chỉ có MỘT nguồn công trình: ô "Mã SPCT (Công trình)" ở phần
   * thông tin chung. Cột "MÃ CÔNG TRÌNH" trong bảng chỉ hiển thị lại giá trị
   * đó cho kế toán đối chiếu — không bắt nhập lần thứ hai (tránh gõ tay và
   * tránh mâu thuẫn giữa 2 ô).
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
      if (existing === target) return row;
      if (existing) return row; // đã có mã khác -> giữ nguyên (không ép đè)
      changed = true;
      return { ...row, projectCode: target };
    });
    if (changed) form.setFieldValue('materials', next);
  }, [isRecovery, recoveryProjectCode, form]);

  const materialOptions = useMemo(() => {
    const materialMap = new Map<string, MaterialOption>();
    catalogMaterials.filter((item) => item.isActive).forEach((item) => materialMap.set(item.code, item));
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

    const rest = materialOptions
      .filter((item) => !suggestedCodes.has(item.code) && !projectCodes.has(item.code))
      .map((item) => ({ value: item.code, label: item.code }));

    return [...projectFirst, ...suggested, ...rest];
  }, [recoverySuggestions, projectMaterialSuggestions, materialOptions]);

  const activeSelectOptions = isRecovery ? recoverySelectOptions : selectOptions;

  const handleMaterialChange = (code: string, rowIndex: number) => {
    // Ưu tiên thông tin từ danh mục chính; nếu vật tư chỉ có trong gợi ý
    // thu hồi (chưa có trong danh mục vật tư) thì lấy từ gợi ý.
    const selected =
      materialOptions.find((item) => item.code === code) ??
      recoverySuggestions.find((item) => item.code === code);
    if (!selected) return;
    form.setFieldValue(['materials', rowIndex, 'countedQuantity'], undefined);
    form.setFieldValue(['materials', rowIndex, 'qualityResult'], 'pending');
    form.setFieldValue(['materials', rowIndex, 'materialName'], selected.name);
    form.setFieldValue(['materials', rowIndex, 'unit'], selected.unit);
    form.setFieldValue(
      ['materials', rowIndex, 'materialGroup'],
      'category' in selected ? selected.category : '',
    );
    // H1 (BA 2026-12-06): nhớ loại số lượng của vật tư để ô nhập dùng đúng
    // precision/step (nguyên dương vs tối đa 3 chữ số lẻ).
    if ('quantityType' in selected) {
      form.setFieldValue(
        ['materials', rowIndex, 'quantityType'],
        normalizeQuantityType(selected.quantityType),
      );
    }
  };

  /**
   * H1 (BA 2026-12-06): loại số lượng của dòng hiện tại.
   * Ưu tiên giá trị đã lưu trong form; nếu chưa có thì tra danh mục theo mã.
   */
  const lineQuantityType = (rowIndex: number): 'INTEGER' | 'DECIMAL' => {
    const stored = materials[rowIndex]?.quantityType;
    if (stored) return normalizeQuantityType(stored);
    const code = materials[rowIndex]?.materialCode;
    const found = code
      ? materialOptions.find((item) => item.code === code)
      : undefined;
    return normalizeQuantityType(found?.quantityType);
  };

  return (
    <Form.List name="materials">
      {(fields, { add, remove }) => (
        <>
          <Table
            rowKey="key"
            dataSource={fields}
            pagination={false}
            scroll={{ x: 2440 }}
            size="small"
            columns={[
              {
                title: 'MÃ VẬT TƯ',
                dataIndex: 'materialCode',
                width: 155,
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
                      options={activeSelectOptions}
                      onChange={(code: string) => handleMaterialChange(code, field.name)}
                    />
                  </Form.Item>
                ),
              },
              {
                title: 'TÊN VẬT TƯ',
                dataIndex: 'materialName',
                width: 220,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'materialName']} style={{ marginBottom: 0 }}>
                    <Input placeholder="Tên vật tư" readOnly />
                  </Form.Item>
                ),
              },
              {
                title: 'ĐƠN VỊ TÍNH',
                dataIndex: 'unit',
                width: 75,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'unit']} style={{ marginBottom: 0 }}>
                    <Input readOnly />
                  </Form.Item>
                ),
              },
              {
                title: 'SL PHIẾU GIAO',
                dataIndex: 'quantity',
                width: 120,
                render: (_, field) => {
                  // H1 (BA 2026-12-06): ô số lượng bám đúng loại của vật tư —
                  // INTEGER: precision 0 / step 1; DECIMAL: precision 3 / step 0.001.
                  const qType = lineQuantityType(field.name);
                  const precision = quantityPrecision(qType);
                  return (
                    <Form.Item
                      name={[field.name, 'quantity']}
                      rules={[
                        { required: true, message: 'Nhập số lượng' },
                        { type: 'number', validator: (_, value) => {
                          if (value == null) return Promise.resolve();
                          if (!Number.isFinite(value) || value <= 0) {
                            return Promise.reject(new Error('Số lượng phải lớn hơn 0'));
                          }
                          if (!isQuantityAllowed(value, qType)) {
                            return Promise.reject(new Error(quantityErrorMessage(qType)));
                          }
                          return Promise.resolve();
                        } },
                      ]}
                      style={{ marginBottom: 0 }}
                    >
                      <InputNumber
                        disabled={readOnly}
                        min={0}
                        placeholder="Theo phiếu"
                        controls={false}
                        precision={precision.precision}
                        step={precision.step}
                        formatter={formatThousandVN}
                        parser={parseThousandVN}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  );
                },
              },
              {
                title: 'ĐƠN GIÁ',
                width: 135,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'unitPrice']} rules={[{ required: receiptType === 'purchase', message: 'Nhập đơn giá mua' }, { type: 'number', min: 0 }]} style={{ marginBottom: 0 }}>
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
                title: 'MÃ LÔ NCC',
                width: 140,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'supplierLotCode']} style={{ marginBottom: 0 }}>
                    <Input disabled={readOnly} maxLength={100} />
                  </Form.Item>
                ),
              },
              {
                title: 'MÃ LÔ',
                width: 150,
                render: (_, field) => (
                  <Form.Item
                    name={[field.name, 'lotCode']}
                    style={{ marginBottom: 0 }}
                  >
                    <Input disabled={readOnly} maxLength={100} placeholder="Kế toán kho nhập (trống = lô mới)" />
                  </Form.Item>
                ),
              },
              {
                title: 'MÃ CÔNG TRÌNH',
                width: 155,
                render: (_, field) => (
                  <Form.Item
                    name={[field.name, 'projectCode']}
                    rules={[
                      {
                        // BA 2026-11-29: kho thu hồi lấy Mã SPCT ở phần thông tin
                        // chung (ô "Mã SPCT (Công trình)") và tự đồng bộ xuống
                        // từng dòng — KHÔNG bắt kế toán nhập lần thứ hai.
                        required: needsProject && !isRecovery,
                        whitespace: true,
                        message: 'Nhập mã công trình',
                      },
                    ]}
                    style={{ marginBottom: 0 }}
                  >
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
                title: 'CHI PHÍ',
                width: 130,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'cost']} style={{ marginBottom: 0 }}>
                    <InputNumber
                      disabled={readOnly}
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
                width: 150,
                render: (_, field) => {
                  const line = materials[field.name];
                  if (line?.quantity == null || line.unitPrice == null) return <span className="material-cell-text material-amount-empty">—</span>;
                  return <span className="material-cell-text material-amount">{(line.quantity * line.unitPrice + (line.cost ?? 0)).toLocaleString('vi-VN')}</span>;
                },
              },
              {
                title: 'MÃ HỢP ĐỒNG',
                width: 140,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'contractCode']} style={{ marginBottom: 0 }}>
                    <Input disabled={readOnly} maxLength={100} />
                  </Form.Item>
                ),
              },
              {
                title: 'SL KIỂM ĐẾM',
                dataIndex: 'countedQuantity',
                width: 130,
                render: (_, field) => {
                  // H1 (BA 2026-12-06): số lượng kiểm đếm cũng bám loại vật tư.
                  const qType = lineQuantityType(field.name);
                  const precision = quantityPrecision(qType);
                  return (
                    <Form.Item name={[field.name, 'countedQuantity']} style={{ marginBottom: 0 }}>
                      <InputNumber
                        aria-label={'Số lượng thực nhận dòng ' + (field.name + 1)}
                        disabled={readOnly}
                        min={0}
                        placeholder="0"
                        controls={false}
                        precision={precision.precision}
                        step={precision.step}
                        formatter={formatThousandVN}
                        parser={parseThousandVN}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  );
                },
              },
              {
                title: 'KẾT QUẢ ĐẾM',
                key: 'countingStatus',
                width: 130,
                render: (_, field) => getCountingStatus(materials[field.name]),
              },
              {
                title: 'CHẤT LƯỢNG',
                dataIndex: 'qualityResult',
                width: 140,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'qualityResult']} style={{ marginBottom: 0 }}>
                    <Select
                      aria-label={'Chất lượng dòng ' + (field.name + 1)}
                      disabled={readOnly}
                      placeholder="Chưa kiểm tra"
                      options={QUALITY_OPTIONS}
                    />
                  </Form.Item>
                ),
              },
              {
                title: 'TÌNH TRẠNG VẬT TƯ',
                dataIndex: 'condition',
                width: 145,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'condition']} style={{ marginBottom: 0 }}>
                    <Select
                      disabled={readOnly}
                      placeholder="Chọn tình trạng"
                      allowClear
                      // BA 2026-11-29: kho thu hồi dùng bộ tình trạng thu hồi
                      // (usable/repair/discard) — khớp với BE `materialCondition`.
                      options={
                        isRecovery
                          ? RECOVERY_CONDITION_OPTIONS.map((option) => ({
                              value: option.value,
                              label: option.label,
                            }))
                          : [
                              { value: 'good', label: 'Bình thường' },
                              { value: 'damaged', label: 'Có hư hỏng' },
                              { value: 'other', label: 'Khác' },
                            ]
                      }
                    />
                  </Form.Item>
                ),
              },
              {
                title: 'GHI CHÚ',
                dataIndex: 'note',
                width: 190,
                render: (_, field) => (
                  <Form.Item name={[field.name, 'note']} style={{ marginBottom: 0 }}>
                    <Input disabled={readOnly} placeholder="Nhập ghi chú" maxLength={255} />
                  </Form.Item>
                ),
              },
              {
                title: 'THAO TÁC',
                key: 'action',
                width: 75,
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
            locale={{ emptyText: 'Chưa có vật tư trong phiếu nhập' }}
          />

          <div className="material-add-row">
            {isRecovery && (
              <Tooltip
                title={
                  recoveryProjectCode
                    ? 'Điền tự động các vật tư công trình đã nhập/xuất và còn thu hồi được (bấm nhiều lần để thêm dòng tiếp theo).'
                    : 'Chọn Mã SPCT (Công trình) ở thông tin chung trước để có gợi ý vật tư.'
                }
              >
                <Button
                  disabled={readOnly || projectMaterialSuggestions.length === 0}
                  icon={<ThunderboltOutlined />}
                  onClick={handleFillFromProject}
                >
                  Điền vật tư từ công trình
                </Button>
              </Tooltip>
            )}

            <Button
              disabled={readOnly}
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() => add({ quantity: 1 })}
              className="material-add-btn"
            >
              Thêm vật tư
            </Button>
          </div>

          {isRecovery && recoveryProjectCode && (
            <div className="material-recovery-hint">
              {projectMaterialSuggestions.length === 0 ? (
                'Công trình này chưa có vật tư nào đã nhập/xuất để thu hồi. Bạn vẫn có thể chọn vật tư thủ công.'
              ) : (
                <>
                  Công trình đã nhập/xuất {projectMaterialSuggestions.length} vật tư còn thu hồi được
                  {recoveryProjectCode ? ` (${recoveryProjectCode})` : ''}. Bấm “Điền vật tư từ công trình” để điền nhanh.
                </>
              )}
            </div>
          )}

          <div className="material-summary-bar">
            <Text type="secondary">
              {fields.length} dòng · Tổng tiền: <strong>{materials.reduce((sum, m) => sum + (typeof m?.quantity === 'number' && typeof m?.unitPrice === 'number' ? m.quantity * m.unitPrice + (m.cost ?? 0) : 0), 0).toLocaleString('vi-VN')} đ</strong>
            </Text>
            <Text type="secondary" className="material-hint">
              Số lượng trên phiếu giao hàng được đối chiếu với số lượng kiểm đếm thực tế.
              Kết quả chất lượng được ghi nhận theo thông tin đã kiểm tra.
            </Text>
          </div>
        </>
      )}
    </Form.List>
  );
}
