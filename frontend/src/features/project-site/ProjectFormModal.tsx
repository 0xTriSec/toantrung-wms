import { useEffect, useMemo } from 'react';
import { AutoComplete, Col, Form, Input, Modal, Row, Select } from 'antd';
import type { ProjectSite } from './ProjectList';
import { getEntities } from '../material-catalog/materialStorage';

interface ProjectFormModalProps {
  open: boolean;
  project: ProjectSite | null;
  projects: ProjectSite[];
  onCancel: () => void;
  onSave: (value: ProjectSite) => void;
}

export default function ProjectFormModal({ open, project, projects, onCancel, onSave }: ProjectFormModalProps) {
  const [form] = Form.useForm<ProjectSite>();
  const { customerOptions, recipientOptions } = useMemo(() => {
    try {
      const partners = getEntities('suppliers').filter((item) => item.isActive);
      const toOption = (item: { code: string; name: string }) => ({ value: `${item.code} · ${item.name}`, label: `${item.code} · ${item.name}` });
      return {
        customerOptions: partners.filter((item) => item.partnerType === 'CUSTOMER').map(toOption),
        recipientOptions: partners.filter((item) => item.partnerType === 'CUSTOMER' || item.partnerType === 'TEAM').map(toOption),
      };
    } catch {
      return { customerOptions: [], recipientOptions: [] };
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(project ?? {
      id: '', code: '', name: '', contractCode: '', customer: '', recipient: '', address: '', manager: '', startDate: new Date().toISOString().slice(0, 10), status: 'PLANNED',
    });
  }, [form, open, project]);

  return (
    <Modal title={project ? 'Sửa công trình' : 'Thêm công trình'} open={open} onCancel={onCancel} okText="Lưu" cancelText="Đóng" onOk={() => form.submit()} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={onSave}>
        <Row gutter={12}>
          <Col span={12}><Form.Item label="Mã công trình" name="code" rules={[{ required: true, whitespace: true, message: 'Nhập mã công trình' }, { validator: (_, value: string) => !value || !projects.some((item) => item.id !== project?.id && item.code.trim().toLocaleLowerCase('vi') === value.trim().toLocaleLowerCase('vi')) ? Promise.resolve() : Promise.reject(new Error('Mã công trình đã tồn tại')) }]}><Input disabled={!!project} maxLength={100} /></Form.Item></Col>
          <Col span={12}><Form.Item label="Số hợp đồng/báo giá" name="contractCode" rules={[{ required: true, whitespace: true, message: 'Nhập số hợp đồng/báo giá' }]}><Input maxLength={100} /></Form.Item></Col>
        </Row>
        <Form.Item label="Tên công trình" name="name" rules={[{ required: true, whitespace: true, message: 'Nhập tên công trình' }]}><Input maxLength={255} /></Form.Item>
        <Row gutter={12}>
          <Col span={12}><Form.Item label="Khách hàng" name="customer"><AutoComplete options={customerOptions} filterOption={(input, option) => String(option?.label ?? '').toLocaleLowerCase('vi').includes(input.toLocaleLowerCase('vi'))} placeholder="Chọn mã và tên khách hàng" /></Form.Item></Col>
          <Col span={12}><Form.Item label="Đối tượng nhận" name="recipient"><AutoComplete options={recipientOptions} filterOption={(input, option) => String(option?.label ?? '').toLocaleLowerCase('vi').includes(input.toLocaleLowerCase('vi'))} placeholder="Chọn khách hàng hoặc tổ thi công" /></Form.Item></Col>
          <Col span={12}><Form.Item label="Người phụ trách" name="manager"><Input maxLength={200} /></Form.Item></Col>
          <Col span={12}><Form.Item label="Trạng thái" name="status" rules={[{ required: true }]}><Select options={[{ value: 'PLANNED', label: 'Chưa triển khai' }, { value: 'IN_PROGRESS', label: 'Đang thi công' }, { value: 'COMPLETED', label: 'Hoàn thành' }, { value: 'CANCELLED', label: 'Đã hủy' }]} /></Form.Item></Col>
          <Col span={12}><Form.Item label="Ngày bắt đầu" name="startDate" rules={[{ required: true, message: 'Chọn ngày bắt đầu' }]}><Input type="date" /></Form.Item></Col>
          <Col span={12}><Form.Item label="Ngày kết thúc" name="endDate"><Input type="date" /></Form.Item></Col>
        </Row>
        <Form.Item label="Địa chỉ" name="address"><Input maxLength={500} /></Form.Item>
        <Form.Item label="Mô tả" name="description"><Input.TextArea rows={3} maxLength={500} showCount /></Form.Item>
      </Form>
    </Modal>
  );
}
