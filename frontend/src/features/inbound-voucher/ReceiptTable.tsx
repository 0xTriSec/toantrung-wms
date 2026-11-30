
import {
  Button,
  ConfigProvider,
  Flex,
  Table,
} from 'antd';

import type { TableColumnsType } from 'antd';
import type { GoodsReceipt } from './receipt.types';

import ReceiptStatusTag from './ReceiptStatusTag';
import { normalizeInboundStatus } from './inboundLifecycle';

/** Nhãn nút hành động vòng đời theo trạng thái hiện tại của phiếu (phía KHO).
 * Quy tắc tách vai để hết "ma trận" (Gửi NCC nằm trong form tạo/tiếp tục,
 * KHÔNG nằm ngoài bảng kê):
 * - DRAFT     : KHÔNG có nút ngoài bảng (mở phiếu -> "Gửi nhà cung cấp" cạnh "Lưu nháp").
 * - ORDERED   : Chờ NCC giao hàng — KHO KHÔNG có nút (tránh bấm hộ NCC).
 * - DELIVERING: Kho/KTT bấm "Xác nhận" -> nhập kho thành công ngay (ghi tồn).
 * - CONFIRMED/CANCELLED: không có hành động vòng đời (tránh trùng nút "Xem").
 */
function lifecycleActionLabel(lifecycleStatus?: string): string | null {
  switch (normalizeInboundStatus(lifecycleStatus)) {
    case 'DELIVERING':
      return 'Xác nhận';
    default:
      return null;
  }
}

/** Giải thích ngắn cho nút hành động vòng đời (tooltip). */
function lifecycleActionHint(lifecycleStatus?: string): string | null {
  switch (normalizeInboundStatus(lifecycleStatus)) {
    case 'DELIVERING':
      return 'Xác nhận nhập kho ngay, ghi tăng tồn (không cần kiểm đếm số lượng)';
    default:
      return null;
  }
}

interface ReceiptTableProps {
  data: GoodsReceipt[];
  loading?: boolean;

  onView: (receiptId: string) => void;
  onEdit: (receiptId: string) => void;
  onCancel: (receiptId: string) => void;
  onAdjust?: (receiptId: string) => void;
  /**
   * Chuyển trạng thái vòng đời (Gửi NCC / NCC giao hàng) hoặc mở màn hình
   * kiểm nhận tại kho. Truyền trạng thái hiện tại để quyết định hành động.
   */
  onLifecycle?: (receiptId: string, lifecycleStatus: string) => void;

  // Phân quyền theo vai trò kế toán
  canEdit?: boolean;
  canResumeDraft?: boolean;
  canCancel?: boolean;
  /** Có inbound:manage thì được lập phiếu điều chỉnh cho phiếu đã ghi sổ. */
  canAdjust?: boolean;
  /** id tài khoản hiện tại (để KHO chỉ thấy Hủy trên DRAFT do mình tạo). */
  currentUserId?: string;
  /** Tên hiển thị của tài khoản hiện tại (để map UUID xác nhận thành tên gọn). */
  currentUserName?: string;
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
  onLifecycle,
  canEdit = false,
  canResumeDraft = false,
  canCancel = false,
  canAdjust = false,
  currentUserId,
  currentUserName,
  canCancelAny = false,
}: ReceiptTableProps) {
  // BE `confirmedBy` hiện chỉ trả `confirmedById` (UUID account), không kèm
  // họ tên — hiển thị nguyên UUID sẽ dài và đè cột bên cạnh (ảnh BA báo).
  // FE không đổi API: UUID -> nhãn gọn "Đã xác nhận" + tooltip full id;
  // nếu đúng tài khoản đang đăng nhập thì hiện tên thật cho kế toán dễ đọc.
  const isUuid = (value?: string | null) =>
    !!value &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value.trim(),
    );

  const formatConfirmer = (record: GoodsReceipt) => {
    const raw = (record.confirmedBy ?? '').trim();
    if (!raw) return { text: 'Chưa xác nhận', title: 'Chưa xác nhận' };
    if (currentUserId && raw === currentUserId) {
      const name = (currentUserName ?? '').trim() || 'Bạn';
      return { text: name, title: `${name} (${raw})` };
    }
    if (isUuid(raw)) return { text: 'Đã xác nhận', title: `Đã xác nhận (${raw})` };
    return { text: raw, title: raw };
  };
  const columns: TableColumnsType<GoodsReceipt> = [
    {
      title: 'NGÀY CT',
      dataIndex: 'documentDate',
      key: 'documentDate',
      width: 108,
      render: (value: string) => (
        <span title={value} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          {value}
        </span>
      ),
    },
    {
      title: 'SỐ CT',
      dataIndex: 'documentNumber',
      key: 'documentNumber',
      width: 184,
      render: (value: string) => (
        <span
          title={value}
          style={{
            display: 'inline-block',
            maxWidth: '100%',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
            wordBreak: 'break-all',
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.45,
          }}
        >
          {value}
        </span>
      ),
    },
    {
      title: 'ĐỐI TƯỢNG NHẬP',
      dataIndex: 'inboundParty',
      key: 'inboundParty',
      width: 200,
      render: (value: string) => (
        <span
          title={value}
          style={{
            display: 'block',
            maxWidth: '100%',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
            lineHeight: 1.45,
          }}
        >
          {value}
        </span>
      ),
    },
    {
      title: 'MÃ VT',
      dataIndex: 'materialCode',
      key: 'materialCode',
      width: 110,
      render: (value: string) => (
        <span
          title={value}
          style={{
            display: 'block',
            maxWidth: '100%',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {value}
        </span>
      ),
    },
    {
      title: 'TÊN VẬT TƯ',
      dataIndex: 'materialName',
      key: 'materialName',
      width: 220,
      render: (value: string) => (
        <span
          title={value}
          style={{
            display: 'block',
            maxWidth: '100%',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
            lineHeight: 1.45,
          }}
        >
          {value}
        </span>
      ),
    },
    {
      title: 'MÃ LÔ',
      dataIndex: 'lotCode',
      key: 'lotCode',
      width: 150,
      render: (value: string | undefined, record) => (
        <span
          title={value || undefined}
          style={{
            display: 'block',
            maxWidth: '100%',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {value || (record.status === 'draft' ? 'Chưa sinh mã lô' : '—')}
        </span>
      ),
    },
    {
      title: 'SỐ LƯỢNG',
      key: 'quantity',
      width: 140,
      align: 'right',
      render: (_, record) => {
        const qty = Number(record.quantity);
        const qtyText = Number.isFinite(qty) ? qty.toLocaleString('vi-VN') : String(record.quantity ?? '—');
        return (
          <span
            title={`${qtyText} ${record.unit ?? ''}`.trim()}
            style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
          >
            {qtyText} {record.unit}
          </span>
        );
      },
    },
    {
      title: 'KHO',
      dataIndex: 'warehouseCode',
      key: 'warehouseCode',
      width: 100,
      render: (value: string) => (
        <span
          title={value}
          style={{
            display: 'block',
            maxWidth: '100%',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {value}
        </span>
      ),
    },
    {
      title: 'LOẠI NHẬP',
      dataIndex: 'receiptType',
      key: 'receiptType',
      width: 110,
      render: (value: string) => (
        <span
          title={value}
          style={{
            display: 'block',
            maxWidth: '100%',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {value}
        </span>
      ),
    },
    {
      title: 'NGƯỜI XÁC NHẬN',
      key: 'confirmedBy',
      width: 130,
      render: (_, record) => {
        const view = formatConfirmer(record);
        return (
          <span
            title={view.title}
            style={{
              display: 'block',
              maxWidth: '100%',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {view.text}
          </span>
        );
      },
    },
    {
      title: 'TRẠNG THÁI',
      dataIndex: 'status',
      key: 'status',
      width: 210,
      render: (status: GoodsReceipt['status'], record: GoodsReceipt) => (
        <span style={{ display: 'inline-block', whiteSpace: 'nowrap', overflow: 'visible' }}>
          <ReceiptStatusTag
            status={status}
            lifecycleStatus={record.lifecycleStatus}
            recoveryStatus={record.recoveryStatus}
          />
        </span>
      ),
    },
    {
      title: 'THAO TÁC',
      key: 'actions',
      width: 220,
      fixed: 'right',
      render: (_, record: GoodsReceipt) => {
        const receiptId = record.receiptId;

        const isCancelled =
          record.status === 'cancelled';

        // Sửa / Tiếp tục: CHỈ hiện trên DRAFT (Nháp chưa gửi NCC).
        // ORDERED/DELIVERING tuy map hiển thị "draft" (chưa ghi sổ) nhưng đã gửi
        // NCC nên KHÔNG cho sửa nội dung — tránh KHO sửa đơn NCC đang giao.
        // CONFIRMED (Đã ghi nhận / Hoàn thành) đã ghi sổ -> thay bằng "Điều chỉnh".
        // CANCELLED ẩn hẳn.
        const isDraftLifecycle = record.lifecycleStatus
          ? normalizeInboundStatus(record.lifecycleStatus) === 'DRAFT'
          : record.status === 'draft';
        const canEditReceipt =
          isDraftLifecycle &&
          (canEdit || canResumeDraft) &&
          Boolean(receiptId) &&
          !isCancelled;

        const showEditButton =
          isDraftLifecycle &&
          (canEdit || canResumeDraft) &&
          Boolean(receiptId) &&
          !isCancelled;
        const editLabel = 'Tiếp tục';
        const editDisabledReason = !canEditReceipt ? 'Bạn không có quyền sửa phiếu này' : '';
        const canClickEdit = canEditReceipt;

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

            {/* TIẾP TỤC: chỉ DRAFT (Nháp) mới hiện, enabled khi đủ quyền.
                CONFIRMED/recorded đã ghi sổ thì KHÔNG hiện "Sửa" mờ nữa —
                thay bằng "Điều chỉnh" bên dưới, tránh gây hiểu lầm.
                CANCELLED ẩn hẳn để khỏi rối. */}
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

            {/* HÀNH ĐỘNG VÒNG ĐỜI (phía KHO, đã gọn chống "ma trận"):
                DRAFT      -> KHÔNG có nút ngoài bảng (mở phiếu -> "Gửi nhà cung cấp"
                            cạnh "Lưu nháp" trong form tạo/tiếp tục).
                ORDERED    -> KHÔNG có nút (chờ NCC giao hàng, tránh kho bấm hộ NCC).
                DELIVERING -> "Xác nhận" (bấm 1 lần = nhập kho thành công, ghi tồn).
                CONFIRMED/CANCELLED -> KHÔNG có nút (tránh trùng nút "Xem").
                Chỉ hiện với phiếu API có trạng thái vòng đời; phiếu local/mock
                giữ hành vi cũ. */}
            {onLifecycle && record.lifecycleStatus && Boolean(receiptId) && (() => {
              const label = lifecycleActionLabel(record.lifecycleStatus);
              const hint = lifecycleActionHint(record.lifecycleStatus);
              if (!label) return null;
              return (
                <Button
                  type="link"
                  size="small"
                  title={hint ?? undefined}
                  onClick={() => {
                    if (receiptId) onLifecycle(receiptId, record.lifecycleStatus!);
                  }}
                >
                  {label}
                </Button>
              );
            })()}
            {/* ORDERED: kho chỉ xem, hiển thị gợi ý chờ NCC thay vì nút bấm hộ. */}
            {record.lifecycleStatus && normalizeInboundStatus(record.lifecycleStatus) === 'ORDERED' && (
              <span
                title="Đơn đã gửi NCC — chờ NCC xác nhận và giao hàng, kho không bấm hộ"
                style={{ fontSize: 12, color: '#8aa1b8', whiteSpace: 'nowrap' }}
              >
                Chờ NCC giao hàng
              </span>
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
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .receipt-table-compact .ant-table-tbody > tr > td:nth-child(2) {
          font-weight: 700;
          color: #1b2c3c;
          white-space: normal;
          overflow-wrap: anywhere;
          word-break: break-all;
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
        scroll={{ x: 1900 }}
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
