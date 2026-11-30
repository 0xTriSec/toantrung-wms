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
import LoginHistoryPage from "../user-role/LoginHistoryPage";
import { useAuth } from "../auth/AuthContext";

import "./AuditLog.css";

const ACTION_LABELS: Record<AuditAction, string> = {
  create: "Tạo",
  edit: "Sửa",
  confirm: "Xác nhận",
  cancel: "Hủy",
  reject: "Từ chối",
  adjust: "Điều chỉnh",
  "stocktake-create": "Tạo đợt kiểm kê",
  "stocktake-count": "Nhập số kiểm",
  "stocktake-submit": "Gửi duyệt",
  "stocktake-approve": "Duyệt đợt",
  "stocktake-cancel": "Xóa đợt",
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
      {allowed ? "✓" : "–"}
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
  const initialTab = tabParam && ['users', 'login-history', 'permissions', 'reset-requests'].includes(tabParam) ? tabParam : 'users';
  const [activeTab, setActiveTab] = useState(initialTab);
  // Lịch sử đăng nhập chỉ dành cho Kế toán tổng hợp (user:manage).
  // Route /audit-log/permissions đã yêu cầu user:manage, đây là lớp khóa thứ hai ở cấp tab.
  const { user } = useAuth();
  const canViewLoginHistory = !!user?.permissions?.includes('user:manage');

  useEffect(() => {
    if (tabParam && ['users', 'login-history', 'permissions', 'reset-requests'].includes(tabParam)) setActiveTab(tabParam);
  }, [tabParam]);

  const GROUP_ORDER = ["Danh mục", "Nhập kho", "Xuất kho", "Nhật ký", "Tồn kho & kiểm kê", "Thu hồi & CCDC", "Nhà cung cấp", "Báo cáo & quản trị"];

  type PermDisplayRow = PermissionRow & { isGroupHeader?: boolean; groupLabel?: string };

  const roleCounts = useMemo(() => ({
    warehouseAccountant: data.permissions.filter((r) => r.warehouseAccountant).length,
    generalAccountant: data.permissions.filter((r) => r.generalAccountant).length,
    boardOfDirectors: data.permissions.filter((r) => r.boardOfDirectors).length,
    sales: data.permissions.filter((r) => r.sales).length,
    supplier: data.permissions.filter((r) => r.supplier).length,
  }), [data.permissions]);

  const totalPerms = data.permissions.length;

  const displayRows: PermDisplayRow[] = useMemo(() => {
    const rows: PermDisplayRow[] = [];
    for (const g of GROUP_ORDER) {
      const items = data.permissions.filter((p) => p.group === g);
      if (items.length === 0) continue;
      rows.push({
        key: `__group__${g}`,
        functionName: "",
        group: g,
        warehouseAccountant: false,
        generalAccountant: false,
        boardOfDirectors: false,
        sales: false,
        supplier: false,
        isGroupHeader: true,
        groupLabel: `${g} · ${items.length} quyền`,
      });
      rows.push(...items);
    }
    // Quyền nào chưa khớp nhóm vẫn hiển thị, tránh mất dữ liệu.
    const leftovers = data.permissions.filter((p) => !GROUP_ORDER.includes(p.group ?? ""));
    rows.push(...leftovers);
    return rows;
  }, [data.permissions]);

  const permHead = (name: string, sub: string) => (
    <span className="al-perm-head">
      <span className="al-perm-head-name">{name}</span>
      <span className="al-perm-head-sub">{sub}</span>
    </span>
  );

  const columns: TableColumnsType<PermDisplayRow> = [
    {
      title: <span className="al-perm-head"><span className="al-perm-head-name">CHỨC NĂNG</span><span className="al-perm-head-sub">{totalPerms} quyền · 8 nhóm</span></span>,
      dataIndex: "functionName",
      key: "functionName",
      width: 380,
      className: "al-permission-function",
      onCell: (row) =>
        row.isGroupHeader
          ? { colSpan: 6, className: "al-perm-group-cell" }
          : {},
      render: (v: string, row) =>
        row.isGroupHeader ? (
          <span className="al-perm-group-label">{row.groupLabel}</span>
        ) : (
          <span className="al-perm-func">{v}</span>
        ),
    },
    {
      title: permHead("KẾ TOÁN KHO", `${roleCounts.warehouseAccountant ?? 0}/${totalPerms}`),
      dataIndex: "warehouseAccountant",
      key: "warehouseAccountant",
      align: "center",
      width: 118,
      onCell: (row) => (row.isGroupHeader ? { colSpan: 0 } : {}),
      render: (allowed: boolean, row) =>
        row.isGroupHeader ? null : <PermissionCheck allowed={allowed} />,
    },
    {
      title: permHead("KẾ TOÁN TỔNG HỢP", `${roleCounts.generalAccountant ?? 0}/${totalPerms}`),
      dataIndex: "generalAccountant",
      key: "generalAccountant",
      align: "center",
      width: 138,
      onCell: (row) => (row.isGroupHeader ? { colSpan: 0 } : {}),
      render: (allowed: boolean, row) =>
        row.isGroupHeader ? null : <PermissionCheck allowed={allowed} />,
    },
    {
      title: permHead("GIÁM ĐỐC", `${roleCounts.boardOfDirectors ?? 0}/${totalPerms}`),
      dataIndex: "boardOfDirectors",
      key: "boardOfDirectors",
      align: "center",
      width: 110,
      onCell: (row) => (row.isGroupHeader ? { colSpan: 0 } : {}),
      render: (allowed: boolean, row) =>
        row.isGroupHeader ? null : <PermissionCheck allowed={allowed} />,
    },
    {
      title: permHead("KINH DOANH", `${roleCounts.sales ?? 0}/${totalPerms}`),
      dataIndex: "sales",
      key: "sales",
      align: "center",
      width: 110,
      onCell: (row) => (row.isGroupHeader ? { colSpan: 0 } : {}),
      render: (allowed: boolean, row) =>
        row.isGroupHeader ? null : <PermissionCheck allowed={allowed} />,
    },
    {
      title: permHead("NHÀ CUNG CẤP", `${roleCounts.supplier ?? 0}/${totalPerms}`),
      dataIndex: "supplier",
      key: "supplier",
      align: "center",
      width: 118,
      onCell: (row) => (row.isGroupHeader ? { colSpan: 0 } : {}),
      render: (allowed: boolean, row) =>
        row.isGroupHeader ? null : <PermissionCheck allowed={allowed} />,
    },
  ];

  return (
    <>
      <PageHeader
        title="Người dùng & phân quyền"
        description="Năm vai trò cố định: Kế toán kho · Kế toán tổng hợp · Giám đốc · Kinh doanh · Nhà cung cấp"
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
            key: "login-history",
            label: "Lịch sử đăng nhập",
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
      ) : activeTab === "login-history" ? (
        <section className="al-panel">
          {canViewLoginHistory ? (
            <LoginHistoryPage />
          ) : (
            <Result
              status="403"
              title="Không có quyền xem lịch sử đăng nhập"
              subTitle="Chỉ Kế toán tổng hợp được xem lịch sử đăng nhập."
            />
          )}
        </section>
      ) : activeTab === "reset-requests" ? (
        <section className="al-panel"><ResetRequestsPage /></section>
      ) : (
        <section className="al-panel al-permission-panel">
          <div className="al-perm-legend">
            <div className="al-perm-legend-roles">
              <span className="al-perm-chip"><b>Kế toán kho</b> {roleCounts.warehouseAccountant}/{totalPerms}</span>
              <span className="al-perm-chip al-perm-chip-hot"><b>Kế toán tổng hợp</b> {roleCounts.generalAccountant}/{totalPerms}</span>
              <span className="al-perm-chip"><b>Giám đốc</b> {roleCounts.boardOfDirectors}/{totalPerms}</span>
              <span className="al-perm-chip"><b>Kinh doanh</b> {roleCounts.sales}/{totalPerms}</span>
              <span className="al-perm-chip"><b>Nhà cung cấp</b> {roleCounts.supplier}/{totalPerms}</span>
            </div>
            <div className="al-perm-legend-total">{totalPerms} quyền · 8 nhóm · ✓ có quyền · – không có quyền</div>
          </div>

          <Table<PermDisplayRow>
            className="al-table al-permission-table"
            columns={columns}
            dataSource={displayRows}
            rowKey="key"
            pagination={false}
            size="small"
            scroll={{ x: 1020 }}
            rowClassName={(row) => (row.isGroupHeader ? "al-perm-group-row" : "al-perm-data-row")}
            locale={{
              emptyText: (
                <Empty
                  description="Chưa có dữ liệu phân quyền"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                />
              ),
            }}
          />
          <div className="al-permission-note">
            Nguồn chuẩn: <b>authorization-matrix.md</b> + <b>backend/prisma/seed.ts</b> (5 vai trò cố định, 22 quyền, chỉ Kế toán tổng hợp có <b>user:manage</b>).
            Giám đốc có thể <b>Duyệt</b> và <b>Từ chối</b> phiếu xuất; lý do từ chối được gửi tới chuông realtime của Kế toán tổng hợp và Kế toán kho.
            Kinh doanh (BA 2026-11-30) xem phiếu xuất đã duyệt + danh mục + nhật ký/bảng kê + tồn kho/thẻ kho (chỉ đọc, không thấy giá vốn). Nhà cung cấp chỉ xem đơn của chính mình theo Mã KH.
            Mela AI beta: Kế toán kho · Kế toán tổng hợp · Giám đốc.
          </div>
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
  const [entityFilter, setEntityFilter] = useState("all");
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
    // G5: ô "Hành động" ánh xạ sang mã backend (ILIKE contains).
    // Sự kiện kiểm kê: STOCKTAKE_CREATE / COUNT / SUBMIT / APPROVE / CANCEL.
    const backendAction =
      actionFilter === "create" ? "CREATE"
      : actionFilter === "edit" ? "UPDATE"
      : actionFilter === "confirm" ? "CONFIRM"
      : actionFilter === "cancel" ? "CANCEL"
      : actionFilter === "reject" ? "REJECT"
      : actionFilter === "stocktake-create" ? "STOCKTAKE_CREATE"
      : actionFilter === "stocktake-count" ? "STOCKTAKE_COUNT"
      : actionFilter === "stocktake-submit" ? "STOCKTAKE_SUBMIT"
      : actionFilter === "stocktake-approve" ? "STOCKTAKE_APPROVE"
      : actionFilter === "stocktake-cancel" ? "STOCKTAKE_CANCEL"
      // PHIẾU THU HỒI (BA 2026-11-29 lần 2): BE ghi action `RECOVERY_RETURN_CREATE`.
      : actionFilter === "recovery-return-create" ? "RECOVERY_RETURN_CREATE"
      // BA 2026-11-29 lần 6: điều chỉnh phiếu thu hồi (sửa tại chỗ).
      // BA 2026-11-30: hủy phiếu thu hồi (đảo tồn, giữ số chứng từ).
      : actionFilter === "recovery-return-cancel" ? "RECOVERY_RETURN_CANCEL"
      : undefined;
    const backendEntity = entityFilter === "all" ? undefined : entityFilter;
    // adjust không có mã BE tương ứng -> lọc client trên kết quả thật.
    void fetchAuditLogs({
      page: currentPage,
      pageSize,
      q: debouncedSearch || undefined,
      action: backendAction,
      entity: backendEntity,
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
  }, [currentPage, debouncedSearch, actionFilter, entityFilter, data.logs]);

  const visibleBase = fallbackLogs ?? logs;
  const filteredLogs = useMemo(() => {
    const keyword = debouncedSearch.trim().toLocaleLowerCase("vi-VN");
    return visibleBase.filter((log) => {
      // BE đã lọc q + action + entity server-side; chỉ lọc bổ sung nhóm + adjust + stocktake client (cho fallback mẫu).
      if (actionFilter === "adjust" && log.action !== "adjust") return false;
      if (actionFilter.startsWith("stocktake-") && log.action !== actionFilter) return false;
      // PHIẾU THU HỒI: lọc theo `rawAction` (BE ghi `RECOVERY_RETURN_CREATE`).
      if (actionFilter === "recovery-return-create") {
        if (String(log.rawAction ?? "").toUpperCase() !== "RECOVERY_RETURN_CREATE") {
          return false;
        }
      }
      // BA 2026-11-29 lần 6: điều chỉnh phiếu thu hồi.
      if (actionFilter === "recovery-return-update") {
        if (String(log.rawAction ?? "").toUpperCase() !== "RECOVERY_RETURN_UPDATE") {
          return false;
        }
      }
      // BA 2026-11-30: hủy phiếu thu hồi.
      if (actionFilter === "recovery-return-cancel") {
        if (String(log.rawAction ?? "").toUpperCase() !== "RECOVERY_RETURN_CANCEL") {
          return false;
        }
      }
      if (entityFilter !== "all") {
        const want =
          entityFilter === "inbound-voucher"
            ? "Phiếu nhập"
            : entityFilter === "outbound-voucher"
              ? "Phiếu xuất"
              : entityFilter === "recovery-return"
                ? "Phiếu thu hồi"
                : "Đợt kiểm kê";
        if (log.target !== want) return false;
      }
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
  }, [visibleBase, debouncedSearch, actionFilter, entityFilter, groupFilter, fallbackLogs]);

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

  const handleEntityFilter = (value: string) => {
    setEntityFilter(value);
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
    setEntityFilter("all");
    setGroupFilter("all");
    resetPage();
  };

  // Kế toán dễ hiểu: nút "Xóa lọc" chỉ đỏ + bấm được khi đang lọc.
  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (actionFilter !== "all" ? 1 : 0) +
    (entityFilter !== "all" ? 1 : 0) +
    (groupFilter !== "all" ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0;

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
            popupClassName="al-filter-popup"
            title="Lọc theo hành động: thao tác chung và thao tác kiểm kê"
            options={[
              { label: "Tất cả hành động", value: "all" },
              {
                label: "Thao tác chung",
                options: [
                  { label: "Tạo", value: "create" },
                  { label: "Sửa", value: "edit" },
                  { label: "Xác nhận", value: "confirm" },
                  { label: "Hủy", value: "cancel" },
                  { label: "Từ chối", value: "reject" },
                  { label: "Điều chỉnh", value: "adjust" },
                ],
              },
              {
                label: "Kiểm kê",
                options: [
                  { label: "Tạo đợt kiểm kê", value: "stocktake-create" },
                  { label: "Nhập số kiểm", value: "stocktake-count" },
                  { label: "Gửi duyệt kiểm kê", value: "stocktake-submit" },
                  { label: "Duyệt kiểm kê", value: "stocktake-approve" },
                  { label: "Xóa đợt kiểm kê", value: "stocktake-cancel" },
                ],
              },
              {
                // PHIẾU THU HỒI (BA 2026-11-29 lần 2 / lần 6)
                label: "Thu hồi",
                options: [
                  { label: "Ghi nhận phiếu thu hồi", value: "recovery-return-create" },
                  {
                    label: "Điều chỉnh phiếu thu hồi",
                    value: "recovery-return-update",
                  },
                  {
                    label: "Hủy phiếu thu hồi",
                    value: "recovery-return-cancel",
                  },
                ],
              },
            ]}
          />

          <Select
            className="al-filter-select"
            value={entityFilter}
            onChange={handleEntityFilter}
            popupClassName="al-filter-popup"
            title="Lọc theo đối tượng: loại chứng từ / đợt kiểm kê"
            options={[
              { label: "Tất cả đối tượng", value: "all" },
              { label: "Phiếu nhập", value: "inbound-voucher" },
              { label: "Phiếu xuất", value: "outbound-voucher" },
              { label: "Phiếu thu hồi", value: "recovery-return" },
              { label: "Đợt kiểm kê", value: "stocktake" },
            ]}
          />

          <Select
            className="al-filter-select"
            value={groupFilter}
            onChange={handleGroupFilter}
            popupClassName="al-filter-popup"
            title="Lọc theo nhóm dữ liệu: chứng từ hoặc tồn kho / kiểm kê"
            options={[
              { label: "Tất cả nhóm", value: "all" },
              { label: "Chứng từ (phiếu nhập / xuất)", value: "Chứng từ" },
              { label: "Tồn kho (kiểm kê)", value: "Tồn kho" },
            ]}
          />

          <Button
            className={`al-filter-button${hasActiveFilters ? " al-clear-active" : ""}`}
            icon={<FilterOutlined />}
            onClick={resetFilters}
            disabled={!hasActiveFilters}
            title={
              hasActiveFilters
                ? `Đang lọc (${activeFilterCount} điều kiện) — bấm để xóa lọc, xem lại toàn bộ`
                : "Chưa chọn điều kiện lọc"
            }
          >
            {hasActiveFilters ? `Xóa lọc (${activeFilterCount})` : "Bộ lọc"}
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
