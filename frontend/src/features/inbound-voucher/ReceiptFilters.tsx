
import { Button, ConfigProvider, Flex, Input, Select } from 'antd';

export interface ReceiptFilterValues {
  search: string;
  status?: string;
  materialGroup?: string;
}

interface ReceiptFiltersProps {
  value: ReceiptFilterValues;
  onChange: (filters: ReceiptFilterValues) => void;
  onAdvancedFilter?: () => void;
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
  onAdvancedFilter,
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

        <Button
          icon={<span aria-hidden="true">⚲</span>}
          onClick={onAdvancedFilter}
          disabled={!onAdvancedFilter}
        >
          Bộ lọc
        </Button>
      </Flex>
    </ConfigProvider>
  );
}
