import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";

import {
  FilterOutlined,
  SearchOutlined,
} from "@ant-design/icons";

import {
  Button,
  Empty,
  Input,
  Pagination,
  Result,
  Select,
  Skeleton,
  Table,
  Tag,
  Tabs,
  Tooltip,
} from "antd";

import type { TableColumnsType } from "antd";

import type {
  AuditAction,
  AuditLogData,
  AuditLogEntry,
  MockMode,
  PermissionRow,
} from "./auditLogtypes";

import { fetchAuditLogs, getAuditLogData } from "./auditLogservice";
import UserListPage from "../user-role/UserListPage";
import ResetRequestsPage from "../user-role/ResetRequestsPage";

import "./AuditLog.css";

const ACTION_LABELS: Record<AuditAction, string> = {
  create: "Tạo",
  edit: "Sửa",
  confirm: "Xác nhận",
  cancel: "Hủy",
  adjust: "Điều chỉnh",
};

type AuditPageProps = {
  data: AuditLogData;
};

// ====================================================
// COMMON COMPONENTS
// ====================================================

function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="al-page-header">
      <div className="al-page-title">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>

      {action && (
        <div className="al-page-action">
          {action}
        </div>
      )}
    </div>
  );
}

function PermissionCheck({ allowed }: { allowed: boolean }) {
  return (
    <span
      className={`al-permission-mark ${
        allowed ? "allowed" : "denied"
      }`}
      aria-label={allowed ? "Có quyền" : "Không có quyền"}
      title={allowed ? "Có quyền" : "Không có quyền"}
    >
      {allowed ? "✓" : "—"}
    </span>
  );
}

function ActionBadge({ action }: { action: AuditAction }) {
  return (
    <Tag className={`al-action-badge al-action-${action}`}>
      <span className="al-badge-dot" />
      {ACTION_LABELS[action]}
    </Tag>
  );
}

// ====================================================
// SCREEN 1: NGƯỜI DÙNG & PHÂN QUYỀN
// Read-only UI. User management belongs to Auth team.
// ====================================================

function PermissionMatrix({ data }: AuditPageProps) {
  const location = useLocation();
  const tabParam = new URLSearchParams(location.search).get('tab');
  const initialTab = tabParam === 'reset-requests' ? 'reset-requests' : 'users';
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (tabParam === 'reset-requests') setActiveTab('reset-requests');
  }, [tabParam]);

  const columns: TableColumnsType<PermissionRow> = [
    {
      title: "CHỨC NĂNG",
      dataIndex: "functionName",
      key: "functionName",
      width: 375,
      className: "al-permission-function",
    },
    {
      title: "KẾ TOÁN KHO",
      dataIndex: "warehouseAccountant",
      key: "warehouseAccountant",
      align: "center",
      width: 210,
      render: (allowed: boolean) => (
        <PermissionCheck allowed={allowed} />
      ),
    },
    {
      title: "KẾ TOÁN TỔNG HỢP",
      dataIndex: "generalAccountant",
      key: "generalAccountant",
      align: "center",
      width: 280,
      render: (allowed: boolean) => (
        <PermissionCheck allowed={allowed} />
      ),
    },
    {
      title: "BAN GIÁM ĐỐC",
      dataIndex: "boardOfDirectors",
      key: "boardOfDirectors",
      align: "center",
      width: 225,
      render: (allowed: boolean) => (
        <PermissionCheck allowed={allowed} />
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Người dùng & phân quyền"
        description="Ba vai trò cố định phục vụ vận hành và kiểm soát kho"
      />

      <Tabs
        className="al-role-tabs"
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: "users",
            label: "Người dùng",
          },
          {
            key: "permissions",
            label: "Vai trò & phân quyền",
          },
          {
            key: "reset-requests",
            label: "Yêu cầu cấp lại mật khẩu",
          },
        ]}
      />

      {activeTab === "users" ? (
        <section className="al-panel"><UserListPage /></section>
      ) : activeTab === "reset-requests" ? (
        <section className="al-panel"><ResetRequestsPage /></section>
      ) : (
        <section className="al-panel al-permission-panel">
          <div className="al-role-summary">
            {data.roles.map((role) => (
              <div className="al-role-card" key={role.key}>
                <strong>{role.name}</strong>
                <p>{role.description}</p>
              </div>
            ))}
          </div>

          <Table<PermissionRow>
            className="al-table al-permission-table"
            columns={columns}
            dataSource={data.permissions}
            rowKey="key"
            pagination={false}
            size="small"
            scroll={{ x: 1050 }}
            locale={{
              emptyText: (
                <Empty
                  description="Chưa có dữ liệu phân quyền"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                />
              ),
            }}
          />
        </section>
      )}
    </>
  );
}

// ====================================================
// SCREEN 2: NHẬT KÝ HOẠT ĐỘNG
// ====================================================

function ActivityLogTable({ data }: AuditPageProps) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingApi, setLoadingApi] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [fallbackLogs, setFallbackLogs] = useState<AuditLogEntry[] | null>(null);

  const pageSize = 10;

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoadingApi(true);
    setApiError(null);
    const backendAction =
      actionFilter === "create" ? "CREATE"
      : actionFilter === "edit" ? "UPDATE"
      : actionFilter === "confirm" ? "CONFIRM"
      : actionFilter === "cancel" ? "CANCEL"
      : undefined;
    // adjust không có mã BE tương ứng -> lọc client trên kết quả thật.
    void fetchAuditLogs({
      page: currentPage,
      pageSize,
      q: debouncedSearch || undefined,
      action: backendAction,
    })
      .then((res) => {
        if (cancelled) return;
        setLogs(res.logs);
        setTotal(res.total);
        setFallbackLogs(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response?.status;
        const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
        if (status === 401) setApiError("Phiên đăng nhập hết hạn (401). Hãy đăng nhập lại.");
        else if (status === 403) setApiError("Tài khoản chưa có quyền xem nhật ký hoạt động (403, cần history:view).");
        else if (status === 503) setApiError(`Nguồn nhật ký chưa sẵn sàng (503${code ? `, ${code}` : ""}). Vui lòng thử lại.`);
        else setApiError("Không tải được nhật ký hoạt động trực tiếp. Vui lòng thử lại.");
        // Fallback hiển thị dữ liệu mẫu chỉ khi mất mạng / chưa đăng nhập / chưa phân quyền / nguồn chưa sẵn sàng,
        // kèm biểu ngữ rõ ràng — đúng quy ước BUG-R17-01, không im lặng dùng mock.
        if (status === 401 || status === 403 || status === 503 || status === undefined) {
          setFallbackLogs(data.logs);
        } else {
          setLogs([]);
          setTotal(0);
          setFallbackLogs(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingApi(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentPage, debouncedSearch, actionFilter, data.logs]);

  const visibleBase = fallbackLogs ?? logs;
  const filteredLogs = useMemo(() => {
    const keyword = debouncedSearch.trim().toLocaleLowerCase("vi-VN");
    return visibleBase.filter((log) => {
      // BE đã lọc q + action server-side; chỉ lọc bổ sung nhóm + adjust client.
      if (actionFilter === "adjust" && log.action !== "adjust") return false;
      if (groupFilter !== "all" && log.materialGroup !== groupFilter) return false;
      if (!fallbackLogs && keyword.length > 0) return true;
      const searchContent = [
        log.actor,
        log.target,
        log.reference,
        log.reason,
        log.oldValue,
        log.newValue,
      ]
        .join(" ")
        .toLocaleLowerCase("vi-VN");
      return keyword.length === 0 || searchContent.includes(keyword);
    });
  }, [visibleBase, debouncedSearch, actionFilter, groupFilter, fallbackLogs]);

  const totalLabel = fallbackLogs ? filteredLogs.length : total;
  const totalPages = Math.max(1, Math.ceil(totalLabel / pageSize));
  const startIndex = (currentPage - 1) * pageSize;

  // API thật đã phân trang server-side nên giữ nguyên trang; chỉ cắt trang client khi đang xem dữ liệu mẫu fallback.
  const visibleLogs = fallbackLogs
    ? filteredLogs.slice(startIndex, startIndex + pageSize)
    : filteredLogs;

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const resetPage = () => setCurrentPage(1);

  const handleSearch = (value: string) => {
    setSearch(value);
  };

  const handleActionFilter = (value: string) => {
    setActionFilter(value);
    resetPage();
  };

  const handleGroupFilter = (value: string) => {
    setGroupFilter(value);
    resetPage();
  };

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setActionFilter("all");
    setGroupFilter("all");
    resetPage();
  };

  const columns: TableColumnsType<AuditLogEntry> = [
    {
      title: "THỜI GIAN",
      dataIndex: "timestamp",
      key: "timestamp",
      width: 170,
    },
    {
      title: "NGƯỜI THAO TÁC",
      dataIndex: "actor",
      key: "actor",
      width: 165,
    },
    {
      title: "HÀNH ĐỘNG",
      dataIndex: "action",
      key: "action",
      width: 115,
      render: (action: AuditAction) => (
        <ActionBadge action={action} />
      ),
    },
    {
      title: "ĐỐI TƯỢNG",
      dataIndex: "target",
      key: "target",
      width: 125,
    },
    {
      title: "MÃ THAM CHIẾU",
      dataIndex: "reference",
      key: "reference",
      width: 155,
    },
    {
      title: "GIÁ TRỊ CŨ",
      dataIndex: "oldValue",
      key: "oldValue",
      width: 135,
    },
    {
      title: "GIÁ TRỊ MỚI",
      dataIndex: "newValue",
      key: "newValue",
      width: 135,
    },
    {
      title: "LÝ DO",
      dataIndex: "reason",
      key: "reason",
      width: 240,
      ellipsis: {
        showTitle: false,
      },
      render: (reason: string) => (
        <Tooltip title={reason}>
          <span>{reason}</span>
        </Tooltip>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Nhật ký hoạt động"
        description="Lưu đầy đủ thao tác sửa, hủy và điều chỉnh dữ liệu kho"
      />

      <section className="al-panel al-audit-panel">
        {fallbackLogs && apiError && (
          <div style={{ margin: '12px 12px 0', padding: '10px 12px', borderRadius: 8, background: '#fff7e6', border: '1px solid #ffd591', color: '#873800', fontSize: 13 }}>
            Đang hiển thị dữ liệu mẫu: {apiError}
          </div>
        )}
        {loadingApi && (
          <div style={{ padding: '10px 12px', color: '#667889', fontSize: 13 }}>Đang tải nhật ký hoạt động trực tiếp...</div>
        )}
        {!loadingApi && !fallbackLogs && apiError && (
          <div style={{ margin: '12px 12px 0', padding: '10px 12px', borderRadius: 8, background: '#fff1f0', border: '1px solid #ffa39e', color: '#a8071a', fontSize: 13 }}>
            {apiError}
          </div>
        )}
        <div className="al-filter-bar">
          <Input
            className="al-search"
            prefix={<SearchOutlined />}
            placeholder="Tìm người thao tác hoặc đối tượng..."
            value={search}
            onChange={(event) => handleSearch(event.target.value)}
            allowClear
            suffix={<kbd>⌘ K</kbd>}
          />

          <Select
            className="al-filter-select"
            value={actionFilter}
            onChange={handleActionFilter}
            options={[
              { label: "Trạng thái", value: "all" },
              { label: "Tạo", value: "create" },
              { label: "Sửa", value: "edit" },
              { label: "Xác nhận", value: "confirm" },
              { label: "Hủy", value: "cancel" },
              { label: "Điều chỉnh", value: "adjust" },
            ]}
          />

          <Select
            className="al-filter-select"
            value={groupFilter}
            onChange={handleGroupFilter}
            options={[
              { label: "Nhóm vật tư", value: "all" },
              { label: "Chứng từ", value: "Chứng từ" },
              { label: "Tồn kho", value: "Tồn kho" },
            ]}
          />

          <Button
            className="al-filter-button"
            icon={<FilterOutlined />}
            onClick={resetFilters}
          >
            Bộ lọc
          </Button>
        </div>

        <Table<AuditLogEntry>
          className="al-table al-audit-table"
          columns={columns}
          dataSource={visibleLogs}
          rowKey="id"
          pagination={false}
          size="small"
          scroll={{ x: 1230 }}
          locale={{
            emptyText: (
              <Empty
                description="Không có nhật ký hoạt động phù hợp"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ),
          }}
        />

        <div className="al-pagination-footer">
          <span>
            {totalLabel === 0
              ? "Hiển thị 0 trong 0 kết quả"
              : `Hiển thị ${visibleLogs.length === 0 ? 0 : startIndex + 1}–${Math.min(
                  startIndex + pageSize,
                  totalLabel
                )} trong ${totalLabel} kết quả`}
          </span>

          <Pagination
            size="small"
            current={currentPage}
            total={totalLabel}
            pageSize={pageSize}
            onChange={(page) => setCurrentPage(page)}
            showSizeChanger={false}
          />
        </div>
      </section>
    </>
  );
}

// ====================================================
// ROOT COMPONENT
// ====================================================

export default function AuditLog() {
  const location = useLocation();

  const isPermissionPage =
    location.pathname.startsWith("/audit-log/permissions");

  const [data, setData] = useState<AuditLogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const queryMode = new URLSearchParams(location.search).get("mock");

  const mockMode: MockMode =
    queryMode === "empty" || queryMode === "error"
      ? queryMode
      : "success";

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await getAuditLogData(mockMode);
      setData(result);
    } catch (err) {
      setData(null);
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi không xác định."
      );
    } finally {
      setLoading(false);
    }
  }, [mockMode]);

  useEffect(() => {
    void loadData();
  }, [loadData, reloadKey]);

  if (loading) {
    return (
      <div className="al-page al-loading">
        <Skeleton active paragraph={{ rows: 2 }} />
        <Skeleton active paragraph={{ rows: 6 }} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="al-page">
        <Result
          status="error"
          title="Không thể tải dữ liệu"
          subTitle={error}
          extra={
            <Button
              type="primary"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              Thử lại
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="al-page">
      {isPermissionPage ? (
        <PermissionMatrix data={data} />
      ) : (
        <ActivityLogTable data={data} />
      )}
    </div>
  );
}
