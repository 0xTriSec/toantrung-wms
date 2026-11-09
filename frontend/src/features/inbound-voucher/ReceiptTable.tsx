
import {
  Button,
  ConfigProvider,
  Flex,
  Table,
  Typography,
} from 'antd';

import type { TableColumnsType } from 'antd';
import type { GoodsReceipt } from './receipt.types';

import ReceiptStatusTag from './ReceiptStatusTag';

interface ReceiptTableProps {
  data: GoodsReceipt[];
  loading?: boolean;

  onView: (receiptId: string) => void;
  onEdit: (receiptId: string) => void;
  onCancel: (receiptId: string) => void;

  // Phân quyền theo vai trò kế toán
  canEdit?: boolean;
  canResumeDraft?: boolean;
  canCancel?: boolean;
}

export default function ReceiptTable({
  data,
  loading,
  onView,
  onEdit,
  onCancel,
  canEdit = false,
  canResumeDraft = false,
  canCancel = false,
}: ReceiptTableProps) {
  const columns: TableColumnsType<GoodsReceipt> = [
    {
      title: 'SỐ CT',
      dataIndex: 'documentNumber',
      key: 'documentNumber',
      width: 108,
      ellipsis: true,
    },
    {
      title: 'NGÀY CT',
      dataIndex: 'documentDate',
      key: 'documentDate',
      width: 96,
    },
    {
      title: 'ĐỐI TƯỢNG NHẬP',
      dataIndex: 'inboundParty',
      key: 'inboundParty',
      width: 168,
      ellipsis: true,
    },
    {
      title: 'MÃ VT',
      dataIndex: 'materialCode',
      key: 'materialCode',
      width: 138,
      ellipsis: true,
    },
    {
      title: 'TÊN VẬT TƯ',
      dataIndex: 'materialName',
      key: 'materialName',
      width: 180,
      ellipsis: true,
    },
    {
      title: 'MÃ LÔ',
      dataIndex: 'lotCode',
      key: 'lotCode',
      width: 168,
      ellipsis: true,
      render: (value: string | undefined, record) =>
        value || (record.status === 'draft' ? 'Chưa sinh mã lô' : '—'),
    },
    {
      title: 'SỐ LƯỢNG',
      key: 'quantity',
      width: 92,
      align: 'right',
      render: (_, record) =>
        `${record.quantity} ${record.unit}`,
    },
    {
      title: 'KHO',
      dataIndex: 'warehouseCode',
      key: 'warehouseCode',
      width: 68,
    },
    {
      title: 'LOẠI NHẬP',
      dataIndex: 'receiptType',
      key: 'receiptType',
      width: 108,
      ellipsis: true,
    },
    {
      title: 'NGƯỜI XÁC NHẬN',
      key: 'confirmedBy',
      width: 128,
      ellipsis: true,
      render: (_, record) =>
        record.confirmedBy ?? 'Chưa xác nhận',
    },
    {
      title: 'TRẠNG THÁI',
      dataIndex: 'status',
      key: 'status',
      width: 116,
      render: (status: GoodsReceipt['status']) => (
        <ReceiptStatusTag status={status} />
      ),
    },
    {
      title: 'THAO TÁC',
      key: 'actions',
      width: 152,
      fixed: 'right',
      render: (_, record: GoodsReceipt) => {
        const receiptId = record.receiptId;

        const isCancelled =
          record.status === 'cancelled';

        const canEditReceipt =
          (canEdit || (canResumeDraft && record.status === 'draft')) &&
          Boolean(receiptId) &&
          !isCancelled;

        const canCancelReceipt =
          canCancel &&
          Boolean(receiptId) &&
          !isCancelled;

        return (
          <Flex
            align="center"
            gap={4}
            wrap="nowrap"
          >
            {/* XEM: Cả hai vai trò đều được xem */}
            <Button
              type="link"
              size="small"
              onClick={() =>
                onView(record.receiptId ?? record.id)
              }
            >
              Xem
            </Button>

            {/* SỬA: Chỉ Kế toán tổng hợp */}
            {(canEdit || (canResumeDraft && record.status === 'draft')) && (
              <>
                <Typography.Text type="secondary">
                  |
                </Typography.Text>

                <Button
                  type="link"
                  size="small"
                  disabled={!canEditReceipt}
                  onClick={() => {
                    if (receiptId && canEditReceipt) {
                      onEdit(receiptId);
                    }
                  }}
                >
                  {record.status === 'draft' ? 'Tiếp tục' : 'Sửa'}
                </Button>
              </>
            )}

            {/* HỦY: Chỉ Kế toán tổng hợp */}
            {canCancel && (
              <>
                <Typography.Text type="secondary">
                  |
                </Typography.Text>

                <Button
                  type="link"
                  danger
                  size="small"
                  disabled={!canCancelReceipt}
                  onClick={() => {
                    if (receiptId && canCancelReceipt) {
                      onCancel(receiptId);
                    }
                  }}
                >
                  Hủy
                </Button>
              </>
            )}
          </Flex>
        );
      },
    },
  ];

  return (
    <ConfigProvider
      theme={{
        components: {
          Table: {
            headerBg: '#f3f5f8',
            headerColor: '#687789',
            headerSplitColor: '#e6eaf0',
            headerBorderRadius: 0,
            cellFontSize: 13.5,
            cellFontSizeSM: 13.5,
            cellPaddingBlock: 8,
            cellPaddingBlockSM: 8,
            cellPaddingInline: 8,
            cellPaddingInlineSM: 8,
          },
        },
      }}
    >
      <style>{`
        .receipt-table-compact .ant-table-thead > tr > th {
          font-size: 12px !important;
          font-weight: 700 !important;
          padding: 8px !important;
          white-space: nowrap;
        }
        .receipt-table-compact .ant-table-tbody > tr > td {
          font-size: 13.5px !important;
          padding: 8px !important;
        }
        .receipt-table-compact .ant-table-tbody > tr > td:first-child {
          font-weight: 700;
          color: #1b2c3c;
          white-space: nowrap;
        }
        .receipt-table-compact .ant-btn-link {
          font-size: 13px;
          padding: 0 4px;
          height: 28px;
        }
      `}</style>
      <Table<GoodsReceipt>
        className="receipt-table-compact"
        loading={loading}
        rowKey="id"
        columns={columns}
        dataSource={data}
        size="small"
        scroll={{ x: 1520 }}
        pagination={{
          pageSize: 8,
          showSizeChanger: false,
          showTotal: (total, range) =>
            `Hiển thị ${range[0]}–${range[1]} trong ${total} kết quả`,
        }}
        locale={{
          emptyText:
            'Không tìm thấy phiếu nhập kho phù hợp',
        }}
      />
    </ConfigProvider>
  );
}
