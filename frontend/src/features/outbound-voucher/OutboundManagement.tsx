
import { useState } from "react";
import type { CSSProperties } from "react";

import OutboundList, {
  type OutboundVoucher,
} from "./OutboundList";

import OutboundCreate from "./OutboundCreate";

import OutboundReturn, {
  type OutboundReturnRecord,
} from "./OutboundReturn";
import { appendMockStockTransactions } from "../../services/mockStockLedger";
import { buildCancellationTransactions, buildOutboundTransactions, buildReturnTransaction, isPositiveQuantity } from "./outboundDomain";
import { getOutboundVoucherDocuments, saveOutboundVoucherDocuments } from "./outboundStorage";

type PageMode = "LIST" | "CREATE" | "EDIT" | "RETURN";

interface ManagedVoucher extends OutboundVoucher {
  cancelReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
}

interface OutboundManagementProps {
  permissions?: string[];
  currentUserName?: string;
  initialMode?: "LIST" | "CREATE";
  onVoucherSaved?: (voucher: OutboundVoucher) => void | Promise<void>;
  onCreateBack?: () => void;
}

const RETURN_KEY = "toantrung_wms_returns_demo_v1";

// Quyền DEMO. Khi tích hợp hệ thống cần thay bằng quyền thực tế.
const DEMO_PERMISSIONS = [
  "outbound:create",
  "outbound:confirm",
  "recovery:manage",
  "journal:update",
  "journal:cancel",
];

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

const sectionStyle: CSSProperties = {
  background: "#fff",
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  overflow: "hidden",
  boxShadow: "0 3px 12px rgba(16,44,74,0.04)",
};

const headingStyle: CSSProperties = {
  margin: 0,
  fontSize: 18,
  color: COLORS.text,
  textAlign: "left",
};

const thStyle: CSSProperties = {
  padding: "13px 12px",
  background: "#f3f7fb",
  color: "#58728d",
  fontSize: 11,
  fontWeight: 700,
  borderBottom: `1px solid ${COLORS.border}`,
  textAlign: "left",
  whiteSpace: "nowrap",
};

const tdStyle: CSSProperties = {
  padding: "13px 12px",
  color: "#294869",
  fontSize: 12,
  borderBottom: "1px solid #e9eff5",
  textAlign: "left",
  verticalAlign: "middle",
};

function readStorage<T>(key: string, fallback: T[]): T[] {
  try {
    const saved = localStorage.getItem(key);

    if (saved === null) return fallback;

    const parsed: unknown = JSON.parse(saved);

    if (Array.isArray(parsed)) {
      return parsed as T[];
    }
  } catch (error) {
    console.error(`Không đọc được dữ liệu ${key}:`, error);
  }

  return fallback;
}

function formatDateTime(date?: string): string {
  if (!date) return "—";

  const parsed = new Date(date);

  return Number.isNaN(parsed.getTime())
    ? "—"
    : parsed.toLocaleString("vi-VN");
}

function conditionLabel(
  condition: OutboundReturnRecord["condition"]
): string {
  switch (condition) {
    case "GOOD":
      return "Còn sử dụng tốt";
    case "DAMAGED":
      return "Hư hỏng";
    case "NEED_INSPECTION":
      return "Cần kiểm tra";
    default:
      return "Không xác định";
  }
}

export default function OutboundManagement({
  permissions,
  currentUserName = "Người dùng demo",
  initialMode = "LIST",
  onVoucherSaved,
  onCreateBack,
}: OutboundManagementProps) {
  const activePermissions = permissions ?? DEMO_PERMISSIONS;
  const canCreate = activePermissions.includes("outbound:create");

  const [vouchers, setVouchers] = useState<ManagedVoucher[]>(
    () => getOutboundVoucherDocuments()
  );

  const [returns, setReturns] = useState<
    OutboundReturnRecord[]
  >(() =>
    readStorage<OutboundReturnRecord>(RETURN_KEY, [])
  );

  const [mode, setMode] = useState<PageMode>(initialMode === "CREATE" && canCreate ? "CREATE" : "LIST");

  const [editingVoucher, setEditingVoucher] =
    useState<ManagedVoucher | null>(null);

  const [cancelTarget, setCancelTarget] =
    useState<ManagedVoucher | null>(null);

  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [message, setMessage] = useState("");

  const canEdit =
    activePermissions.includes("journal:update");

  const canCancel =
    activePermissions.includes("journal:cancel");

  const canReturn =
    activePermissions.includes("recovery:manage");

  const canConfirm =
    activePermissions.includes("outbound:confirm");

  // Lưu dữ liệu DEMO vào trình duyệt.
  const saveVouchers = (data: ManagedVoucher[]) => {
    saveOutboundVoucherDocuments(data);
    setVouchers(data);
  };

  const saveReturns = (data: OutboundReturnRecord[]) => {
    localStorage.setItem(
      RETURN_KEY,
      JSON.stringify(data)
    );

    setReturns(data);
  };

  // TẠO PHIẾU XUẤT
  const handleCreate = () => {
    if (!canCreate) {
      setMessage("Bạn không có quyền tạo phiếu xuất.");
      return;
    }

    setEditingVoucher(null);
    setMessage("");
    setMode("CREATE");
  };

  // SỬA PHIẾU NHÁP
  const handleEdit = (voucher: OutboundVoucher) => {
    const current = vouchers.find(
      (item) => item.id === voucher.id
    );

    if (!canEdit || current?.status !== "DRAFT") {
      setMessage(
        "Bạn không có quyền sửa hoặc phiếu không ở trạng thái nháp."
      );
      return;
    }

    setEditingVoucher(current);
    setMessage("");
    setMode("EDIT");
  };

  // LƯU PHIẾU XUẤT
  const handleSave = async (
    voucher: OutboundVoucher
  ): Promise<void> => {
    const isEditing = mode === "EDIT";

    if (isEditing) {
      const original = vouchers.find(
        (item) => item.id === voucher.id
      );

      if (
        !canEdit ||
        !original ||
        original.status !== "DRAFT" ||
        editingVoucher?.id !== voucher.id
      ) {
        throw new Error(
          "Phiếu không được phép sửa hoặc đã thay đổi trạng thái."
        );
      }
    } else if (!canCreate || mode !== "CREATE") {
      throw new Error("Bạn không có quyền tạo phiếu xuất.");
    }

    if (!["DRAFT", "COMPLETED"].includes(voucher.status)) {
      throw new Error("Trạng thái lưu phiếu không hợp lệ.");
    }

    if (voucher.status === "COMPLETED" && !canConfirm) {
      throw new Error("Bạn không có quyền xác nhận xuất kho.");
    }

    if (
      vouchers.some(
        (item) =>
          item.code === voucher.code &&
          item.id !== voucher.id
      )
    ) {
      throw new Error("Mã phiếu đã tồn tại.");
    }

    if (
      !isEditing &&
      vouchers.some((item) => item.id === voucher.id)
    ) {
      throw new Error("ID phiếu đã tồn tại.");
    }

    const updated: ManagedVoucher[] = isEditing
      ? vouchers.map((item) =>
          item.id === voucher.id
            ? { ...item, ...voucher }
            : item
        )
      : [voucher, ...vouchers];

    saveVouchers(updated);

    if (voucher.status === "COMPLETED") {
      appendMockStockTransactions(buildOutboundTransactions(voucher));
    }

    setEditingVoucher(null);
    setMode("LIST");

    setMessage(
      voucher.status === "COMPLETED"
        ? `Đã xác nhận phiếu ${voucher.code} và cập nhật sổ tồn kiểm thử.`
        : `Đã lưu nháp phiếu ${voucher.code} (demo).`
    );

    await onVoucherSaved?.(voucher);
  };

  // MỞ HỘP THOẠI HỦY PHIẾU
  const handleCancel = (voucher: OutboundVoucher) => {
    const current = vouchers.find(
      (item) => item.id === voucher.id
    );

    if (
      !canCancel ||
      !current ||
      !["DRAFT", "PENDING", "COMPLETED"].includes(current.status)
    ) {
      setMessage(
        "Bạn không có quyền hủy hoặc trạng thái phiếu không cho phép hủy."
      );
      return;
    }

    setCancelTarget(current);
    setCancelReason("");
    setCancelError("");
  };

  const closeCancelDialog = () => {
    if (cancelling) return;

    setCancelTarget(null);
    setCancelReason("");
    setCancelError("");
  };

  // XÁC NHẬN HỦY VÀ LƯU LÝ DO
  const confirmCancel = () => {
    if (!cancelTarget || cancelling) return;

    const reason = cancelReason.trim();

    if (!canCancel) {
      setCancelError("Bạn không có quyền hủy phiếu.");
      return;
    }

    if (reason.length < 5) {
      setCancelError(
        "Vui lòng nhập lý do hủy tối thiểu 5 ký tự."
      );
      return;
    }

    if (reason.length > 500) {
      setCancelError(
        "Lý do hủy không được vượt quá 500 ký tự."
      );
      return;
    }

    const current = vouchers.find(
      (item) => item.id === cancelTarget.id
    );

    if (
      !current ||
      !["DRAFT", "PENDING", "COMPLETED"].includes(current.status)
    ) {
      setCancelError(
        "Phiếu không tồn tại hoặc không còn đủ điều kiện hủy."
      );
      return;
    }

    setCancelling(true);

    try {
      const updated: ManagedVoucher[] = vouchers.map(
        (item) =>
          item.id === current.id
            ? {
                ...item,
                status: "CANCELLED",
                cancelReason: reason,
                cancelledAt: new Date().toISOString(),
                cancelledBy: currentUserName,
              }
            : item
      );

      saveVouchers(updated);

      if (current.status === "COMPLETED") {
        appendMockStockTransactions(buildCancellationTransactions(current));
      }

      setCancelTarget(null);
      setCancelReason("");
      setCancelError("");

      setMessage(
        `Đã hủy phiếu ${current.code} và lưu lý do hủy (demo).`
      );
    } catch (error) {
      setCancelError(
        error instanceof Error
          ? error.message
          : "Không thể hủy phiếu xuất."
      );
    } finally {
      setCancelling(false);
    }
  };

  // MỞ MÀN HÌNH TRẢ HÀNG
  const handleOpenReturn = () => {
    if (!canReturn) {
      setMessage("Bạn không có quyền ghi nhận hàng trả.");
      return;
    }

    setMessage("");
    setMode("RETURN");
  };

  // GHI NHẬN HÀNG TRẢ VỀ
  const handleSaveReturn = async (
    record: OutboundReturnRecord
  ): Promise<void> => {
    if (!canReturn || mode !== "RETURN") {
      throw new Error(
        "Bạn không có quyền ghi nhận hàng trả về."
      );
    }

    const voucher = vouchers.find(
      (item) => item.id === record.voucherId
    );

    if (!voucher || voucher.status !== "COMPLETED") {
      throw new Error(
        "Chỉ được trả hàng từ phiếu đã hoàn tất xuất kho."
      );
    }

    if (
      record.voucherCode !== voucher.code ||
      record.projectCode !== voucher.projectCode
    ) {
      throw new Error("Thông tin phiếu xuất không khớp.");
    }

    const issued = voucher.items
      .filter(
        (item) =>
          item.materialCode === record.materialCode &&
          item.lotCode === record.lotCode
      )
      .reduce((sum, item) => sum + item.quantity, 0);

    const returned = returns
      .filter(
        (item) =>
          item.voucherId === voucher.id &&
          item.materialCode === record.materialCode &&
          item.lotCode === record.lotCode
      )
      .reduce((sum, item) => sum + item.quantity, 0);

    const remaining = issued - returned;

    if (
      !isPositiveQuantity(record.quantity) ||
      record.quantity > remaining
    ) {
      throw new Error(
        `Số lượng trả không hợp lệ. Còn được trả tối đa ${Math.max(0, remaining)}.`
      );
    }

    if (
      returns.some(
        (item) =>
          item.id === record.id ||
          item.returnCode === record.returnCode
      )
    ) {
      throw new Error("Mã ghi nhận trả hàng đã tồn tại.");
    }

    saveReturns([record, ...returns]);
    appendMockStockTransactions([buildReturnTransaction(record)]);

    setMode("LIST");
    setMessage(
      `Đã ghi nhận hàng trả ${record.returnCode} và cập nhật kho ${record.receivingWarehouse} trong dữ liệu kiểm thử.`
    );
  };

  const handleBack = () => {
    if (mode === "CREATE" && onCreateBack) {
      onCreateBack();
      return;
    }
    setEditingVoucher(null);
    setMessage("");
    setMode("LIST");
  };

  const cancelledVouchers = vouchers.filter(
    (item) => item.status === "CANCELLED"
  );

  return (
    <div
      style={{
        minHeight: "100%",
        fontFamily: "Arial, sans-serif",
        background: COLORS.background,
      }}
    >
      {/* THÔNG BÁO CHẾ ĐỘ DEMO */}
      {permissions === undefined && (
        <div
          style={{
            padding: "10px 20px",
            background: "#fff7ed",
            color: "#9a3412",
            fontSize: 12,
            borderBottom: "1px solid #fed7aa",
          }}
        >
          Dữ liệu và quyền hiện đang ở chế độ demo,
          chưa kết nối Authentication/API.
        </div>
      )}

      {/* THÔNG BÁO THAO TÁC */}
      {message && mode === "LIST" && (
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

      {mode === "LIST" && (
        <>
          {/* THANH QUẢN LÝ XUẤT VÀ TRẢ HÀNG */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
              padding: "16px 20px",
              background: COLORS.background,
            }}
          >
            <div>
              <strong style={{ color: COLORS.text }}>
                Quản lý xuất và trả hàng
              </strong>

              <p
                style={{
                  fontSize: 12,
                  color: COLORS.muted,
                  margin: "5px 0 0",
                }}
              >
                {returns.length} lượt trả hàng đã ghi nhận
              </p>
            </div>

            {canReturn && (
              <button
                type="button"
                onClick={handleOpenReturn}
                style={{
                  ...buttonStyle,
                  background: "#0f766e",
                  color: "#fff",
                  borderColor: "#0f766e",
                }}
              >
                + Ghi nhận hàng trả về
              </button>
            )}
          </div>

          {/* DANH SÁCH PHIẾU XUẤT */}
          <OutboundList
            vouchers={vouchers}
            permissions={activePermissions}
            onCreate={handleCreate}
            onEdit={handleEdit}
            onCancel={handleCancel}
          />

          {/* BẢNG LỊCH SỬ HÀNG TRẢ VỀ */}
          <section
            style={{
              padding: "0 20px 20px",
              background: COLORS.background,
            }}
          >
            <div style={sectionStyle}>
              <div
                style={{
                  padding: "18px 20px",
                  borderBottom: `1px solid ${COLORS.border}`,
                }}
              >
                <h3 style={headingStyle}>
                  Lịch sử hàng trả về
                </h3>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    minWidth: 880,
                    borderCollapse: "collapse",
                    textAlign: "left",
                  }}
                >
                  <thead>
                    <tr>
                      {[
                        "MÃ TRẢ",
                        "PHIẾU XUẤT",
                        "NGÀY TRẢ",
                        "VẬT TƯ",
                        "MÃ LÔ",
                        "SỐ LƯỢNG",
                        "KHO NHẬN",
                        "TÌNH TRẠNG",
                      ].map((heading) => (
                        <th key={heading} style={thStyle}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {returns.map((record) => (
                      <tr key={record.id}>
                        <td
                          style={{
                            ...tdStyle,
                            color: COLORS.blue,
                            fontWeight: 600,
                          }}
                        >
                          {record.returnCode}
                        </td>

                        <td style={tdStyle}>
                          {record.voucherCode}
                        </td>

                        <td style={tdStyle}>
                          {record.returnDate}
                        </td>

                        <td style={tdStyle}>
                          {record.materialName}
                        </td>

                        <td style={tdStyle}>
                          {record.lotCode}
                        </td>

                        <td style={tdStyle}>
                          {record.quantity} {record.unit}
                        </td>

                        <td style={tdStyle}>
                          {record.receivingWarehouse || "THUHOI"}
                        </td>

                        <td style={tdStyle}>
                          {conditionLabel(record.condition)}
                        </td>
                      </tr>
                    ))}

                    {returns.length === 0 && (
                      <tr>
                        <td
                          colSpan={8}
                          style={{
                            padding: 30,
                            textAlign: "center",
                            color: COLORS.muted,
                            fontSize: 12,
                          }}
                        >
                          Chưa có bản ghi hàng trả về.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  padding: "12px 16px",
                  color: "#71849a",
                  fontSize: 11,
                  borderTop: `1px solid ${COLORS.border}`,
                }}
              >
                Tổng cộng {returns.length} lượt trả hàng
              </div>
            </div>
          </section>

          {/* BẢNG LỊCH SỬ HỦY PHIẾU XUẤT */}
          <section
            style={{
              background: COLORS.background,
              padding: "0 20px 24px",
            }}
          >
            <div style={sectionStyle}>
              <div
                style={{
                  padding: "18px 20px",
                  borderBottom: `1px solid ${COLORS.border}`,
                }}
              >
                <h3 style={headingStyle}>
                  Lịch sử hủy phiếu xuất
                </h3>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    minWidth: 900,
                    borderCollapse: "collapse",
                    textAlign: "left",
                  }}
                >
                  <thead>
                    <tr>
                      {[
                        "MÃ PHIẾU",
                        "LÝ DO HỦY",
                        "NGƯỜI HỦY",
                        "THỜI ĐIỂM HỦY",
                        "TRẠNG THÁI",
                      ].map((heading) => (
                        <th
                          key={heading}
                          scope="col"
                          style={thStyle}
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {cancelledVouchers.map((item) => (
                      <tr key={item.id}>
                        <td
                          style={{
                            ...tdStyle,
                            color: COLORS.blue,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {item.code}
                        </td>

                        <td
                          style={{
                            ...tdStyle,
                            maxWidth: 320,
                            overflowWrap: "anywhere",
                          }}
                        >
                          {item.cancelReason || "Chưa có lý do"}
                        </td>

                        <td style={tdStyle}>
                          {item.cancelledBy || "Chưa rõ"}
                        </td>

                        <td
                          style={{
                            ...tdStyle,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {formatDateTime(item.cancelledAt)}
                        </td>

                        <td style={tdStyle}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "6px 12px",
                              background: "#fdebed",
                              color: "#c72b36",
                              borderRadius: 20,
                              fontSize: 11,
                              fontWeight: 600,
                              whiteSpace: "nowrap",
                            }}
                          >
                            ● Đã hủy
                          </span>
                        </td>
                      </tr>
                    ))}

                    {cancelledVouchers.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          style={{
                            padding: 30,
                            textAlign: "center",
                            color: COLORS.muted,
                            fontSize: 12,
                          }}
                        >
                          Chưa có phiếu xuất nào bị hủy.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  padding: "12px 16px",
                  color: "#71849a",
                  fontSize: 11,
                  borderTop: `1px solid ${COLORS.border}`,
                }}
              >
                Tổng cộng {cancelledVouchers.length} phiếu đã hủy
              </div>
            </div>
          </section>
        </>
      )}

      {/* MÀN HÌNH TẠO PHIẾU */}
      {mode === "CREATE" && (
        <OutboundCreate
          onSave={handleSave}
          onBack={handleBack}
          canConfirm={canConfirm}
        />
      )}

      {/* MÀN HÌNH SỬA PHIẾU */}
      {mode === "EDIT" && editingVoucher && (
        <OutboundCreate
          key={editingVoucher.id}
          initialVoucher={editingVoucher}
          onSave={handleSave}
          onBack={handleBack}
          canConfirm={canConfirm}
        />
      )}

      {/* MÀN HÌNH TRẢ HÀNG */}
      {mode === "RETURN" && (
        <OutboundReturn
          vouchers={vouchers}
          returns={returns}
          canCreate={canReturn}
          onSave={handleSaveReturn}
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
              <strong>{cancelTarget.code}</strong>.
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
    </div>
  );
}
