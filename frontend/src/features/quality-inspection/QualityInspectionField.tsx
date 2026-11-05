
import { Form, Select } from 'antd';
import { QUALITY_OPTIONS } from './qualityInspection';

interface QualityInspectionFieldProps {
  fieldIndex: number;
}

export default function QualityInspectionField({
  fieldIndex,
}: QualityInspectionFieldProps) {
  return (
    <Form.Item
      name={[fieldIndex, 'qualityResult']}
      style={{ marginBottom: 0 }}
    >
      <Select
        placeholder="Kết quả"
        allowClear
        options={QUALITY_OPTIONS}
      />
    </Form.Item>
  );
}
