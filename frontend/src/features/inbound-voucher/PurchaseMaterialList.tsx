import { fetchMaterialOptions } from './materialAdapter';
import { useEffect, useMemo, useState } from 'react';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Table,
  Typography,
} from 'antd';

import type { ReceiptMaterialFormValue } from './receiptForm.types';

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

  const handleMaterialChange = (code: string, rowIndex: number) => {
    const selected = materialOptions.find((item) => item.code === code);
    if (!selected) return;
    form.setFieldValue(['materials', rowIndex, 'materialName'], selected.name);
    form.setFieldValue(['materials', rowIndex, 'unit'], selected.unit);
    form.setFieldValue(['materials', rowIndex, 'materialGroup'], selected.category);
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
                      options={selectOptions}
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
                    <Input disabled={readOnly} maxLength={100} />
                  </Form.Item>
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
