import { useEffect, useState } from 'react';
import {
  Alert,
  AutoComplete,
  Button,
  Col,
  Form,
  Input,
  Modal,
  Result,
  Row,
  Space,
  Switch,
  message,
} from 'antd';
import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { CATALOG_BASE } from './CatalogLayout';
import { useCatalogData } from './useCatalogData';
import {
  createMaterial,
  deactivateMaterial,
  describeCatalogError,
  updateMaterial,
  type MaterialApi,
} from './catalogApi';

interface Values {
  code: string;
  name: string;
  category: string;
  unit: string;
  spctCode?: string;
  description?: string;
  isActive: boolean;
}

/** Ant Design `validateFields` reject bằng object có `errorFields`. */
function isFormValidationError(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { errorFields?: unknown }).errorFields)
  );
}

/**
 * Biểu mẫu vật tư ghi thẳng qua API BE (Giai đoạn 2, P0.2).
 *
 * Trước Giai đoạn 2: form lưu vào `localStorage` nên vật tư tạo trên UI
 * không tồn tại trong DB, không thể dùng để tạo phiếu nhập/xuất.
 *
 * Chỉ có các trường có thật trong bảng `materials`:
 * code, name, category, unit, spctCode, description, isActive.
 */
export default function MaterialFormPage() {
  const { code } = useParams<{ code: string }>();
  const editing = Boolean(code);
  const navigate = useNavigate();
  const data = useCatalogData();
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const [msg, context] = message.useMessage();

  const original = data.materials.find((item) => item.code === code);

  useEffect(() => {
    if (!editing || !original) return;
    form.setFieldsValue({
      code: original.code,
      name: original.name,
      category: original.category,
      unit: original.unit,
      spctCode: original.spctCode ?? '',
      description: original.description ?? '',
      isActive: original.isActive,
    });
  }, [editing, original, form]);

  function close() {
    if (form.isFieldsTouched()) {
      Modal.confirm({
        title: 'Rời phiếu đang chỉnh sửa?',
        content: 'Các thay đổi chưa lưu sẽ không được giữ lại.',
        okText: 'Rời phiếu',
        cancelText: 'Tiếp tục chỉnh sửa',
        onOk: () => navigate(CATALOG_BASE),
      });
    } else navigate(CATALOG_BASE);
  }

  async function save() {
    try {
      const values = await form.validateFields();
      setSaving(true);
      if (editing && original) {
        await updateMaterial(original.id, {
          name: values.name.trim(),
          category: values.category.trim(),
          unit: values.unit.trim(),
          spctCode: values.spctCode?.trim() ? values.spctCode.trim() : null,
          description: values.description?.trim() ? values.description.trim() : null,
          isActive: values.isActive,
        });
        msg.success('Đã cập nhật vật tư');
      } else {
        await createMaterial({
          code: values.code.trim(),
          name: values.name.trim(),
          category: values.category.trim(),
          unit: values.unit.trim(),
          spctCode: values.spctCode?.trim() ? values.spctCode.trim() : null,
          description: values.description?.trim() ? values.description.trim() : null,
          isActive: values.isActive,
        });
        msg.success('Đã thêm vật tư');
      }
      await data.reload();
      navigate(CATALOG_BASE);
    } catch (cause) {
      // Ant Design validateFields reject bằng object có `errorFields` — không cần báo lỗi chung.
      if (isFormValidationError(cause)) return;
      msg.error(describeCatalogError(cause));
    } finally {
      setSaving(false);
    }
  }

  async function deactivate() {
    if (!original) return;
    Modal.confirm({
      title: 'Ngừng sử dụng vật tư?',
      content: `Vật tư ${original.code} sẽ bị ẩn khỏi danh sách chọn. Dữ liệu đã liên kết vẫn được giữ nguyên.`,
      okText: 'Ngừng sử dụng',
      cancelText: 'Hủy',
      onOk: async () => {
        await deactivateMaterial(original.id);
        msg.success('Đã ngừng sử dụng vật tư');
        await data.reload();
        navigate(CATALOG_BASE);
      },
    });
  }

  const unitOptions = [...new Set(data.materials.map((item) => item.unit))]
    .filter(Boolean)
    .sort()
    .map((unit) => ({ value: unit, label: unit }));

  const categoryOptions = [...new Set(data.materials.map((item) => item.category))]
    .filter(Boolean)
    .sort()
    .map((group) => ({ value: group, label: group }));

  if (!data.loading && editing && !original && !data.error) {
    return (
      <Result
        status="404"
        title="Không tìm thấy vật tư"
        extra={<Button onClick={() => navigate(CATALOG_BASE)}>Về danh mục</Button>}
      />
    );
  }

  return (
    <section>
      {context}
      <Button className="mc-back" type="text" icon={<ArrowLeftOutlined />} onClick={close}>
        Danh mục vật tư
      </Button>

      <div className="mc-head">
        <div>
          <h1>{editing ? 'Chỉnh sửa vật tư' : 'Thêm vật tư'}</h1>
          <p className="mc-subtitle">
            {editing
              ? 'Cập nhật thông tin vận hành và giữ nguyên mã đã tham chiếu.'
              : 'Tạo mã vật tư mới. Mã đã tạo được giữ cố định để bảo toàn liên kết.'}
          </p>
        </div>
      </div>

      {data.error && (
        <Alert
          type="error"
          showIcon
          message={data.error}
          action={<Button onClick={data.reload}>Thử lại</Button>}
          style={{ marginBottom: 16 }}
        />
      )}

      <Form
        form={form}
        layout="vertical"
        initialValues={{ isActive: true }}
        disabled={saving || data.loading || Boolean(data.error)}
      >
        <div className="mc-card" style={{ marginBottom: 18 }}>
          <div className="mc-section-head">
            <span className="mc-section-no">01</span>
            <div>
              <h2>Thông tin vật tư</h2>
              <p>Mã, tên, nhóm vật tư và đơn vị tính là bắt buộc</p>
            </div>
          </div>
          <div className="mc-form-body">
            <Row gutter={[18, 0]}>
              <Col xs={24} md={12} xl={6}>
                <Form.Item
                  name="code"
                  label="Mã vật tư *"
                  rules={[
                    { required: true, whitespace: true, message: 'Nhập mã vật tư' },
                    { max: 50, message: 'Mã tối đa 50 ký tự' },
                  ]}
                >
                  <Input disabled={editing} maxLength={50} placeholder="VD: N_A60_1" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12} xl={6}>
                <Form.Item
                  name="name"
                  label="Tên vật tư *"
                  rules={[
                    { required: true, whitespace: true, message: 'Nhập tên vật tư' },
                    { max: 200, message: 'Tên tối đa 200 ký tự' },
                  ]}
                >
                  <Input maxLength={200} placeholder="Tên vật tư" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12} xl={6}>
                <Form.Item
                  name="category"
                  label="Nhóm vật tư *"
                  rules={[
                    { required: true, whitespace: true, message: 'Nhập nhóm vật tư' },
                    { max: 100, message: 'Nhóm tối đa 100 ký tự' },
                  ]}
                >
                  <AutoComplete
                    options={categoryOptions}
                    placeholder="Chọn hoặc nhập nhóm vật tư"
                    filterOption={(input, option) =>
                      String(option?.label ?? '')
                        .toLocaleLowerCase('vi')
                        .includes(input.toLocaleLowerCase('vi'))
                    }
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12} xl={6}>
                <Form.Item
                  name="unit"
                  label="Đơn vị tính *"
                  rules={[
                    { required: true, whitespace: true, message: 'Nhập đơn vị tính' },
                    { max: 50, message: 'Đơn vị tính tối đa 50 ký tự' },
                  ]}
                >
                  <AutoComplete
                    options={unitOptions}
                    placeholder="Chọn hoặc nhập đơn vị tính"
                    filterOption={(input, option) =>
                      String(option?.label ?? '')
                        .toLocaleLowerCase('vi')
                        .includes(input.toLocaleLowerCase('vi'))
                    }
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12} xl={6}>
                <Form.Item
                  name="spctCode"
                  label="Mã SPCT"
                  rules={[{ max: 100, message: 'Mã SPCT tối đa 100 ký tự' }]}
                >
                  <Input maxLength={100} placeholder="Không bắt buộc" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12} xl={6}>
                <Form.Item
                  name="isActive"
                  label="Đang sử dụng"
                  valuePropName="checked"
                >
                  <Switch />
                </Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item
                  name="description"
                  label="Ghi chú"
                  rules={[{ max: 1000, message: 'Ghi chú tối đa 1000 ký tự' }]}
                >
                  <Input.TextArea maxLength={1000} rows={3} showCount />
                </Form.Item>
              </Col>
            </Row>
          </div>
        </div>

        <div className="mc-footer">
          <p>Dữ liệu lưu trực tiếp vào danh mục trung tâm</p>
          <Space>
            {editing && original?.isActive && (
              <Button danger onClick={deactivate} disabled={saving}>
                Ngừng sử dụng
              </Button>
            )}
            <Button onClick={close} disabled={saving}>
              Đóng
            </Button>
            <Button
              className="mc-primary"
              type="primary"
              icon={<SaveOutlined />}
              loading={saving}
              disabled={Boolean(data.error) || data.loading}
              onClick={save}
            >
              {editing ? 'Lưu thay đổi' : 'Lưu danh mục'}
            </Button>
          </Space>
        </div>
      </Form>
    </section>
  );
}

export type { MaterialApi };
