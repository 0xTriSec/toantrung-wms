import VoucherPrint02VT from "../../components/VoucherPrint02VT";
import { memo, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { Button, Modal, Space, Tabs } from "antd";
import { PrinterOutlined } from "@ant-design/icons";
import ActivityHistoryTab from "../audit-log/ActivityHistoryTab";

/**
 * Trạng thái phiếu xuất — chuẩn BE (Giai đoạn 2, P0.1).
 *
 * `DRAFT` → `APPROVED` → `CONFIRMED`; `CANCELLED` chỉ dùng cho phiếu chưa
 * ghi sổ; `REJECTED` là trạng thái Giám đốc TỪ CHỐI (kèm lý do bắt buộc).
 * Nhãn hiển thị bám đúng quy ước BA 2026-11-19:
 * Nháp / Đã duyệt / Hoàn thành / Đã hủy / Đã từ chối.
 * KHÔNG đổi status BE — chỉ đổi nhãn hiển thị của `CONFIRMED`.
 */
export type OutboundStatus =
  | "DRAFT"
  | "APPROVED"
  | "CONFIRMED"
  | "CANCELLED"
  | "REJECTED";

export interface OutboundItem {
  id?: string;
  materialCode: string;
  materialName: string;
  /** BE cho phép `null` — Giai đoạn 2 chưa quản lý lô/batch (D1-A). */
  batchId: string | null;
  quantity: number;
  unit: string;
  materialGroup?: string;
}

export interface OutboundVoucher {
  id: string;
  /** Số phiếu do BE sinh (`PX{YYYY}{seq}`), `null` nếu phiếu chưa có số. */
  code: string;
  date: string;
  createdAt?: string | null;
  /** UUID kho (BE). */
  warehouseId: string;
  /** Mã kho để hiển thị. */
  warehouse: string;
  /** UUID đối tượng nhận (BE). */
  recipientId: string | null;
  receiver: string;
  projectId: string | null;
  projectCode?: string;
  description?: string;
  status: OutboundStatus;
  createdBy: string;
  createdByName?: string | null;
  cancelReason?: string | null;
  /** Lý do Giám đốc từ chối phiếu xuất (chỉ có khi status = REJECTED). */
  rejectedReason?: string | null;
  /** Khóa lạc quan — bắt buộc gửi lại khi sửa/hủy phiếu. */
  version: number;
  items: OutboundItem[];
}

interface OutboundListProps {
  vouchers?: OutboundVoucher[];
  permissions?: string[];
  currentUserId?: string;
  currentUserName?: string;
  loading?: boolean;
  error?: string | null;
  /**
   * Id phiếu đang xử lý (duyệt / xác nhận / hủy / từ chối).
   * Dùng để KHOÁ các nút hành động của đúng dòng đó trong lúc request đang
   * bay -> chống double-click gửi 2 request (request thứ 2 luôn 409 vì phiếu
   * đã chuyển trạng thái, khiến người dùng tưởng thao tác thất bại).
   */
  busyId?: string | null;
  onRetry?: () => void;
  onCreate?: () => void;
  onEdit?: (voucher: OutboundVoucher) => void;
  onCancel?: (voucher: OutboundVoucher) => void;
  onApprove?: (voucher: OutboundVoucher) => void;
  onConfirm?: (voucher: OutboundVoucher) => void;
  /** Giám đốc từ chối phiếu — mở hộp thoại nhập lý do. */
  onReject?: (voucher: OutboundVoucher) => void;
}

const STATUS: Record<
  OutboundStatus,
  { label: string; bg: string; color: string }
> = {
  DRAFT: {
    label: "Nháp",
    bg: "#eef1f4",
    color: "#64748b",
  },
  APPROVED: {
    label: "Đã duyệt",
    bg: "#e8f2ff",
    color: "#0756a6",
  },
  CONFIRMED: {
    label: "Hoàn thành",
    bg: "#e7f6ee",
    color: "#10815b",
  },
  CANCELLED: {
    label: "Đã hủy",
    bg: "#fdebed",
    color: "#c72b36",
  },
  REJECTED: {
    label: "Đã từ chối",
    bg: "#fff1e0",
    color: "#b45309",
  },
};

const PAGE_SIZE = 8;
const blue = "#0756a6";
const border = "#dbe6f0";

const control: CSSProperties = {
  background: "white",
  border: `1px solid ${border}`,
  borderRadius: 6,
  padding: "9px 11px",
  color: "#25446a",
  fontSize: 12,
  boxSizing: "border-box",
  minHeight: 36,
};

const btn: CSSProperties = {
  ...control,
  cursor: "pointer",
  fontWeight: 600,
};

const th: CSSProperties = {
  textAlign: "left",
  fontSize: 12.5,
  color: "#2c4a63",
  fontWeight: 700,
  letterSpacing: ".2px",
  background: "linear-gradient(180deg, #f7fafd 0%, #eef4f9 100%)",
  padding: "10px 12px",
  whiteSpace: "nowrap",
  borderBottom: "1px solid #dde8f1",
};

const td: CSSProperties = {
  padding: "10px 12px",
  fontSize: 13.5,
  color: "#33475b",
  borderBottom: "1px solid #eef3f7",
  verticalAlign: "middle",
};

const localDate = (date: string) =>
  date.match(/^\d{4}-\d{2}-\d{2}$/)
    ? date.split("-").reverse().join("/")
    : date;

const number = (value: number) =>
  value.toLocaleString("vi-VN");

function OutboundList({
  vouchers = [],
  permissions = [],
  currentUserId = "",
  currentUserName = "",
  loading = false,
  error = null,
  busyId = null,
  onRetry,
  onCreate,
  onEdit,
  onCancel,
  onApprove,
  onConfirm,
  onReject,
}: OutboundListProps) {
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("ALL");
  const [group, setGroup] = useState("ALL");
  const [page, setPage] = useState(1);

  const [selected, setSelected] =
    useState<OutboundVoucher | null>(null);

  // Mỗi dòng vật tư được hiển thị riêng
  const rows = useMemo(
    () =>
      vouchers.flatMap((voucher) =>
        voucher.items.map((item, index) => ({
          id: `${voucher.id}-${index}`,
          voucher,
          item,
        }))
      ),
    [vouchers]
  );

  const groups = useMemo(
    () =>
      [
        ...new Set(
          rows.map(
            (row) =>
              row.item.materialGroup || "Chưa phân nhóm"
          )
        ),
      ].sort(),
    [rows]
  );

  // Tìm kiếm và lọc
  const filtered = useMemo(
    () =>
      rows.filter(({ voucher, item }) => {
        const query = keyword.trim().toLowerCase();

        const matchesKeyword =
          !query ||
          [
            voucher.code,
            voucher.receiver,
            voucher.projectCode || "",
            item.materialCode,
            item.materialName,
            item.batchId || "",
            voucher.warehouse,
          ].some((value) =>
            value.toLowerCase().includes(query)
          );

        return (
          matchesKeyword &&
          (status === "ALL" ||
            voucher.status === status) &&
          (group === "ALL" ||
            (item.materialGroup || "Chưa phân nhóm") ===
              group)
        );
      }),
    [rows, keyword, status, group]
  );

  const pages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE)
  );

  const current = Math.min(page, pages);

  const visible = filtered.slice(
    (current - 1) * PAGE_SIZE,
    current * PAGE_SIZE
  );

  // Thống kê KPI
  const kpis = [
    {
      label: "Dòng dữ liệu",
      value: number(rows.length),
      color: blue,
    },
    {
      label: "Kho nghiệp vụ",
      value: String(
        new Set(
          vouchers.map((voucher) => voucher.warehouse)
        ).size
      ).padStart(2, "0"),
      color: "#f59e0b",
    },
    {
      label: "Phiếu xuất",
      value: String(vouchers.length).padStart(2, "0"),
      color: "#15a16c",
    },
    {
      label: "Chờ duyệt",
      value: number(
        vouchers.filter((voucher) => voucher.status === "DRAFT")
          .length
      ),
      color: "#94a3b8",
    },
  ];

  const reset = () => {
    setKeyword("");
    setStatus("ALL");
    setGroup("ALL");
    setPage(1);
  };

  return (
    <main
      className="outbound-page"
      style={{
        padding: 0,
        background: "transparent",
        color: "#102c4a",
        fontFamily: "Arial, sans-serif",
        minHeight: "100%",
        boxSizing: "border-box",
      }}
    >
      {/* TIÊU ĐỀ */}
      <div
        className="outbound-head page-head"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div className="page-head-main">
          <h1
            className="outbound-title"
            style={{
              margin: "0 0 4px",
              fontSize: 19,
              fontWeight: 700,
            }}
          >
            Danh sách phiếu xuất kho
          </h1>

          <p
            className="outbound-subtitle"
            style={{
              margin: 0,
              color: "#47637d",
              fontSize: 13.5,
            }}
          >
            Phiếu xuất hiển thị đối tượng nhận và
            công trình; mỗi vật tư là một dòng dữ liệu.
          </p>
        </div>

        {permissions.includes("outbound:create") &&
          onCreate && (
            <button
              onClick={onCreate}
              className="outbound-btn outbound-btn-primary"
              style={{
                ...btn,
                padding: "11px 20px",
              }}
            >
              + Tạo phiếu xuất
            </button>
          )}
      </div>

      {/* 4 THẺ KPI */}
      <div
        className="outbound-kpis"
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 12,
          marginBottom: 12,
        }}
      >
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            style={{
              background: "white",
              border: `1px solid ${border}`,
              borderRadius: 6,
              padding: "15px 14px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span
              style={{
                borderLeft: `4px solid ${kpi.color}`,
                paddingLeft: 11,
                color: "#6f849b",
                fontSize: 11,
              }}
            >
              {kpi.label}
            </span>

            <strong
              style={{
                fontSize: 20,
                whiteSpace: "nowrap",
              }}
            >
              {kpi.value}
            </strong>
          </div>
        ))}
      </div>

      {/* BỘ LỌC VÀ DANH SÁCH */}
      <section
        style={{
          border: `1px solid ${border}`,
          borderRadius: 7,
          background: "white",
          overflow: "hidden",
          boxShadow: "0 3px 12px #0b376008",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 9,
            padding: 13,
            alignItems: "center",
          }}
        >
          <input
            aria-label="Tìm chứng từ, vật tư hoặc mã lô"
            placeholder="Tìm số chứng từ, mã VT, mã lô..."
            type="search"
            value={keyword}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(1);
            }}
            style={{
              ...control,
              minWidth: 0,
              flex: "1 1 270px",
            }}
          />

          <select
            aria-label="Trạng thái"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            style={{
              ...control,
              flex: "0 1 155px",
            }}
          >
            <option value="ALL">Trạng thái</option>

            {Object.entries(STATUS).map(
              ([value, item]) => (
                <option key={value} value={value}>
                  {item.label}
                </option>
              )
            )}
          </select>

          <select
            aria-label="Nhóm vật tư"
            value={group}
            onChange={(event) => {
              setGroup(event.target.value);
              setPage(1);
            }}
            style={{
              ...control,
              flex: "0 1 155px",
            }}
          >
            <option value="ALL">Nhóm vật tư</option>

            {groups.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <button onClick={reset} style={btn}>
            ⚲ Bộ lọc
          </button>
        </div>

        {loading ? (
          <div
            role="status"
            style={{
              padding: 30,
              textAlign: "center",
            }}
          >
            Đang tải dữ liệu phiếu xuất...
          </div>
        ) : error ? (
          <div
            role="alert"
            style={{
              padding: 25,
              color: "#b91c1c",
            }}
          >
            Không tải được dữ liệu: {error}

            {onRetry && (
              <button onClick={onRetry} style={btn}>
                Thử lại
              </button>
            )}
          </div>
        ) : (
          <>
            {/* BẢNG DANH SÁCH */}
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  borderCollapse: "collapse",
                  width: "100%",
                  minWidth: 1150,
                }}
              >
                <thead>
                  <tr>
                    {[
                      "NGÀY CT",
                      "SỐ CT",
                      "MÃ LÔ",
                      "MÃ VT",
                      "TÊN VẬT TƯ",
                      "SỐ LƯỢNG",
                      "KHO",
                      "MÃ CÔNG TRÌNH",
                      "ĐỐI TƯỢNG NHẬN",
                      "TRẠNG THÁI",
                      "THAO TÁC",
                    ].map((heading) => (
                      <th key={heading} style={th}>
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {visible.map(
                    ({ id, voucher, item }) => (
                      <tr key={id}>
                        <td
                          style={{
                            ...td,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {voucher.date
                            ? localDate(voucher.date)
                            : "—"}
                        </td>

                        <td
                          style={{
                            ...td,
                            color: blue,
                            fontWeight: 600,
                          }}
                        >
                          {voucher.code || "—"}
                        </td>

                        <td style={td}>
                          {item.batchId || (
                            <span
                              style={{
                                color: "#b45309",
                              }}
                            >
                              —
                            </span>
                          )}
                        </td>

                        <td style={td}>
                          {item.materialCode}
                        </td>

                        <td style={td}>
                          {item.materialName}
                        </td>

                        <td
                          style={{
                            ...td,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {number(item.quantity)}{" "}
                          {item.unit}
                        </td>

                        <td style={td}>
                          {voucher.warehouse}
                        </td>

                        <td style={td}>
                          {voucher.projectCode || "—"}
                        </td>

                        <td style={td}>
                          {voucher.receiver || "—"}
                        </td>

                        <td style={td}>
                          <span
                            style={{
                              padding: "5px 9px",
                              borderRadius: 16,
                              background:
                                STATUS[voucher.status].bg,
                              color:
                                STATUS[voucher.status].color,
                              whiteSpace: "nowrap",
                              fontSize: 11,
                              fontWeight: 600,
                            }}
                          >
                            ● {STATUS[voucher.status].label}
                          </span>
                        </td>

                        <td style={td}>
                          <div
                            style={{
                              display: "flex",
                              gap: 7,
                              whiteSpace: "nowrap",
                            }}
                          >
                            <button
                              onClick={() =>
                                setSelected(voucher)
                              }
                              style={{
                                ...btn,
                                padding: "5px 6px",
                                border: 0,
                              }}
                            >
                              Xem
                            </button>

                            {permissions.includes(
                              "outbound:create"
                            ) &&
                              voucher.status === "DRAFT" &&
                              onEdit && (
                                <button
                                  onClick={() =>
                                    onEdit(voucher)
                                  }
                                  style={{
                                    ...btn,
                                    padding: "5px 6px",
                                    border: 0,
                                  }}
                                >
                                  Sửa
                                </button>
                              )}

                            {permissions.includes(
                              "outbound:approve"
                            ) &&
                              voucher.status === "DRAFT" &&
                              onApprove && (
                                <button
                                  onClick={() =>
                                    onApprove(voucher)
                                  }
                                  disabled={busyId === voucher.id}
                                  style={{
                                    ...btn,
                                    padding: "5px 6px",
                                    border: 0,
                                    color: "#0756a6",
                                    opacity:
                                      busyId === voucher.id
                                        ? 0.55
                                        : 1,
                                    cursor:
                                      busyId === voucher.id
                                        ? "progress"
                                        : "pointer",
                                  }}
                                >
                                  {busyId === voucher.id
                                    ? "Đang duyệt..."
                                    : "Duyệt"}
                                </button>
                              )}

                            {/* Từ chối — chỉ Giám đốc (quyền outbound:reject). */}
                            {permissions.includes(
                              "outbound:reject"
                            ) &&
                              voucher.status === "DRAFT" &&
                              onReject && (
                                <button
                                  onClick={() =>
                                    onReject(voucher)
                                  }
                                  style={{
                                    ...btn,
                                    padding: "5px 6px",
                                    border: 0,
                                    color: "#b45309",
                                  }}
                                >
                                  Từ chối
                                </button>
                              )}

                            {permissions.includes(
                              "outbound:confirm"
                            ) &&
                              voucher.status === "APPROVED" &&
                              onConfirm && (
                                <button
                                  onClick={() =>
                                    onConfirm(voucher)
                                  }
                                  disabled={busyId === voucher.id}
                                  style={{
                                    ...btn,
                                    padding: "5px 6px",
                                    border: 0,
                                    color: "#10815b",
                                    opacity:
                                      busyId === voucher.id
                                        ? 0.55
                                        : 1,
                                    cursor:
                                      busyId === voucher.id
                                        ? "progress"
                                        : "pointer",
                                  }}
                                >
                                  {busyId === voucher.id
                                    ? "Đang xác nhận..."
                                    : "Xác nhận"}
                                </button>
                              )}

                            {permissions.includes(
                              "outbound:create"
                            ) &&
                              ["DRAFT", "APPROVED"].includes(
                                voucher.status
                              ) &&
                              onCancel && (
                                <button
                                  onClick={() =>
                                    onCancel(voucher)
                                  }
                                  style={{
                                    ...btn,
                                    padding: "5px 6px",
                                    border: 0,
                                    color: "#d63842",
                                  }}
                                >
                                  Hủy
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    )
                  )}

                  {visible.length === 0 && (
                    <tr>
                      <td
                        colSpan={11}
                        style={{
                          padding: 35,
                          textAlign: "center",
                          color: "#71849a",
                          fontSize: 13,
                        }}
                      >
                        Không tìm thấy dữ liệu phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* THANH THÔNG BÁO LUỒNG NGHIỆP VỤ — G2: chi hien voi vai tro duoc Sua/Huy (outbound:create). */}
            {permissions.includes("outbound:create") && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "11px 14px",
                borderTop: "1px solid #f4e4ca",
                background: "#fff8ee",
                color: "#a15d0c",
                fontSize: 11,
                lineHeight: 1.5,
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{
                  flexShrink: 0,
                }}
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>

              <span>
                Luồng nghiệp vụ: Nháp → Đã duyệt →
                Hoàn thành (ghi sổ tồn kho). Chỉ
                phiếu chưa ghi sổ mới được Sửa/Hủy;
                phiếu đã hoàn thành phải lập phiếu điều
                chỉnh. Giám đốc có thể Từ chối phiếu nháp
                kèm lý do.
              </span>
            </div>
            )}

            {/* PHÂN TRANG */}
            <footer
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "13px 14px",
                gap: 12,
                flexWrap: "wrap",
                borderTop: `1px solid ${border}`,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  color: "#72869d",
                }}
              >
                Hiển thị{" "}
                {filtered.length === 0
                  ? 0
                  : (current - 1) * PAGE_SIZE + 1}
                –
                {Math.min(
                  current * PAGE_SIZE,
                  filtered.length
                )}{" "}
                trong {filtered.length} kết quả
              </span>

              <div
                style={{
                  display: "flex",
                  gap: 5,
                }}
              >
                <button
                  aria-label="Trang trước"
                  style={{
                    ...btn,
                    padding: "8px 11px",
                  }}
                  disabled={current === 1}
                  onClick={() =>
                    setPage(current - 1)
                  }
                >
                  ‹
                </button>

                {Array.from(
                  { length: pages },
                  (_, index) => index + 1
                )
                  .filter(
                    (value) =>
                      value >= Math.max(1, current - 2) &&
                      value <= Math.min(pages, current + 2)
                  )
                  .map((value) => (
                    <button
                      key={value}
                      onClick={() => setPage(value)}
                      aria-current={
                        value === current
                          ? "page"
                          : undefined
                      }
                      style={{
                        ...btn,
                        padding: "8px 11px",
                        background:
                          value === current
                            ? blue
                            : "white",
                        color:
                          value === current
                            ? "white"
                            : blue,
                      }}
                    >
                      {value}
                    </button>
                  ))}

                <button
                  aria-label="Trang sau"
                  style={{
                    ...btn,
                    padding: "8px 11px",
                  }}
                  disabled={current === pages}
                  onClick={() =>
                    setPage(current + 1)
                  }
                >
                  ›
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {/* MODAL XEM CHI TIẾT PHIẾU — đồng bộ khung với phiếu nhập (AntD Modal + VoucherPrint02VT) */}
      <Modal
        title={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div style={{ lineHeight: 1.3 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0e3a62' }}>
                Phiếu xuất kho {selected?.code ? `· ${selected.code}` : ''}
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: '#6b879e', marginTop: 2 }}>
                Mẫu in 02-VT — ngày giờ lập và người lập tự đổ từ phiếu đã lưu
              </div>
            </div>
            <Space className="voucher-no-print">
              {selected && (
                <span style={{ padding: '5px 12px', borderRadius: 999, background: STATUS[selected.status].bg, color: STATUS[selected.status].color, fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' }}>
                  {STATUS[selected.status].label}
                </span>
              )}
              <Button size="small" icon={<PrinterOutlined />} onClick={() => window.print()}>
                In phiếu
              </Button>
            </Space>
          </div>
        }
        open={!!selected}
        onCancel={() => setSelected(null)}
        footer={null}
        width={1180}
        centered
        styles={{
          body: {
            maxHeight: '78vh',
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: 16,
            background: '#eef3f8',
          },
        }}
      >
        <style>{`
          @media print {
            body * { visibility: hidden; }
            .voucher-02vt, .voucher-02vt * { visibility: visible; }
            .voucher-02vt { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
            .voucher-no-print { display: none !important; }
          }
        `}</style>
        {!selected ? null : (
          <Tabs
            defaultActiveKey="voucher"
            items={[
              {
                key: "voucher",
                label: "Nội dung phiếu",
                children: (
          <div style={{ background: '#fff', borderRadius: 24, padding: 24, boxShadow: '0 1px 6px rgb(15 60 107 / 8%)', overflowX: 'auto' }}>
            <VoucherPrint02VT
              kind="outbound"
              documentNumber={selected.code}
              documentDate={selected.date}
              createdAt={selected.createdAt ?? selected.date}
              partyName={selected.receiver}
              warehouse={selected.warehouse}
              reason={selected.description || (selected.projectCode ? `Xuất cho công trình ${selected.projectCode}` : undefined)}
              location={selected.projectCode || undefined}
              creatorName={selected.createdByName || currentUserName || '—'}
              lines={selected.items.map((item) => ({
                materialName: item.materialName,
                materialCode: item.materialCode,
                unit: item.unit,
                quantityOrdered: item.quantity,
                quantityActual: item.quantity,
              }))}
            />
            {selected.cancelReason && (
              <div className="voucher-no-print" style={{ marginTop: 10, fontSize: 13, color: '#7a2f35', background: '#fef2f2', border: '1px solid #f3c2c6', borderRadius: 8, padding: '8px 12px' }}>
                <strong>Lý do hủy: </strong>{selected.cancelReason}
              </div>
            )}
            {selected.rejectedReason && (
              <div className="voucher-no-print" style={{ marginTop: 10, fontSize: 13, color: '#8a4a06', background: '#fff7e8', border: '1px solid #ffd591', borderRadius: 8, padding: '8px 12px' }}>
                <strong>Lý do từ chối: </strong>{selected.rejectedReason}
              </div>
            )}
          </div>
                ),
              },
              {
                key: "activity",
                label: "Lịch sử hoạt động",
                children: (
                  <div style={{ background: '#fff', borderRadius: 16, padding: 16, boxShadow: '0 1px 6px rgb(15 60 107 / 8%)' }}>
                    <ActivityHistoryTab
                      entityId={selected.id ?? ''}
                      actionGroup="outbound"
                    />
                  </div>
                ),
              },
            ]}
          />
        )}
      </Modal>
    </main>
  );
}

/**
 * Bọc `OutboundList` bằng `memo` + so sánh props theo NỘI DUNG.
 *
 * Vì sao: bảng phiếu xuất là cây DOM rất lớn (hàng chục dòng × 11 cột, mỗi
 * dòng có 4-5 nút hành động). Mỗi lần poll nền trả về mảng phiếu MỚI (dù
 * nội dung giống hệt) -> `OutboundList` re-render toàn bộ -> trình duyệt vẽ
 * lại hàng loạt DOM -> người dùng thấy giao diện "dựt dựt".
 *
 * `memo` + so sánh theo nội dung giữ cho bảng chỉ vẽ lại khi dữ liệu thật
 * sự thay đổi (thêm/sửa/duyệt/từ chối phiếu) hoặc khi bộ lọc trong bảng đổi.
 */
export default memo(OutboundList, (prev, next) => {
  if (
    prev.loading !== next.loading ||
    prev.error !== next.error ||
    prev.currentUserId !== next.currentUserId ||
    prev.currentUserName !== next.currentUserName ||
    prev.permissions !== next.permissions ||
    prev.busyId !== next.busyId
  ) {
    return false;
  }
  // Callback: so sánh theo tham chiếu (component cha dùng useCallback nên ổn định).
  if (
    prev.onRetry !== next.onRetry ||
    prev.onCreate !== next.onCreate ||
    prev.onEdit !== next.onEdit ||
    prev.onCancel !== next.onCancel ||
    prev.onApprove !== next.onApprove ||
    prev.onConfirm !== next.onConfirm ||
    prev.onReject !== next.onReject
  ) {
    return false;
  }
  // Danh sách phiếu: so sánh nội dung (id/status/version/lý do/số dòng).
  const prevVouchers = prev.vouchers ?? [];
  const nextVouchers = next.vouchers ?? [];
  if (prevVouchers.length !== nextVouchers.length) return false;
  for (let i = 0; i < prevVouchers.length; i += 1) {
    const a = prevVouchers[i];
    const b = nextVouchers[i];
    if (a === b) continue;
    if (
      a.id !== b.id ||
      a.code !== b.code ||
      a.status !== b.status ||
      a.version !== b.version ||
      a.date !== b.date ||
      a.receiver !== b.receiver ||
      a.warehouse !== b.warehouse ||
      a.projectCode !== b.projectCode ||
      a.cancelReason !== b.cancelReason ||
      a.rejectedReason !== b.rejectedReason ||
      a.items.length !== b.items.length
    ) {
      return false;
    }
    for (let j = 0; j < a.items.length; j += 1) {
      const l = a.items[j];
      const r = b.items[j];
      if (
        l.id !== r.id ||
        l.materialCode !== r.materialCode ||
        l.materialName !== r.materialName ||
        l.batchId !== r.batchId ||
        l.quantity !== r.quantity ||
        l.unit !== r.unit ||
        l.materialGroup !== r.materialGroup
      ) {
        return false;
      }
    }
  }
  return true;
});
