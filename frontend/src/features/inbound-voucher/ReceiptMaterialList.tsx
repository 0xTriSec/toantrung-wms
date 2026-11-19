import { fetchMaterialOptions } from './materialAdapter';
import { QUALITY_OPTIONS } from '../quality-inspection/qualityInspection';
import { useEffect, useMemo, useState } from 'react';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Table,
  Tag,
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

  const handleMaterialChange = (code: string, rowIndex: number) => {
    const selected = materialOptions.find((item) => item.code === code);
    if (!selected) return;
    form.setFieldValue(['materials', rowIndex, 'countedQuantity'], undefined);
    form.setFieldValue(['materials', rowIndex, 'qualityResult'], 'pending');
    form.setFieldValue(['materials', rowIndex, 'materialName'], selected.name);
    form.setFieldValue(['materials', rowIndex, 'unit'], selected.unit);
    form.setFieldValue(['materials', rowIndex, 'materialGroup'], selected.category);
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
                      options={selectOptions}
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
                render: (_, field) => (
                  <Form.Item
                    name={[field.name, 'quantity']}
                    rules={[
                      { required: true, message: 'Nhập số lượng' },
                      { type: 'number', validator: (_, value) =>
                        value == null || (Number.isFinite(value) && value > 0)
                          ? Promise.resolve()
                          : Promise.reject(new Error('Số lượng phải lớn hơn 0')) },
                    ]}
                    style={{ marginBottom: 0 }}
                  >
                    <InputNumber
                      disabled={readOnly}
                      min={0}
                      placeholder="Theo phiếu"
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
                  <Form.Item name={[field.name, 'projectCode']} rules={[{ required: needsProject, whitespace: true, message: 'Nhập mã công trình' }]} style={{ marginBottom: 0 }}>
                    <Input disabled={readOnly} maxLength={100} />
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
                render: (_, field) => (
                  <Form.Item name={[field.name, 'countedQuantity']} style={{ marginBottom: 0 }}>
                    <InputNumber
                      aria-label={'Số lượng thực nhận dòng ' + (field.name + 1)}
                      disabled={readOnly}
                      min={0}
                      placeholder="0"
                      controls={false}
                      formatter={formatThousandVN}
                      parser={parseThousandVN}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                ),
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
                      options={[
                        { value: 'good', label: 'Bình thường' },
                        { value: 'damaged', label: 'Có hư hỏng' },
                        { value: 'other', label: 'Khác' },
                      ]}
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
