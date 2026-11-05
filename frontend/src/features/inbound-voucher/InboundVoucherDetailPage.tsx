
import { ArrowLeftOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  Descriptions,
  Empty,
  Tag,
  Typography,
} from 'antd';
import { useNavigate, useParams } from 'react-router-dom';

import { getSavedReceipts } from '../goods-receipt/data/receiptStorage';

const { Title, Text } = Typography;

export default function InboundVoucherDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const receipt = getSavedReceipts().find(
    (item) => item.id === id,
  );

  const handleBack = () => {
    navigate('/__preview/goods-receipt');
  };

  if (!receipt) {
    return (
      <div style={{ padding: 24 }}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={handleBack}
        >
          Quay lại
        </Button>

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
        onClick={handleBack}
      >
        Quay lại
      </Button>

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
          <Tag color={receipt.status === 'recorded' ? 'green' : 'orange'}>
            {receipt.status === 'recorded'
              ? 'Đã ghi nhận'
              : 'Nháp'}
          </Tag>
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

          <Descriptions.Item label="Diễn giải" span={3}>
            {receipt.description || '—'}
          </Descriptions.Item>
        </Descriptions>
      </Card>
    </div>
  );
}
