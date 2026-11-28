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
  if (upper.includes("STOCKTAKE_CREATE")) return "stocktake-create";
  if (upper.includes("STOCKTAKE_COUNT")) return "stocktake-count";
  if (upper.includes("STOCKTAKE_SUBMIT")) return "stocktake-submit";
  if (upper.includes("STOCKTAKE_APPROVE")) return "stocktake-approve";
  if (upper.includes("STOCKTAKE_CANCEL")) return "stocktake-cancel";
  // Từ chối (REJECT) — Giám đốc từ chối phiếu xuất. Kiểm tra TRƯỚC "CANCEL"
  // vì "OUTBOUND_REJECT" không chứa "CANCEL", nhưng "REJECT" phải được ưu tiên
  // để không bị gộp nhầm vào "cancel".
  if (upper.includes("REJECT")) return "reject";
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

/** Bảng ánh xạ trạng thái tiếng Anh sang tiếng Việt nghiệp vụ (G5, dùng chung). */
export const STOCK_STATUS_VI: Record<string, string> = {
  DRAFT: "Nháp",
  PENDING: "Chờ xử lý",
  CONFIRMED: "Đã xác nhận",
  APPROVED: "Đã duyệt",
  CANCELLED: "Đã hủy",
  REJECTED: "Đã từ chối",
  IN_PROGRESS: "Đang kiểm",
  PENDING_APPROVAL: "Chờ duyệt",
};

function viStatus(raw: string): string {
  const key = String(raw ?? "").trim().toUpperCase();
  return STOCK_STATUS_VI[key] ?? String(raw ?? "");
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
        : entity === "stocktake"
          ? "Đợt kiểm kê"
          : entity || "Chứng từ";
  const receiptNumber =
    detailText(detail, ["after", "stockTakeNumber"]) ||
    detailText(detail, ["after", "receiptNumber"]) ||
    detailText(detail, ["after", "issueNumber"]) ||
    detailText(detail, ["receiptNumber"]) ||
    detailText(detail, ["issueNumber"]) ||
    detailText(detail, ["stockTakeNumber"]) ||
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
  // Lý do từ chối (Giám đốc từ chối phiếu xuất) — nằm ở `after.rejectedReason`
  // hoặc `reason` do BE ghi kèm trong detail của OUTBOUND_REJECT.
  const rejectReason =
    detailText(detail, ["after", "rejectedReason"]) ||
    detailText(detail, ["rejectedReason"]) ||
    detailText(detail, ["reason"]) ||
    "";
  const note = detailText(detail, ["after", "note"]) || detailText(detail, ["note"]) || "";
  // G5: hiển thị giá trị cũ/mới bằng tiếng Việt nghiệp vụ.
  const oldValue = beforeStatus
    ? `Trạng thái: ${viStatus(beforeStatus)}`
    : detailText(detail, ["before", "note"])
      ? `Ghi chú: ${detailText(detail, ["before", "note"])}`
      : "—";
  const newValue = afterStatus
    ? `Trạng thái: ${viStatus(afterStatus)}`
    : cancelReason || rejectReason || note || "—";
  const upperRaw = String(item.action || "").toUpperCase();
  const reason =
    cancelReason ||
    rejectReason ||
    note ||
    (upperRaw === "STOCKTAKE_CREATE"
      ? "Tạo đợt kiểm kê"
      : upperRaw === "STOCKTAKE_COUNT"
        ? "Nhập số thực kiểm"
        : upperRaw === "STOCKTAKE_SUBMIT"
          ? "Gửi duyệt kết quả kiểm kê"
          : upperRaw === "STOCKTAKE_APPROVE"
            ? "Duyệt đợt kiểm kê, chốt số liệu"
            : upperRaw === "STOCKTAKE_CANCEL"
              ? "Xóa đợt kiểm kê"
              : action === "cancel"
                ? entity === "outbound-voucher"
                  ? "Hủy phiếu xuất"
                  : entity === "stocktake"
                    ? "Xóa đợt kiểm kê"
                    : "Hủy phiếu nhập"
                : action === "confirm"
                  ? entity === "outbound-voucher"
                    ? item.action.toUpperCase().includes("APPROVE")
                      ? "Duyệt phiếu xuất, chờ xác nhận ghi sổ"
                      : "Xác nhận xuất kho, ghi giảm tồn"
                    : entity === "stocktake"
                      ? "Duyệt đợt kiểm kê"
                      : "Xác nhận nhập kho, ghi tăng tồn"
                  : action === "reject"
                    ? entity === "outbound-voucher"
                      ? "Giám đốc từ chối phiếu xuất"
                      : "Từ chối"
                  : action === "create"
                    ? entity === "outbound-voucher"
                      ? "Tạo phiếu xuất nháp"
                      : entity === "stocktake"
                        ? "Tạo đợt kiểm kê"
                        : "Tạo phiếu nhập nháp"
                    : action === "edit"
                      ? entity === "outbound-voucher"
                        ? "Cập nhật phiếu xuất nháp"
                        : entity === "stocktake"
                          ? "Nhập số thực kiểm"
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