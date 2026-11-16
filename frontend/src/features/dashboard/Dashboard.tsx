import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  ArrowRightOutlined,
  CloudSyncOutlined,
  CrownOutlined,
  DatabaseOutlined,
  FieldTimeOutlined,
  FireOutlined,
  InboxOutlined,
  RightOutlined,
  SafetyOutlined,
} from "@ant-design/icons";

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Result,
  Select,
  Skeleton,
  Table,
  Tag,
} from "antd";

import type { TableColumnsType } from "antd";

import dayjs from "dayjs";
import type { Dayjs } from "dayjs";

import {
  CartesianGrid,
  ResponsiveContainer,
  Area,
  Line,
  ComposedChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { getDashboardData } from "../../services/dashboardservice";
import { ROUTES } from "../../routes/paths";
import type { MockMode } from "../../services/dashboardservice";

import type {
  DashboardData,
  DashboardStats,
  PendingTask,
  Transaction,
} from "./dashboardtypes";

import "./Dashboard.css";

const { RangePicker } = DatePicker;

const DEFAULT_END = dayjs();
const DEFAULT_START = dayjs().startOf("month");

type DateRange = [Dayjs, Dayjs];

type KpiItem = {
  key: string;
  title: string;
  value: number;
  description: string;
  icon: React.ReactNode;
  color: string;
};

function DashboardKpis({ stats }: { stats: DashboardStats }) {
  const items: KpiItem[] = [
    {
      key: "materials",
      title: "Mã vật tư còn tồn",
      value: stats.materialCount,
      description: "KCTY và KHOTP",
      icon: <DatabaseOutlined />,
      color: "blue",
    },
    {
      key: "discrepancies",
      title: "Dòng lệch kiểm kê gần nhất",
      value: stats.discrepancyCount,
      description: `${stats.unexplainedCount} dòng chưa giải trình`,
      icon: <FireOutlined />,
      color: "orange",
    },
    {
      key: "recovered",
      title: "Tồn vật tư thu hồi",
      value: stats.recoveredStock,
      description: `Kho THUHOI · ${stats.recoveredMaterialCount} mã`,
      icon: <InboxOutlined />,
      color: "green",
    },
    {
      key: "finished",
      title: "Tồn thành phẩm",
      value: stats.finishedStock,
      description: `Kho KHOTP · ${stats.finishedMaterialCount} mã`,
      icon: <CrownOutlined />,
      color: "teal",
    },
  ];

  return (
    <div className="dashboard-kpi-grid">
      {items.map((item) => (
        <div className="dashboard-kpi-card" key={item.key}>
          <div className={`dashboard-kpi-icon ${item.color}`}>
            {item.icon}
          </div>

          <div className="dashboard-kpi-content">
            <div className="dashboard-kpi-title">{item.title}</div>

            <div className="dashboard-kpi-value">
              {item.value.toLocaleString("vi-VN")}
            </div>

            <div className="dashboard-kpi-description">
              {item.description}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function MovementChart({
  data,
}: {
  data: DashboardData["chart"];
}) {
  return (
    <section className="dashboard-panel dashboard-chart-panel">
      <div className="dashboard-panel-header">
        <div>
          <h2>Biến động nhập – xuất</h2>
          <p>Số lượng giao dịch theo tuần</p>
        </div>

        <div className="dashboard-chart-legend">
          <span>
            <i className="legend-dot inbound" />
            Nhập kho
          </span>

          <span>
            <i className="legend-dot outbound" />
            Xuất kho
          </span>
        </div>
      </div>

      <div className="dashboard-chart-container">
        {data.length === 0 ? (
          <Empty description="Chưa có dữ liệu biểu đồ" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{
                top: 8,
                right: 0,
                left: -22,
                bottom: 0,
              }}
            >
              <defs>
                <linearGradient
                  id="dashboardInboundFill"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="#034ea2"
                    stopOpacity={0.08}
                  />
                  <stop
                    offset="100%"
                    stopColor="#034ea2"
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#e6edf4"
                strokeDasharray="3 3"
                vertical={false}
              />

              <XAxis
                dataKey="week"
                tickLine={false}
                axisLine={false}
                tick={{
                  fill: "#667889",
                  fontSize: 12,
                }}
                tickMargin={10}
              />

              <YAxis
                domain={[0, "auto"]}
                tickLine={false}
                axisLine={false}
                tick={{
                  fill: "#667889",
                  fontSize: 12,
                }}
                allowDecimals={false}
              />

              <Tooltip
                contentStyle={{
                  border: "1px solid #d9e5ed",
                  borderRadius: 6,
                  fontSize: 12,
                }}
                formatter={(value, name) => [
                  value,
                  name === "inbound" ? "Nhập kho" : "Xuất kho",
                ]}
              />

              <Area
                type="monotone"
                dataKey="inbound"
                stroke="none"
                fill="url(#dashboardInboundFill)"
                tooltipType="none"
                legendType="none"
              />

              <Line
                type="monotone"
                dataKey="inbound"
                stroke="#034ea2"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />

              <Line
                type="monotone"
                dataKey="outbound"
                stroke="#00b9f2"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

function PendingTasks({
  tasks,
}: {
  tasks: PendingTask[];
}) {
  const navigate = useNavigate();

  const handleTask = (task: PendingTask) => {
    if (task.type === "info") {
      navigate(ROUTES.stocktakeAsia);
      return;
    }

    navigate(ROUTES.stocktake);
  };

  return (
    <section className="dashboard-panel dashboard-pending-panel">
      <div className="dashboard-panel-header">
        <h2>Cần xử lý</h2>

        <Button
          type="link"
          className="dashboard-text-link"
          onClick={() => navigate(ROUTES.stocktake)}
        >
          Xem tất cả
        </Button>
      </div>

      <div className="dashboard-pending-list">
        {tasks.length === 0 ? (
          <Empty
            description="Không có công việc cần xử lý"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : (
          tasks.map((task) => (
            <button
              key={task.id}
              className="dashboard-pending-item"
              onClick={() => handleTask(task)}
            >
              <div
                className={`dashboard-pending-icon ${task.type}`}
              >
                {task.type === "warning" ? (
                  <FieldTimeOutlined />
                ) : task.type === "danger" ? (
                  <SafetyOutlined />
                ) : (
                  <CloudSyncOutlined />
                )}
              </div>

              <div className="dashboard-pending-text">
                <strong>{task.title}</strong>
                <span>{task.description}</span>
              </div>

              <RightOutlined className="dashboard-pending-arrow" />
            </button>
          ))
        )}
      </div>
    </section>
  );
}

function RecentTransactions({
  transactions,
}: {
  transactions: Transaction[];
}) {
  const navigate = useNavigate();

  const columns: TableColumnsType<Transaction> = [
    {
      title: "MÃ PHIẾU",
      dataIndex: "id",
      key: "id",
      width: 170,
      ellipsis: true,
      render: (value: string) => (
        <span className="dashboard-doc-number" title={value}>
          {value}
        </span>
      ),
    },
    {
      title: "LOẠI",
      dataIndex: "type",
      key: "type",
      width: 110,
      render: (type: Transaction["type"]) => (
        <span
          className={
            type === "inbound"
              ? "dashboard-type-inbound"
              : "dashboard-type-outbound"
          }
        >
          {type === "inbound" ? "Nhập kho" : "Xuất kho"}
        </span>
      ),
    },
    {
      title: "THỜI GIAN",
      dataIndex: "date",
      key: "date",
      width: 130,
    },
    {
      title: "NỘI DUNG",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
    },
    {
      title: "NGƯỜI LẬP",
      dataIndex: "createdBy",
      key: "createdBy",
      width: 120,
    },
    {
      title: "TRẠNG THÁI",
      dataIndex: "status",
      key: "status",
      width: 130,
      render: (status: Transaction["status"]) =>
        status === "recorded" ? (
          <Tag className="dashboard-status-tag recorded">
            <span className="dashboard-tag-dot" />
            Đã ghi nhận
          </Tag>
        ) : (
          <Tag className="dashboard-status-tag draft">
            <span className="dashboard-tag-dot" />
            Nháp
          </Tag>
        ),
    },
  ];

  return (
    <section className="dashboard-panel dashboard-transactions">
      <div className="dashboard-transactions-heading">
        <div>
          <h2>Giao dịch gần đây</h2>
          <p>Phiếu nhập và xuất mới nhất trong kho</p>
        </div>

        <Button
          type="link"
          className="dashboard-text-link"
          onClick={() => navigate(ROUTES.inventoryStockCard)}
        >
          Xem thẻ kho <ArrowRightOutlined />
        </Button>
      </div>

      <Table<Transaction>
        className="dashboard-table"
        columns={columns}
        dataSource={transactions}
        rowKey="id"
        pagination={false}
        size="small"
        scroll={{ x: 900 }}
        locale={{
          emptyText: (
            <Empty description="Chưa có giao dịch nào" />
          ),
        }}
      />
    </section>
  );
}

export default function Dashboard() {
  const [dateRange, setDateRange] = useState<DateRange>([
    DEFAULT_START,
    DEFAULT_END,
  ]);

  const [data, setData] = useState<DashboardData | null>(null);
  const [warehouseCode, setWarehouseCode] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mockMode, setMockMode] = useState<MockMode>("success");

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const result = await getDashboardData({
        startDate: dateRange[0].format("YYYY-MM-DD"),
        endDate: dateRange[1].format("YYYY-MM-DD"),
        warehouseCode,
        mode: mockMode,
      });

      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi không xác định."
      );
    } finally {
      setLoading(false);
    }
  }, [dateRange, mockMode, warehouseCode]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleDateChange = (
    dates: [Dayjs | null, Dayjs | null] | null
  ) => {
    if (dates?.[0] && dates?.[1]) {
      setDateRange([dates[0], dates[1]]);
    }
  };

  return (
    <div className="dashboard-page dashboard-liquid">
      <div className="dashboard-page-header">
        <div className="dashboard-heading">
          <div className="dashboard-live-badge">
            <span className="dashboard-live-dot" />
            <span>Số liệu trực tiếp từ Backend · tự động cập nhật khi nhập / xử lý chứng từ</span>
          </div>
          <h1>Tổng quan kho</h1>
          <p>
            Theo dõi số lượng thực tế trên WMS và đối chiếu độc lập
            với Asia
          </p>
        </div>

        <div className="dashboard-header-filters">
          <Select
            aria-label="Kho Dashboard"
            value={warehouseCode}
            onChange={setWarehouseCode}
            style={{ width: 170 }}
            options={[
              { value: "ALL", label: "Tất cả kho" },
              { value: "KCTY", label: "KCTY · Kho công ty" },
              { value: "KHOTP", label: "KHOTP · Thành phẩm" },
              { value: "THUHOI", label: "THUHOI · Thu hồi" },
            ]}
          />
          <div className="dashboard-warehouse-summary">
            <span>Kho nghiệp vụ</span>
            <strong>{String(data?.stats.warehouseCount ?? 3).padStart(2, "0")}</strong>
            <small>KCTY · KHOTP · THUHOI</small>
          </div>

          <RangePicker
            className="dashboard-date-picker"
            value={dateRange}
            onChange={handleDateChange}
            format="DD/MM/YYYY"
            allowClear={false}
            inputReadOnly
            separator="–"
          />
        </div>
      </div>

      {/*
        Chỉ dùng khi kiểm thử giao diện:
        ?mock=empty
        ?mock=error
      */}
      {import.meta.env.DEV && (
        <div className="dashboard-dev-tools">
          <span>Kiểm thử trạng thái:</span>
          <Button
            size="small"
            type={mockMode === "success" ? "primary" : "default"}
            onClick={() => setMockMode("success")}
          >
            Có dữ liệu
          </Button>
          <Button
            size="small"
            onClick={() => setMockMode("empty")}
          >
            Empty
          </Button>
          <Button
            size="small"
            danger
            onClick={() => setMockMode("error")}
          >
            Error
          </Button>
        </div>
      )}

      {loading ? (
        <div className="dashboard-loading">
          <Skeleton active paragraph={{ rows: 2 }} />
          <Skeleton active paragraph={{ rows: 6 }} />
          <Skeleton active paragraph={{ rows: 5 }} />
        </div>
      ) : error ? (
        <Result
          status="error"
          title="Không thể tải tổng quan kho"
          subTitle={error}
          extra={
            <Button type="primary" onClick={() => void loadDashboard()}>
              Thử lại
            </Button>
          }
        />
      ) : !data ? (
        <Alert
          type="warning"
          showIcon
          message="Không có dữ liệu Dashboard"
        />
      ) : (
        <>
          <DashboardKpis stats={data.stats} />

          <div className="dashboard-middle-grid">
            <MovementChart data={data.chart} />
            <PendingTasks tasks={data.pendingTasks} />
          </div>

          <RecentTransactions transactions={data.transactions} />
        </>
      )}
    </div>
  );
}
