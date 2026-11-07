
import { Button, ConfigProvider, DatePicker, Flex, Input, Select } from 'antd';
import dayjs from 'dayjs';

export interface ReceiptFilterValues {
  search: string;
  status?: string;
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
  { label: 'Đã ghi nhận', value: 'recorded' },
  { label: 'Đã hủy', value: 'cancelled' },
  { label: 'Nháp', value: 'draft' },
];

const materialGroupOptions = [
  { label: 'Thiết bị', value: 'equipment' },
  { label: 'Vật tư điện', value: 'electrical' },
  { label: 'Vật tư mạng', value: 'network' },
];

export default function ReceiptFilters({
  value,
  onChange,
  supplierOptions = [],
  warehouseOptions = [],
}: ReceiptFiltersProps) {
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
      <Flex
        gap={10}
        align="center"
        wrap="wrap"
        style={{ width: '100%' }}
      >
        <Input.Search
          aria-label="Tìm kiếm phiếu nhập kho"
          placeholder="Tìm số chứng từ, mã VT hoặc tên vật tư"
          allowClear
          value={value.search}
          onChange={(event) =>
            onChange({
              ...value,
              search: event.target.value,
            })
          }
          style={{ width: 300, maxWidth: '100%' }}
        />

        <Select
          aria-label="Lọc theo trạng thái"
          placeholder="Trạng thái"
          value={value.status}
          options={statusOptions}
          allowClear
          onChange={(status) =>
            onChange({ ...value, status })
          }
          style={{ width: 160, maxWidth: '100%' }}
        />

        <Select
          aria-label="Lọc theo nhóm vật tư"
          placeholder="Nhóm vật tư"
          value={value.materialGroup}
          options={materialGroupOptions}
          allowClear
          onChange={(materialGroup) =>
            onChange({ ...value, materialGroup })
          }
          style={{ width: 160, maxWidth: '100%' }}
        />

        <Select
          aria-label="Lọc theo nhà cung cấp"
          placeholder="Nhà cung cấp"
          value={value.supplier}
          options={supplierOptions}
          allowClear
          showSearch
          optionFilterProp="label"
          onChange={(supplier) => onChange({ ...value, supplier })}
          style={{ width: 210, maxWidth: '100%' }}
        />

        <Select
          aria-label="Lọc theo kho"
          placeholder="Kho nhập"
          value={value.warehouse}
          options={warehouseOptions}
          allowClear
          onChange={(warehouse) => onChange({ ...value, warehouse })}
          style={{ width: 150, maxWidth: '100%' }}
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
        />

        <Button onClick={() => onChange({ search: '' })}>
          Xóa lọc
        </Button>
      </Flex>
    </ConfigProvider>
  );
}
