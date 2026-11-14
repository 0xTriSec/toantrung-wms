import ReceiptStatusTag from './ReceiptStatusTag';

import {
  Descriptions,
  Divider,
  Empty,
  Modal,
  Spin,
  Table,
  Typography,
} from 'antd';
import dayjs from 'dayjs';

import type { SavedReceipt } from './receiptForm.types';

const { Text, Title } = Typography;

interface ReceiptDetailModalProps {
  open: boolean;
  onClose: () => void;
  receipt: SavedReceipt | null;
  loading?: boolean;
}

export default function ReceiptDetailModal({
  open,
  onClose,
  receipt,
  loading = false,
}: ReceiptDetailModalProps) {
  return (
    <Modal
      title="Chi tiết phiếu nhập kho"
      open={open}
      onCancel={onClose}
      footer={null}
      width={900}
      className="receipt-detail-modal"
      centered
      styles={{
        body: {
          maxHeight: '70vh',
          overflowY: 'auto',
        },
      }}
    >
      <style>{`
        .receipt-detail-modal .ant-descriptions-view > table {
          width: 100%;
          table-layout: fixed;
        }
        .receipt-detail-modal .ant-descriptions-item-label,
        .receipt-detail-modal .ant-descriptions-item-content {
          white-space: normal;
          overflow-wrap: anywhere;
        }
        .receipt-detail-modal .ant-table-thead > tr > th { font-size: 12px; }
        .receipt-detail-modal .ant-table-tbody > tr > td {
          font-size: 13px;
          overflow-wrap: anywhere;
        }
      `}</style>
      {!receipt ? (
        loading ? (
          <div style={{ padding: '36px 0', textAlign: 'center' }}>
            <Spin tip="Đang tải phiếu nhập kho..." />
          </div>
        ) : (
          <Empty
            description="Không tìm thấy thông tin chi tiết phiếu nhập"
            style={{ padding: '36px 0' }}
          />
        )
      ) : (
        <div style={{ paddingTop: 12 }}>
          <div style={{ marginBottom: 20 }}>
            <Title level={5} style={{ marginBottom: 8 }}>
              {receipt.documentNumber || 'Chưa có số chứng từ'}
            </Title>

            <ReceiptStatusTag status={receipt.status} />
          </div>

          <Divider />

          <Title level={5}>Thông tin chung</Title>

          <Descriptions
            bordered
            size="small"
            column={{ xs: 1, sm: 1, md: 2 }}
            style={{ marginTop: 16 }}
          >
            <Descriptions.Item label="Số chứng từ">
              {receipt.documentNumber || '—'}
            </Descriptions.Item>

            <Descriptions.Item label="Ngày chứng từ">
              {receipt.documentDate
                ? dayjs(receipt.documentDate).format('DD/MM/YYYY')
                : '—'}
            </Descriptions.Item>

            <Descriptions.Item label="Nhà cung cấp" span={{ xs: 1, sm: 1, md: 2 }}>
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

            <Descriptions.Item label="Diễn giải" span={{ xs: 1, sm: 1, md: 2 }}>
              {receipt.description || '—'}
            </Descriptions.Item>
          </Descriptions>

          <Divider />

          <Title level={5}>
            Danh sách vật tư ({receipt.materials?.length ?? 0})
          </Title>

          <Table
            style={{ marginTop: 16 }}
            size="small"
            rowKey="__rowKey"
            dataSource={(receipt.materials ?? []).map((material, index) => ({
              ...material,
              __rowKey: `${receipt.id}-${index}`,
            }))}
            pagination={false}
            scroll={{ x: 1240 }}
            columns={[
              {
                title: 'Mã vật tư',
                dataIndex: 'materialCode',
                width: 150,
                render: (value?: string) => value || '—',
              },
              {
                title: 'Tên vật tư',
                dataIndex: 'materialName',
                width: 210,
                render: (value?: string) => value || '—',
              },
              {
                title: 'ĐVT',
                dataIndex: 'unit',
                width: 80,
                render: (value?: string) => value || '—',
              },
              {
                title: 'Số lượng',
                dataIndex: 'quantity',
                width: 100,
                align: 'right',
                render: (value?: number) => value ?? '—',
              },
              { title: 'Đơn giá', dataIndex: 'unitPrice', width: 100 },
              { title: 'Mã công trình', dataIndex: 'projectCode', width: 140 },
              { title: 'Mã lô WMS', dataIndex: 'lotCode', width: 180, render: (value?: string) => value || '—' },
              {
                title: 'Tình trạng',
                dataIndex: 'condition',
                width: 120,
                render: (value?: string) => value || '—',
              },
              {
                title: 'Ghi chú',
                dataIndex: 'note',
                width: 160,
                render: (value?: string) => value || '—',
              },
            ]}
            locale={{
              emptyText: 'Phiếu chưa có vật tư',
            }}
          />

          <div style={{ marginTop: 16 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Dữ liệu đang được lưu tạm trên trình duyệt và sẽ đồng bộ máy chủ sau khi tích hợp API.
            </Text>
          </div>
        </div>
      )}
    </Modal>
  );
}
