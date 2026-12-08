import { auditLogMockData } from "./auditLogdata";
import { api } from "../../services/api";
import {
  ALL_INBOUND_AUDIT_ACTIONS,
  ALL_OUTBOUND_AUDIT_ACTIONS,
  ALL_RECOVERY_AUDIT_ACTIONS,
  ALL_STOCKTAKE_AUDIT_ACTIONS,
  INBOUND_STATUS_CHANGE_REASON,
  type AuditActionGroup,
} from "./auditActions";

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
  /**
   * Nhóm hành động (H2 — BA 2026-12-06).
   *
   * Vì sao: sau khi tách `INBOUND_STATUS_CHANGE` khỏi `INBOUND_UPDATE`,
   * kế toán lọc "lệnh nhập" vẫn phải thấy CẢ bản ghi cũ lẫn bản ghi mới.
   * API lọc theo danh sách đầy đủ của nhóm nên không sót dòng nào.
   */
  actionGroup?: AuditActionGroup;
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
  /**
   * H2 (BA 2026-12-06): hành động CHUYỂN TRẠNG THÁI phiếu nhập.
   *
   * Vì sao map về "edit": badge "Sửa" hiện đúng nghĩa "thay đổi trạng thái phiếu",
   * còn "Xác nhận" / "Hủy" đã có mã riêng (`INBOUND_CONFIRM` / `INBOUND_CANCEL`).
   * Kiểm tra TRƯỚC "CANCEL"/"CONFIRM" vì `INBOUND_STATUS_CHANGE` không chứa
   * hai từ đó, nhưng để an toàn khi BA bổ sung hành động mới.
   */
  if (upper.includes("STATUS_CHANGE")) return "edit";
  if (upper.includes("CANCEL")) return "cancel";
  // Duyệt (APPROVE) và xác nhận ghi sổ (CONFIRM) đều là bước xác nhận;
  // gộp về "confirm" để badge hiển thị "Xác nhận" thay vì "Điều chỉnh" gây hiểu nhầm.
  if (upper.includes("APPROVE") || upper.includes("CONFIRM")) return "confirm";
  if (upper.includes("CREATE")) return "create";
  /**
   * BA 2026-11-29 lần 6: điều chỉnh PHIẾU THU HỒI hiện badge "Điều chỉnh",
   * không phải "Sửa".
   *
   * Vì sao: nghiệp vụ gọi thao tác này là "Điều chỉnh" (sửa số lượng/tình
   * trạng vật tư của phiếu đã ghi sổ, giữ nguyên số chứng từ). Badge "Sửa"
   * gợi ý sửa phiếu nháp — kế toán dễ hiểu nhầm là lập phiếu mới.
   */
  if (upper.includes("RECOVERY_RETURN_UPDATE")) return "adjust";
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

/**
 * Tóm tắt THAY ĐỔI dòng vật tư của phiếu thu hồi (before -> after).
 *
 * Trả `null` khi không phải phiếu thu hồi, hoặc không có dòng nào thay đổi
 * (khi đó cột GIÁ TRỊ CŨ/MỚI hiển thị trạng thái như bình thường).
 *
 * Dữ liệu lấy từ `detail.before.lines` / `detail.after.lines` — BE ghi kèm
 * mỗi dòng `{ materialCode, quantity, materialCondition }`.
 */
function describeRecoveryLineDiff(
  detail: Record<string, unknown>,
): { before: string; after: string } | null {
  const beforeLines = detail["before"] as
    | { lines?: Array<{ materialCode?: string; quantity?: unknown }> }
    | null
    | undefined;
  const afterLines = detail["after"] as
    | { lines?: Array<{ materialCode?: string; quantity?: unknown }> }
    | null
    | undefined;
  const before = beforeLines?.lines ?? [];
  const after = afterLines?.lines ?? [];
  if (!before.length && !after.length) return null;

  const qtyOf = (line: { quantity?: unknown }): string => {
    const raw = line.quantity;
    if (raw === null || raw === undefined) return '';
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? String(parsed) : String(raw);
  };
  const beforeMap = new Map(
    before.map((line) => [String(line.materialCode ?? ''), qtyOf(line)]),
  );
  const afterMap = new Map(
    after.map((line) => [String(line.materialCode ?? ''), qtyOf(line)]),
  );
  const codes = Array.from(
    new Set([...beforeMap.keys(), ...afterMap.keys()]),
  ).sort();

  const beforeParts: string[] = [];
  const afterParts: string[] = [];
  let changed = false;
  for (const code of codes) {
    const beforeQty = beforeMap.get(code);
    const afterQty = afterMap.get(code);
    if (beforeQty === afterQty) continue;
    changed = true;
    if (beforeQty !== undefined) beforeParts.push(`${code}: ${beforeQty}`);
    if (afterQty !== undefined) afterParts.push(`${code}: ${afterQty}`);
  }
  if (!changed) return null;
  return {
    before: beforeParts.length ? beforeParts.join(', ') : '—',
    after: afterParts.length ? afterParts.join(', ') : '—',
  };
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
  // PHIẾU THU HỒI (BA 2026-11-29 lần 2): `material_returns.status`.
  // Dùng CHUNG nguồn sự thật với Nhật Ký Nhập – Xuất + Bảng kê phiếu nhập
  // để "PENDING_PROCESSING" hiển thị thống nhất là "Thu hồi" (lần 3: bỏ "mới"
  // để nhãn là TRẠNG THÁI, đồng bộ với "Hoàn thành" / "Đã hủy" ở các trang).
  PENDING_PROCESSING: "Thu hồi",
  COMPLETED: "Hoàn thành",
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
        : entity === "recovery-return"
          ? "Phiếu thu hồi"
          : entity === "stocktake"
            ? "Đợt kiểm kê"
            : entity || "Chứng từ";
  const receiptNumber =
    detailText(detail, ["after", "stockTakeNumber"]) ||
    detailText(detail, ["after", "receiptNumber"]) ||
    detailText(detail, ["after", "issueNumber"]) ||
    detailText(detail, ["after", "returnNumber"]) ||
    detailText(detail, ["receiptNumber"]) ||
    detailText(detail, ["issueNumber"]) ||
    detailText(detail, ["returnNumber"]) ||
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
  const upperRaw = String(item.action || "").toUpperCase();
  /**
   * Tóm tắt thay đổi SỐ LƯỢNG vật tư của phiếu thu hồi (BA 2026-11-29 lần 6).
   *
   * Vì sao cần: khi điều chỉnh, trạng thái phiếu KHÔNG đổi (vẫn "Thu hồi")
   * -> cột GIÁ TRỊ CŨ/MỚI chỉ hiện "Trạng thái: Thu hồi" ở cả hai bên,
   * kế toán không thấy ĐÃ đổi gì. Phải so sánh TỪNG DÒNG vật tư.
   *
   * BA 2026-11-30: CHỈ áp dụng cho `RECOVERY_RETURN_UPDATE`. Khi hủy phiếu,
   * dòng material_return_details bị xóa -> diff sẽ hiện "CABINET: 9 -> (trống)"
   * thay vì trạng thái "Thu hồi -> Đã hủy" mà kế toán cần thấy.
   */
  const recoveryLineDiff = upperRaw.includes("RECOVERY_RETURN_UPDATE")
    ? describeRecoveryLineDiff(detail)
    : null;
  // G5: hiển thị giá trị cũ/mới bằng tiếng Việt nghiệp vụ.
  /**
   * H2 (BA 2026-12-06): hành động CHUYỂN TRẠNG THÁI phiếu nhập.
   *
   * BE ghi `detail.statusChange = { fromStatus, toStatus, reason, changedFields }`.
   * Hiển thị "Nháp -> NCC đã nhận đơn" bằng NHÃN NGHIỆP VỤ (không hiện mã thô).
   */
  const statusChange = (detail["statusChange"] ?? null) as
    | {
        fromStatus?: string | null;
        toStatus?: string | null;
        reason?: string | null;
        changedFields?: string[] | null;
      }
    | null;
  const fromStatusLabel = statusChange?.fromStatus
    ? (INBOUND_STATUS_CHANGE_REASON[statusChange.fromStatus] ??
      statusChange.fromStatus)
    : "";
  const toStatusLabel = statusChange?.toStatus
    ? (INBOUND_STATUS_CHANGE_REASON[statusChange.toStatus] ??
      statusChange.toStatus)
    : "";
  const statusChangeSummary =
    fromStatusLabel && toStatusLabel
      ? `Trạng thái: ${fromStatusLabel} -> ${toStatusLabel}`
      : "";
  const oldValue = recoveryLineDiff
    ? recoveryLineDiff.before
    : beforeStatus
      ? `Trạng thái: ${viStatus(beforeStatus)}`
      : detailText(detail, ["before", "note"])
        ? `Ghi chú: ${detailText(detail, ["before", "note"])}`
        : "—";
  const newValue = recoveryLineDiff
    ? recoveryLineDiff.after
    : statusChangeSummary
      ? statusChangeSummary
      : afterStatus
        ? `Trạng thái: ${viStatus(afterStatus)}`
        : cancelReason || rejectReason || note || "—";
  // PHIẾU THU HỒI (BA 2026-11-29 lần 2): BE ghi action `RECOVERY_RETURN_CREATE`.
  const isRecoveryReturn = entity === "recovery-return";
  /**
   * BA 2026-11-29 lần 6: BE ghi thêm `RECOVERY_RETURN_UPDATE` khi kế toán
   * ĐIỀU CHỈNH phiếu thu hồi (sửa tại chỗ, giữ nguyên số chứng từ).
   *
   * Vì sao map riêng: nhãn chung "Cập nhật phiếu nhập nháp" SAI nghiệp vụ
   * (đây là phiếu thu hồi đã ghi sổ) — kế toán đọc nhật ký phải hiểu ngay
   * đây là thao tác điều chỉnh phiếu thu hồi.
   */
  const isRecoveryUpdate =
    isRecoveryReturn && upperRaw.includes("RECOVERY_RETURN_UPDATE");
  const isRecoveryCreate =
    isRecoveryReturn && upperRaw.includes("RECOVERY_RETURN_CREATE");
  // BA 2026-11-30: hủy phiếu thu hồi phải hiện "Hủy phiếu thu hồi",
  // không rơi về nhãn chung "Hủy phiếu nhập kho".
  const isRecoveryCancel =
    isRecoveryReturn && upperRaw.includes("RECOVERY_RETURN_CANCEL");
  const reason =
    statusChange?.reason?.trim() ||
    (isRecoveryUpdate
      ? "Điều chỉnh phiếu thu hồi — sửa số lượng/tình trạng vật tư tại chỗ, giữ nguyên số chứng từ"
      : "") ||
    (isRecoveryCancel
      ? "Hủy phiếu thu hồi — đảo bút toán tồn kho, giữ nguyên số chứng từ"
      : "") ||
    cancelReason ||
    rejectReason ||
    note ||
    (isRecoveryCreate
      ? "Ghi nhận phiếu thu hồi vật tư về kho thu hồi"
      : upperRaw === "STOCKTAKE_CREATE"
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
    materialGroup:
      target === "Phiếu nhập" ||
      target === "Phiếu xuất" ||
      target === "Phiếu thu hồi"
        ? "Chứng từ"
        : "Tồn kho",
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
      ...(params.actionGroup ? { actionGroup: params.actionGroup } : {}),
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