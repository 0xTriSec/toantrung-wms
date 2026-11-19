import ReceiptStatusTag from './ReceiptStatusTag';
import { resolveSavedDisplayStatus } from './receipt.types';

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

const { Text } = Typography;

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
  const docDate = receipt?.documentDate
    ? dayjs(receipt.documentDate).format('DD/MM/YYYY')
    : '—';

  return (
    <Modal
      title={
        <div style={{ lineHeight: 1.3 }}>
          <div
            style={{
              fontSize: 18,
              fontWeight: 800,
              color: '#0e3a62',
              letterSpacing: 0.2,
            }}
          >
            Chi tiết phiếu nhập kho
          </div>
          <div style={{ fontSize: 13, fontWeight: 500, color: '#6b879e', marginTop: 2 }}>
            Kế toán kiểm tra nhanh số chứng từ, kho nhập và vật tư trước khi ghi nhận
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={null}
      width={920}
      className="receipt-detail-modal"
      centered
      styles={{
        body: {
          maxHeight: '70vh',
          overflowY: 'auto',
          paddingTop: 8,
        },
      }}
    >
      <style>{`
        .receipt-detail-modal .ant-modal-header {
          border-bottom: 2px solid #dbe7f2;
          background: linear-gradient(180deg, #f2f8fd 0%, #ffffff 100%);
        }
        .receipt-detail-modal .rdm-hero {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          background: linear-gradient(135deg, #f4f9ff 0%, #ffffff 60%, #f6fbfe 100%);
          border: 1px solid #dbe7f2;
          border-radius: 14px;
          padding: 16px 18px;
          margin: 14px 0 6px;
          box-shadow: 0 1px 6px rgb(15 60 107 / 6%);
        }
        .receipt-detail-modal .rdm-doc {
          font-size: 22px;
          font-weight: 800;
          color: #0c4ca3;
          letter-spacing: 0.3px;
          line-height: 1.25;
          overflow-wrap: anywhere;
        }
        .receipt-detail-modal .rdm-sub {
          margin-top: 6px;
          font-size: 13.5px;
          font-weight: 500;
          color: #4f6c86;
        }
        .receipt-detail-modal .rdm-sub b {
          color: #243d55;
          font-weight: 700;
        }
        .receipt-detail-modal .rdm-section {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 20px 0 12px;
        }
        .receipt-detail-modal .rdm-bar {
          width: 4px;
          height: 20px;
          border-radius: 4px;
          background: linear-gradient(180deg, #0c4ca3, #35a3dd);
          flex: none;
        }
        .receipt-detail-modal .rdm-section h3 {
          margin: 0;
          font-size: 16px;
          font-weight: 800;
          color: #0e3a62;
          letter-spacing: 0.2px;
        }
        .receipt-detail-modal .rdm-count {
          display: inline-grid;
          place-items: center;
          min-width: 28px;
          height: 24px;
          padding: 0 8px;
          border-radius: 999px;
          background: #e8f3fe;
          border: 1px solid #bcd7ec;
          color: #0c4ca3;
          font-size: 13px;
          font-weight: 800;
        }
        .receipt-detail-modal .ant-descriptions-view > table {
          width: 100%;
          table-layout: fixed;
          border-radius: 12px;
          overflow: hidden;
        }
        .receipt-detail-modal .ant-descriptions-bordered .ant-descriptions-item-label {
          background: #eef5fb !important;
          color: #37506a !important;
          font-weight: 700 !important;
          font-size: 13px !important;
          width: 190px;
        }
        .receipt-detail-modal .ant-descriptions-item-label,
        .receipt-detail-modal .ant-descriptions-item-content {
          white-space: normal;
          overflow-wrap: anywhere;
        }
        .receipt-detail-modal .ant-descriptions-bordered .ant-descriptions-item-content {
          background: #fff !important;
          color: #1f3449 !important;
          font-weight: 600 !important;
          font-size: 13.5px !important;
        }
        .receipt-detail-modal .ant-table {
          border: 1px solid #e2ecf4;
          border-radius: 12px;
          overflow: hidden;
        }
        .receipt-detail-modal .ant-table-thead > tr > th {
          background: #eef4f9 !important;
          color: #36566f !important;
          font-size: 12.5px !important;
          font-weight: 800 !important;
          letter-spacing: 0.3px;
          text-transform: uppercase;
          white-space: nowrap;
        }
        .receipt-detail-modal .ant-table-tbody > tr > td {
          font-size: 13.5px !important;
          font-weight: 500;
          color: #2f465c;
          overflow-wrap: anywhere;
        }
        .receipt-detail-modal .ant-table-tbody > tr:nth-child(even) > td {
          background: rgb(251 253 255 / 85%);
        }
        .receipt-detail-modal .rdm-foot {
          margin-top: 14px;
          padding: 10px 12px;
          border-radius: 10px;
          background: #f6fafd;
          border: 1px dashed #c4d9ea;
          font-size: 12.5px;
          color: #5b7a94;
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
        <div style={{ paddingTop: 4 }}>
          <div className="rdm-hero">
            <div style={{ minWidth: 0 }}>
              <div className="rdm-doc">
                {receipt.documentNumber || 'Chưa có số chứng từ'}
              </div>
              <div className="rdm-sub">
                Ngày chứng từ <b>{docDate}</b>
                {'  •  '}Kho nhập <b>{receipt.warehouseCode || '—'}</b>
                {'  •  '}Loại nhập <b>{receipt.receiptType || '—'}</b>
              </div>
            </div>
            <div style={{ flex: 'none', paddingTop: 4 }}>
              <ReceiptStatusTag status={receipt ? resolveSavedDisplayStatus(receipt) : 'draft'} />
            </div>
          </div>

          <div className="rdm-section">
            <span className="rdm-bar" />
            <h3>Thông tin chung</h3>
          </div>

          <Descriptions
            bordered
            size="small"
            column={{ xs: 1, sm: 1, md: 2 }}
          >
            <Descriptions.Item label="Số chứng từ">
              {receipt.documentNumber || '—'}
            </Descriptions.Item>

            <Descriptions.Item label="Ngày chứng từ">
              {docDate}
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

          <Divider style={{ margin: '20px 0 0', borderColor: '#e2ecf4' }} />

          <div className="rdm-section">
            <span className="rdm-bar" />
            <h3>Danh sách vật tư</h3>
            <span className="rdm-count">{receipt.materials?.length ?? 0}</span>
          </div>

          <Table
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
                render: (value?: string) => (
                  <span style={{ fontWeight: 700, color: '#0c4ca3' }}>{value || '—'}</span>
                ),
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
                width: 110,
                align: 'right',
                render: (value?: number) =>
                  typeof value === 'number' ? (
                    <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {value.toLocaleString('vi-VN')}
                    </span>
                  ) : (
                    '—'
                  ),
              },
              {
                title: 'Đơn giá',
                dataIndex: 'unitPrice',
                width: 130,
                align: 'right',
                render: (value?: number | string) =>
                  typeof value === 'number' ? (
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {value.toLocaleString('vi-VN')}
                    </span>
                  ) : (
                    (value as string) || '—'
                  ),
              },
              { title: 'Mã công trình', dataIndex: 'projectCode', width: 140, render: (value?: string) => value || '—' },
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

          <div className="rdm-foot">
            <Text type="secondary" style={{ fontSize: 12.5 }}>
              Dữ liệu đang được lưu tạm trên trình duyệt và sẽ đồng bộ máy chủ sau khi tích hợp API.
            </Text>
          </div>
        </div>
      )}
    </Modal>
  );
}
