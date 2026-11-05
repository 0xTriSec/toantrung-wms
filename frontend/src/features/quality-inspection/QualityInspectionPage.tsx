
import { useEffect, useState } from 'react';
import { Button, Card, Select, Table, message } from 'antd';

import {
  getInspectionReceipts,
  updateInspectionReceipt,
  type InspectionReceipt,
} from './qualityReceiptAdapter';

import {
  QUALITY_OPTIONS,
  type QualityResult,
} from './qualityInspection';

export default function QualityInspectionPage() {
  const [rows, setRows] = useState<InspectionReceipt[]>([]);
  const [msg, context] = message.useMessage();

  function load() {
    setRows(
      getInspectionReceipts().filter(
        (receipt) => receipt.status === 'draft',
      ),
    );
  }

  useEffect(() => {
    load();
  }, []);

  function save(id: string, index: number, result: QualityResult) {
    try {
      const receipt = getInspectionReceipts().find(
        (item) => item.id === id,
      );

      if (!receipt || receipt.status !== 'draft') {
        throw new Error('Phiếu đã thay đổi. Hãy tải lại.');
      }

      const updatedReceipt: InspectionReceipt = {
        ...receipt,
        materials: receipt.materials.map((material, i) =>
          i === index
            ? { ...material, qualityResult: result }
            : material,
        ),
      };

      if (!updateInspectionReceipt(updatedReceipt)) {
        throw new Error('Không lưu được kết quả');
      }

      load();
      msg.success('Đã lưu chất lượng');
    } catch (error) {
      msg.error(String(error));
    }
  }

  const dataSource = rows.flatMap((receipt) =>
    receipt.materials.map((material, index) => ({
      ...material,
      key: `${receipt.id}-${index}`,
      receipt,
      index,
    })),
  );

  return (
    <>
      {context}

      <h1>Kiểm tra chất lượng</h1>

      <Button onClick={load}>Làm mới</Button>

      <Card style={{ marginTop: 16 }}>
        <Table
          rowKey="key"
          dataSource={dataSource}
          columns={[
            {
              title: 'Phiếu',
              render: (_, row) => row.receipt.documentNumber,
            },
            {
              title: 'Mã vật tư',
              dataIndex: 'materialCode',
            },
            {
              title: 'Tên vật tư',
              dataIndex: 'materialName',
            },
            {
              title: 'Kết quả',
              render: (_, row) => (
                <Select
                  style={{ width: 160 }}
                  value={row.qualityResult ?? 'pending'}
                  options={QUALITY_OPTIONS}
                  onChange={(value: QualityResult) =>
                    save(row.receipt.id, row.index, value)
                  }
                />
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}
