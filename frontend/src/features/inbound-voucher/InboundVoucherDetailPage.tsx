import ReceiptStatusTag from './ReceiptStatusTag';

import { ArrowLeftOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  Descriptions,
  Empty,
  Table,
  Typography,
} from 'antd';
import { useNavigate, useParams } from 'react-router-dom';

import { getReceiptById } from './receiptStorage';
import { INBOUND_PATH } from './inboundPaths';

const { Title, Text } = Typography;

export default function InboundVoucherDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const receipt = id ? getReceiptById(id) : undefined;

  const handleBack = () => {
    navigate(INBOUND_PATH);
  };

  if (!receipt) {
    return (
      <div style={{ padding: 24 }}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label="Về danh sách phiếu nhập"
          onClick={handleBack}
        />

        <Card style={{ marginTop: 16 }}>
          <Empty description="Không tìm thấy phiếu nhập kho">
            <Button type="primary" onClick={handleBack}>
              Về bảng kê
            </Button>
          </Empty>
        </Card>
      </div>
    );
  }

  return (
    <div style={{ padding: 24 }}>
      <Button
        type="text"
        icon={<ArrowLeftOutlined />}
        aria-label="Về danh sách phiếu nhập"
        onClick={handleBack}
      />

      <div style={{ margin: '16px 0' }}>
        <Title level={4} style={{ marginBottom: 4 }}>
          Chi tiết phiếu nhập kho
        </Title>

        <Text type="secondary">
          Thông tin phiếu nhập đã lưu
        </Text>
      </div>

      <Card
        title="Thông tin chung"
        extra={
          <ReceiptStatusTag status={receipt.status} />
        }
      >
        <Descriptions
          column={{ xs: 1, sm: 2, lg: 3 }}
          size="small"
          bordered
        >
          <Descriptions.Item label="Số chứng từ">
            {receipt.documentNumber || '—'}
          </Descriptions.Item>

          <Descriptions.Item label="Ngày chứng từ">
            {receipt.documentDate || '—'}
          </Descriptions.Item>

          <Descriptions.Item label="Nhà cung cấp">
            {receipt.inboundParty || '—'}
          </Descriptions.Item>

          <Descriptions.Item label="Kho nhập">
            {receipt.warehouseCode || '—'}
          </Descriptions.Item>

          <Descriptions.Item label="Loại nhập">
            {receipt.receiptType || '—'}
          </Descriptions.Item>

          <Descriptions.Item label="Mã lô">
            {receipt.lotCode || 'Chưa có mã lô'}
          </Descriptions.Item>

          <Descriptions.Item label="Tình trạng">
            {receipt.condition || '—'}
          </Descriptions.Item>

          <Descriptions.Item label="Ghi chú tình trạng">
            {receipt.conditionNote || '—'}
          </Descriptions.Item>

          <Descriptions.Item label="Diễn giải" span={{ xs: 1, sm: 2, lg: 3 }}>
            {receipt.description || '—'}
          </Descriptions.Item>
        </Descriptions>
      </Card>
      <Card title="Vật tư trên phiếu" style={{ marginTop: 16 }}>
        <Table
          dataSource={receipt.materials.map((material, index) => ({
            ...material,
            __rowKey: `${receipt.id}-${index}`,
          }))}
          rowKey="__rowKey"
          pagination={false}
          scroll={{ x: 900 }}
          columns={[
            { title: 'Mã vật tư', dataIndex: 'materialCode' },
            { title: 'Tên vật tư', dataIndex: 'materialName' },
            { title: 'ĐVT', dataIndex: 'unit' },
            { title: 'Số lượng', dataIndex: 'quantity' },
            { title: 'Đơn giá', dataIndex: 'unitPrice' },
            { title: 'Mã lô NCC', dataIndex: 'supplierLotCode' },
            { title: 'Mã lô WMS', dataIndex: 'lotCode' },
            { title: 'Mã công trình', dataIndex: 'projectCode' },
          ]}
        />
      </Card>
    </div>
  );
}
