import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Col, Descriptions, Input, Modal, Row, Select, Space, Statistic, Table, Tabs, Tag, Typography } from 'antd';
import { useAuth } from '../auth/AuthContext';
import { ROUTES } from '../../routes/paths';
import {
  describeSupplierOrderError,
  fetchSupplierOrder,
  fetchSupplierOrders,
  fetchSupplierSummary,
  supplierOrderStatusCode,
  type SupplierOrder,
  type SupplierPortalStatus,
  type SupplierPortalSummary,
} from './supplierOrderApi';
import './supplier-portal.css';

function formatDate(iso: string): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function formatQty(qty: string): string {
  const n = Number(qty);
  if (!Number.isFinite(n)) return qty;
  return n.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

function StatusTag({ status }: { status: SupplierPortalStatus }) {
  return status === 'CONFIRMED' ? (
    <Tag color="green">Đã tiếp nhận</Tag>
  ) : (
    <Tag color="red">Đã hủy</Tag>
  );
}

function ErrorBanner({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const status = supplierOrderStatusCode(error);
  const message = describeSupplierOrderError(error);
  if (status === 401) {
    return (
      <Alert
        type="warning"
        showIcon
        message="Phiên đăng nhập đã hết hạn"
        description={
          <Space direction="vertical">
            <span>{message}</span>
            <Link to={ROUTES.login}>Về trang đăng nhập</Link>
          </Space>
        }
      />
    );
  }
  return (
    <Alert
      type="error"
      showIcon
      message={status === 404 ? 'Không tìm thấy (404)' : status === 403 ? 'Không có quyền (403)' : 'Không tải được dữ liệu'}
      description={message}
      action={<Button onClick={onRetry}>Thử lại</Button>}
    />
  );
}

type Filters = {
  status?: SupplierPortalStatus;
  from?: string;
  to?: string;
  q?: string;
};

export default function SupplierPortalPage() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [tab, setTab] = useState('overview');

  const [summary, setSummary] = useState<SupplierPortalSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<unknown>(null);

  const [items, setItems] = useState<SupplierOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [filters, setFilters] = useState<Filters>({});
  const [draftFilters, setDraftFilters] = useState<Filters>({});
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<unknown>(null);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupplierOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<unknown>(null);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const res = await fetchSupplierSummary();
      setSummary(res);
      setSummaryError(null);
    } catch (err) {
      setSummary(null);
      setSummaryError(err);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const loadOrders = useCallback(
    async (p: number, f: Filters) => {
      setOrdersLoading(true);
      try {
        const res = await fetchSupplierOrders(p, pageSize, f);
        setItems(res.items);
        setTotal(res.total);
        setPage(res.page);
        setOrdersError(null);
      } catch (err) {
        setItems([]);
        setOrdersError(err);
      } finally {
        setOrdersLoading(false);
      }
    },
    [pageSize],
  );

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadOrders(1, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, pageSize]);

  const openDetail = useCallback(async (id: string) => {
    setDetailId(id);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const res = await fetchSupplierOrder(id);
      setDetail(res);
    } catch (err) {
      setDetailError(err);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const closeDetail = useCallback(() => {
    setDetailId(null);
    setDetail(null);
    setDetailError(null);
  }, []);

  const applyFilters = useCallback(() => {
    setFilters({ ...draftFilters });
  }, [draftFilters]);

  const resetFilters = useCallback(() => {
    setDraftFilters({});
    setFilters({});
  }, []);

  const supplierName = useMemo(
    () =>
      summary?.recent?.[0]?.supplierName ??
      items?.[0]?.supplierName ??
      user?.fullName ??
      'Nhà cung cấp',
    [summary, items, user],
  );

  const onLogout = useCallback(async () => {
    await logout();
    nav(ROUTES.login);
  }, [logout, nav]);

  const columns = useMemo(
    () => [
      {
        title: 'Số chứng từ',
        dataIndex: 'receiptNumber',
        render: (_: unknown, row: SupplierOrder) => (
          <span className="sp-receipt">{row.receiptNumber ?? row.id.slice(0, 8).toUpperCase()}</span>
        ),
        sorter: (a: SupplierOrder, b: SupplierOrder) =>
          String(a.receiptNumber ?? a.id).localeCompare(String(b.receiptNumber ?? b.id)),
      },
      {
        title: 'Ngày nhập',
        dataIndex: 'receivedDate',
        render: (v: string) => <span className="sp-date">{formatDate(v)}</span>,
        sorter: (a: SupplierOrder, b: SupplierOrder) =>
          String(a.receivedDate).localeCompare(String(b.receivedDate)),
        defaultSortOrder: 'descend' as const,
      },
      {
        title: 'Trạng thái',
        dataIndex: 'status',
        render: (s: SupplierPortalStatus) => <StatusTag status={s} />,
      },
      {
        title: 'Số dòng',
        render: (_: unknown, row: SupplierOrder) => row.lines.length,
      },
      {
        title: 'Thao tác',
        render: (_: unknown, row: SupplierOrder) => (
          <Button type="link" onClick={() => void openDetail(row.id)}>
            Xem chi tiết
          </Button>
        ),
      },
    ],
    [openDetail],
  );

  return (
    <section className="supplier-portal-page">
      <Card className="sp-head-glass" style={{ marginBottom: 14 }}>
        <Row justify="space-between" align="middle" gutter={[12, 12]}>
          <Col>
            <Typography.Title level={3} className="sp-title">
              Cổng nhà cung cấp
            </Typography.Title>
            <Typography.Text type="secondary" className="sp-meta">
              <b>{supplierName}</b>
              {user?.partnerId ? ` · Mã NCC: ${user.partnerId}` : ''}
              {user?.username ? ` · @${user.username}` : ''}
            </Typography.Text>
          </Col>
          <Col>
            <Space>
              <Link to={ROUTES.changePassword}>
                <Button className="sp-btn sp-btn-ghost">Đổi mật khẩu</Button>
              </Link>
              <Button className="sp-btn sp-btn-ghost" onClick={() => void onLogout()}>Đăng xuất</Button>
            </Space>
          </Col>
        </Row>
      </Card>

      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'overview',
            label: 'Tổng quan',
            children: summaryError ? (
              <ErrorBanner error={summaryError} onRetry={() => void loadSummary()} />
            ) : (
              <>
                <Row gutter={[12, 12]} style={{ marginBottom: 14 }}>
                  <Col xs={24} sm={8}>
                    <Card loading={summaryLoading} className="sp-kpi-card">
                      <Statistic title="Tổng đơn" value={summary?.total ?? 0} />
                    </Card>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Card loading={summaryLoading} className="sp-kpi-card sp-kpi-card--confirmed">
                      <Statistic title="Đã tiếp nhận" value={summary?.confirmed ?? 0} />
                    </Card>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Card loading={summaryLoading} className="sp-kpi-card sp-kpi-card--cancelled">
                      <Statistic title="Đã hủy" value={summary?.cancelled ?? 0} />
                    </Card>
                  </Col>
                </Row>
                <Card title="Đơn gần đây" loading={summaryLoading} className="sp-list-glass">
                  {!summaryLoading && (!summary || summary.recent.length === 0) ? (
                    <Typography.Text type="secondary" className="sp-empty">Chưa có đơn hàng nào cho nhà cung cấp này.</Typography.Text>
                  ) : (
                    <Table<SupplierOrder>
                      rowKey="id"
                      className="sp-table"
                      dataSource={summary?.recent ?? []}
                      pagination={false}
                      columns={columns}
                      locale={{ emptyText: 'Chưa có đơn hàng nào cho nhà cung cấp này' }}
                    />
                  )}
                </Card>
              </>
            ),
          },
          {
            key: 'orders',
            label: 'Danh sách đơn nhập',
            children: (
              <>
                <Card className="sp-filter-glass" style={{ marginBottom: 12 }}>
                  <Row gutter={[8, 8]}>
                    <Col xs={24} sm={6}>
                      <Select
                        placeholder="Trạng thái: Tất cả"
                        allowClear
                        style={{ width: '100%' }}
                        value={draftFilters.status}
                        onChange={(v) => setDraftFilters((f) => ({ ...f, status: v }))}
                        options={[
                          { value: 'CONFIRMED', label: 'Đã tiếp nhận' },
                          { value: 'CANCELLED', label: 'Đã hủy' },
                        ]}
                      />
                    </Col>
                    <Col xs={12} sm={4}>
                      <Input
                        type="date"
                        aria-label="Từ ngày"
                        value={draftFilters.from ?? ''}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, from: e.target.value || undefined }))}
                      />
                    </Col>
                    <Col xs={12} sm={4}>
                      <Input
                        type="date"
                        aria-label="Đến ngày"
                        value={draftFilters.to ?? ''}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, to: e.target.value || undefined }))}
                      />
                    </Col>
                    <Col xs={24} sm={6}>
                      <Input.Search
                        placeholder="Tìm theo số phiếu"
                        allowClear
                        value={draftFilters.q ?? ''}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, q: e.target.value || undefined }))}
                        onSearch={() => applyFilters()}
                      />
                    </Col>
                    <Col xs={24} sm={4}>
                      <Space>
                        <Button type="primary" className="sp-btn sp-btn-primary" onClick={applyFilters}>
                          Lọc
                        </Button>
                        <Button className="sp-btn sp-btn-ghost" onClick={resetFilters}>Xóa lọc</Button>
                      </Space>
                    </Col>
                  </Row>
                </Card>
                {ordersError ? (
                  <ErrorBanner error={ordersError} onRetry={() => void loadOrders(page, filters)} />
                ) : (
                  <Card className="sp-list-glass">
                    <Table<SupplierOrder>
                      rowKey="id"
                      className="sp-table"
                      loading={ordersLoading}
                      dataSource={items}
                      pagination={{
                        current: page,
                        pageSize,
                        total,
                        onChange: (p) => void loadOrders(p, filters),
                        showTotal: (t) => `Tổng ${t} đơn`,
                      }}
                      locale={{ emptyText: 'Chưa có đơn hàng nào cho nhà cung cấp này' }}
                      columns={columns}
                    />
                  </Card>
                )}
              </>
            ),
          },
          {
            key: 'profile',
            label: 'Hồ sơ',
            children: (
              <Card title="Thông tin tài khoản" className="sp-profile-glass">
                <Descriptions column={1} bordered size="small">
                  <Descriptions.Item label="Nhà cung cấp">{supplierName}</Descriptions.Item>
                  <Descriptions.Item label="Mã NCC (partnerId)">{user?.partnerId ?? '—'}</Descriptions.Item>
                  <Descriptions.Item label="Tên đăng nhập">{user?.username ? `@${user.username}` : '—'}</Descriptions.Item>
                  <Descriptions.Item label="Tên hiển thị">{user?.fullName ?? '—'}</Descriptions.Item>
                  <Descriptions.Item label="Vai trò">Nhà cung cấp (supplier-order:view-own, chỉ đọc)</Descriptions.Item>
                </Descriptions>
                <Space style={{ marginTop: 16 }}>
                  <Link to={ROUTES.changePassword}>
                    <Button type="primary" className="sp-btn sp-btn-primary">Đổi mật khẩu</Button>
                  </Link>
                  <Button className="sp-btn sp-btn-ghost" onClick={() => void onLogout()}>Đăng xuất</Button>
                </Space>
                <div style={{ marginTop: 12 }}>
                  <Typography.Text type="secondary" className="sp-empty">
                    Cổng chỉ cho phép xem đơn đã xác nhận của chính bạn. Mọi thao tác tạo / sửa / xóa
                    đều không tồn tại ở cổng này.
                  </Typography.Text>
                </div>
              </Card>
            ),
          },
        ]}
      />

      <Modal
        open={detailId !== null}
        title="Chi tiết đơn nhập"
        wrapClassName="sp-modal-wrap"
        onCancel={closeDetail}
        footer={<Button className="sp-btn sp-btn-ghost" onClick={closeDetail}>Đóng</Button>}
        width={720}
      >
        {detailLoading ? (
          <Typography.Text>Đang tải chi tiết...</Typography.Text>
        ) : detailError ? (
          <ErrorBanner error={detailError} onRetry={() => detailId && void openDetail(detailId)} />
        ) : detail ? (
          <>
            <Descriptions column={2} bordered size="small" style={{ marginBottom: 12 }}>
              <Descriptions.Item label="Số chứng từ">
                {detail.receiptNumber ?? detail.id.slice(0, 8).toUpperCase()}
              </Descriptions.Item>
              <Descriptions.Item label="Ngày nhập">{formatDate(detail.receivedDate)}</Descriptions.Item>
              <Descriptions.Item label="Nhà cung cấp">
                {detail.supplierName ?? supplierName}
                {detail.supplierCode ? ` (${detail.supplierCode})` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái">
                <StatusTag status={detail.status} />
              </Descriptions.Item>
            </Descriptions>
            <Table
              rowKey="materialCode"
              className="sp-table"
              dataSource={detail.lines}
              pagination={false}
              size="small"
              locale={{ emptyText: 'Đơn không có dòng vật tư' }}
              columns={[
                { title: 'Mã vật tư', dataIndex: 'materialCode' },
                { title: 'Tên vật tư', dataIndex: 'materialName', render: (v: string) => v ?? '—' },
                { title: 'Đơn vị', dataIndex: 'unit', render: (v: string) => v ?? '—' },
                { title: 'Mã lô', dataIndex: 'lotCode', render: (v: string) => v ?? '—' },
                { title: 'Số lượng', dataIndex: 'quantity', align: 'right', render: (v: string) => formatQty(v) },
              ]}
            />
          </>
        ) : null}
      </Modal>
    </section>
  );
}
