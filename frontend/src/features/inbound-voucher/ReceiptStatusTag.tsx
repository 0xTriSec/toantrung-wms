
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
  recorded: {
    label: 'Đã ghi nhận',
    color: '#16845d',
    background: '#e8f7ef',
  },

  draft: {
    label: 'Nháp',
    color: '#8b95a5',
    background: '#f1f3f6',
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
