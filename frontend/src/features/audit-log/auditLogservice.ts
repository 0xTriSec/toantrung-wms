import { auditLogMockData } from "./auditLogdata";
import { api } from "../../services/api";

import type {
  AuditLogData,
  AuditLogEntry,
  MockMode,
} from "./auditLogtypes";

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function getAuditLogData(
  mode: MockMode = "success"
): Promise<AuditLogData> {
  await delay(550);

  if (mode === "error") {
    throw new Error(
      "Không thể tải dữ liệu nhật ký hoạt động. Vui lòng thử lại."
    );
  }

  if (mode === "empty") {
    return {
      logs: [],
      roles: auditLogMockData.roles,
      permissions: auditLogMockData.permissions,
    };
  }

  return structuredClone(auditLogMockData);
}

export interface FetchAuditLogsParams {
  page?: number;
  pageSize?: number;
  q?: string;
  action?: string;
  entity?: string;
}

export interface AuditLogApiItem {
  id: string;
  createdAt: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  actorId: string | null;
  actorUsername: string | null;
  actorName: string | null;
  detail: unknown;
}

export interface AuditLogApiResponse {
  items: AuditLogApiItem[];
  total: number;
  page: number;
  pageSize: number;
}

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

function mapRawActionToEntryAction(raw: string): AuditLogEntry["action"] {
  const upper = (raw || "").toUpperCase();
  if (upper.includes("CANCEL")) return "cancel";
  // Duyệt (APPROVE) và xác nhận ghi sổ (CONFIRM) đều là bước xác nhận;
  // gộp về "confirm" để badge hiển thị "Xác nhận" thay vì "Điều chỉnh" gây hiểu nhầm.
  if (upper.includes("APPROVE") || upper.includes("CONFIRM")) return "confirm";
  if (upper.includes("CREATE")) return "create";
  if (upper.includes("UPDATE") || upper.includes("EDIT")) return "edit";
  return "adjust";
}

function detailText(detail: unknown, path: string[]): string {
  let cur: unknown = detail;
  for (const key of path) {
    if (cur && typeof cur === "object" && key in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[key];
    } else {
      return "";
    }
  }
  if (cur === null || cur === undefined) return "";
  if (typeof cur === "string") return cur;
  if (typeof cur === "number") return String(cur);
  return "";
}

export function mapAuditItemToEntry(item: AuditLogApiItem): AuditLogEntry {
  const detail = (item.detail ?? {}) as Record<string, unknown>;
  const action = mapRawActionToEntryAction(item.action);
  const entity = item.entity ?? "";
  const target =
    entity === "inbound-voucher"
      ? "Phiếu nhập"
      : entity === "outbound-voucher"
        ? "Phiếu xuất"
        : entity || "Chứng từ";
  const receiptNumber =
    detailText(detail, ["after", "receiptNumber"]) ||
    detailText(detail, ["after", "issueNumber"]) ||
    detailText(detail, ["receiptNumber"]) ||
    detailText(detail, ["issueNumber"]) ||
    "";
  const reference =
    receiptNumber ||
    (item.entityId ? item.entityId.slice(0, 8).toUpperCase() : item.id.slice(0, 8).toUpperCase());
  const beforeStatus = detailText(detail, ["before", "status"]);
  const afterStatus = detailText(detail, ["after", "status"]);
  const cancelReason =
    detailText(detail, ["after", "cancelReason"]) ||
    detailText(detail, ["cancelReason"]) ||
    "";
  const note = detailText(detail, ["after", "note"]) || detailText(detail, ["note"]) || "";
  const oldValue = beforeStatus
    ? `Trạng thái: ${beforeStatus}`
    : detailText(detail, ["before", "note"])
      ? `Ghi chú: ${detailText(detail, ["before", "note"])}`
      : "—";
  const newValue = afterStatus
    ? `Trạng thái: ${afterStatus}`
    : cancelReason || note || "—";
  const reason =
    cancelReason ||
    note ||
    (action === "cancel"
      ? entity === "outbound-voucher"
        ? "Hủy phiếu xuất"
        : "Hủy phiếu nhập"
      : action === "confirm"
        ? entity === "outbound-voucher"
          ? item.action.toUpperCase().includes("APPROVE")
            ? "Duyệt phiếu xuất, chờ xác nhận ghi sổ"
            : "Xác nhận xuất kho, ghi giảm tồn"
          : "Xác nhận nhập kho, ghi tăng tồn"
        : action === "create"
          ? entity === "outbound-voucher"
            ? "Tạo phiếu xuất nháp"
            : "Tạo phiếu nhập nháp"
          : action === "edit"
            ? entity === "outbound-voucher"
              ? "Cập nhật phiếu xuất nháp"
              : "Cập nhật phiếu nhập nháp"
            : "Thao tác kho");
  return {
    id: item.id,
    timestamp: formatTimestamp(item.createdAt),
    actor: item.actorName || item.actorUsername || "Hệ thống",
    action,
    target,
    reference,
    oldValue,
    newValue,
    reason,
    materialGroup: target === "Phiếu nhập" || target === "Phiếu xuất" ? "Chứng từ" : "Tồn kho",
    rawAction: item.action,
    actorUsername: item.actorUsername,
  };
}

/** API thật: GET /api/v1/audit-logs, bảng audit_logs, mới nhất lên đầu. */
export async function fetchAuditLogs(
  params: FetchAuditLogsParams = {}
): Promise<{ logs: AuditLogEntry[]; total: number; page: number; pageSize: number }> {
  const res = await api.get("/audit-logs", {
    params: {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 50,
      ...(params.q?.trim() ? { q: params.q.trim() } : {}),
      ...(params.action ? { action: params.action } : {}),
      ...(params.entity ? { entity: params.entity } : {}),
    },
  });
  const data = res.data as AuditLogApiResponse;
  return {
    logs: (data.items ?? []).map(mapAuditItemToEntry),
    total: data.total ?? 0,
    page: data.page ?? 1,
    pageSize: data.pageSize ?? 50,
  };
}