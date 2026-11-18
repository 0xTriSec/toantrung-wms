
import {
  Button,
  ConfigProvider,
  Flex,
  Table,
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
  onAdjust?: (receiptId: string) => void;

  // Phân quyền theo vai trò kế toán
  canEdit?: boolean;
  canResumeDraft?: boolean;
  canCancel?: boolean;
  /** Có inbound:manage thì được lập phiếu điều chỉnh cho phiếu đã ghi sổ. */
  canAdjust?: boolean;
  /** id tài khoản hiện tại (để KHO chỉ thấy Hủy trên DRAFT do mình tạo). */
  currentUserId?: string;
  /** true khi có journal:cancel (KTT hủy mọi DRAFT); false = chỉ hủy DRAFT của mình. */
  canCancelAny?: boolean;
}

export default function ReceiptTable({
  data,
  loading,
  onView,
  onEdit,
  onCancel,
  onAdjust,
  canEdit = false,
  canResumeDraft = false,
  canCancel = false,
  canAdjust = false,
  currentUserId,
  canCancelAny = false,
}: ReceiptTableProps) {
  const columns: TableColumnsType<GoodsReceipt> = [
    {
      title: 'SỐ CT',
      dataIndex: 'documentNumber',
      key: 'documentNumber',
      width: 112,
      ellipsis: true,
    },
    {
      title: 'NGÀY CT',
      dataIndex: 'documentDate',
      key: 'documentDate',
      width: 102,
    },
    {
      title: 'ĐỐI TƯỢNG NHẬP',
      dataIndex: 'inboundParty',
      key: 'inboundParty',
      width: 172,
      ellipsis: true,
    },
    {
      title: 'MÃ VT',
      dataIndex: 'materialCode',
      key: 'materialCode',
      width: 112,
      ellipsis: true,
    },
    {
      title: 'TÊN VẬT TƯ',
      dataIndex: 'materialName',
      key: 'materialName',
      width: 152,
      ellipsis: true,
    },
    {
      title: 'MÃ LÔ',
      dataIndex: 'lotCode',
      key: 'lotCode',
      width: 142,
      ellipsis: true,
      render: (value: string | undefined, record) =>
        value || (record.status === 'draft' ? 'Chưa sinh mã lô' : '—'),
    },
    {
      title: 'SỐ LƯỢNG',
      key: 'quantity',
      width: 118,
      align: 'right',
      ellipsis: true,
      render: (_, record) =>
        `${record.quantity} ${record.unit}`,
    },
    {
      title: 'KHO',
      dataIndex: 'warehouseCode',
      key: 'warehouseCode',
      width: 152,
      ellipsis: true,
    },
    {
      title: 'LOẠI NHẬP',
      dataIndex: 'receiptType',
      key: 'receiptType',
      width: 132,
      ellipsis: true,
    },
    {
      title: 'NGƯỜI XÁC NHẬN',
      key: 'confirmedBy',
      width: 184,
      ellipsis: true,
      render: (_, record) =>
        record.confirmedBy ?? 'Chưa xác nhận',
    },
    {
      title: 'TRẠNG THÁI',
      dataIndex: 'status',
      key: 'status',
      width: 128,
      render: (status: GoodsReceipt['status']) => (
        <ReceiptStatusTag status={status} />
      ),
    },
    {
      title: 'THAO TÁC',
      key: 'actions',
      width: 288,
      fixed: 'right',
      render: (_, record: GoodsReceipt) => {
        const receiptId = record.receiptId;

        const isCancelled =
          record.status === 'cancelled';

        const canEditReceipt =
          record.status === 'draft' &&
          (canEdit || canResumeDraft) &&
          Boolean(receiptId) &&
          !isCancelled;

        // Sửa: DRAFT → nhãn "Tiếp tục", enabled khi có quyền.
        // CONFIRMED/recorded đã ghi sổ + tự lên nhật ký → KHÔNG sửa trực tiếp
        // (backend PUT 409 INBOUND_NOT_DRAFT). KTT (journal:update) vẫn thấy nút
        // "Sửa" ở trạng thái disabled kèm title giải thích thay vì ẩn hẳn,
        // tránh gây hiểu lầm "mất nút". KHO không có journal:update thì chỉ
        // thấy "Tiếp tục" trên DRAFT được tiếp tục, không thấy Sửa trên
        // phiếu đã ghi sổ. CANCELLED thì ẩn hẳn để khỏi rối.
        const showEditButton =
          (canEdit && record.status !== 'cancelled') ||
          (canResumeDraft && record.status === 'draft');
        const editLabel = record.status === 'draft' ? 'Tiếp tục' : 'Sửa';
        const editDisabledReason =
          record.status !== 'draft'
            ? 'Phiếu đã ghi sổ, không thể sửa trực tiếp. Hãy lập phiếu điều chỉnh.'
            : !canEditReceipt
              ? 'Bạn không có quyền sửa phiếu này'
              : '';
        const canClickEdit = record.status === 'draft' && canEditReceipt;

        const isOwnOrLocal =
          canCancelAny ||
          !currentUserId ||
          !record.createdById ||
          record.createdById === currentUserId;

        // Hủy: KTT (canCancelAny) hủy mọi trạng thái (DRAFT trực tiếp,
        // CONFIRMED/recorded backend tự đảo tồn bằng REVERSE_IN);
        // KHO (không có journal:cancel) chỉ hủy DRAFT do mình tạo.
        // CANCELLED thì ẩn hẳn. Backend là nơi chặn cuối cùng.
        const canCancelReceipt =
          canCancel &&
          Boolean(receiptId) &&
          !isCancelled &&
          (canCancelAny ? record.status !== 'cancelled' : record.status === 'draft' && isOwnOrLocal);

        return (
          <Flex
            align="center"
            gap={6}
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

            {/* SỬA / TIẾP TỤC: DRAFT → "Tiếp tục" (enabled khi đủ quyền).
                CONFIRMED/recorded đã tăng tồn + tự lên nhật ký nên KHÔNG sửa
                trực tiếp (backend PUT 409) — vẫn hiển thị nút "Sửa" ở trạng
                thái disabled kèm title giải thích, tránh gây hiểu lầm "mất nút".
                CANCELLED thì ẩn hẳn để khỏi rối. */}
            {showEditButton && (
              <Button
                type="link"
                size="small"
                disabled={!canClickEdit}
                title={editDisabledReason || undefined}
                onClick={() => {
                  if (receiptId && canClickEdit) {
                    onEdit(receiptId);
                  }
                }}
              >
                {editLabel}
              </Button>
            )}

            {/* ĐIỀU CHỈNH: chỉ phiếu ĐÃ GHI SỔ mới cần.
                Nhập nhầm số liệu → KHÔNG sửa trực tiếp mà lập phiếu mới
                điều chỉnh (tăng/giảm bổ sung), giữ nguyên tắc bút toán đỏ.
                Backend chưa có endpoint điều chỉnh riêng nên luồng này tạo
                DRAFT mới kế thừa NCC/kho/vật tư từ phiếu gốc để KTT xác nhận. */}
            {canAdjust && onAdjust && record.status !== 'draft' && record.status !== 'cancelled' && Boolean(receiptId) && (
              <Button
                type="link"
                size="small"
                title="Lập phiếu điều chỉnh cho sai sót đã ghi sổ (không sửa trực tiếp chứng từ gốc)"
                onClick={() => {
                  if (receiptId) onAdjust(receiptId);
                }}
              >
                Điều chỉnh
              </Button>
            )}

            {/* HỦY: KTT (canCancelAny) hủy mọi trạng thái — DRAFT hủy trực tiếp,
                CONFIRMED/recorded hủy kèm đảo tồn REVERSE_IN (backend ghi
                INBOUND_CANCEL nên nhật ký/thẻ kho/báo cáo đều hiện vết).
                KHO không có journal:cancel chỉ hủy DRAFT mình tạo (title giải
                thích khi không đủ quyền). CANCELLED ẩn hẳn.
                Backend là nơi chặn cuối cùng. */}
            {canCancel && record.status !== 'cancelled' && (
              <Button
                type="link"
                danger
                size="small"
                disabled={!canCancelReceipt}
                title={
                  record.status !== 'draft' && !canCancelAny
                    ? 'Phiếu đã ghi sổ, không thể hủy trực tiếp. Hãy liên hệ Kế toán tổng hợp.'
                    : !canCancelReceipt && !isOwnOrLocal
                      ? 'Bạn chỉ được hủy phiếu nháp do chính mình tạo'
                      : record.status !== 'draft' && canCancelAny
                        ? 'Hủy phiếu đã ghi sổ: tồn kho sẽ được đảo và lưu vết vào nhật ký'
                        : undefined
                }
                onClick={() => {
                  if (receiptId && canCancelReceipt) {
                    onCancel(receiptId);
                  } else if (receiptId && record.status !== 'draft') {
                    // KHO bấm vào phiếu đã ghi sổ: mở modal để báo rõ lý do
                    // thay vì im lặng (backend cũng trả 409/403).
                    onCancel(receiptId);
                  }
                }}
              >
                Hủy
              </Button>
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
        .receipt-table-compact .ant-table { background: transparent; }
        .receipt-table-compact .ant-table-thead > tr > th {
          font-size: 12.5px !important;
          font-weight: 700 !important;
          letter-spacing: .2px;
          color: #2c4a63 !important;
          background: linear-gradient(180deg, #f7fafd 0%, #eef4f9 100%) !important;
          padding: 10px 12px !important;
          white-space: nowrap;
          border-bottom: 1px solid #dde8f1 !important;
        }
        .receipt-table-compact .ant-table-thead > tr > th:not(:last-child) {
          border-right: 1px solid #e8eef4 !important;
        }
        .receipt-table-compact .ant-table-tbody > tr > td {
          font-size: 13.5px !important;
          padding: 10px 12px !important;
          color: #33475b;
          border-bottom: 1px solid #eef3f7 !important;
          vertical-align: middle;
          overflow-wrap: anywhere;
        }
        .receipt-table-compact .ant-table-tbody > tr:hover > td {
          background: #f2f8fe !important;
        }
        .receipt-table-compact .ant-table-tbody > tr > td:first-child {
          font-weight: 700;
          color: #1b2c3c;
          white-space: nowrap;
        }
        .receipt-table-compact .ant-table-tbody > tr > td:last-child {
          white-space: nowrap;
          padding-left: 14px !important;
          padding-right: 14px !important;
        }
      `}</style>
      <Table<GoodsReceipt>
        className="receipt-table-compact"
        loading={loading}
        rowKey="id"
        columns={columns}
        dataSource={data}
        size="small"
        scroll={{ x: 1780 }}
        pagination={{
          pageSize: 8,
          showSizeChanger: false,
          showTotal: (total, range) =>
            `Hiển thị ${range[0]}–${range[1]} trong ${total} kết quả`,
        }}
        locale={{
          emptyText: 'Không tìm thấy phiếu nhập kho phù hợp',
        }}
      />
    </ConfigProvider>
  );
}
