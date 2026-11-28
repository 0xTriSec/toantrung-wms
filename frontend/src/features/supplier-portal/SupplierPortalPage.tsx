import VoucherPrint02VT from '../../components/VoucherPrint02VT';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Col, Descriptions, Input, Modal, Row, Select, Space, Statistic, Table, Tabs, Tag, Typography, message } from 'antd';
import { useAuth } from '../auth/AuthContext';
import { ROUTES } from '../../routes/paths';
import {
  describeSupplierOrderError,
  deliverSupplierOrder,
  fetchSupplierOrder,
  fetchSupplierOrders,
  fetchSupplierSummary,
  supplierOrderStatusCode,
  type SupplierOrder,
  type SupplierPortalStatus,
  type SupplierPortalSummary,
} from './supplierOrderApi';
import './supplier-portal.css';
import { notifyInventoryChanged, subscribeInventoryChanged } from '../inventory/inventoryRealtime';
import { useStablePolling } from '../notifications/polling';
/**
 * So sánh nội dung 2 danh sách đơn NCC (API luôn trả object MỚI mỗi lần
 * poll -> so sánh tham chiếu luôn thấy "khác" -> giao diện rung/dựt).
 */
function sameSupplierOrders(a: SupplierOrder[], b: SupplierOrder[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (left.id !== right.id) return false;
    if (left.status !== right.status) return false;
    if (left.version !== right.version) return false;
    if (left.receiptNumber !== right.receiptNumber) return false;
    if (left.lines.length !== right.lines.length) return false;
    for (let j = 0; j < left.lines.length; j += 1) {
      const l = left.lines[j];
      const r = right.lines[j];
      if (l.materialCode !== r.materialCode) return false;
      if (l.quantity !== r.quantity) return false;
      if (l.lotCode !== r.lotCode) return false;
    }
  }
  return true;
}

/** So sánh nội dung 2 object tóm tắt NCC (tránh setState thừa). */
function sameSummary(a: SupplierPortalSummary | null, b: SupplierPortalSummary | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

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

function StatusTag({ status }: { status: SupplierPortalStatus }) {
  if (status === 'ORDERED') return <Tag color="blue">Chờ giao hàng</Tag>;
  if (status === 'DELIVERING') return <Tag color="orange">Đang kiểm nhận</Tag>;
  return status === 'CONFIRMED' ? (
    <Tag color="green">Nhập kho thành công</Tag>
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
  const [messageApi, contextHolder] = message.useMessage();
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

  const loadSummary = useCallback(async (silent = false) => {
    if (!silent) setSummaryLoading(true);
    try {
      const res = await fetchSupplierSummary();
      setSummary(res);
      setSummaryError(null);
    } catch (err) {
      // Realtime nền (silent) lỗi thì giữ dữ liệu cũ, không xóa trắng.
      if (!silent) {
        setSummary(null);
        setSummaryError(err);
      }
    } finally {
      if (!silent) setSummaryLoading(false);
    }
  }, []);

  const loadOrders = useCallback(
    async (p: number, f: Filters, silent = false) => {
      if (!silent) setOrdersLoading(true);
      try {
        const res = await fetchSupplierOrders(p, pageSize, f);
        setItems(res.items);
        setTotal(res.total);
        setPage(res.page);
        setOrdersError(null);
      } catch (err) {
        // Realtime nền lỗi thì giữ bảng cũ, không xóa trắng.
        if (!silent) {
          setItems([]);
          setOrdersError(err);
        }
      } finally {
        if (!silent) setOrdersLoading(false);
      }
    },
    [pageSize],
  );

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  // Realtime nhẹ 2 chiều NCC <-> kế toán: dùng chung kênh wms-inbound-lifecycle
  // (BroadcastChannel cross-tab tức thì + window event cùng-tab) + poll nền.
  // Backend là nguồn thật duy nhất.
  //
  // BUG-DỰT-02 (2026-11-28): trước đây `setInterval(..., 5000)` + `focus`
  // /`visibilitychange` **không debounce** -> dồn request khi chuyển tab; và
  // mỗi vòng poll `setState` vô điều kiện (API trả object MỚI) -> re-render
  // toàn bộ trang -> giao diện rung/dựt. Sửa: `useStablePolling` + so sánh
  // nội dung trước khi `setState`.
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const pageRef = useRef(page);
  pageRef.current = page;
  const detailIdRef = useRef(detailId);
  detailIdRef.current = detailId;
  const summaryRef = useRef<SupplierPortalSummary | null>(null);
  const itemsRef = useRef<SupplierOrder[]>([]);
  const totalRef = useRef(0);

  const poll = useCallback(async () => {
    try {
      const [s, o] = await Promise.all([
        fetchSupplierSummary(),
        fetchSupplierOrders(pageRef.current, pageSize, filtersRef.current),
      ]);
      if (!sameSummary(summaryRef.current, s)) {
        summaryRef.current = s;
        setSummary(s);
      }
      setSummaryError(null);
      if (!sameSupplierOrders(itemsRef.current, o.items)) {
        itemsRef.current = o.items;
        setItems(o.items);
      }
      if (totalRef.current !== o.total) {
        totalRef.current = o.total;
        setTotal(o.total);
      }
      if (pageRef.current !== o.page) setPage(o.page);
      setOrdersError(null);
      if (detailIdRef.current) {
        try {
          const d = await fetchSupplierOrder(detailIdRef.current);
          setDetail(d);
        } catch {
          // giữ chi tiết cũ khi poll lỗi
        }
      }
    } catch {
      // giữ dữ liệu cũ, không báo ồn
    }
  }, [pageSize]);

  useEffect(() => {
    const unsubscribe = subscribeInventoryChanged(() => void poll());
    return () => {
      unsubscribe();
    };
  }, [poll]);

  useStablePolling(true, poll, () => undefined, {
    intervalMs: 5000,
    debounceMs: 800,
    immediate: false,
  });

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

  const [deliveringId, setDeliveringId] = useState<string | null>(null);

  const notifyLifecycleChanged = useCallback(() => {
    notifyInventoryChanged('supplier-order-changed');
  }, []);

  const handleDeliver = useCallback(async (order: SupplierOrder) => {
    if (order.status !== 'ORDERED') {
      messageApi.warning('Đơn không ở trạng thái chờ giao hàng');
      return;
    }
    setDeliveringId(order.id);
    try {
      const updated = await deliverSupplierOrder(order.id, order.version);
      messageApi.success('Đã xác nhận & giao hàng — kho sẽ xuống kiểm nhận tại kho');
      setItems((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setDetail((prev) => (prev && prev.id === updated.id ? updated : prev));
      notifyLifecycleChanged();
      await Promise.all([loadOrders(page, filters), loadSummary()]);
    } catch (err) {
      const msg = describeSupplierOrderError(err);
      messageApi.error(msg || 'Không giao được hàng');
    } finally {
      setDeliveringId(null);
    }
  }, [filters, loadOrders, loadSummary, messageApi, notifyLifecycleChanged, page]);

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
          <Space size={0}>
            <Button type="link" onClick={() => void openDetail(row.id)}>
              Xem chi tiết
            </Button>
            {row.status === 'ORDERED' && (
              <Button
                type="link"
                loading={deliveringId === row.id}
                onClick={() => void handleDeliver(row)}
                title="Xác nhận đã chuẩn bị hàng và giao cho kho kiểm nhận"
              >
                Xác nhận & giao hàng
              </Button>
            )}
          </Space>
        ),
      },
    ],
    [deliveringId, handleDeliver, openDetail],
  );

  return (
    <section className="supplier-portal-page">
      {contextHolder}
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
                  <Col xs={24} sm={12} lg={5}>
                    <Card loading={summaryLoading} className="sp-kpi-card">
                      <Statistic title="Tổng đơn" value={summary?.total ?? 0} />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12} lg={5}>
                    <Card loading={summaryLoading} className="sp-kpi-card">
                      <Statistic title="Chờ giao hàng" value={summary?.ordered ?? 0} />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12} lg={5}>
                    <Card loading={summaryLoading} className="sp-kpi-card">
                      <Statistic title="Đang kiểm nhận" value={summary?.delivering ?? 0} />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12} lg={5}>
                    <Card loading={summaryLoading} className="sp-kpi-card sp-kpi-card--confirmed">
                      <Statistic title="Đã tiếp nhận" value={summary?.confirmed ?? 0} />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12} lg={4}>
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
                          { value: 'ORDERED', label: 'Chờ giao hàng' },
                          { value: 'DELIVERING', label: 'Đang kiểm nhận' },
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
                  <Descriptions.Item label="Vai trò">Nhà cung cấp (được xem đơn của mình, tự bấm “Xác nhận & giao hàng” khi ở trạng thái chờ giao)</Descriptions.Item>
                </Descriptions>
                <Space style={{ marginTop: 16 }}>
                  <Link to={ROUTES.changePassword}>
                    <Button type="primary" className="sp-btn sp-btn-primary">Đổi mật khẩu</Button>
                  </Link>
                  <Button className="sp-btn sp-btn-ghost" onClick={() => void onLogout()}>Đăng xuất</Button>
                </Space>
                <div style={{ marginTop: 12 }}>
                  <Typography.Text type="secondary" className="sp-empty">
                    Cổng hiển thị đơn của chính bạn từ lúc kho gửi (chờ giao hàng) đến khi hoàn tất.
                    NCC tự bấm “Xác nhận & giao hàng” ở trạng thái chờ giao; kho xuống kiểm nhận tại kho.
                    Mọi thao tác tạo / sửa / xóa đều không tồn tại ở cổng này.
                  </Typography.Text>
                </div>
              </Card>
            ),
          },
        ]}
      />

      <Modal
        open={detailId !== null}
        title={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div style={{ lineHeight: 1.3 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0e3a62' }}>
                Chi tiết đơn nhập {detail?.receiptNumber ? `· ${detail.receiptNumber}` : ''}
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: '#6b879e', marginTop: 2 }}>
                Mẫu 02-VT đồng bộ với phiếu kế toán
              </div>
            </div>
            <Space className="voucher-no-print">
              {detail && <StatusTag status={detail.status} />}
            </Space>
          </div>
        }
        wrapClassName="sp-modal-wrap"
        onCancel={closeDetail}
        footer={
          <Space>
            {detail && detail.status === 'ORDERED' && (
              <Button
                type="primary"
                className="sp-btn sp-btn-primary"
                loading={deliveringId === detail.id}
                onClick={() => void handleDeliver(detail)}
              >
                Xác nhận & giao hàng
              </Button>
            )}
            <Button className="sp-btn sp-btn-ghost" onClick={closeDetail}>Đóng</Button>
          </Space>
        }
        width={1040}
        centered
        styles={{
          body: { maxHeight: '78vh', overflowY: 'auto', overflowX: 'hidden', padding: 16, background: '#eef3f8' },
        }}
      >
        <style>{`
          @media print {
            body * { visibility: hidden; }
            .voucher-02vt, .voucher-02vt * { visibility: visible; }
            .voucher-02vt { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
            .voucher-no-print { display: none !important; }
          }
        `}</style>
        {detailLoading ? (
          <Typography.Text>Đang tải chi tiết...</Typography.Text>
        ) : detailError ? (
          <ErrorBanner error={detailError} onRetry={() => detailId && void openDetail(detailId)} />
        ) : detail ? (
          <div style={{ background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 1px 6px rgb(15 60 107 / 8%)', overflowX: 'hidden' }}>
            <VoucherPrint02VT
              kind="inbound"
              documentNumber={detail.receiptNumber ?? detail.id.slice(0, 8).toUpperCase()}
              documentDate={detail.receivedDate}
              createdAt={detail.createdAt ?? detail.receivedDate}
              partyName={detail.supplierName ? `${detail.supplierCode ?? ''} · ${detail.supplierName}`.replace(/^ · /, '') : supplierName}
              warehouse={detail.warehouseCode ?? detail.warehouseName ?? undefined}
              reason={detail.note || undefined}
              location={detail.warehouseName ?? undefined}
              lines={(detail.lines ?? []).map((l) => ({
                materialName: l.materialName,
                materialCode: l.materialCode,
                unit: l.unit,
                quantityOrdered: Number(l.quantity),
                quantityActual: Number(l.quantity),
                unitPrice: l.unitPrice !== undefined ? Number(l.unitPrice) : undefined,
              }))}
            />
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
