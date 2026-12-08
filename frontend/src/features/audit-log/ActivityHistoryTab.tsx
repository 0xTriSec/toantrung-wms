/**
 * H2 — Tab "Lịch sử hoạt động" cho chi tiết phiếu nhập / phiếu xuất.
 *
 * Vì sao cần (BA 2026-12-06, câu 16):
 * "Lệnh nhập/xuất" là **nhật ký hoạt động** (ai, lúc nào, làm gì, với phiếu nào).
 * Nhật ký **đã có** nhưng BA chưa thấy → yêu cầu quan trọng là **hiển thị**:
 * bộ lọc rõ ràng + tab "Lịch sử hoạt động" ngay trong chi tiết từng phiếu.
 *
 * Yêu cầu kèm theo:
 * - Mỗi dòng hiển thị: thời gian, người thao tác, hành động, trạng thái cũ → mới, lý do.
 * - Chi tiết **mở rộng** (expandable) để xem đầy đủ before/after khi cần đối chiếu.
 * - Không phá API: dùng `GET /audit-logs?entity=&entityId=` (đã có sẵn).
 */

import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Descriptions,
  Empty,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { DownOutlined, RightOutlined } from "@ant-design/icons";
import type { TableColumnsType } from "antd";

import { api } from "../../services/api";
import {
  AUDIT_ACTION_GROUP_LABELS,
  type AuditActionGroup,
} from "../audit-log/auditActions";

const { Text, Paragraph } = Typography;

interface ActivityRow {
  id: string;
  createdAt: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  actorName: string | null;
  actorUsername: string | null;
  detail: Record<string, unknown> | null;
}

interface ActivityResponse {
  items: ActivityRow[];
  total: number;
}

/** Nhãn tiếng Việt của hành động — KHÔNG hiện mã kỹ thuật cho kế toán. */
const ACTION_LABELS: Record<string, string> = {
  INBOUND_CREATE: "Tạo phiếu nhập nháp",
  INBOUND_UPDATE: "Sửa nội dung phiếu nhập",
  INBOUND_STATUS_CHANGE: "Chuyển trạng thái phiếu nhập",
  INBOUND_CONFIRM: "Xác nhận nhập kho (ghi tăng tồn)",
  INBOUND_CANCEL: "Hủy phiếu nhập",
  OUTBOUND_CREATE: "Tạo phiếu xuất nháp",
  OUTBOUND_UPDATE: "Sửa nội dung phiếu xuất",
  OUTBOUND_APPROVE: "Duyệt phiếu xuất",
  OUTBOUND_CONFIRM: "Xác nhận xuất kho (ghi giảm tồn)",
  OUTBOUND_CANCEL: "Hủy phiếu xuất",
  OUTBOUND_REJECT: "Giám đốc từ chối phiếu xuất",
};

/** Màu badge theo hành động. */
const ACTION_COLORS: Record<string, string> = {
  INBOUND_CREATE: "blue",
  INBOUND_UPDATE: "gold",
  INBOUND_STATUS_CHANGE: "cyan",
  INBOUND_CONFIRM: "green",
  INBOUND_CANCEL: "red",
  OUTBOUND_CREATE: "blue",
  OUTBOUND_UPDATE: "gold",
  OUTBOUND_APPROVE: "purple",
  OUTBOUND_CONFIRM: "green",
  OUTBOUND_CANCEL: "red",
  OUTBOUND_REJECT: "volcano",
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Nháp",
  ORDERED: "NCC đã nhận đơn",
  DELIVERING: "NCC giao hàng / Kho kiểm tra",
  CONFIRMED: "Nhập kho thành công",
  CANCELLED: "Đã hủy",
  REJECTED: "Đã từ chối",
};

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const time = d.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  return `${date} · ${time}`;
}

function statusLabel(raw: unknown): string {
  const key = String(raw ?? "").trim().toUpperCase();
  return STATUS_LABELS[key] ?? (key ? key : "—");
}

/** Lấy trạng thái nguồn / đích của hành động chuyển trạng thái. */
function statusChangeOf(
  detail: Record<string, unknown> | null,
): { from: string; to: string; reason: string } | null {
  const raw = (detail?.["statusChange"] ?? null) as
    | { fromStatus?: string | null; toStatus?: string | null; reason?: string | null }
    | null;
  if (!raw) return null;
  const from = String(raw.fromStatus ?? "");
  const to = String(raw.toStatus ?? "");
  if (!from && !to) return null;
  return { from, to, reason: String(raw.reason ?? "") };
}

/** Tóm tắt trạng thái cũ → mới cho hành động KHÔNG phải chuyển trạng thái. */
function genericStatusPair(detail: Record<string, unknown> | null): {
  before: string;
  after: string;
} {
  const before = (detail?.["before"] ?? null) as Record<string, unknown> | null;
  const after = (detail?.["after"] ?? null) as Record<string, unknown> | null;
  return {
    before: statusLabel(before?.["status"]),
    after: statusLabel(after?.["status"]),
  };
}

export interface ActivityHistoryTabProps {
  /** Id chứng từ (uuid trong `audit_logs.entity_id`). */
  entityId: string;
  /** Nhóm nghiệp vụ — dùng để lọc và ghi nhận hành động liên quan. */
  actionGroup: AuditActionGroup;
  /** Tiêu đề tab (mặc định "Lịch sử hoạt động"). */
  title?: string;
}

export default function ActivityHistoryTab({
  entityId,
  actionGroup,
  title = "Lịch sử hoạt động",
}: ActivityHistoryTabProps) {
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([]);

  useEffect(() => {
    let cancelled = false;
    if (!entityId) {
      setRows([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    void api
      .get("/audit-logs", {
        params: {
          page: 1,
          pageSize: 100,
          entity: `${actionGroup}-voucher`,
          entityId,
        },
      })
      .then((res) => {
        if (cancelled) return;
        const data = res.data as ActivityResponse;
        setRows(data.items ?? []);
        setTotal(data.total ?? 0);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (
          err as { response?: { status?: number } }
        )?.response?.status;
        if (status === 403) {
          setError(
            "Tài khoản chưa có quyền xem nhật ký hoạt động (403, cần quyền history:view).",
          );
        } else if (status === 401) {
          setError("Phiên đăng nhập hết hạn (401). Hãy đăng nhập lại.");
        } else {
          setError("Không tải được lịch sử hoạt động. Vui lòng thử lại.");
        }
        setRows([]);
        setTotal(0);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entityId, actionGroup]);

  const columns: TableColumnsType<ActivityRow> = useMemo(
    () => [
      {
        title: "THỜI GIAN",
        dataIndex: "createdAt",
        key: "createdAt",
        width: 165,
        render: (value: string) => formatTimestamp(value),
      },
      {
        title: "NGƯỜI THAO TÁC",
        key: "actor",
        width: 165,
        render: (_: unknown, row: ActivityRow) =>
          row.actorName || row.actorUsername || "Hệ thống",
      },
      {
        title: "HÀNH ĐỘNG",
        dataIndex: "action",
        key: "action",
        width: 250,
        render: (action: string) => (
          <Tag color={ACTION_COLORS[action] ?? "default"}>
            {ACTION_LABELS[action] ?? action}
          </Tag>
        ),
      },
      {
        title: "TRẠNG THÁI",
        key: "status",
        width: 230,
        render: (_: unknown, row: ActivityRow) => {
          const change = statusChangeOf(row.detail);
          if (change) {
            return (
              <span>
                {statusLabel(change.from)} <RightOutlined /> {statusLabel(change.to)}
              </span>
            );
          }
          const pair = genericStatusPair(row.detail);
          if (pair.before === "—" && pair.after === "—") return "—";
          return (
            <span>
              {pair.before} <RightOutlined /> {pair.after}
            </span>
          );
        },
      },
      {
        title: "LÝ DO / GHI CHÚ",
        key: "reason",
        render: (_: unknown, row: ActivityRow) => {
          const change = statusChangeOf(row.detail);
          const note =
            change?.reason ||
            String(
              (row.detail?.["after"] as Record<string, unknown> | null)?.[
                "cancelReason"
              ] ??
                (row.detail?.["after"] as Record<string, unknown> | null)?.[
                  "rejectedReason"
                ] ??
                (row.detail?.["after"] as Record<string, unknown> | null)?.[
                  "note"
                ] ??
                "",
            );
          return note ? <Text>{note}</Text> : "—";
        },
      },
    ],
    [],
  );

  return (
    <Space direction="vertical" size={12} style={{ width: "100%" }}>
      <div>
        <Text strong>{title}</Text>
        <Text type="secondary" style={{ marginLeft: 8 }}>
          {AUDIT_ACTION_GROUP_LABELS[actionGroup]} · {total} thao tác được ghi nhận
        </Text>
      </div>

      {error ? <Alert type="warning" showIcon message={error} /> : null}

      <Table<ActivityRow>
        size="small"
        columns={columns}
        dataSource={rows}
        rowKey="id"
        loading={loading}
        pagination={false}
        scroll={{ x: 900 }}
        locale={{
          emptyText: (
            <Empty
              description="Chưa có thao tác nào được ghi nhận cho chứng từ này"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          ),
        }}
        expandable={{
          expandedRowRender: (row: ActivityRow) => {
            const change = statusChangeOf(row.detail);
            const after = (row.detail?.["after"] ?? null) as
              | Record<string, unknown>
              | null;
            const lines = (after?.["lines"] ?? null) as
              | Array<Record<string, unknown>>
              | null;
            return (
              <Descriptions
                size="small"
                bordered
                column={1}
                style={{ margin: 0 }}
                items={[
                  {
                    key: "action",
                    label: "Mã hành động",
                    children: row.action,
                  },
                  {
                    key: "from",
                    label: "Trạng thái nguồn",
                    children: change ? statusLabel(change.from) : "—",
                  },
                  {
                    key: "to",
                    label: "Trạng thái đích",
                    children: change ? statusLabel(change.to) : "—",
                  },
                  {
                    key: "reason",
                    label: "Lý do",
                    children: change?.reason || "—",
                  },
                  {
                    key: "lines",
                    label: "Số dòng vật tư",
                    children: Array.isArray(lines) ? lines.length : "—",
                  },
                ]}
              />
            );
          },
          expandedRowKeys: expandedKeys,
          onExpandedRowsChange: (keys) => setExpandedKeys([...keys]),
          expandIcon: ({ expanded, onExpand, record }) => (
            <Button
              type="text"
              size="small"
              icon={expanded ? <DownOutlined /> : <RightOutlined />}
              aria-label={expanded ? "Thu gọn chi tiết" : "Mở rộng chi tiết"}
              onClick={(event) => {
                event.stopPropagation();
                // AntD khai báo `onExpand` trong `expandIcon` là handler sự kiện
                // chuột -> truyền `record` để AntD tự toggle state mở rộng.
                onExpand(record, event);
              }}
            />
          ),
        }}
      />

      {!loading && !error && rows.length > 0 ? (
        <Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 0 }}>
          Nhật ký được ghi tự động khi có thao tác trên chứng từ. Mở rộng từng
          dòng để xem chi tiết trước / sau.
        </Paragraph>
      ) : null}
    </Space>
  );
}
