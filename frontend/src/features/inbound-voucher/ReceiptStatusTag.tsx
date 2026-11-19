
import { Tag } from 'antd';
import type { ReceiptStatus } from './receipt.types';

interface ReceiptStatusTagProps {
  status: ReceiptStatus;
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

export default function ReceiptStatusTag({
  status,
}: ReceiptStatusTagProps) {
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
