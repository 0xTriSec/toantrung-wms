
import { Tag } from 'antd';
import type { ReceiptStatus } from './receipt.types';
import {
  inboundStatusLabel,
  normalizeInboundStatus,
} from './inboundLifecycle';

interface ReceiptStatusTagProps {
  status: ReceiptStatus;
  /** Trạng thái vòng đời thô từ BE (DRAFT/ORDERED/DELIVERING/CONFIRMED/CANCELLED). */
  lifecycleStatus?: string;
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

export default function ReceiptStatusTag({
  status,
  lifecycleStatus,
}: ReceiptStatusTagProps) {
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
