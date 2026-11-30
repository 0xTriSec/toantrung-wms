import { useMemo } from 'react';
import { Button, ConfigProvider, DatePicker, Flex, Input, Select } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { RECOVERY_RETURN_STATUS_OPTIONS } from './recoveryReturnStatus';

export interface ReceiptFilterValues {
  search: string;
  status?: string;
  /** Trạng thái phiếu THU HỒI — tách riêng để không dính với select "Trạng thái". */
  recoveryStatus?: string;
  materialGroup?: string;
  supplier?: string;
  warehouse?: string;
  fromDate?: string;
  toDate?: string;
}

interface ReceiptFiltersProps {
  value: ReceiptFilterValues;
  onChange: (filters: ReceiptFilterValues) => void;
  supplierOptions?: Array<{ label: string; value: string }>;
  warehouseOptions?: Array<{ label: string; value: string }>;
}

const statusOptions = [
  { label: 'Nháp', value: 'draft' },
  { label: 'NCC đã nhận đơn', value: 'ORDERED' },
  { label: 'Chờ kiểm nhận', value: 'DELIVERING' },
  { label: 'Đã ghi nhận', value: 'recorded' },
  { label: 'Hoàn thành', value: 'completed' },
  { label: 'Đã hủy', value: 'cancelled' },
];

/**
 * Trạng thái PHIẾU THU HỒI (BA 2026-11-29 lần 2).
 *
 * Dùng MÃ RIÊNG (`recovery:PENDING_PROCESSING` ...) để KHÔNG đụng vào bộ lọc
 * trạng thái phiếu nhập kho (`statusOptions` ở trên) — tránh nhập nhằng
 * giá trị `PENDING_PROCESSING` với `draft`/`recorded`.
 */
export const RECOVERY_STATUS_PREFIX = 'recovery:';

const recoveryStatusOptions = RECOVERY_RETURN_STATUS_OPTIONS.map((option) => ({
  label: option.label,
  value: `${RECOVERY_STATUS_PREFIX}${option.value}`,
}));

const materialGroupOptions = [
  { label: 'Thiết bị', value: 'equipment' },
  { label: 'Vật tư điện', value: 'electrical' },
  { label: 'Vật tư mạng', value: 'network' },
];

/** Chiều cao chuẩn dùng chung cho mọi ô lọc để chúng thẳng hàng. */
const CONTROL_HEIGHT = 38;

export default function ReceiptFilters({
  value,
  onChange,
  supplierOptions = [],
  warehouseOptions = [],
}: ReceiptFiltersProps) {
  // Số bộ lọc đang có hiệu lực: dùng để tô đỏ nút "Xóa lọc" khi
  // người dùng đang ở chế độ lọc, giúp họ nhận biết ngay trạng thái.
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (value.search.trim()) count += 1;
    if (value.status) count += 1;
    if (value.recoveryStatus) count += 1;
    if (value.materialGroup) count += 1;
    if (value.supplier) count += 1;
    if (value.warehouse) count += 1;
    if (value.fromDate || value.toDate) count += 1;
    return count;
  }, [value]);

  const hasActiveFilter = activeFilterCount > 0;

  const clearFilters = () => {
    onChange({
      search: '',
      status: undefined,
      recoveryStatus: undefined,
      materialGroup: undefined,
      supplier: undefined,
      warehouse: undefined,
      fromDate: undefined,
      toDate: undefined,
    });
  };

  return (
    <ConfigProvider
      theme={{
        token: {
          colorText: '#344b68',
          colorTextPlaceholder: '#71849d',
          colorBorder: '#cbd9e8',
        },
      }}
    >
      <style>{`
        .receipt-filters { align-items: center; }
        .receipt-filters .ant-input,
        .receipt-filters .ant-input-affix-wrapper,
        .receipt-filters .ant-select-selector,
        .receipt-filters .ant-picker {
          border-radius: 8px !important;
        }
        .receipt-filters .ant-input-affix-wrapper {
          align-items: center;
        }
        .receipt-filters .ant-input-affix-wrapper > input.ant-input {
          height: auto;
          font-size: 13.5px;
        }
      `}</style>
      <Flex
        className="receipt-filters"
        gap={10}
        align="center"
        wrap="wrap"
        style={{ width: '100%' }}
      >
        <Input
          aria-label="Tìm kiếm phiếu nhập kho"
          placeholder="Tìm số chứng từ, mã VT hoặc tên vật tư"
          allowClear
          prefix={<SearchOutlined style={{ color: '#8aa1b8' }} />}
          value={value.search}
          onChange={(event) =>
            onChange({
              ...value,
              search: event.target.value,
            })
          }
          size="middle"
          style={{ width: 320, maxWidth: '100%', height: CONTROL_HEIGHT, fontSize: 13.5 }}
        />

        <Select
          aria-label="Lọc theo trạng thái"
          placeholder="Trạng thái"
          value={value.status}
          options={statusOptions}
          allowClear
          size="middle"
          onChange={(status) =>
            onChange({ ...value, status })
          }
          style={{ width: 150, maxWidth: '100%', height: CONTROL_HEIGHT, fontSize: 13.5 }}
        />

        {/* Trạng thái PHIẾU THU HỒI (BA 2026-11-29 lần 2) — tách dropdown
            riêng để kế toán lọc nhanh "phiếu Thu hồi" mà không lẫn với
            trạng thái phiếu nhập kho. */}
        <Select
          aria-label="Lọc theo trạng thái phiếu thu hồi"
          placeholder="Trạng thái thu hồi"
          value={value.recoveryStatus}
          options={recoveryStatusOptions}
          allowClear
          size="middle"
          onChange={(recoveryStatus) =>
            onChange({ ...value, recoveryStatus: recoveryStatus ?? undefined })
          }
          style={{ width: 175, maxWidth: '100%', height: CONTROL_HEIGHT, fontSize: 13.5 }}
        />

        <Select
          aria-label="Lọc theo nhóm vật tư"
          placeholder="Nhóm vật tư"
          value={value.materialGroup}
          options={materialGroupOptions}
          allowClear
          size="middle"
          onChange={(materialGroup) =>
            onChange({ ...value, materialGroup })
          }
          style={{ width: 150, maxWidth: '100%', height: CONTROL_HEIGHT, fontSize: 13.5 }}
        />

        <Select
          aria-label="Lọc theo nhà cung cấp"
          placeholder="Nhà cung cấp"
          value={value.supplier}
          options={supplierOptions}
          allowClear
          showSearch
          size="middle"
          optionFilterProp="label"
          onChange={(supplier) => onChange({ ...value, supplier })}
          style={{ width: 190, maxWidth: '100%', height: CONTROL_HEIGHT, fontSize: 13.5 }}
        />

        <Select
          aria-label="Lọc theo kho"
          placeholder="Kho nhập"
          value={value.warehouse}
          options={warehouseOptions}
          allowClear
          size="middle"
          onChange={(warehouse) => onChange({ ...value, warehouse })}
          style={{ width: 130, maxWidth: '100%', height: CONTROL_HEIGHT, fontSize: 13.5 }}
        />

        <DatePicker.RangePicker
          aria-label="Lọc theo khoảng ngày chứng từ"
          format="DD/MM/YYYY"
          value={value.fromDate && value.toDate ? [dayjs(value.fromDate), dayjs(value.toDate)] : null}
          onChange={(dates) => onChange({
            ...value,
            fromDate: dates?.[0]?.format('YYYY-MM-DD'),
            toDate: dates?.[1]?.format('YYYY-MM-DD'),
          })}
          placeholder={['Từ ngày', 'Đến ngày']}
          size="middle"
          style={{ height: CONTROL_HEIGHT, fontSize: 13.5 }}
        />

        <Button
          size="middle"
          className={`receipt-filters__clear${hasActiveFilter ? ' receipt-filters__clear--active' : ''}`}
          style={{ height: CONTROL_HEIGHT, fontSize: 13.5, fontWeight: 600 }}
          onClick={clearFilters}
        >
          Xóa lọc
        </Button>
      </Flex>
    </ConfigProvider>
  );
}
