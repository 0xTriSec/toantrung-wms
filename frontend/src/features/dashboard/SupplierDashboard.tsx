import { useEffect, useMemo, useState } from 'react';
import {
  FileSearchOutlined,
  InboxOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Select,
  Skeleton,
  Table,
  Tag,
} from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useAuth, usePermission } from '../auth/AuthContext';
import {
  getSupplierDashboard,
  type SupplierActivity,
  type SupplierDashboardData,
  type SupplierOrderLine,
} from './supplierDashboardService';
import './SupplierDashboard.css';

const { RangePicker } = DatePicker;
type DateRange = [Dayjs, Dayjs];
type RequestResult = { key: string; data: SupplierDashboardData };
type RequestError = { key: string; message: string };

const viNumber = (value: number | null | undefined): string =>
  (typeof value === 'number' && Number.isFinite(value) ? value : 0)
    .toLocaleString('vi-VN');

const numberOrZero = (value: number | null | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const lineAmount = (line: SupplierOrderLine): number =>
  numberOrZero(line.amount ?? numberOrZero(line.quantity) * numberOrZero(line.unitPrice));

const orderQuantity = (order: SupplierActivity): number =>
  (order.lines ?? []).reduce((sum, line) => sum + numberOrZero(line.quantity), 0);

const orderAmount = (order: SupplierActivity): number =>
  (order.lines ?? []).reduce((sum, line) => sum + lineAmount(line), 0);

const lineColumns: TableColumnsType<SupplierOrderLine> = [
  {
    title: 'MÃ VẬT TƯ',
    dataIndex: 'materialCode',
    width: 130,
    render: (value: string | undefined) => value || 'Chưa cập nhật',
  },
  {
    title: 'TÊN VẬT TƯ',
    dataIndex: 'materialName',
    width: 210,
    render: (value: string | undefined) => value || 'Chưa cập nhật',
  },
  {
    title: 'MÃ LÔ',
    dataIndex: 'lotCode',
    width: 120,
    render: (value: string | undefined) => value || 'Chưa cập nhật',
  },
  {
    title: 'SỐ LƯỢNG',
    dataIndex: 'quantity',
    width: 120,
    align: 'right',
    render: viNumber,
  },
  {
    title: 'ĐƠN GIÁ',
    dataIndex: 'unitPrice',
    width: 135,
    align: 'right',
    render: viNumber,
  },
  {
    title: 'THÀNH TIỀN',
    key: 'amount',
    width: 145,
    align: 'right',
    render: (_, line) => viNumber(lineAmount(line)),
  },
];

/** Cổng đơn nhập mua (FR20), không chứa dashboard/thống kê kho chung. */
export default function SupplierDashboard() {
  const { user } = useAuth();
  const canViewOwnOrders = usePermission('supplier-order:view-own');
  const isSupplier = user?.role === 'SUPPLIER';
  const canRequest = isSupplier && canViewOwnOrders;

  const [dateRange, setDateRange] = useState<DateRange>(() => [
    dayjs().startOf('month'), dayjs().endOf('month'),
  ]);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<RequestResult | null>(null);
  const [failure, setFailure] = useState<RequestError | null>(null);
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('ALL');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const startDate = dateRange[0].format('YYYY-MM-DD');
  const endDate = dateRange[1].format('YYYY-MM-DD');
  const requestKey = `${user?.id ?? 'none'}|${startDate}|${endDate}|${refresh}`;

  useEffect(() => {
    if (!canRequest) return;
    let cancelled = false;
    void getSupplierDashboard({ startDate, endDate })
      .then((data) => {
        if (!cancelled) setResult({ key: requestKey, data });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setFailure({
            key: requestKey,
            message: error instanceof Error ? error.message : 'Không thể tải đơn nhập mua',
          });
        }
      });
    return () => { cancelled = true; };
  }, [canRequest, user?.id, startDate, endDate, requestKey]);

  // Không tái sử dụng dữ liệu tài khoản/khoảng ngày trước khi yêu cầu mới hoàn tất.
  const data = canRequest && result?.key === requestKey ? result.data : null;
  const error = canRequest && failure?.key === requestKey ? failure.message : null;
  const loading = canRequest && !data && !error;
  const orders = useMemo(() => data?.activities ?? [], [data]);

  const filteredOrders = useMemo(() => {
    const term = keyword.trim().toLocaleLowerCase('vi-VN');
    return orders.filter((order) => {
      const matchingStatus = status === 'ALL' || order.statusLabel === status;
      const matchingKeyword = !term ||
        [order.code, order.description, order.kindLabel]
          .some((value) => value.toLocaleLowerCase('vi-VN').includes(term));
      return matchingStatus && matchingKeyword;
    });
  }, [orders, keyword, status]);

  const statusOptions = useMemo(() => [
    { value: 'ALL', label: 'Tất cả trạng thái' },
    ...Array.from(new Set(orders.map((order) => order.statusLabel)))
      .map((value) => ({ value, label: value })),
  ], [orders]);

  const activeOrder = orders.find((order) => order.id === selectedOrderId);
  const activeLines = activeOrder?.lines ?? [];

  const columns: TableColumnsType<SupplierActivity> = [
    {
      title: 'MÃ ĐƠN NHẬP',
      dataIndex: 'code',
      key: 'code',
      width: 160,
      render: (code: string, order) => (
        <Button className="supplier-portal-code" type="link" onClick={() => setSelectedOrderId(order.id)}>
          {code}
        </Button>
      ),
    },
    { title: 'THỜI GIAN', dataIndex: 'timeLabel', key: 'timeLabel', width: 175 },
    { title: 'NỘI DUNG ĐƠN HÀNG', dataIndex: 'description', key: 'description', ellipsis: true },
    {
      title: 'SỐ DÒNG',
      key: 'lines',
      width: 95,
      align: 'right',
      render: (_, order) => viNumber(order.lines?.length),
    },
    {
      title: 'TỔNG SỐ LƯỢNG',
      key: 'quantity',
      width: 140,
      align: 'right',
      render: (_, order) => viNumber(orderQuantity(order)),
    },
    {
      title: 'THÀNH TIỀN',
      key: 'amount',
      width: 160,
      align: 'right',
      render: (_, order) => <strong>{viNumber(orderAmount(order))}</strong>,
    },
    {
      title: 'TRẠNG THÁI',
      key: 'status',
      width: 150,
      render: (_, order) => (
        <Tag color={order.statusTone === 'success' ? 'green' :
          order.statusTone === 'warning' ? 'orange' : 'default'}>
          {order.statusLabel}
        </Tag>
      ),
    },
    {
      title: '',
      key: 'view',
      width: 115,
      render: (_, order) => (
        <Button type="link" icon={<FileSearchOutlined />} onClick={() => setSelectedOrderId(order.id)}>
          Chi tiết
        </Button>
      ),
    },
  ];

  if (!isSupplier) {
    return <Alert type="error" showIcon message="Trang đơn nhập mua chỉ dành cho Nhà cung cấp" />;
  }

  return (
    <main className="supplier-portal">
      <header className="supplier-portal-header">
        <div className="supplier-portal-header-copy">
          <span className="supplier-portal-eyebrow">CỔNG NHÀ CUNG CẤP</span>
          <h1>Đơn nhập mua của tôi</h1>
          <p>Tra cứu đơn nhập mua, mã lô, số lượng và giá trị từng mặt hàng.</p>
          <span className="supplier-portal-scope">
            {data?.scopeLabel ?? 'Chỉ xem đơn hàng gắn với tài khoản nhà cung cấp hiện tại'}
          </span>
        </div>
        <div className="supplier-portal-header-actions">
          <RangePicker
            aria-label="Lọc đơn theo khoảng ngày"
            value={dateRange}
            onChange={(dates) => {
              if (dates?.[0] && dates[1]) {
                setDateRange([dates[0], dates[1]]);
                setSelectedOrderId(null);
              }
            }}
            format="DD/MM/YYYY"
            allowClear={false}
            inputReadOnly
          />
          <Button icon={<ReloadOutlined />} onClick={() => setRefresh((value) => value + 1)}>
            Làm mới
          </Button>
        </div>
      </header>

      {!canViewOwnOrders && (
        <Alert
          className="supplier-portal-alert"
          showIcon
          type="warning"
          message="Tài khoản chưa có quyền xem đơn nhập mua của mình"
          description="Cần quyền supplier-order:view-own. Liên hệ quản trị viên để được hỗ trợ."
        />
      )}
      {data?.scopeLabel === 'Tài khoản chưa liên kết với danh mục nhà cung cấp' && (
        <Alert
          className="supplier-portal-alert"
          showIcon
          type="info"
          message="Tài khoản chưa liên kết với danh mục nhà cung cấp"
          description="Vui lòng liên hệ bộ phận quản trị để liên kết trước khi tra cứu đơn nhập."
        />
      )}
      {error && (
        <Alert
          className="supplier-portal-alert"
          showIcon
          type="error"
          message="Không thể tải đơn nhập mua"
          description={error}
          action={
            <Button size="small" onClick={() => setRefresh((value) => value + 1)}>Thử lại</Button>
          }
        />
      )}

      <section className="supplier-portal-content" aria-label="Tra cứu đơn nhập mua">
        <div className="supplier-portal-section-header">
          <div>
            <h2>Danh sách đơn nhập</h2>
            <p>Đơn thuộc phạm vi nhà cung cấp đang đăng nhập</p>
          </div>
          <div className="supplier-portal-count">
            <InboxOutlined /> Tổng số đơn: <strong>{loading ? <Skeleton.Input active size="small" /> : viNumber(orders.length)}</strong>
          </div>
        </div>

        <div className="supplier-portal-toolbar">
          <Input
            className="supplier-portal-search"
            prefix={<SearchOutlined />}
            aria-label="Tìm theo mã đơn hoặc nội dung"
            placeholder="Tìm mã đơn, tên vật tư hoặc nội dung..."
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            allowClear
          />
          <Select
            aria-label="Trạng thái đơn nhập"
            className="supplier-portal-status"
            value={status}
            onChange={setStatus}
            options={statusOptions}
          />
          <Button onClick={() => { setKeyword(''); setStatus('ALL'); }}>Xóa bộ lọc</Button>
        </div>

        <Table<SupplierActivity>
          className="supplier-portal-table"
          rowKey="id"
          columns={columns}
          dataSource={filteredOrders}
          loading={loading}
          size="middle"
          pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }}
          scroll={{ x: 1120 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={!canViewOwnOrders ? 'Không có quyền xem đơn hàng' :
                  'Không có đơn nhập mua trong bộ lọc đã chọn'}
              />
            ),
          }}
        />
        <p className="supplier-portal-footnote">
          Các trường số lượng, mã lô, đơn giá và thành tiền chỉ được lấy từ dữ liệu Backend trả về.
          Trường số chưa có dữ liệu được hiển thị là 0.
        </p>
      </section>

      <Drawer
        className="supplier-portal-detail"
        title={activeOrder ? `Chi tiết đơn nhập ${activeOrder.code}` : 'Chi tiết đơn nhập'}
        open={Boolean(activeOrder)}
        onClose={() => setSelectedOrderId(null)}
        width={900}
        destroyOnClose
      >
        {activeOrder && (
          <>
            <div className="supplier-portal-detail-meta">
              <div><span>Mã đơn</span><strong>{activeOrder.code}</strong></div>
              <div><span>Thời gian</span><strong>{activeOrder.timeLabel}</strong></div>
              <div><span>Trạng thái</span><strong>{activeOrder.statusLabel}</strong></div>
            </div>
            <p className="supplier-portal-detail-description">{activeOrder.description}</p>
            <h3>Danh sách vật tư / lô hàng</h3>
            <Table<SupplierOrderLine>
              rowKey={(line, index) => line.id ?? `${activeOrder.id}-${index}`}
              columns={lineColumns}
              dataSource={activeLines}
              pagination={false}
              size="small"
              scroll={{ x: 850 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="Chưa có chi tiết vật tư hoặc mã lô từ API"
                  />
                ),
              }}
            />
            <div className="supplier-portal-detail-totals">
              <span>Số dòng: <strong>{viNumber(activeLines.length)}</strong></span>
              <span>Tổng số lượng: <strong>{viNumber(orderQuantity(activeOrder))}</strong></span>
              <span>Thành tiền: <strong>{viNumber(orderAmount(activeOrder))}</strong></span>
            </div>
          </>
        )}
      </Drawer>
    </main>
  );
}
