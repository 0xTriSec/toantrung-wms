import { useEffect, useState } from 'react';
import { Table, Button, Space, Select, Input, Tag, Modal, Form, message } from 'antd';
import { api } from '../../services/api';
import { toApiError, authErrorMessage } from '../auth/authErrors';
import { useAuth } from '../auth/AuthContext';
import {
  ROLE_LABELS,
  STATUS_LABELS,
  ROLE_CODES,
  ACCOUNT_STATUSES,
  isSensitiveRole,
  roleLabel,
  statusLabel,
} from './roleLabels';

interface UserRow {
  id: string;
  username: string;
  fullName: string;
  role: string;
  partnerId?: string | null;
  status: string;
}

function errMsg(e: unknown, fallback: string) {
  const { status, code, message } = toApiError(e);
  const mapped = authErrorMessage(status, code, message ?? fallback);
  // Ưu tiên message chi tiết từ backend nếu có
  return message && mapped === (message ?? fallback) ? message : mapped;
}

// Tài khoản quản trị seed — chỉ khóa đổi vai trò ở tầng giao diện.
// Không đụng API/backend: mọi tài khoản khác giữ nguyên logic cũ.
const PROTECTED_ADMIN_USERNAME = 'ketoantonghop01';
const isProtectedAdmin = (r: Pick<UserRow, 'username'> | null | undefined) =>
  (r?.username ?? '').trim().toLowerCase() === PROTECTED_ADMIN_USERNAME;

export default function UserListPage() {
  const { user: me } = useAuth();
  const [data, setData] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [role, setRole] = useState<string | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const watchRole = Form.useWatch('roleCode', form);

  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [editForm] = Form.useForm();
  const watchEditRole = Form.useWatch('roleCode', editForm);
  const [disableUser, setDisableUser] = useState<UserRow | null>(null);
  const [disableForm] = Form.useForm();

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/users', { params: { q, role, status, page: 1, pageSize: 20 } });
      setData(res.data.items);
      setTotal(res.data.total);
    } catch (e: unknown) {
      message.error(errMsg(e, 'Tải danh sách thất bại'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onCreate = async (v: Record<string, string>) => {
    try {
      await api.post('/users', v);
      message.success('Tạo tài khoản thành công (bắt buộc đổi mật khẩu ở lần đăng nhập đầu)');
      setOpen(false);
      form.resetFields();
      await load();
    } catch (e: unknown) {
      message.error(errMsg(e, 'Tạo thất bại'));
    }
  };

  // Khóa/Mở khóa/Kích hoạt lại dùng hộp xác nhận, KHÔNG có nút xóa cứng
  const confirmLock = (r: UserRow) => {
    Modal.confirm({
      title: `Khóa tài khoản ${r.username}?`,
      content: 'Tài khoản bị khóa mất quyền ngay ở request kế tiếp, mọi phiên bị thu hồi.',
      okText: 'Khóa',
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          await api.post(`/users/${r.id}/lock`);
          message.success('Đã khóa');
          await load();
        } catch (e: unknown) {
          message.error(errMsg(e, 'Khóa thất bại'));
        }
      },
    });
  };

  const unlock = async (id: string) => {
    try {
      await api.post(`/users/${id}/unlock`);
      message.success('Đã mở khóa');
      await load();
    } catch (e: unknown) {
      message.error(errMsg(e, 'Mở khóa thất bại'));
    }
  };

  const enable = async (id: string) => {
    try {
      await api.post(`/users/${id}/enable`);
      message.success('Đã kích hoạt lại');
      await load();
    } catch (e: unknown) {
      message.error(errMsg(e, 'Kích hoạt thất bại'));
    }
  };

  const onEdit = async (v: { fullName?: string; roleCode?: string; reason?: string; currentPassword?: string }) => {
    if (!editUser) return;
    // Khóa mềm FE cho tài khoản admin seed: không cho đổi vai trò ketoantonghop01.
    // Các tài khoản khác giữ nguyên. Không đụng backend/API.
    if (isProtectedAdmin(editUser) && v.roleCode && v.roleCode !== editUser.role) {
      message.warning('Tài khoản ketoantonghop01 là quản trị gốc nên bị khóa đổi vai trò. Chỉ được sửa họ tên.');
      return;
    }
    const payload = isProtectedAdmin(editUser)
      ? { fullName: v.fullName }
      : v;
    try {
      await api.patch(`/users/${editUser.id}`, payload);
      message.success('Đã cập nhật (đổi vai trò có hiệu lực ngay, mọi phiên cũ bị thu hồi)');
      setEditUser(null);
      editForm.resetFields();
      await load();
    } catch (e: unknown) {
      message.error(errMsg(e, 'Cập nhật thất bại'));
    }
  };

  const onDisable = async (v: { reason: string; currentPassword?: string }) => {
    if (!disableUser) return;
    try {
      await api.post(`/users/${disableUser.id}/disable`, v);
      message.success('Đã ngừng sử dụng (không xóa cứng để giữ lịch sử)');
      setDisableUser(null);
      disableForm.resetFields();
      await load();
    } catch (e: unknown) {
      message.error(errMsg(e, 'Ngừng sử dụng thất bại'));
    }
  };

  // Vai trò hiển thị trong ô sửa: NCC thì khóa ô vai trò (chỉ đọc), nội bộ thì ẩn lựa chọn NCC
  const isEditSupplier = editUser?.role === 'SUPPLIER';
  const isEditProtectedAdmin = isProtectedAdmin(editUser);
  const editRoleOptions = isEditSupplier
    ? [{ value: 'SUPPLIER', label: roleLabel('SUPPLIER') }]
    : ROLE_CODES.filter((c) => c !== 'SUPPLIER').map((c) => ({ value: c, label: roleLabel(c) }));
  const editRoleDisabled = isEditSupplier || isEditProtectedAdmin;
  // Có đổi vai trò không -> hiện ô lý do bắt buộc
  const isRoleChanged = !!watchEditRole && !!editUser && watchEditRole !== editUser.role;
  // Vai trò cũ hoặc mới nhạy cảm -> hiện ô mật khẩu xác nhận
  const needStepUp =
    !!isRoleChanged && (isSensitiveRole(editUser?.role) || isSensitiveRole(watchEditRole));

  return (
    <div className="al-user-page" style={{ padding: 16 }}>
        <Space style={{ marginBottom: 12 }} wrap size={8} className="al-user-topbar">
        <Input
          placeholder="Tìm tên đăng nhập / họ tên"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          size="middle"
          style={{ width: 260, height: 38, fontSize: 13.5 }}
        />
        <Select
          placeholder="Vai trò"
          allowClear
          size="middle"
          style={{ width: 200, height: 38, fontSize: 13.5 }}
          value={role}
          onChange={setRole}
          options={ROLE_CODES.map((c) => ({ value: c, label: ROLE_LABELS[c] }))}
        />
        <Select
          placeholder="Trạng thái"
          allowClear
          size="middle"
          style={{ width: 170, height: 38, fontSize: 13.5 }}
          value={status}
          onChange={setStatus}
          options={ACCOUNT_STATUSES.map((c) => ({ value: c, label: STATUS_LABELS[c] }))}
        />
        <Button size="middle" className="al-user-top-btn" onClick={load}>Tìm</Button>
        <Button size="middle" type="primary" className="al-user-top-btn al-user-create-btn" onClick={() => setOpen(true)}>
          Tạo tài khoản
        </Button>
      </Space>
      <Table
        className="al-table al-user-table"
        rowKey="id"
        loading={loading}
        dataSource={data}
        size="middle"
        scroll={{ x: 1080 }}
        pagination={{ total, showTotal: (t) => `Tổng ${t}` }}
        columns={[
          { title: 'Tên đăng nhập', dataIndex: 'username', width: 170, ellipsis: true },
          {
            title: 'Họ tên',
            dataIndex: 'fullName',
            width: 210,
            ellipsis: true,
            render: (v: string, r: UserRow) =>
              r.role === 'GENERAL_ACCOUNTANT' ? (
                <span className="al-admin-name">
                  <span className="al-admin-name-text" title={v}>{v}</span>
                  <span className="al-admin-tag" title="Tài khoản quản trị hệ thống">Admin</span>
                </span>
              ) : (
                v
              ),
          },
          { title: 'Vai trò', dataIndex: 'role', width: 170, ellipsis: true, render: (c: string) => roleLabel(c) },
          { title: 'Mã KH', dataIndex: 'partnerId', width: 110, ellipsis: true },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            width: 150,
            render: (s: string) => (
              <Tag color={s === 'ACTIVE' ? 'green' : s === 'LOCKED' ? 'red' : 'default'}>
                {statusLabel(s)}
              </Tag>
            ),
          },
          {
            title: 'Thao tác',
            width: 390,
            fixed: 'right',
            render: (_: unknown, r: UserRow) => {
              const isSelf = me?.id === r.id;
              const isAdminLocked = isProtectedAdmin(r);
              // Root ketoantonghop01: chỉ chính nó được chạm vào (kể cả sửa họ tên).
              // Admin khác (vd ketoantonghop02) thấy nút Sửa bị mờ — chống leo thang.
              const isMeRoot = (me?.username ?? '').trim().toLowerCase() === PROTECTED_ADMIN_USERNAME;
              const editDisabled = isAdminLocked && !isMeRoot;
              // Root ketoantonghop01: không ai khóa / ngừng sử dụng được (chống leo thang qua admin khác).
              const lockDisabled = isSelf || isAdminLocked;
              const disableDisabled = isSelf || isAdminLocked;
              return (
                <Space wrap={false} size={8} className="al-user-actions">
                  <Button
                    size="middle"
                    disabled={editDisabled}
                    onClick={() => {
                      setEditUser(r);
                      editForm.setFieldsValue({ fullName: r.fullName, roleCode: r.role });
                    }}
                    title={isAdminLocked ? (isMeRoot ? 'Tài khoản quản trị gốc: chỉ tự sửa họ tên, khóa đổi vai trò' : 'Tài khoản ketoantonghop01 là quản trị gốc, chỉ chính tài khoản này được tự đổi tên') : ''}
                  >
                    {isAdminLocked ? 'Sửa' : 'Sửa / Đổi vai trò'}
                  </Button>
                  {r.status === 'ACTIVE' && (
                    <Button
                      size="middle"
                      disabled={lockDisabled}
                      title={
                        isAdminLocked
                          ? 'Tài khoản ketoantonghop01 là quản trị gốc, không thể khóa'
                          : isSelf
                            ? 'Không thể tự khóa chính mình'
                            : ''
                      }
                      onClick={() => confirmLock(r)}
                    >
                      Khóa
                    </Button>
                  )}
                  {r.status === 'LOCKED' && <Button size="middle" onClick={() => unlock(r.id)}>Mở khóa</Button>}
                  {(r.status === 'ACTIVE' || r.status === 'LOCKED') && (
                    <Button
                      size="middle"
                      danger
                      disabled={disableDisabled}
                      title={
                        isAdminLocked
                          ? 'Tài khoản ketoantonghop01 là quản trị gốc, không thể ngừng sử dụng'
                          : isSelf
                            ? 'Không thể tự ngừng sử dụng chính mình'
                            : ''
                      }
                      onClick={() => {
                        setDisableUser(r);
                        disableForm.resetFields();
                      }}
                    >
                      Ngừng sử dụng
                    </Button>
                  )}
                  {r.status === 'DISABLED' && <Button size="middle" onClick={() => enable(r.id)}>Kích hoạt lại</Button>}
                </Space>
              );
            },
          },
        ]}
      />
      <Modal title="Tạo tài khoản" open={open} onCancel={() => setOpen(false)} footer={null}>
        <Form form={form} layout="vertical" onFinish={onCreate}>
          <Form.Item label="Tên đăng nhập" name="username" rules={[{ required: true, min: 4, pattern: /^[a-z0-9._-]+$/ }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Họ tên" name="fullName" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Vai trò" name="roleCode" rules={[{ required: true }]}>
            <Select options={ROLE_CODES.map((c) => ({ value: c, label: ROLE_LABELS[c] }))} />
          </Form.Item>
          {watchRole === 'SUPPLIER' && (
            <Form.Item label="Mã KH (partnerId)" name="partnerId" rules={[{ required: true }]}>
              <Input placeholder="VD: KH0012" />
            </Form.Item>
          )}
          <Form.Item label="Mật khẩu ban đầu (tối thiểu 10 ký tự)" name="initialPassword" rules={[{ required: true, min: 10 }]}>
            <Input.Password />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Tạo
          </Button>
        </Form>
      </Modal>
      <Modal title={`Sửa / Đổi vai trò — ${editUser?.username ?? ''}`} open={!!editUser} onCancel={() => setEditUser(null)} footer={null}>
        <Form form={editForm} layout="vertical" onFinish={onEdit}>
          <Form.Item label="Họ tên" name="fullName">
            <Input />
          </Form.Item>
          <Form.Item label="Vai trò" name="roleCode">
            <Select allowClear={!isEditSupplier && !isEditProtectedAdmin} disabled={editRoleDisabled} options={editRoleOptions} />
          </Form.Item>
          {isEditProtectedAdmin && (
            <p className="al-admin-lock-note">Tài khoản <b>ketoantonghop01</b> là quản trị gốc nên bị khóa đổi vai trò. Chỉ được sửa họ tên.</p>
          )}
          {isEditSupplier && (
            <Form.Item label="Mã KH (partnerId, chỉ đọc)">
              <Input value={editUser?.partnerId ?? ''} disabled />
            </Form.Item>
          )}
          {isRoleChanged && (
            <p>
              Đổi từ <b>{roleLabel(editUser?.role ?? '')}</b> sang <b>{roleLabel(watchEditRole)}</b>
            </p>
          )}
          {isRoleChanged && (
            <Form.Item label="Lý do (bắt buộc khi đổi vai trò, tối thiểu 5 ký tự)" name="reason" rules={[{ required: true, min: 5 }]}>
              <Input.TextArea rows={2} placeholder="VD: Chuyển công tác sang kế toán tổng hợp" />
            </Form.Item>
          )}
          {needStepUp && (
            <Form.Item
              label="Mật khẩu của bạn (bắt buộc khi vai trò cũ/mới là Kế toán tổng hợp hoặc Giám đốc)"
              name="currentPassword"
              rules={[{ required: true }]}
            >
              <Input.Password />
            </Form.Item>
          )}
          <Button type="primary" htmlType="submit" block>
            Lưu
          </Button>
        </Form>
      </Modal>
      <Modal title={`Ngừng sử dụng — ${disableUser?.username ?? ''}`} open={!!disableUser} onCancel={() => setDisableUser(null)} footer={null}>
        <Form form={disableForm} layout="vertical" onFinish={onDisable}>
          <Form.Item label="Lý do (bắt buộc, tối thiểu 5 ký tự)" name="reason" rules={[{ required: true, min: 5 }]}>
            <Input.TextArea rows={2} placeholder="VD: Nghỉ việc, hết hạn sử dụng" />
          </Form.Item>
          {isSensitiveRole(disableUser?.role) && (
            <Form.Item
              label="Mật khẩu của bạn (bắt buộc vì tài khoản thuộc nhóm nhạy cảm)"
              name="currentPassword"
              rules={[{ required: true }]}
            >
              <Input.Password />
            </Form.Item>
          )}
          <Button type="primary" danger htmlType="submit" block>
            Xác nhận ngừng sử dụng
          </Button>
        </Form>
      </Modal>
    </div>
  );
}
