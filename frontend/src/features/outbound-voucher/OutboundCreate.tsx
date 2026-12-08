import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

import { isQuantityAllowed, quantityErrorMessage } from "../quantity-type";
import type { OutboundVoucher } from "./OutboundList";
import {
  fetchReuseSuggestions,
  toOutboundLines,
  type ReuseSuggestion,
} from "./reuseSuggestions";

/**
 * Form phiếu xuất — chuẩn BE (Giai đoạn 2, P0.1).
 *
 * Quy tắc nghiệp vụ áp dụng:
 * - Giai đoạn 2 (D1-A) **không** quản lý lô/batch: `batchId` để trống.
 * - Không có màn hình "Trả vật tư" riêng: hàng thu hồi nhập vào kho `THUHOI`
 *   bằng chính phiếu nhập kho.
 * - Phiếu chỉ tồn tại ở trạng thái Nháp khi lưu; duyệt và xác nhận thực hiện
 *   ở màn hình danh sách theo đúng vai trò.
 */

export interface OutboundWarehouseOption {
  id: string;
  code: string;
  name: string;
}

export interface OutboundMaterialOption {
  code: string;
  name: string;
  unit: string;
  category: string;
  /**
   * H1 (BA 2026-12-06): loại số lượng — 'INTEGER' (mặc định) | 'DECIMAL'.
   * Dùng để chặn nhập số thập phân cho vật tư nguyên dương ngay ở UI.
   */
  quantityType?: 'INTEGER' | 'DECIMAL';
}

export interface OutboundRecipientOption {
  id: string;
  code: string;
  name: string;
}

export interface OutboundProjectOption {
  id: string;
  code: string;
  name: string;
}

export interface OutboundLineInput {
  materialCode: string;
  quantity: string;
}

export interface OutboundFormValues {
  recipientId: string;
  issueDate: string;
  warehouseId: string;
  projectId?: string;
  lines: OutboundLineInput[];
}

interface OutboundCreateProps {
  warehouses: OutboundWarehouseOption[];
  materials: OutboundMaterialOption[];
  recipients: OutboundRecipientOption[];
  projects: OutboundProjectOption[];
  /** Phiếu đang sửa — chỉ trạng thái Nháp mới sửa được. */
  initialVoucher?: OutboundVoucher | null;
  onSave: (values: OutboundFormValues) => void | Promise<void>;
  onBack?: () => void;
}

const COLORS = {
  blue: "#0756a6",
  dark: "#102c4a",
  muted: "#64748b",
  border: "#dbe5ef",
  background: "#f3f7fb",
  red: "#dc2626",
  green: "#15803d",
};

const inputStyle: CSSProperties = {
  width: "100%",
  padding: "11px 12px",
  border: `1px solid ${COLORS.border}`,
  borderRadius: 7,
  color: COLORS.dark,
  background: "#fff",
  boxSizing: "border-box",
  fontSize: 13,
  minHeight: 41,
};

const labelStyle: CSSProperties = {
  display: "block",
  marginBottom: 7,
  fontSize: 12,
  fontWeight: 600,
  color: "#294869",
};

const cardStyle: CSSProperties = {
  background: "#fff",
  padding: 20,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 9,
  marginBottom: 18,
};

const buttonStyle: CSSProperties = {
  padding: "10px 16px",
  border: `1px solid ${COLORS.border}`,
  borderRadius: 7,
  background: "#fff",
  color: COLORS.blue,
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 13,
};

function getToday(): string {
  const now = new Date();

  return new Date(
    now.getTime() - now.getTimezoneOffset() * 60000
  )
    .toISOString()
    .slice(0, 10);
}

/** BE nhận số lượng dạng chuỗi Decimal(18,3), tối đa 3 chữ số thập phân. */
export function toQuantityString(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  return value.toFixed(3).replace(/\.?0+$/, "") || "0";
}

export default function OutboundCreate({
  warehouses,
  materials,
  recipients,
  projects,
  initialVoucher,
  onSave,
  onBack,
}: OutboundCreateProps) {
  const isEditing = Boolean(initialVoucher);

  const [warehouseId, setWarehouseId] = useState(
    initialVoucher?.warehouseId ?? warehouses[0]?.id ?? ""
  );

  const [recipientId, setRecipientId] = useState(
    initialVoucher?.recipientId ?? ""
  );

  const [projectId, setProjectId] = useState(
    initialVoucher?.projectId ?? ""
  );

  const [date, setDate] = useState(
    initialVoucher?.date || getToday()
  );

  const [lines, setLines] = useState<OutboundLineInput[]>(() => {
    if (initialVoucher?.items.length) {
      return initialVoucher.items.map((item) => ({
        materialCode: item.materialCode,
        quantity: toQuantityString(item.quantity),
      }));
    }
    return [{ materialCode: "", quantity: "1" }];
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  // H4 (BA 2026-12-06, câu 15): "Dùng hàng thu hồi" — mở bảng chọn vật tư
  // thu hồi đủ điều kiện tái sử dụng (tình trạng `usable`).
  const [reusePanelOpen, setReusePanelOpen] = useState(false);
  const [reuseItems, setReuseItems] = useState<ReuseSuggestion[]>([]);
  const [reuseLoading, setReuseLoading] = useState(false);
  const [reuseError, setReuseError] = useState("");
  const [reuseSelected, setReuseSelected] = useState<string[]>([]);

  const openReusePanel = async () => {
    setReusePanelOpen(true);
    setReuseError("");
    setReuseLoading(true);
    try {
      const items = await fetchReuseSuggestions({ pageSize: 100 });
      setReuseItems(items);
      // Mặc định chọn hết — người dùng bỏ bớt được.
      setReuseSelected(items.map((item) => item.materialCode));
    } catch (error) {
      setReuseItems([]);
      setReuseSelected([]);
      setReuseError(
        error instanceof Error
          ? error.message
          : "Không tải được danh sách hàng thu hồi."
      );
    } finally {
      setReuseLoading(false);
    }
  };

  const toggleReuseItem = (materialCode: string) => {
    setReuseSelected((current) =>
      current.includes(materialCode)
        ? current.filter((code) => code !== materialCode)
        : [...current, materialCode]
    );
  };

  const applyReuseSelection = () => {
    const chosen = reuseItems.filter((item) =>
      reuseSelected.includes(item.materialCode)
    );
    const nextLines = toOutboundLines(chosen);
    if (!nextLines.length) {
      setReuseError("Chưa chọn vật tư nào để dùng.");
      return;
    }
    // Kho xuất = kho thu hồi (nơi đang có hàng) — BA chốt tạo PHIẾU XUẤT RIÊNG
    // từ kho thu hồi, không đổi cấu trúc phiếu hiện có.
    const recoveryWarehouse = warehouses.find(
      (item) => item.code.toUpperCase() === "THUHOI"
    );
    if (recoveryWarehouse) setWarehouseId(recoveryWarehouse.id);
    setLines(nextLines);
    setReusePanelOpen(false);
    setReuseError("");
    setMessage(
      `Đã điền ${nextLines.length} dòng từ hàng thu hồi. Kiểm tra lại số lượng trước khi lưu nháp.`
    );
  };

  useEffect(() => {
    if (!warehouseId && warehouses.length) {
      setWarehouseId(warehouses[0].id);
    }
  }, [warehouseId, warehouses]);

  const materialMap = useMemo(
    () => new Map(materials.map((item) => [item.code, item])),
    [materials]
  );

  const selectedWarehouse = useMemo(
    () =>
      warehouses.find((item) => item.id === warehouseId),
    [warehouses, warehouseId]
  );

  const selectedProject = useMemo(
    () => projects.find((item) => item.id === projectId),
    [projects, projectId]
  );

  const updateLine = (
    index: number,
    changes: Partial<OutboundLineInput>
  ) => {
    setLines((current) =>
      current.map((line, position) =>
        position === index ? { ...line, ...changes } : line
      )
    );
    setMessage("");
  };

  const addLine = () => {
    setLines((current) => [
      ...current,
      { materialCode: "", quantity: "1" },
    ]);
  };

  const removeLine = (index: number) => {
    setLines((current) =>
      current.length <= 1
        ? [{ materialCode: "", quantity: "1" }]
        : current.filter((_, position) => position !== index)
    );
  };

  const lineError = (line: OutboundLineInput): string => {
    if (!line.materialCode) return "Chưa chọn vật tư";
    const material = materialMap.get(line.materialCode);
    if (!material) return "Vật tư không còn trong danh mục";
    const quantity = Number(line.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0)
      return "Số lượng phải lớn hơn 0";
    if (!/^\d{1,15}(\.\d{1,3})?$/.test(line.quantity.trim()))
      return "Số lượng tối đa 3 chữ số thập phân";
    // H1 (BA 2026-12-06): vật tư nguyên dương không được xuất bằng số thập phân.
    if (!isQuantityAllowed(quantity, material.quantityType))
      return quantityErrorMessage(material.quantityType);
    return "";
  };

  const hasInvalidLines =
    lines.length === 0 ||
    lines.some((line) => Boolean(lineError(line)));

  const totalQuantity = lines.reduce(
    (sum, line) => sum + (Number(line.quantity) || 0),
    0
  );

  const handleSubmit = async () => {
    if (saving) return;

    setMessage("");

    if (!date) {
      setMessage("Vui lòng chọn ngày xuất.");
      return;
    }

    if (!warehouseId) {
      setMessage("Vui lòng chọn kho xuất.");
      return;
    }

    if (!recipientId) {
      setMessage("Vui lòng chọn đối tượng nhận.");
      return;
    }

    if (hasInvalidLines) {
      setMessage(
        "Danh sách vật tư chưa hợp lệ. Kiểm tra vật tư và số lượng."
      );
      return;
    }

    if (!onSave) {
      setMessage("Chưa kết nối hàm lưu phiếu.");
      return;
    }

    setSaving(true);

    try {
      await onSave({
        recipientId,
        issueDate: date,
        warehouseId,
        projectId: projectId || undefined,
        lines: lines.map((line) => ({
          materialCode: line.materialCode,
          // Giai đoạn 2 (D1-A): chưa quản lý lô/batch.
          quantity: line.quantity.trim(),
        })),
      });
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Không thể lưu phiếu xuất."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <main
      style={{
        padding: "24px 20px",
        background: COLORS.background,
        minHeight: "100vh",
        color: COLORS.dark,
        fontFamily: "Arial, sans-serif",
      }}
    >
      {/* HEADER */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 24,
              margin: "0 0 7px",
            }}
          >
            {isEditing
              ? "Chỉnh sửa phiếu xuất kho"
              : "Tạo phiếu xuất kho"}
          </h1>

          <p
            style={{
              color: COLORS.muted,
              margin: 0,
              fontSize: 12,
            }}
          >
            Phiếu lưu ở trạng thái Nháp; duyệt và xác nhận (ghi sổ tồn kho)
            thực hiện ở màn hình danh sách theo đúng vai trò.
          </p>
        </div>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={buttonStyle}
          >
            ← Quay lại
          </button>
        )}
      </header>

      {/* THÔNG TIN PHIẾU */}
      <section style={cardStyle}>
        <h2
          style={{
            fontSize: 17,
            margin: "0 0 18px",
            paddingBottom: 12,
            borderBottom: `1px solid ${COLORS.border}`,
          }}
        >
          Thông tin phiếu xuất
        </h2>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 18,
          }}
        >
          <div>
            <label style={labelStyle}>
              Ngày xuất *
            </label>

            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>
              Kho xuất *
            </label>

            <select
              aria-label="Kho xuất"
              value={warehouseId}
              onChange={(e) => {
                setWarehouseId(e.target.value);
                setMessage("");
              }}
              style={inputStyle}
            >
              <option value="">
                -- Chọn kho --
              </option>

              {warehouses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} - {item.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={labelStyle}>
              Đối tượng nhận *
            </label>

            <select
              aria-label="Đối tượng nhận"
              value={recipientId}
              onChange={(e) => {
                setRecipientId(e.target.value);
                setMessage("");
              }}
              style={inputStyle}
            >
              <option value="">
                -- Chọn đối tượng nhận --
              </option>

              {recipients.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} - {item.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={labelStyle}>
              Công trình
            </label>

            <select
              aria-label="Công trình"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setMessage("");
              }}
              style={inputStyle}
            >
              <option value="">
                -- Không thuộc công trình --
              </option>

              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} - {item.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedProject && (
          <div
            style={{
              marginTop: 16,
              padding: 13,
              background: "#eff6ff",
              border: "1px solid #bfdbfe",
              borderRadius: 7,
              fontSize: 12,
              color: "#1d4ed8",
            }}
          >
            <strong>
              {selectedProject.code} - {selectedProject.name}
            </strong>
          </div>
        )}

        {selectedWarehouse && (
          <div
            style={{
              marginTop: 16,
              fontSize: 12,
              color: COLORS.muted,
            }}
          >
            Kho xuất: <strong>{selectedWarehouse.code}</strong> ·{" "}
            {selectedWarehouse.name}
          </div>
        )}
      </section>

      {/* DANH SÁCH VẬT TƯ */}
      <section style={cardStyle}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 18,
          }}
        >
          <h2
            style={{
              fontSize: 17,
              margin: 0,
            }}
          >
            Danh sách vật tư xuất
          </h2>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {/*
              H4 (BA 2026-12-06, câu 15): "Dùng hàng thu hồi" — mở bảng chọn
              vật tư thu hồi tình trạng `usable` để điền sẵn dòng phiếu xuất.
              Người dùng CÓ THỂ bỏ qua (nút không chặn luồng tạo phiếu bình thường).
            */}
            <button
              type="button"
              onClick={openReusePanel}
              disabled={isEditing}
              title={
                isEditing
                  ? "Chỉ dùng được khi tạo phiếu mới"
                  : "Điền dòng từ vật tư thu hồi đủ điều kiện dùng lại"
              }
              style={{
                ...buttonStyle,
                color: COLORS.green,
                borderColor: "#86efac",
                background: "#f0fdf4",
              }}
            >
              ♻ Dùng hàng thu hồi
            </button>

            <button
              type="button"
              onClick={addLine}
              style={{
                ...buttonStyle,
                color: COLORS.blue,
              }}
            >
              + Thêm vật tư
            </button>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 820,
              borderCollapse: "collapse",
              textAlign: "left",
            }}
          >
            <thead style={{ background: "#f4f8fc" }}>
              <tr>
                {[
                  "STT",
                  "VẬT TƯ",
                  "ĐƠN VỊ TÍNH",
                  "SỐ LƯỢNG XUẤT",
                  "TRẠNG THÁI",
                  "THAO TÁC",
                ].map((heading) => (
                  <th
                    key={heading}
                    style={{
                      padding: 12,
                      color: "#58728d",
                      fontSize: 11,
                      textAlign: "left",
                      borderBottom: `1px solid ${COLORS.border}`,
                    }}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {lines.map((line, index) => {
                const material = materialMap.get(line.materialCode);
                const error = lineError(line);

                return (
                  <tr
                    key={index}
                    style={{
                      borderBottom: "1px solid #e9eff5",
                    }}
                  >
                    <td style={{ padding: 10 }}>
                      {index + 1}
                    </td>

                    <td style={{ padding: 10 }}>
                      <select
                        aria-label="Chọn vật tư"
                        value={line.materialCode}
                        onChange={(e) =>
                          updateLine(index, {
                            materialCode: e.target.value,
                          })
                        }
                        style={inputStyle}
                      >
                        <option value="">
                          -- Chọn vật tư --
                        </option>

                        {materials.map((item) => (
                          <option
                            key={item.code}
                            value={item.code}
                          >
                            {item.name} ({item.code})
                          </option>
                        ))}
                      </select>
                    </td>

                    <td style={{ padding: 10 }}>
                      {material?.unit ?? "—"}
                    </td>

                    <td style={{ padding: 10 }}>
                      <input
                        aria-label="Số lượng xuất"
                        type="number"
                        min={0.001}
                        step="any"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(index, {
                            quantity: e.target.value,
                          })
                        }
                        style={{
                          ...inputStyle,
                          width: 140,
                        }}
                      />
                    </td>

                    <td
                      style={{
                        padding: 10,
                        fontSize: 12,
                        color: error
                          ? COLORS.red
                          : COLORS.green,
                      }}
                    >
                      {error || "✓ Hợp lệ"}
                    </td>

                    <td style={{ padding: 10 }}>
                      <button
                        type="button"
                        onClick={() =>
                          removeLine(index)
                        }
                        style={{
                          ...buttonStyle,
                          color: COLORS.red,
                        }}
                      >
                        Xóa
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {hasInvalidLines && (
          <div
            role="alert"
            style={{
              marginTop: 16,
              padding: 13,
              background: "#fff1f2",
              border: "1px solid #fecdd3",
              borderRadius: 7,
              color: "#b91c1c",
              fontSize: 12,
            }}
          >
            ⚠ Có vật tư chưa hợp lệ. Kiểm tra vật tư và số lượng.
          </div>
        )}

        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            marginTop: 18,
          }}
        >
          <div
            style={{
              padding: 13,
              background: "#eff6ff",
              borderRadius: 7,
              fontSize: 12,
              flex: "1 1 180px",
            }}
          >
            <div>Số dòng vật tư</div>
            <strong
              style={{
                fontSize: 20,
                color: COLORS.blue,
              }}
            >
              {lines.length}
            </strong>
          </div>

          <div
            style={{
              padding: 13,
              background: "#f0fdf4",
              borderRadius: 7,
              fontSize: 12,
              flex: "1 1 180px",
            }}
          >
            <div>Tổng số lượng xuất</div>
            <strong
              style={{
                fontSize: 20,
                color: COLORS.green,
              }}
            >
              {totalQuantity.toLocaleString("vi-VN")}
            </strong>
            <div style={{ fontSize: 11 }}>
              Có thể gồm nhiều đơn vị tính
            </div>
          </div>
        </div>
      </section>

      {/* THÔNG BÁO VÀ THAO TÁC */}
      {message && (
        <div
          role="alert"
          style={{
            padding: 14,
            border: "1px solid #fed7aa",
            background: "#fff7ed",
            color: "#9a3412",
            borderRadius: 7,
            marginBottom: 18,
            fontSize: 13,
          }}
        >
          {message}
        </div>
      )}

      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          padding: 16,
          background: "#fff",
          border: `1px solid ${COLORS.border}`,
          borderRadius: 8,
        }}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={saving}
            style={buttonStyle}
          >
            Hủy thao tác
          </button>
        )}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={saving || hasInvalidLines}
          style={{
            ...buttonStyle,
            background: COLORS.blue,
            borderColor: COLORS.blue,
            color: "#fff",
          }}
        >
          {saving
            ? "Đang lưu..."
            : isEditing
              ? "Lưu thay đổi"
              : "Lưu nháp"}
        </button>
      </div>

      {/* H4 (BA 2026-12-06, câu 15): BẢNG CHỌN HÀNG THU HỒI ĐỦ ĐIỀU KIỆN TÁI SỬ DỤNG */}
      {reusePanelOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1600,
            background: "rgba(15,23,42,0.55)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setReusePanelOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reuse-panel-title"
            style={{
              background: "#fff",
              width: "100%",
              maxWidth: 760,
              maxHeight: "86vh",
              display: "flex",
              flexDirection: "column",
              borderRadius: 12,
              boxShadow: "0 20px 50px #0003",
              overflow: "hidden",
              color: COLORS.dark,
            }}
          >
            <div
              style={{
                padding: "16px 20px",
                borderBottom: `1px solid ${COLORS.border}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <h2
                  id="reuse-panel-title"
                  style={{ fontSize: 17, margin: "0 0 4px" }}
                >
                  ♻ Dùng hàng thu hồi
                </h2>
                <div style={{ fontSize: 12, color: "#58728d" }}>
                  Chỉ hiển thị vật tư có tình trạng{" "}
                  <strong>usable</strong> (đủ điều kiện tái sử dụng). Bỏ chọn
                  mã không cần dùng.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReusePanelOpen(false)}
                aria-label="Đóng"
                style={{
                  ...buttonStyle,
                  background: "#fff",
                  borderColor: COLORS.border,
                  color: "#58728d",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "12px 20px", overflow: "auto", flex: 1 }}>
              {reuseError && (
                <div
                  role="alert"
                  style={{
                    padding: 11,
                    marginBottom: 12,
                    border: "1px solid #fecaca",
                    background: "#fef2f2",
                    color: "#b91c1c",
                    borderRadius: 7,
                    fontSize: 13,
                  }}
                >
                  {reuseError}
                </div>
              )}

              {reuseLoading && (
                <div style={{ padding: 20, textAlign: "center", color: "#58728d" }}>
                  Đang tải danh sách hàng thu hồi...
                </div>
              )}

              {!reuseLoading && !reuseItems.length && !reuseError && (
                <div style={{ padding: 20, textAlign: "center", color: "#58728d" }}>
                  Không có vật tư thu hồi nào đủ điều kiện tái sử dụng.
                </div>
              )}

              {!reuseLoading && reuseItems.length > 0 && (
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th
                        style={{
                          padding: 9,
                          textAlign: "left",
                          fontSize: 11,
                          color: "#58728d",
                          borderBottom: `1px solid ${COLORS.border}`,
                        }}
                      >
                        CHỌN
                      </th>
                      <th
                        style={{
                          padding: 9,
                          textAlign: "left",
                          fontSize: 11,
                          color: "#58728d",
                          borderBottom: `1px solid ${COLORS.border}`,
                        }}
                      >
                        MÃ VẬT TƯ
                      </th>
                      <th
                        style={{
                          padding: 9,
                          textAlign: "left",
                          fontSize: 11,
                          color: "#58728d",
                          borderBottom: `1px solid ${COLORS.border}`,
                        }}
                      >
                        TÊN
                      </th>
                      <th
                        style={{
                          padding: 9,
                          textAlign: "right",
                          fontSize: 11,
                          color: "#58728d",
                          borderBottom: `1px solid ${COLORS.border}`,
                        }}
                      >
                        TỒN THU HỒI
                      </th>
                      <th
                        style={{
                          padding: 9,
                          textAlign: "left",
                          fontSize: 11,
                          color: "#58728d",
                          borderBottom: `1px solid ${COLORS.border}`,
                        }}
                      >
                        KHO THU HỒI
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {reuseItems.map((item) => (
                      <tr
                        key={item.materialCode}
                        style={{ borderBottom: "1px solid #e9eff5" }}
                      >
                        <td style={{ padding: 9 }}>
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${item.materialCode}`}
                            checked={reuseSelected.includes(item.materialCode)}
                            onChange={() => toggleReuseItem(item.materialCode)}
                          />
                        </td>
                        <td style={{ padding: 9, fontSize: 12, fontWeight: 700 }}>
                          {item.materialCode}
                        </td>
                        <td style={{ padding: 9, fontSize: 12 }}>{item.materialName ?? "—"}</td>
                        <td
                          style={{
                            padding: 9,
                            fontSize: 12,
                            textAlign: "right",
                            fontWeight: 700,
                          }}
                        >
                          {item.quantity}
                        </td>
                        <td style={{ padding: 9, fontSize: 12 }}>{item.warehouseCode ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div
              style={{
                padding: "12px 20px",
                borderTop: `1px solid ${COLORS.border}`,
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
              }}
            >
              <button
                type="button"
                onClick={() => setReusePanelOpen(false)}
                style={buttonStyle}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={applyReuseSelection}
                disabled={reuseLoading || reuseSelected.length === 0}
                style={{
                  ...buttonStyle,
                  background: COLORS.green,
                  borderColor: COLORS.green,
                  color: "#fff",
                }}
              >
                Điền vào phiếu ({reuseSelected.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
