import ReceiptStatusTag from './ReceiptStatusTag';
import { resolveSavedDisplayStatus } from './receipt.types';

import { ArrowLeftOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  Descriptions,
  Empty,
  Table,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { getReceiptById } from './receiptStorage';
import { fetchInboundVoucher } from './inboundVoucherApi';
import type { SavedReceipt } from './receiptForm.types';
import { INBOUND_PATH } from './inboundPaths';

const { Title, Text } = Typography;

function toSavedReceipt(id: string, v: {
  receivedDate: string; supplierId: string; warehouseId: string;
  supplierCode?: string; supplierName?: string;
  warehouseCode?: string; warehouseName?: string;
  projectId?: string; note?: string;
  lines: Array<{ materialId: string; materialName?: string; unit?: string; lotId?: string; lotCode?: string; quantity: string }>;
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED'; confirmedBy?: string; confirmedAt?: string;
  receiptNumber?: string;
}): SavedReceipt {
  const [y, m, d] = v.receivedDate.split('-');
  return {
    id,
    documentNumber: v.receiptNumber || id.slice(0, 8).toUpperCase(),
    documentDate: v.receivedDate,
    inboundParty: v.supplierName ? `${v.supplierCode ?? v.supplierId} · ${v.supplierName}` : (v.supplierCode ?? v.supplierId),
    warehouseCode: v.warehouseCode ?? v.warehouseId,
    receiptType: 'Mua hàng',
    description: v.note ?? '',
    materials: v.lines.map((line) => ({
      materialCode: line.materialId,
      materialName: line.materialName || line.materialId,
      quantity: Number(line.quantity),
      lotCode: line.lotCode || line.lotId,
      projectCode: v.projectId,
      unit: line.unit ?? '',
      countedQuantity: Number(line.quantity),
      qualityResult: 'passed' as const,
    })),
    status: v.status === 'CONFIRMED' ? 'recorded' : v.status === 'CANCELLED' ? 'cancelled' : 'draft',
    lotCode: (v.lines[0]?.lotCode ?? v.lines[0]?.lotId) ?? null,
    createdAt: `${y}-${m}-${d}T00:00:00.000Z`,
    confirmedBy: v.confirmedBy,
    confirmedAt: v.confirmedAt,
  };
}

export default function InboundVoucherDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const [receipt, setReceipt] = useState<SavedReceipt | undefined>(
    id ? getReceiptById(id) : undefined,
  );
  const [loadingApi, setLoadingApi] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id || getReceiptById(id)) return;
    let cancelled = false;
    setLoadingApi(true);
    void fetchInboundVoucher(id)
      .then((v) => {
        if (!cancelled) setReceipt(toSavedReceipt(id, v));
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingApi(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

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
          <Empty description={loadingApi ? 'Đang tải phiếu nhập kho...' : notFound ? 'Không tìm thấy phiếu nhập kho' : 'Không tìm thấy phiếu nhập kho'}>
            {!loadingApi && (
              <Button type="primary" onClick={handleBack}>
                Về bảng kê
              </Button>
            )}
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
          <ReceiptStatusTag status={resolveSavedDisplayStatus(receipt)} />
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
