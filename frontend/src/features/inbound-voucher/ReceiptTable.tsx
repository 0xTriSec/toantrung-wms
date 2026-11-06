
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
      width: 120,
    },
    {
      title: 'NGÀY CT',
      dataIndex: 'documentDate',
      key: 'documentDate',
      width: 110,
    },
    {
      title: 'ĐỐI TƯỢNG NHẬP',
      dataIndex: 'inboundParty',
      key: 'inboundParty',
      width: 210,
    },
    {
      title: 'MÃ VT',
      dataIndex: 'materialCode',
      key: 'materialCode',
      width: 175,
    },
    {
      title: 'TÊN VẬT TƯ',
      dataIndex: 'materialName',
      key: 'materialName',
      width: 220,
    },
    {
      title: 'MÃ LÔ',
      dataIndex: 'lotCode',
      key: 'lotCode',
      width: 240,
      ellipsis: true,
      render: (value: string | undefined, record) =>
        value || (record.status === 'draft' ? 'Chưa sinh mã lô' : '—'),
    },
    {
      title: 'SỐ LƯỢNG',
      key: 'quantity',
      width: 110,
      render: (_, record) =>
        `${record.quantity} ${record.unit}`,
    },
    {
      title: 'KHO',
      dataIndex: 'warehouseCode',
      key: 'warehouseCode',
      width: 85,
    },
    {
      title: 'LOẠI NHẬP',
      dataIndex: 'receiptType',
      key: 'receiptType',
      width: 145,
    },
    {
      title: 'NGƯỜI XÁC NHẬN',
      key: 'confirmedBy',
      width: 145,
      render: (_, record) =>
        record.confirmedBy ?? 'Chưa xác nhận',
    },
    {
      title: 'TRẠNG THÁI',
      dataIndex: 'status',
      key: 'status',
      width: 135,
      render: (status: GoodsReceipt['status']) => (
        <ReceiptStatusTag status={status} />
      ),
    },
    {
      title: 'THAO TÁC',
      key: 'actions',
      width: 175,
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
            cellFontSizeSM: 12,
            cellPaddingBlockSM: 10,
            cellPaddingInlineSM: 12,
          },
        },
      }}
    >
      <Table<GoodsReceipt>
        loading={loading}
        rowKey="id"
        columns={columns}
        dataSource={data}
        size="small"
        scroll={{ x: 1870 }}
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
