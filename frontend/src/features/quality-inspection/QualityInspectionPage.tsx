import { useEffect, useState } from 'react';
import { Alert, Button, Card, Empty, Select, Table, Typography, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { QUALITY_OPTIONS, type QualityResult } from './qualityInspection';
import { getInspectionReceipts, saveInspectionResult, type InspectionReceipt } from './qualityReceiptAdapter';

export default function QualityInspectionPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const receiptId = params.get('receiptId');
  const [receipts, setReceipts] = useState<InspectionReceipt[] | null>(null);
  const [error, setError] = useState('');
  const [messageApi, context] = message.useMessage();

  function load() {
    try {
      setReceipts(getInspectionReceipts());
      setError('');
    } catch {
      setError('Không đọc được dữ liệu kiểm tra chất lượng.');
    }
  }

  useEffect(load, []);

  const rows = (receipts ?? [])
    .filter(receipt => receiptId ? receipt.id === receiptId : receipt.status === 'draft')
    .flatMap(receipt => receipt.materials.map((line, index) => ({
      ...line, receipt, index, key: receipt.id + '-' + index,
    })));

  function save(receipt: InspectionReceipt, index: number, result: QualityResult) {
    if (receipt.status !== 'draft') return;
    try {
      saveInspectionResult(receipt, index, result);
      load();
      messageApi.success('Đã lưu kết quả kiểm tra.');
    } catch (cause) {
      messageApi.error(cause instanceof Error ? cause.message : 'Không lưu được kết quả kiểm tra.');
    }
  }

  return (
    <section>
      {context}
      <Button
        icon={<ArrowLeftOutlined />}
        onClick={() => navigate('/inbound-voucher')}
        style={{ marginBottom: 16 }}
      >
        Về danh sách phiếu nhập
      </Button>
      <Typography.Title level={2}>Kiểm tra chất lượng</Typography.Title>
      <Typography.Paragraph>Ghi nhận kết quả kiểm tra vật tư trước khi tiếp nhận và kiểm đếm.</Typography.Paragraph>
      <Card title="Danh sách vật tư" extra={<Button onClick={load}>Làm mới</Button>}>
        {error ? <Alert type="error" showIcon message={error} /> : (
          <Table
            rowKey="key"
            loading={receipts === null}
            dataSource={rows}
            scroll={{ x: 680 }}
            locale={{ emptyText: <Empty description={receiptId ? 'Không tìm thấy vật tư trên phiếu' : 'Chưa có vật tư cần kiểm tra'} /> }}
            columns={[
              { title: 'Số phiếu', render: (_, row) => row.receipt.documentNumber },
              { title: 'Mã vật tư', dataIndex: 'materialCode' },
              { title: 'Tên vật tư', dataIndex: 'materialName' },
              { title: 'Kết quả', render: (_, row) => (
                <Select
                  aria-label={'Kết quả kiểm tra ' + (row.materialCode ?? row.index + 1)}
                  style={{ width: 160 }}
                  disabled={row.receipt.status !== 'draft'}
                  value={row.qualityResult ?? 'pending'}
                  options={QUALITY_OPTIONS}
                  onChange={(result: QualityResult) => save(row.receipt, row.index, result)}
                />
              ) },
            ]}
          />
        )}
      </Card>
    </section>
  );
}
