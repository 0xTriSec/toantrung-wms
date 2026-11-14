import { useEffect, useState } from 'react';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  InboxOutlined,
  TruckOutlined,
} from '@ant-design/icons';
import { Alert, Button, DatePicker, Empty, Skeleton, Table, Tag } from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useAuth, usePermission } from '../auth/AuthContext';
import {
  getSupplierDashboard,
  type SupplierActivity,
  type SupplierDashboardData,
} from './supplierDashboardService';
import './SupplierDashboard.css';

const { RangePicker } = DatePicker;
type DateRange = [Dayjs, Dayjs];
type RequestResult = { key: string; data: SupplierDashboardData };
type RequestError = { key: string; message: string };

const SUPPLIER_KPIS = [
  { id: 'supplier-total', title: 'Đơn hàng của tôi', hint: 'Trong kỳ đã chọn', icon: <InboxOutlined />, tone: 'blue' },
  { id: 'supplier-pending', title: 'Chờ xác nhận', hint: 'Đơn hàng của nhà cung cấp hiện tại', icon: <ClockCircleOutlined />, tone: 'orange' },
  { id: 'supplier-shipping', title: 'Đang giao hàng', hint: 'Đơn hàng của nhà cung cấp hiện tại', icon: <TruckOutlined />, tone: 'teal' },
  { id: 'supplier-completed', title: 'Hoàn thành', hint: 'Trong kỳ đã chọn', icon: <CheckCircleOutlined />, tone: 'green' },
] as const;

const columns: TableColumnsType<SupplierActivity> = [
  { title: 'MÃ ĐƠN', dataIndex: 'code', key: 'code', width: 150 },
  { title: 'LOẠI', dataIndex: 'kindLabel', key: 'kindLabel', width: 140 },
  { title: 'THỜI GIAN', dataIndex: 'timeLabel', key: 'timeLabel', width: 160 },
  { title: 'NỘI DUNG', dataIndex: 'description', key: 'description', ellipsis: true },
  {
    title: 'TRẠNG THÁI', key: 'status', width: 160,
    render: (_, row) => (
      <Tag color={row.statusTone === 'success' ? 'green' : row.statusTone === 'warning' ? 'orange' : 'default'}>
        {row.statusLabel}
      </Tag>
    ),
  },
];

/**
 * Chỉ dành cho role SUPPLIER. Không hiển thị thống kê kho hoặc dữ liệu của nhân viên.
 * API phải xác nhận phạm vi nhà cung cấp bằng JWT; FE không tự gửi partnerId.
 */
export default function SupplierDashboard() {
  const { user } = useAuth();
  const canViewOwnOrders = usePermission('supplier-order:view-own');
  const [dateRange, setDateRange] = useState<DateRange>(() => [
    dayjs().startOf('month'), dayjs().endOf('month'),
  ]);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<RequestResult | null>(null);
  const [failure, setFailure] = useState<RequestError | null>(null);

  const startDate = dateRange[0].format('YYYY-MM-DD');
  const endDate = dateRange[1].format('YYYY-MM-DD');
  const requestKey = `${user?.id ?? 'none'}|${startDate}|${endDate}|${refresh}`;
  const isSupplier = user?.role === 'SUPPLIER';
  const canRequest = isSupplier && canViewOwnOrders;

  useEffect(() => {
    if (!canRequest) return;
    let cancelled = false;
    // Dữ liệu của tài khoản cũ không được tái sử dụng sau khi đổi account hoặc kỳ lọc.
    void getSupplierDashboard({ startDate, endDate })
      .then((data) => { if (!cancelled) setResult({ key: requestKey, data }); })
      .catch((err: unknown) => {
        if (!cancelled) setFailure({
          key: requestKey,
          message: err instanceof Error ? err.message : 'Không tải được dữ liệu Nhà cung cấp',
        });
      });
    return () => { cancelled = true; };
  }, [canRequest, user?.id, startDate, endDate, requestKey]);

  const data = canRequest && result?.key === requestKey ? result.data : null;
  const error = canRequest && failure?.key === requestKey ? failure.message : null;
  const loading = canRequest && !data && !error;
  const kpis = new Map((data?.kpis ?? []).map((kpi) => [kpi.id, kpi]));

  if (!isSupplier) {
    return <Alert showIcon type="error" message="Trang này chỉ dành cho Nhà cung cấp" />;
  }

  return (
    <main className="dashboard-page supplier-dashboard">
      <header className="supplier-dashboard-header">
        <div>
          <h1>Đơn hàng của tôi</h1>
          <p>Theo dõi đơn hàng và tiến độ giao hàng của nhà cung cấp hiện tại</p>
          <span className="supplier-dashboard-scope">
            {data?.scopeLabel ?? 'Chỉ hiển thị dữ liệu thuộc tài khoản Nhà cung cấp đang đăng nhập'}
          </span>
        </div>
        <div className="supplier-dashboard-filters">
          <RangePicker
            aria-label="Khoảng thời gian đơn hàng"
            value={dateRange}
            onChange={(dates) => {
              if (dates?.[0] && dates[1]) setDateRange([dates[0], dates[1]]);
            }}
            format="DD/MM/YYYY"
            allowClear={false}
          />
          <Button onClick={() => setRefresh((value) => value + 1)}>Làm mới</Button>
        </div>
      </header>

      {!canViewOwnOrders && (
        <Alert className="supplier-dashboard-alert" showIcon type="warning"
          message="Tài khoản chưa được cấp quyền xem đơn hàng của chính mình"
          description="Cần quyền supplier-order:view-own. Liên hệ quản trị viên để được hỗ trợ." />
      )}
      {error && (
        <Alert className="supplier-dashboard-alert" showIcon type="error"
          message="Chưa thể tải đơn hàng Nhà cung cấp"
          description={error}
          action={<Button size="small" onClick={() => setRefresh((value) => value + 1)}>Thử lại</Button>} />
      )}

      <section className="supplier-dashboard-kpis" aria-label="Chỉ số đơn hàng của tôi">
        {SUPPLIER_KPIS.map((slot) => {
          const kpi = kpis.get(slot.id);
          return (
            <div className="supplier-dashboard-kpi" key={slot.id}>
              <span className={`supplier-dashboard-kpi-icon ${slot.tone}`}>{slot.icon}</span>
              <div>
                <div className="supplier-dashboard-kpi-title">{slot.title}</div>
                <div className="supplier-dashboard-kpi-value">
                  {loading ? <Skeleton.Input active size="small" /> :
                    typeof kpi?.value === 'number' && Number.isFinite(kpi.value)
                      ? kpi.value.toLocaleString('vi-VN') : '—'}
                </div>
                <div className="supplier-dashboard-kpi-hint">{kpi?.description || slot.hint}</div>
              </div>
            </div>
          );
        })}
      </section>

      <div className="supplier-dashboard-panels">
        <section className="supplier-dashboard-panel">
          <h2>Tiến độ giao hàng</h2>
          <p>Thống kê theo các đơn hàng của nhà cung cấp hiện tại</p>
          <div className="supplier-dashboard-chart-placeholder">
            {loading ? <Skeleton active paragraph={{ rows: 4 }} /> :
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Chưa có dữ liệu tiến độ đơn hàng" />}
          </div>
        </section>
        <section className="supplier-dashboard-panel">
          <h2>Cần xử lý</h2>
          <p>Chỉ các công việc liên quan đến đơn hàng của tôi</p>
          <div className="supplier-dashboard-tasks">
            {loading ? <Skeleton active paragraph={{ rows: 4 }} /> :
              data?.pendingTasks.length ? data.pendingTasks.map((task) => (
                <div className="supplier-dashboard-task" key={task.id}>
                  <strong>{task.title}</strong>
                  <span>{task.description}</span>
                </div>
              )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Chưa có công việc cần xử lý" />}
          </div>
        </section>
      </div>

      <section className="supplier-dashboard-panel supplier-dashboard-orders">
        <div className="supplier-dashboard-orders-title">
          <h2>Danh sách đơn hàng của tôi</h2>
          <p>Chỉ hiển thị đơn hàng mà Backend cho phép tài khoản này xem</p>
        </div>
        <Table<SupplierActivity>
          rowKey="id"
          columns={columns}
          dataSource={data?.activities ?? []}
          loading={loading}
          pagination={{ pageSize: 5, hideOnSinglePage: true }}
          scroll={{ x: 820 }}
          size="small"
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Chưa có đơn hàng trong kỳ đã chọn" /> }}
        />
      </section>
    </main>
  );
}
