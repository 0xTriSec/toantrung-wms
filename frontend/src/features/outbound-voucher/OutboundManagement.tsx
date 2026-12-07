import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";

import OutboundList, { type OutboundVoucher } from "./OutboundList";
import OutboundCreate, {
  type OutboundFormValues,
  type OutboundMaterialOption,
  type OutboundProjectOption,
  type OutboundRecipientOption,
  type OutboundWarehouseOption,
} from "./OutboundCreate";

import {
  approveOutboundVoucher,
  cancelOutboundVoucher,
  confirmOutboundVoucher,
  createOutboundVoucher,
  describeApiError,
  describeApiIssue,
  fetchOutboundRecipients,
  fetchProjectSites,
  fetchOutboundVouchers,
  rejectOutboundVoucher,
  updateOutboundVoucher,
  type OutboundMessage,
  type OutboundVoucherApi,
} from "./outboundVoucherApi";
import {
  notifyInventoryChanged,
  subscribeInventoryChanged,
} from "../inventory/inventoryRealtime";
import { useStablePolling } from "../notifications/polling";
import { createReloadQueue } from "../notifications/reloadQueue";
import type { ReloadQueue } from "../notifications/reloadQueue";

import {
  fetchMaterials,
  fetchWarehouses,
  type MaterialApi,
} from "../material-catalog/catalogApi";

/**
 * Màn hình Quản lý xuất kho — nối trực tiếp API BE (Giai đoạn 2, P0.1).
 *
 * Trước Giai đoạn 2: mọi phiếu lưu vào `localStorage` và tự ghi giao dịch
 * tồn vào sổ kho kiểm thử, nên phiếu không vào hệ thống và không trừ tồn.
 * Nay mọi thao tác tạo/sửa/duyệt/xác nhận/hủy đều gọi BE:
 * - `POST /outbound-vouchers` — tạo phiếu Nháp
 * - `PUT  /outbound-vouchers/:id` — sửa phiếu Nháp (có kiểm tra `version`)
 * - `POST /outbound-vouchers/:id/approve` — duyệt
 * - `POST /outbound-vouchers/:id/confirm` — xác nhận, ghi sổ tồn kho
 * - `POST /outbound-vouchers/:id/cancel` — hủy phiếu chưa ghi sổ
 */

type PageMode = "LIST" | "CREATE" | "EDIT";

interface OutboundManagementProps {
  permissions?: string[];
  currentUserName?: string;
  currentUserId?: string;
}

const COLORS = {
  blue: "#0756a6",
  text: "#102c4a",
  muted: "#64748b",
  border: "#dbe5ef",
  background: "#f3f7fb",
};

const buttonStyle: CSSProperties = {
  padding: "10px 16px",
  borderRadius: 7,
  border: `1px solid ${COLORS.border}`,
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  background: "#fff",
  color: COLORS.blue,
};

function toIsoDate(value: string | null): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Date(
    parsed.getTime() - parsed.getTimezoneOffset() * 60000
  )
    .toISOString()
    .slice(0, 10);
}

/**
 * So sánh **nội dung** hai danh sách phiếu xuất từ BE.
 *
 * Mục đích: poll nền (10-15s) trả về mảng MỚI mỗi lần dù dữ liệu y hệt.
 * Nếu `setRawVouchers(rows)` vô điều kiện, React thấy identity khác -> re-render
 * toàn bộ bảng -> bảng "nhảy"/"dựt" mỗi chu kỳ poll dù không có dữ liệu mới.
 * Hàm này trả `true` khi hai danh sách có cùng nội dung -> caller giữ nguyên
 * mảng cũ -> React bỏ qua lần render -> giao diện mượt.
 */
function sameVoucherRows(
  a: readonly OutboundVoucherApi[],
  b: readonly OutboundVoucherApi[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (
      left.id !== right.id ||
      left.issueNumber !== right.issueNumber ||
      left.status !== right.status ||
      left.version !== right.version ||
      left.cancelReason !== right.cancelReason ||
      left.rejectedReason !== right.rejectedReason ||
      left.createdAt !== right.createdAt ||
      left.lines.length !== right.lines.length
    ) {
      return false;
    }
    for (let j = 0; j < left.lines.length; j += 1) {
      const l = left.lines[j];
      const r = right.lines[j];
      if (
        l.id !== r.id ||
        l.materialCode !== r.materialCode ||
        l.batchId !== r.batchId ||
        Number(l.quantity) !== Number(r.quantity)
      ) {
        return false;
      }
    }
  }
  return true;
}

export default function OutboundManagement({
  permissions = [],
  currentUserName = "",
  currentUserId = "",
}: OutboundManagementProps) {
  const [rawVouchers, setRawVouchers] = useState<OutboundVoucherApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Chặn tải chồng nhau (StrictMode/mount kép, click Thử lại liên tục).
  // Không có chốt này, mỗi lần mapVoucher đổi identity là một vòng fetch
  // mới bắn hàng chục request dồn dập → BE trả 429 → trắng trang.
  const loadingRef = useRef(false);
  const catalogsLoadedRef = useRef(false);
  // Queue tai lai: giu yeu cau chay lai thay vi BO QUA (fix bug "bam 2 lan moi duyet").
  const reloadQueueRef = useRef<ReloadQueue>(createReloadQueue());
  // Giữ danh sách phiếu hiện tại để so sánh NỘI DUNG trước khi setState
  // (chống re-render thừa mỗi lần poll).
  const rawVouchersRef = useRef<OutboundVoucherApi[]>([]);

  const [warehouses, setWarehouses] = useState<OutboundWarehouseOption[]>([]);
  const [materials, setMaterials] = useState<OutboundMaterialOption[]>([]);
  const [recipients, setRecipients] = useState<OutboundRecipientOption[]>([]);
  const [projects, setProjects] = useState<OutboundProjectOption[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [mode, setMode] = useState<PageMode>("LIST");
  const [editingVoucher, setEditingVoucher] =
    useState<OutboundVoucher | null>(null);

  const [cancelTarget, setCancelTarget] =
    useState<OutboundVoucher | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  // Hộp thoại TỪ CHỐI (chỉ Giám đốc — quyền outbound:reject).
  const [rejectTarget, setRejectTarget] =
    useState<OutboundVoucher | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  // Phân loại thông báo để lỗi chặn nghiệp vụ (tồn kho không đủ...) hiển thị
  // TO + ĐỎ + ĐẬM, còn thông báo thành công giữ dải xanh nhạt như cũ.
  const [messageKind, setMessageKind] = useState<OutboundMessage["kind"]>("info");
  const [messageTitle, setMessageTitle] = useState("");
  const [messageHint, setMessageHint] = useState("");

  /** Hiển thị thông báo thường (xanh) — không phải lỗi. */
  const showInfo = useCallback((text: string) => {
    setMessage(text);
    setMessageKind("info");
    setMessageTitle("");
    setMessageHint("");
  }, []);

  /** Hiển thị lỗi chặn nghiệp vụ — to, đỏ, đậm, có tiêu đề + gợi ý. */
  const showIssue = useCallback((issue: OutboundMessage) => {
    setMessage(issue.text);
    setMessageKind(issue.kind);
    setMessageTitle(issue.title ?? "");
    setMessageHint(issue.hint ?? "");
  }, []);

  /** Bắt lỗi từ API và hiển thị đúng mức độ (lỗi 409 -> banner đỏ lớn). */
  const showApiError = useCallback(
    (error: unknown) => {
      showIssue(describeApiIssue(error));
    },
    [showIssue]
  );

  const canCreate = permissions.includes("outbound:create");
  const canApprove = permissions.includes("outbound:approve");
  const canConfirm = permissions.includes("outbound:confirm");
  // Từ chối: chỉ Giám đốc có quyền outbound:reject.
  const canReject = permissions.includes("outbound:reject");
  // G2 SALES: chi goi catalog khi co catalog:view — SALES chi co outbound:view
  // nen bo qua materials/recipients/projects de khong ban 403 + khong hien banner.
  const canViewCatalog = permissions.includes("catalog:view");

  const warehouseMap = useMemo(
    () => new Map(warehouses.map((item) => [item.id, item])),
    [warehouses]
  );
  const materialMap = useMemo(
    () => new Map(materials.map((item) => [item.code, item])),
    [materials]
  );
  const recipientMap = useMemo(
    () => new Map(recipients.map((item) => [item.id, item])),
    [recipients]
  );
  const projectMap = useMemo(
    () => new Map(projects.map((item) => [item.id, item])),
    [projects]
  );

  /** Chuyển phiếu BE → mô hình hiển thị của FE.
   * G2 SALES: uu tien ten do BE tra kem (khong can catalog:view),
   * catalog chi la du phong khi BE chua co ten (phieu cu).
   */
  const mapVoucher = useCallback(
    (voucher: OutboundVoucherApi): OutboundVoucher => {
      const warehouse = warehouseMap.get(voucher.warehouseId);
      const project = voucher.projectId
        ? projectMap.get(voucher.projectId)
        : undefined;
      const recipient = voucher.recipientId
        ? recipientMap.get(voucher.recipientId)
        : undefined;

      return {
        id: voucher.id,
        code: voucher.issueNumber ?? "",
        date: toIsoDate(voucher.issueDate ?? voucher.createdAt),
        createdAt: voucher.createdAt ?? null,
        warehouseId: voucher.warehouseId,
        warehouse: voucher.warehouseCode ?? warehouse?.code ?? "—",
        recipientId: voucher.recipientId,
        receiver: voucher.recipientName ?? recipient?.name ?? "—",
        projectId: voucher.projectId,
        projectCode: voucher.projectCode ?? project?.code,
        status: voucher.status,
        createdBy: voucher.createdById,
        createdByName: voucher.createdByName ?? null,
        cancelReason: voucher.cancelReason,
        rejectedReason: voucher.rejectedReason ?? null,
        version: voucher.version,
        items: voucher.lines.map((line) => {
          const material = materialMap.get(line.materialCode);
          return {
            id: line.id,
            materialCode: line.materialCode,
            materialName: line.materialName ?? material?.name ?? line.materialCode,
            batchId: line.batchId,
            quantity: Number(line.quantity),
            unit: line.materialUnit ?? material?.unit ?? "",
            materialGroup: line.materialGroup ?? material?.category,
          };
        }),
      };
    },
    [warehouseMap, projectMap, recipientMap, materialMap]
  );

  // Danh sách hiển thị: map từ raw + catalog tại render, không đưa map
  // vào deps của hàm tải → hàm tải giữ identity ổn định, hết vòng lặp.
  const vouchers = useMemo(
    () => rawVouchers.map((voucher) => mapVoucher(voucher)),
    [rawVouchers, mapVoucher],
  );

  const loadCatalogs = useCallback(async () => {
    // G2 SALES: chi goi danh muc ma vai tro duoc phep xem.
    // SALES chi co outbound:view (khong co catalog:view) nen BO QUA
    // materials/recipients/projects -> khong ban 403, khong hien banner
    // "Khong du quyen". Ten hien thi doc tu chinh phieu (BE tra kem).
    // Kho la endpoint AuthenticatedOnly nen vai tro nao cung duoc goi.
    if (!canViewCatalog) {
      try {
        const warehousesRes = await fetchWarehouses();
        setWarehouses(
          warehousesRes.map((item) => ({
            id: item.id,
            code: item.warehouseCode,
            name: item.warehouseName,
          }))
        );
        setMaterials([]);
        setRecipients([]);
        setProjects([]);
        setCatalogError(null);
      } catch (error) {
        // Chi hien banner cho su co that (5xx/mat mang/timeout), kem nut Thu lai o UI.
        setCatalogError(describeApiError(error));
      }
      return;
    }
    // Vai tro co catalog:view: tai day du nhu cu (chiu loi tung phan).
    try {
      const [warehouseRes, materialRes, recipientRes, projectRes] =
        await Promise.allSettled([
          fetchWarehouses(),
          fetchMaterials({ isActive: true }),
          fetchOutboundRecipients(),
          fetchProjectSites(),
        ]);

      const errors: string[] = [];
      const isForbidden = (e: unknown) =>
        (e as { response?: { status?: number } })?.response?.status === 403;
      if (warehouseRes.status === 'fulfilled') {
        setWarehouses(
          warehouseRes.value.map((item) => ({
            id: item.id,
            code: item.warehouseCode,
            name: item.warehouseName,
          }))
        );
      } else if (!isForbidden(warehouseRes.reason)) {
        errors.push(`kho (${describeApiError(warehouseRes.reason)})`);
      }
      if (materialRes.status === 'fulfilled') {
        setMaterials(
          materialRes.value.map((item) => ({
            code: item.code,
            name: item.name,
            unit: item.unit,
            category: item.category,
            // H1 (BA 2026-12-06): loại số lượng để chặn nhập thập phân sai.
            quantityType: item.quantityType,
          }))
        );
      } else if (!isForbidden(materialRes.reason)) {
        errors.push(`vật tư (${describeApiError(materialRes.reason)})`);
      }
      if (recipientRes.status === 'fulfilled') {
        setRecipients(
          recipientRes.value.map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
          }))
        );
      } else if (!isForbidden(recipientRes.reason)) {
        errors.push(`đối tượng nhận (${describeApiError(recipientRes.reason)})`);
      }
      if (projectRes.status === 'fulfilled') {
        setProjects(
          projectRes.value.map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
          }))
        );
      } else if (!isForbidden(projectRes.reason)) {
        errors.push(`công trình (${describeApiError(projectRes.reason)})`);
      }
      // 403 ngoai du kien (da co catalog:view ma van 403): hien trang thai
      // quyen thay vi ma ky thuat — khong liet ke "(Khong du quyen)" dai.
      const forbiddenCount = [warehouseRes, materialRes, recipientRes, projectRes].filter(
        (r) => r.status === 'rejected' && isForbidden((r as PromiseRejectedResult).reason),
      ).length;
      if (forbiddenCount > 0 && errors.length === 0) {
        setCatalogError('Bạn chưa có quyền xem một số danh mục.');
      } else {
        setCatalogError(errors.length ? `Một số danh mục chưa tải được: ${errors.join('; ')}.` : null);
      }
    } catch (error) {
      setCatalogError(describeApiError(error));
    }
  }, [canViewCatalog]);

  const loadVouchers = useCallback(async () => {
    // KHONG bo qua yeu cau khi dang tai (BUG "bam 2 lan moi duyet"):
    // yeu cau moi duoc giu lai va chay lai ngay khi request hien tai xong,
    // nen danh sach LUON cap nhat -> nut "Duyet" bien mat ngay.
    await reloadQueueRef.current.run(async () => {
      // KHONG bat/tat man hinh "Dang tai..." o moi lan poll nen: bang phiêu xuât
      // sẽ nhấp nháy (dựt) mỗi 15s dù dữ liệu không đổi. Chỉ hiện spinner ở
      // LẦN TẢI ĐẦU TIÊN (chưa có dữ liệu nào) — các lần poll sau chỉ cập
      // nhật dữ liệu ngầm, không thay thế cả bảng.
      const isInitial = rawVouchersRef.current.length === 0;
      if (isInitial) setLoading(true);
      try {
        const rows = await fetchOutboundVouchers();
        // CHỈ setState khi nội dung thực sự khác -> React bỏ qua lần render,
        // bảng không nhấp nháy mỗi lần poll.
        if (!sameVoucherRows(rawVouchersRef.current, rows)) {
          rawVouchersRef.current = rows;
          setRawVouchers(rows);
        }
        setLoadError(null);
      } catch (error) {
        // Giữ lại dữ liệu cũ khi lỗi thoáng qua (429/retry thất bại):
        // không xóa trắng danh sách như trước.
        setLoadError(describeApiError(error));
      } finally {
        loadingRef.current = false;
        if (isInitial) setLoading(false);
      }
    });
  }, []);

  useEffect(() => {
    if (catalogsLoadedRef.current) return;
    catalogsLoadedRef.current = true;
    void loadCatalogs();
  }, [loadCatalogs]);

  // Poll nền (gần realtime) — dùng hook dùng chung:
  //   • chỉ chạy khi tab đang hiển thị;
  //   • focus/visibility được debounce (không bắn một loạt request);
  //   • bỏ qua request đang chạy (không dồn request -> không 429);
  //   • chỉ setState khi nội dung phiếu thực sự khác.
  // `immediate: false` vì lần tải đầu tiên đã gọi ở effect bên dưới.
  useStablePolling(
    true,
    async () => fetchOutboundVouchers(),
    (rows) => {
      if (!sameVoucherRows(rawVouchersRef.current, rows)) {
        rawVouchersRef.current = rows;
        setRawVouchers(rows);
      }
    },
    { intervalMs: 15000, debounceMs: 800, immediate: false },
  );

  useEffect(() => {
    void loadVouchers();
  }, [loadVouchers]);

  // Hộp thoại thông báo LỖI tự đóng sau 20s để không vướng khi kế toán đang
  // xử lý tiếp công việc (có nút ✕ và nút "Đã hiểu" để đóng ngay).
  // Thông báo thành công/thường KHÔNG tự ẩn (giữ nguyên hành vi cũ).
  useEffect(() => {
    if (!message || messageKind !== "error") return;
    const timer = window.setTimeout(() => {
      setMessage("");
      setMessageKind("info");
      setMessageTitle("");
      setMessageHint("");
    }, 20_000);
    return () => window.clearTimeout(timer);
  }, [message, messageKind]);

  // Giai đoạn 2 (P0.1): realtime cross-role — Kế toán tổng hợp tạo phiếu ở
  // /outbound thì tài khoản Giám đốc mở cùng trang thấy ngay, không cần F5.
  // Cơ chế: BroadcastChannel (cross-tab) + CustomEvent (cùng tab) + poll 15s
  // để bắt cả trường hợp Giám đốc mở tab riêng / tab đã mở từ trước.
  //
  // CHỐNG RUNG GIA DIỆN:
  // - `useStablePolling` chỉ poll khi tab đang hiển thị, gom (debounce) các
  //   sự kiện focus/visibility, và bỏ qua request đang chạy -> không dồn
  //   request, không 429, không nhấp nháy.
  // - `loadVouchers` chỉ `setState` khi nội dung phiếu thực sự khác.
  useEffect(() => {
    // Realtime cross-tab: cờ "đang xử lý" chống dồn request khi nhiều sự
    // kiện về cùng lúc (ví dụ tạo phiếu -> cả 3 tab cùng nhận event).
    let pending = false;
    const unsubscribe = subscribeInventoryChanged(() => {
      if (pending) return;
      pending = true;
      void loadVouchers().finally(() => {
        pending = false;
      });
    });
    return () => {
      unsubscribe();
    };
  }, [loadVouchers]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadCatalogs(), loadVouchers()]);
  }, [loadCatalogs, loadVouchers]);

  const handleCreate = () => {
    if (!canCreate) {
      showIssue({
        kind: "error",
        title: "KHÔNG ĐỦ QUYỀN",
        text: "Bạn không có quyền tạo phiếu xuất.",
        hint: "Liên hệ Quản trị viên nếu cần được cấp quyền outbound:create.",
      });
      return;
    }
    setEditingVoucher(null);
    setMessage("");
    setMessageKind("info");
    setMessageTitle("");
    setMessageHint("");
    setMode("CREATE");
  };

  const handleEdit = (voucher: OutboundVoucher) => {
    if (!canCreate || voucher.status !== "DRAFT") {
      showIssue({
        kind: "error",
        title: "KHÔNG THỂ SỬA PHIẾU",
        text: "Bạn không có quyền sửa hoặc phiếu không ở trạng thái nháp.",
        hint: "Chỉ phiếu ở trạng thái Nháp và do tài khoản có quyền outbound:create mới sửa được.",
      });
      return;
    }
    setEditingVoucher(voucher);
    setMessage("");
    setMessageKind("info");
    setMessageTitle("");
    setMessageHint("");
    setMode("EDIT");
  };

  const handleSave = async (
    values: OutboundFormValues
  ): Promise<void> => {
    if (!canCreate) {
      throw new Error("Bạn không có quyền tạo hoặc sửa phiếu xuất.");
    }

    const payload = {
      recipientId: values.recipientId,
      issueDate: values.issueDate,
      warehouseId: values.warehouseId,
      projectId: values.projectId,
      lines: values.lines.map((line) => ({
        materialCode: line.materialCode,
        quantity: line.quantity,
      })),
    };

    if (mode === "EDIT") {
      if (!editingVoucher)
        throw new Error("Không xác định được phiếu cần sửa.");
      await updateOutboundVoucher(editingVoucher.id, {
        ...payload,
        version: editingVoucher.version,
      });
    } else {
      await createOutboundVoucher(payload);
    }

    setEditingVoucher(null);
    setMode("LIST");
    // Chỉ tải lại phiếu sau ghi: catalog hầu như không đổi, tải lại cả
    // 4 catalog sau mỗi thao tác là 8-10 request thừa → dễ dính 429.
    await loadVouchers();
    // Báo realtime cho tab/role khác (Giám đốc) thấy phiếu mới ngay.
    notifyInventoryChanged("outbound-changed");
    showInfo(
      mode === "EDIT"
        ? "Đã cập nhật phiếu nháp."
        : "Đã tạo phiếu nháp. Chờ duyệt để ghi sổ tồn kho."
    );
  };

  /**
   * Cập nhật NGAY trạng thái phiếu trong state cục bộ (optimistic).
   *
   * Mục đích: sau khi bấm "Duyệt", nút phải BIẾN MẤT ngay lập tức chứ không
   * đợi round-trip mạng xong mới cập nhật — nếu chờ, người dùng thấy nút
   * vẫn còn và bấm lần nữa (bug "bấm 2 lần duyệt mới được"). BE cũng đã
   * được làm idempotent nên bấm lần 2 không còn lỗi 409.
   */
  const patchVoucherStatus = useCallback(
    (id: string, status: OutboundVoucherApi["status"]) => {
      const current = rawVouchersRef.current;
      if (!current.some((row) => row.id === id)) return;
      const next = current.map((row) =>
        row.id === id ? { ...row, status } : row
      );
      rawVouchersRef.current = next;
      setRawVouchers(next);
    },
    []
  );

  const handleApprove = async (
    voucher: OutboundVoucher
  ): Promise<void> => {
    if (!canApprove) {
      showIssue({
        kind: "error",
        title: "KHÔNG ĐỦ QUYỀN",
        text: "Bạn không có quyền duyệt phiếu xuất.",
        hint: "Liên hệ Quản trị viên nếu cần được cấp quyền outbound:approve.",
      });
      return;
    }
    // FULL QUYỀN KTT/GĐ (2026-11-18): được duyệt cả phiếu do chính mình tạo.
    // Không chặn sớm ở FE nữa; BE lưu vết duyệt đầy đủ.
    setBusyId(voucher.id);
    try {
      await approveOutboundVoucher(voucher.id);
      // Optimistic: chuyen trang thai ngay -> nut "Duyet" bien mat ngay.
      patchVoucherStatus(voucher.id, "APPROVED");
      await loadVouchers();
      notifyInventoryChanged('outbound-changed');
      showInfo(`Đã duyệt phiếu ${voucher.code || "xuất"}.`);
    } catch (error) {
      showApiError(error);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirm = async (
    voucher: OutboundVoucher
  ): Promise<void> => {
    if (!canConfirm) {
      showIssue({
        kind: "error",
        title: "KHÔNG ĐỦ QUYỀN",
        text: "Bạn không có quyền xác nhận xuất kho.",
        hint: "Liên hệ Quản trị viên nếu cần được cấp quyền outbound:confirm.",
      });
      return;
    }
    setBusyId(voucher.id);
    try {
      await confirmOutboundVoucher(voucher.id);
      // Optimistic: chuyen trang thai ngay -> nut "Xac nhan" bien mat ngay.
      patchVoucherStatus(voucher.id, "CONFIRMED");
      await loadVouchers();
      notifyInventoryChanged('outbound-changed');
      showInfo(
        `Đã hoàn thành phiếu ${voucher.code || "xuất"} và ghi sổ tồn kho.`
      );
    } catch (error) {
      // BE trả 409 INSUFFICIENT_STOCK khi tồn kho không đủ -> banner ĐỎ, TO.
      showApiError(error);
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenCancel = (voucher: OutboundVoucher) => {
    if (!canCreate) {
      showIssue({
        kind: "error",
        title: "KHÔNG ĐỦ QUYỀN",
        text: "Bạn không có quyền hủy phiếu xuất.",
        hint: "Liên hệ Quản trị viên nếu cần được cấp quyền outbound:create.",
      });
      return;
    }
    if (!["DRAFT", "APPROVED"].includes(voucher.status)) {
      showIssue({
        kind: "error",
        title: "KHÔNG THỂ HỦY PHIẾU",
        text:
          "Phiếu đã ghi sổ tồn kho, không thể hủy trực tiếp. Hãy lập phiếu điều chỉnh.",
        hint: "Hãy lập phiếu điều chỉnh để hoàn tất việc ghi sổ tồn kho.",
      });
      return;
    }
    setCancelTarget(voucher);
    setCancelReason("");
    setCancelError("");
  };

  const closeCancelDialog = () => {
    if (cancelling) return;
    setCancelTarget(null);
    setCancelReason("");
    setCancelError("");
  };

  const confirmCancel = async () => {
    if (!cancelTarget || cancelling) return;

    const reason = cancelReason.trim();

    if (reason.length < 5) {
      setCancelError("Vui lòng nhập lý do hủy tối thiểu 5 ký tự.");
      return;
    }

    if (reason.length > 500) {
      setCancelError("Lý do hủy không được vượt quá 500 ký tự.");
      return;
    }

    setCancelling(true);
    setCancelError("");

    try {
      await cancelOutboundVoucher(cancelTarget.id, {
        cancelReason: reason,
        version: cancelTarget.version,
      });
      setCancelTarget(null);
      setCancelReason("");
      await loadVouchers();
      notifyInventoryChanged('outbound-changed');
      showInfo(`Đã hủy phiếu ${cancelTarget.code || "xuất"}.`);
    } catch (error) {
      // 409 INSUFFICIENT_STOCK khi hủy phiếu đã ghi sổ -> hiện rõ trong dialog.
      setCancelError(describeApiIssue(error).text);
    } finally {
      setCancelling(false);
    }
  };

  /** Mở hộp thoại TỪ CHỐI — chỉ Giám đốc (quyền outbound:reject). */
  const handleOpenReject = (voucher: OutboundVoucher) => {
    if (!canReject) {
      showIssue({
        kind: "error",
        title: "KHÔNG ĐỦ QUYỀN",
        text: "Bạn không có quyền từ chối phiếu xuất.",
        hint: "Liên hệ Quản trị viên nếu cần được cấp quyền outbound:reject.",
      });
      return;
    }
    if (voucher.status !== "DRAFT") {
      showIssue({
        kind: "error",
        title: "KHÔNG THỂ TỪ CHỐI",
        text: "Chỉ từ chối được phiếu đang ở trạng thái nháp.",
        hint: "Phiếu đã qua bước duyệt không thể từ chối trực tiếp.",
      });
      return;
    }
    setRejectTarget(voucher);
    setRejectReason("");
    setRejectError("");
  };

  const closeRejectDialog = () => {
    if (rejecting) return;
    setRejectTarget(null);
    setRejectReason("");
    setRejectError("");
  };

  const confirmReject = async () => {
    if (!rejectTarget || rejecting) return;

    const reason = rejectReason.trim();

    if (reason.length < 5) {
      setRejectError("Vui lòng nhập lý do từ chối tối thiểu 5 ký tự.");
      return;
    }

    if (reason.length > 500) {
      setRejectError("Lý do từ chối không được vượt quá 500 ký tự.");
      return;
    }

    setRejecting(true);
    setRejectError("");

    try {
      await rejectOutboundVoucher(rejectTarget.id, {
        rejectReason: reason,
        version: rejectTarget.version,
      });
      setRejectTarget(null);
      setRejectReason("");
      await loadVouchers();
      notifyInventoryChanged("outbound-changed");
      showInfo(
        `Đã từ chối phiếu ${rejectTarget.code || "xuất"}. Kế toán tổng hợp và Kế toán kho đã nhận thông báo.`
      );
    } catch (error) {
      setRejectError(describeApiIssue(error).text);
    } finally {
      setRejecting(false);
    }
  };

  const handleBack = () => {
    setEditingVoucher(null);
    setMessage("");
    setMessageKind("info");
    setMessageTitle("");
    setMessageHint("");
    setMode("LIST");
  };

  return (
    <div
      style={{
        minHeight: "100%",
        fontFamily: "Arial, sans-serif",
        background: COLORS.background,
      }}
    >
      {/*
       * THÔNG BÁO LỖI — hộp thoại giữa màn hình (modal)
       *
       * Yêu cầu BA: thông báo phải TO + ĐỎ để kế toán không bỏ sót, nhưng
       * vẫn giữ thẩm mỹ (không tràn ngang như banner, không lệch layout).
       * -> Dùng overlay làm mờ nền + thẻ trắng bo góc ở GIỮA màn hình.
       * -> Icon và nút đóng vẽ bằng SVG (không dùng ký tự Unicode) để không
       *    bị lỗi font trên mọi máy.
       * -> Tự đóng sau 20s, có thanh tiến trình đếm ngược cho kế toán biết.
       * -> Nút ✕ để đóng ngay.
       * Thông báo thành công / thường giữ nguyên dải xanh nhạt như trước.
       */}
      {message && mode === "LIST" && messageKind === "error" && (
        <div
          role="presentation"
          onClick={() => {
            setMessage("");
            setMessageKind("info");
            setMessageTitle("");
            setMessageHint("");
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1400,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            background: "rgba(15, 23, 42, 0.45)",
            backdropFilter: "blur(2px)",
            WebkitBackdropFilter: "blur(2px)",
            animation: "wmsFadeIn 160ms ease-out",
          }}
        >
          <div
            role="alert"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "relative",
              width: 520,
              maxWidth: "100%",
              overflow: "hidden",
              background: "#ffffff",
              borderRadius: 16,
              border: "1px solid #fecaca",
              boxShadow:
                "0 24px 56px rgba(15, 23, 42, 0.28), 0 4px 12px rgba(185, 28, 28, 0.16)",
              fontFamily:
                'Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
              animation: "wmsPopIn 180ms cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            {/* Thanh tiến trình đếm ngược 20s */}
            <div
              aria-hidden="true"
              style={{
                height: 4,
                background: "#fecaca",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: "100%",
                  background: "linear-gradient(90deg, #ef4444 0%, #b91c1c 100%)",
                  transformOrigin: "left center",
                  animation: "wmsCountdown 20s linear forwards",
                }}
              />
            </div>

            <div style={{ display: "flex", gap: 16, padding: "22px 24px 20px" }}>
              {/* Icon cảnh báo — SVG, không phụ thuộc font */}
              <div
                aria-hidden="true"
                style={{
                  flexShrink: 0,
                  width: 46,
                  height: 46,
                  borderRadius: "50%",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                </svg>
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                {messageTitle && (
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 800,
                      color: "#b91c1c",
                      letterSpacing: 0.2,
                      lineHeight: 1.35,
                      marginBottom: 6,
                    }}
                  >
                    {messageTitle}
                  </div>
                )}
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    color: "#1f2937",
                    lineHeight: 1.6,
                  }}
                >
                  {message}
                </div>
                {messageHint && (
                  <div
                    style={{
                      marginTop: 8,
                      fontSize: 13,
                      fontWeight: 400,
                      color: "#6b7280",
                      lineHeight: 1.6,
                    }}
                  >
                    {messageHint}
                  </div>
                )}
              </div>

              {/* Nút đóng — SVG, không phụ thuộc font */}
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => {
                  setMessage("");
                  setMessageKind("info");
                  setMessageTitle("");
                  setMessageHint("");
                }}
                style={{
                  flexShrink: 0,
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: "1px solid #e5e7eb",
                  background: "#f9fafb",
                  color: "#6b7280",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                padding: "0 24px 20px",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMessage("");
                  setMessageKind("info");
                  setMessageTitle("");
                  setMessageHint("");
                }}
                style={{
                  padding: "9px 20px",
                  borderRadius: 9,
                  border: "1px solid #b91c1c",
                  background: "#b91c1c",
                  color: "#ffffff",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}

      {message && mode === "LIST" && messageKind !== "error" && (
        <div
          role="status"
          style={{
            margin: "14px 20px",
            padding: 12,
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            borderRadius: 8,
            color: COLORS.blue,
            fontSize: 13,
          }}
        >
          {message}
        </div>
      )}

      {catalogError && mode === "LIST" && (
        <div
          role="alert"
          style={{
            margin: "0 20px 14px",
            padding: 12,
            background: "#fff7ed",
            border: "1px solid #fed7aa",
            borderRadius: 8,
            color: "#9a3412",
            fontSize: 12,
          }}
        >
          Không tải được danh mục phụ trợ. {catalogError}{" "}
          <button
            type="button"
            onClick={() => void refreshAll()}
            style={{
              marginLeft: 8,
              padding: "6px 12px",
              borderRadius: 6,
              border: "1px solid #fed7aa",
              background: "#fff",
              color: "#9a3412",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Thử lại
          </button>
        </div>
      )}

      {mode === "LIST" && (
        <>
          <OutboundList
            vouchers={vouchers}
            permissions={permissions}
            currentUserId={currentUserId}
            currentUserName={currentUserName}
            loading={loading}
            error={loadError}
            onRetry={loadVouchers}
            onCreate={handleCreate}
            onEdit={handleEdit}
            onCancel={handleOpenCancel}
            onApprove={
              canApprove ? handleApprove : undefined
            }
            onConfirm={
              canConfirm ? handleConfirm : undefined
            }
            onReject={
              canReject ? handleOpenReject : undefined
            }
            busyId={busyId}
          />

          {busyId && (
            <div
              role="status"
              style={{
                margin: "0 20px 16px",
                padding: 10,
                background: "#fff7ed",
                border: "1px solid #fed7aa",
                borderRadius: 8,
                color: "#9a3412",
                fontSize: 12,
              }}
            >
              Đang xử lý phiếu trên máy chủ...
            </div>
          )}
        </>
      )}

      {/* MÀN HÌNH TẠO / SỬA PHIẾU */}
      {(mode === "CREATE" || mode === "EDIT") && (
        <OutboundCreate
          key={
            mode === "EDIT"
              ? `edit-${editingVoucher?.id ?? "none"}`
              : "create"
          }
          warehouses={warehouses}
          materials={materials}
          recipients={recipients}
          projects={projects}
          initialVoucher={
            mode === "EDIT" ? editingVoucher : null
          }
          onSave={handleSave}
          onBack={handleBack}
        />
      )}

      {/* HỘP THOẠI HỦY PHIẾU */}
      {cancelTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1500,
            background: "rgba(15,23,42,0.5)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-dialog-title"
            style={{
              background: "#fff",
              width: "100%",
              maxWidth: 480,
              padding: 24,
              borderRadius: 12,
              boxShadow: "0 20px 50px #0002",
              boxSizing: "border-box",
              color: "#172b4d",
            }}
          >
            <h2
              id="cancel-dialog-title"
              style={{
                fontSize: 20,
                margin: "0 0 12px",
              }}
            >
              Xác nhận hủy phiếu xuất
            </h2>

            <p
              style={{
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              Bạn đang hủy phiếu{" "}
              <strong>{cancelTarget.code || "xuất"}</strong>.
              Vui lòng nhập lý do trước khi xác nhận.
            </p>

            <label
              htmlFor="cancel-reason"
              style={{
                fontSize: 13,
                fontWeight: 600,
                display: "block",
                marginBottom: 8,
              }}
            >
              Lý do hủy{" "}
              <span style={{ color: "#dc3545" }}>*</span>
            </label>

            <textarea
              id="cancel-reason"
              autoFocus
              rows={4}
              maxLength={500}
              value={cancelReason}
              onChange={(event) => {
                setCancelReason(event.target.value);
                setCancelError("");
              }}
              placeholder="Nhập lý do hủy phiếu xuất kho..."
              disabled={cancelling}
              style={{
                width: "100%",
                resize: "vertical",
                boxSizing: "border-box",
                padding: 12,
                borderRadius: 7,
                border: "1px solid #cbd5e1",
                fontSize: 13,
                fontFamily: "inherit",
              }}
            />

            <div
              style={{
                fontSize: 11,
                color: COLORS.muted,
                marginTop: 5,
              }}
            >
              {cancelReason.length}/500 ký tự
            </div>

            {cancelError && (
              <p
                role="alert"
                style={{
                  padding: 10,
                  background: "#fef2f2",
                  borderRadius: 6,
                  color: "#b91c1c",
                  fontSize: 12,
                }}
              >
                {cancelError}
              </p>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                marginTop: 20,
              }}
            >
              <button
                type="button"
                onClick={closeCancelDialog}
                disabled={cancelling}
                style={buttonStyle}
              >
                Quay lại
              </button>

              <button
                type="button"
                onClick={confirmCancel}
                disabled={cancelling}
                style={{
                  ...buttonStyle,
                  background: "#dc3545",
                  color: "#fff",
                  borderColor: "#dc3545",
                  opacity: cancelling ? 0.6 : 1,
                }}
              >
                {cancelling
                  ? "Đang xử lý..."
                  : "Xác nhận hủy"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HỘP THOẠI TỪ CHỐI PHIẾU (chỉ Giám đốc) */}
      {rejectTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1500,
            background: "rgba(15,23,42,0.5)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-dialog-title"
            style={{
              background: "#fff",
              width: "100%",
              maxWidth: 520,
              padding: 24,
              borderRadius: 12,
              boxShadow: "0 20px 50px #0002",
              boxSizing: "border-box",
              color: "#172b4d",
            }}
          >
            <h2
              id="reject-dialog-title"
              style={{
                fontSize: 20,
                margin: "0 0 12px",
              }}
            >
              Từ chối phiếu xuất
            </h2>

            <p
              style={{
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              Bạn đang từ chối phiếu{" "}
              <strong>{rejectTarget.code || "xuất"}</strong>.
              Lý do từ chối là bắt buộc và sẽ được gửi ngay tới chuông thông báo
              của Kế toán tổng hợp và Kế toán kho, đồng thời ghi vào Nhật ký
              hoạt động.
            </p>

            <label
              htmlFor="reject-reason"
              style={{
                fontSize: 13,
                fontWeight: 600,
                display: "block",
                marginBottom: 8,
              }}
            >
              Lý do từ chối{" "}
              <span style={{ color: "#dc3545" }}>*</span>
            </label>

            <textarea
              id="reject-reason"
              autoFocus
              rows={4}
              maxLength={500}
              value={rejectReason}
              onChange={(event) => {
                setRejectReason(event.target.value);
                setRejectError("");
              }}
              placeholder="Nhập lý do từ chối phiếu xuất kho..."
              disabled={rejecting}
              style={{
                width: "100%",
                resize: "vertical",
                boxSizing: "border-box",
                padding: 12,
                borderRadius: 7,
                border: "1px solid #cbd5e1",
                fontSize: 13,
                fontFamily: "inherit",
              }}
            />

            <div
              style={{
                fontSize: 11,
                color: COLORS.muted,
                marginTop: 5,
              }}
            >
              {rejectReason.length}/500 ký tự
            </div>

            {rejectError && (
              <p
                role="alert"
                style={{
                  padding: 10,
                  background: "#fef2f2",
                  borderRadius: 6,
                  color: "#b91c1c",
                  fontSize: 12,
                }}
              >
                {rejectError}
              </p>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                marginTop: 20,
              }}
            >
              <button
                type="button"
                onClick={closeRejectDialog}
                disabled={rejecting}
                style={buttonStyle}
              >
                Quay lại
              </button>

              <button
                type="button"
                onClick={confirmReject}
                disabled={rejecting}
                style={{
                  ...buttonStyle,
                  background: "#b45309",
                  color: "#fff",
                  borderColor: "#b45309",
                  opacity: rejecting ? 0.6 : 1,
                }}
              >
                {rejecting ? "Đang xử lý..." : "Xác nhận từ chối"}
              </button>
            </div>
          </div>
        </div>
      )}

      {currentUserName ? (
        <span style={{ display: "none" }}>{currentUserName}</span>
      ) : null}
    </div>
  );
}
