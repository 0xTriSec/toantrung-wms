
import { Tag } from 'antd';
import type { ReceiptStatus } from './receipt.types';
import {
  inboundStatusLabel,
  normalizeInboundStatus,
} from './inboundLifecycle';
import {
  recoveryReturnStatusDisplay,
  recoveryReturnStatusLabel,
} from './recoveryReturnStatus';

interface ReceiptStatusTagProps {
  status: ReceiptStatus;
  /** Trạng thái vòng đời thô từ BE (DRAFT/ORDERED/DELIVERING/CONFIRMED/CANCELLED). */
  lifecycleStatus?: string;
  /**
   * Trạng thái thô của PHIẾU THU HỒI (`material_returns.status`).
   *
   * Có mặt -> dòng này là PHIẾU THU HỒI (không phải phiếu nhập kho):
   * nhãn hiển thị "Thu hồi" / "Hoàn thành" / "Đã hủy" theo
   * `recoveryReturnStatus.ts` — CHUNG nguồn sự thật với Nhật Ký Nhập – Xuất
   * và Nhật ký hoạt động (BA 2026-11-29 lần 2).
   */
  recoveryStatus?: string;
}

const statusConfig: Record<
  ReceiptStatus,
  {
    label: string;
    color: string;
    background: string;
  }
> = {
  draft: {
    label: 'Nháp',
    color: '#8b95a5',
    background: '#f1f3f6',
  },

  recorded: {
    label: 'Đã ghi nhận',
    color: '#14568c',
    background: '#e8f1fa',
  },

  completed: {
    label: 'Hoàn thành',
    color: '#0f7a4d',
    background: '#e2f5e9',
  },

  cancelled: {
    label: 'Đã hủy',
    color: '#d14c4c',
    background: '#fdeeee',
  },
};

const lifecycleColors: Record<string, { color: string; background: string }> = {
  DRAFT: { color: '#8b95a5', background: '#f1f3f6' },
  ORDERED: { color: '#1f6fb2', background: '#e8f1fa' },
  DELIVERING: { color: '#a56a12', background: '#fdf3e2' },
  CONFIRMED: { color: '#0f7a4d', background: '#e2f5e9' },
  CANCELLED: { color: '#d14c4c', background: '#fdeeee' },
};

/**
 * Màu badge của PHIẾU THU HỒI — dùng chung bảng màu với các trạng thái khác
 * để UI đồng bộ (BA 2026-11-29 lần 2).
 */
const recoveryColors: Record<string, { color: string; background: string }> = {
  PENDING_PROCESSING: { color: '#a56a12', background: '#fdf3e2' },
  COMPLETED: { color: '#0f7a4d', background: '#e2f5e9' },
  CANCELLED: { color: '#d14c4c', background: '#fdeeee' },
};

export default function ReceiptStatusTag({
  status,
  lifecycleStatus,
  recoveryStatus,
}: ReceiptStatusTagProps) {
  // PHIẾU THU HỒI (bảng `material_returns`): nhãn "Thu hồi" / "Hoàn thành" /
  // "Đã hủy" — CHUNG nguồn sự thật `recoveryReturnStatus.ts` với Nhật Ký
  // Nhập – Xuất và Nhật ký hoạt động (BA 2026-11-29 lần 2).
  if (recoveryStatus) {
    const recoveryDisplay = recoveryReturnStatusDisplay(recoveryStatus);
    if (recoveryDisplay) {
      const recoveryConfig =
        recoveryColors[
          recoveryDisplay.label === 'Hoàn thành'
            ? 'COMPLETED'
            : recoveryDisplay.label === 'Đã hủy'
              ? 'CANCELLED'
              : 'PENDING_PROCESSING'
        ];
      return (
        <Tag
          bordered={false}
          style={{
            color: recoveryConfig.color,
            backgroundColor: recoveryConfig.background,
            borderRadius: 20,
            padding: '3px 10px',
            marginInlineEnd: 0,
            fontSize: 12,
            fontWeight: 500,
            whiteSpace: 'nowrap',
          }}
        >
          ● {recoveryDisplay.label}
        </Tag>
      );
    }
  }

  // Có trạng thái vòng đời từ BE thì hiển thị theo vòng đời (nhất quán với
  // quy trình NCC nhận đơn -> giao hàng -> nhập kho thành công).
  if (lifecycleStatus) {
    const key = normalizeInboundStatus(lifecycleStatus);
    const lifecycleConfig = lifecycleColors[key] ?? lifecycleColors.DRAFT;
    return (
      <Tag
        bordered={false}
        style={{
          color: lifecycleConfig.color,
          backgroundColor: lifecycleConfig.background,
          borderRadius: 20,
          padding: '3px 10px',
          marginInlineEnd: 0,
          fontSize: 12,
          fontWeight: 500,
          whiteSpace: 'nowrap',
        }}
      >
        ● {inboundStatusLabel(lifecycleStatus)}
      </Tag>
    );
  }

  const config = statusConfig[status] ?? statusConfig.draft;

  return (
    <Tag
      bordered={false}
      style={{
        color: config.color,
        backgroundColor: config.background,
        borderRadius: 20,
        padding: '3px 10px',
        marginInlineEnd: 0,
        fontSize: 12,
        fontWeight: 500,
      }}
    >
      ● {config.label}
    </Tag>
  );
}
