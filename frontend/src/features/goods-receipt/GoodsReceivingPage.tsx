import { useEffect, useState } from 'react';
import { Alert, Button, Card, Empty, InputNumber, Space, Table, Tag, Typography, message } from 'antd';
import { getSavedReceipts, saveCount } from './data/receiptStorage';
import type { SavedReceipt } from './types/receiptForm.types';

function CountCell({ value, disabled, onSave }: {
  value?: number;
  disabled: boolean;
  onSave: (value: number | null) => void;
}) {
  const [quantity, setQuantity] = useState<number | null>(value ?? null);
  return (
    <Space wrap>
      <InputNumber aria-label="Số lượng thực nhận" min={0} value={quantity} disabled={disabled} onChange={setQuantity} />
      <Button disabled={disabled || quantity === null || quantity === value} onClick={() => onSave(quantity)}>Lưu</Button>
    </Space>
  );
}

export default function GoodsReceivingPage() {
  const [receipts, setReceipts] = useState<SavedReceipt[] | null>(null);
  const [error, setError] = useState('');
  const [messageApi, context] = message.useMessage();

  function load() {
    try {
      setReceipts(getSavedReceipts().filter(receipt => receipt.status === 'draft'));
      setError('');
    } catch {
      setReceipts([]);
      setError('Không đọc được dữ liệu tiếp nhận. Vui lòng thử lại.');
    }
  }

  useEffect(load, []);

  const rows = (receipts ?? []).flatMap(receipt => receipt.materials.map((line, index) => ({
    ...line, receipt, index, key: receipt.id + '-' + index,
  })));

  return (
    <section>
      {context}
      <Typography.Title level={2}>Tiếp nhận hàng</Typography.Title>
      <Typography.Paragraph>Ghi nhận số lượng thực nhận trên phiếu nhập nháp sau khi vật tư đạt kiểm tra chất lượng.</Typography.Paragraph>
      <Card title="Danh sách vật tư cần tiếp nhận" extra={<Button onClick={load}>Làm mới</Button>}>
        {error ? <Alert type="error" showIcon message={error} /> : (
          <Table
            rowKey="key"
            loading={receipts === null}
            dataSource={rows}
            scroll={{ x: 920 }}
            locale={{ emptyText: <Empty description="Chưa có vật tư cần tiếp nhận" /> }}
            columns={[
              { title: 'Số phiếu', render: (_, row) => row.receipt.documentNumber },
              { title: 'Mã vật tư', dataIndex: 'materialCode' },
              { title: 'Tên vật tư', dataIndex: 'materialName' },
              { title: 'Theo chứng từ', render: (_, row) => row.quantity ?? '—' },
              { title: 'Chất lượng', render: (_, row) => (
                <Tag color={row.qualityResult === 'passed' ? 'success' : row.qualityResult === 'failed' ? 'error' : 'default'}>
                  {row.qualityResult === 'passed' ? 'Đạt' : row.qualityResult === 'failed' ? 'Không đạt' : 'Chưa kiểm tra'}
                </Tag>
              ) },
              { title: 'Thực nhận', render: (_, row) => (
                <CountCell
                  key={row.countedQuantity ?? 'uncounted'}
                  value={row.countedQuantity}
                  disabled={row.qualityResult !== 'passed'}
                  onSave={quantity => {
                    try {
                      saveCount(row.receipt, row.index, quantity);
                      load();
                      messageApi.success('Đã lưu số lượng thực nhận.');
                    } catch (cause) {
                      messageApi.error(cause instanceof Error ? cause.message : 'Không lưu được kiểm đếm.');
                    }
                  }}
                />
              ) },
              { title: 'Đối chiếu', render: (_, row) => {
                if (row.quantity == null || row.countedQuantity == null) return '—';
                const difference = row.countedQuantity - row.quantity;
                if (difference === 0) return <Tag color="success">Đủ</Tag>;
                return <Tag color="warning">{difference < 0 ? 'Thiếu' : 'Thừa'} {Math.abs(difference)}</Tag>;
              } },
            ]}
          />
        )}
      </Card>
    </section>
  );
}
