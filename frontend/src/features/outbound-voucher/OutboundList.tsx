import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

/**
 * Trạng thái phiếu xuất — chuẩn BE (Giai đoạn 2, P0.1).
 *
 * `DRAFT` → `APPROVED` → `CONFIRMED`; `CANCELLED` chỉ dùng cho phiếu chưa
 * ghi sổ. Nhãn hiển thị bám đúng quy ước BA 2026-11-19:
 * Nháp / Đã duyệt / Hoàn thành / Đã hủy.
 * KHÔNG đổi status BE — chỉ đổi nhãn hiển thị của `CONFIRMED`.
 */
export type OutboundStatus =
  | "DRAFT"
  | "APPROVED"
  | "CONFIRMED"
  | "CANCELLED";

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
  cancelReason?: string | null;
  /** Khóa lạc quan — bắt buộc gửi lại khi sửa/hủy phiếu. */
  version: number;
  items: OutboundItem[];
}

interface OutboundListProps {
  vouchers?: OutboundVoucher[];
  permissions?: string[];
  currentUserId?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCreate?: () => void;
  onEdit?: (voucher: OutboundVoucher) => void;
  onCancel?: (voucher: OutboundVoucher) => void;
  onApprove?: (voucher: OutboundVoucher) => void;
  onConfirm?: (voucher: OutboundVoucher) => void;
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

export default function OutboundList({
  vouchers = [],
  permissions = [],
  currentUserId = "",
  loading = false,
  error = null,
  onRetry,
  onCreate,
  onEdit,
  onCancel,
  onApprove,
  onConfirm,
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
                      "SỐ CT",
                      "NGÀY CT",
                      "MÃ VT",
                      "TÊN VẬT TƯ",
                      "SỐ LƯỢNG",
                      "MÃ LÔ",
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
                            color: blue,
                            fontWeight: 600,
                          }}
                        >
                          {voucher.code || "—"}
                        </td>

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
                                  style={{
                                    ...btn,
                                    padding: "5px 6px",
                                    border: 0,
                                    color: "#0756a6",
                                  }}
                                >
                                  Duyệt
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
                                  style={{
                                    ...btn,
                                    padding: "5px 6px",
                                    border: 0,
                                    color: "#10815b",
                                  }}
                                >
                                  Xác nhận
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
                chỉnh.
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

      {/* MODAL XEM CHI TIẾT PHIẾU — chỉ giao diện, không đụng API */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết phiếu xuất"
          style={{
            position: 'fixed',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'rgb(8 25 45 / 55%)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 1000,
            padding: 16,
          }}
          onClick={() => setSelected(null)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              maxWidth: 640,
              width: '100%',
              maxHeight: '85vh',
              overflowY: 'auto',
              padding: 0,
              background: '#ffffff',
              border: '1px solid rgb(255 255 255 / 60%)',
              borderRadius: 18,
              boxShadow:
                '0 28px 72px rgb(6 30 55 / 35%), inset 0 1px 0 #fff',
              boxSizing: 'border-box',
              fontFamily:
                "'Be Vietnam Pro', Inter, 'Segoe UI', system-ui, -apple-system, Arial, sans-serif",
              WebkitFontSmoothing: 'antialiased',
              textRendering: 'optimizeLegibility',
            }}
          >
            <div
              style={{
                padding: '14px 24px 13px',
                background:
                  'linear-gradient(180deg, #ffffff 0%, #f1f6fb 100%)',
                borderBottom: '1px solid #e2ecf4',
                borderRadius: '18px 18px 0 0',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: 3,
                  background:
                    'linear-gradient(90deg, #0e5aa8 0%, #46b5e8 55%, #9fd7f2 100%)',
                  opacity: 0.75,
                  pointerEvents: 'none',
                }}
              />
              <div
                style={{
                  fontSize: 17.5,
                  fontWeight: 800,
                  color: '#0e3a62',
                  letterSpacing: 0.1,
                  lineHeight: 1.4,
                  overflowWrap: 'anywhere',
                }}
              >
                Chi tiết phiếu {selected.code || '—'}
              </div>
              <div
                style={{
                  marginTop: 3,
                  fontSize: 13,
                  fontWeight: 500,
                  color: '#6b879e',
                  lineHeight: 1.6,
                }}
              >
                Ngày {selected.date ? localDate(selected.date) : '—'}
                {'   •   '}Kho {selected.warehouse || '—'}
              </div>
            </div>

            <div style={{ padding: '18px 22px 10px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    background: '#f7fbfe',
                    border: '1px solid #e0ebf4',
                    borderRadius: 12,
                    padding: '12px 14px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#47637d',
                      marginBottom: 6,
                      lineHeight: 1.5,
                    }}
                  >
                    Trạng thái
                  </div>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '5px 12px',
                      borderRadius: 999,
                      background: STATUS[selected.status].bg,
                      color: STATUS[selected.status].color,
                      fontSize: 13,
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                      lineHeight: 1.5,
                    }}
                  >
                    {STATUS[selected.status].label}
                  </span>
                </div>
                <div
                  style={{
                    background: '#f7fbfe',
                    border: '1px solid #e0ebf4',
                    borderRadius: 12,
                    padding: '12px 14px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#47637d',
                      marginBottom: 6,
                      lineHeight: 1.5,
                    }}
                  >
                    Đối tượng nhận
                  </div>
                  <div
                    style={{
                      fontSize: 14.5,
                      fontWeight: 750,
                      color: '#0f2d4a',
                      lineHeight: 1.65,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {selected.receiver || '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: '#f7fbfe',
                    border: '1px solid #e0ebf4',
                    borderRadius: 12,
                    padding: '12px 14px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#47637d',
                      marginBottom: 6,
                      lineHeight: 1.5,
                    }}
                  >
                    Công trình
                  </div>
                  <div
                    style={{
                      fontSize: 14.5,
                      fontWeight: 700,
                      color: '#0f2d4a',
                      lineHeight: 1.65,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {selected.projectCode || '—'}
                  </div>
                </div>
                <div
                  style={{
                    background: '#f7fbfe',
                    border: '1px solid #e0ebf4',
                    borderRadius: 12,
                    padding: '12px 14px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#47637d',
                      marginBottom: 6,
                      lineHeight: 1.5,
                    }}
                  >
                    Kho xuất
                  </div>
                  <div
                    style={{
                      fontSize: 14.5,
                      fontWeight: 700,
                      color: '#0f2d4a',
                      lineHeight: 1.65,
                    }}
                  >
                    {selected.warehouse || '—'}
                  </div>
                </div>
              </div>

              {selected.description && (
                <div
                  style={{
                    marginTop: 12,
                    fontSize: 14,
                    lineHeight: 1.65,
                    color: '#243d55',
                    background: '#fff',
                    border: '1px solid #e0ebf4',
                    borderRadius: 12,
                    padding: '11px 14px',
                    overflowWrap: 'anywhere',
                  }}
                >
                  <span style={{ fontWeight: 800, color: '#0e3a62' }}>
                    Diễn giải:{' '}
                  </span>
                  {selected.description}
                </div>
              )}

              {selected.cancelReason && (
                <div
                  style={{
                    marginTop: 10,
                    fontSize: 14,
                    lineHeight: 1.65,
                    color: '#7a2f35',
                    background: '#fef2f2',
                    border: '1px solid #f3c2c6',
                    borderRadius: 12,
                    padding: '11px 14px',
                    overflowWrap: 'anywhere',
                  }}
                >
                  <span style={{ fontWeight: 800 }}>Lý do hủy: </span>
                  {selected.cancelReason}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  margin: '20px 0 10px',
                }}
              >
                <span
                  style={{
                    width: 4,
                    height: 22,
                    borderRadius: 4,
                    background:
                      'linear-gradient(180deg, #0c4ca3, #35a3dd)',
                    flex: 'none',
                  }}
                />
                <h3
                  style={{
                    margin: 0,
                    fontSize: 16.5,
                    fontWeight: 800,
                    color: '#0e3a62',
                    letterSpacing: 0.1,
                    lineHeight: 1.4,
                  }}
                >
                  Vật tư ({selected.items.length})
                </h3>
              </div>

              <div
                style={{
                  border: '1px solid #e0ebf4',
                  borderRadius: 12,
                  overflow: 'hidden',
                  background: '#fff',
                }}
              >
                {selected.items.map((item, index) => (
                  <div
                    key={`${item.materialCode}-${index}`}
                    style={{
                      padding: '12px 14px',
                      borderBottom:
                        index === selected.items.length - 1
                          ? 'none'
                          : '1px solid #edf2f7',
                      background:
                        index % 2 === 1 ? '#f8fcfe' : '#fff',
                      fontSize: 14,
                      lineHeight: 1.65,
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 750,
                        color: '#0f2d4a',
                        overflowWrap: 'anywhere',
                        letterSpacing: 0.05,
                      }}
                    >
                      {item.materialName || item.materialCode}
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        color: '#5b7a93',
                        fontSize: 13.5,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {item.materialCode} &nbsp;·&nbsp; Lô{' '}
                      {item.batchId || '—'} &nbsp;·&nbsp;{' '}
                      <strong style={{ color: '#0f2d4a' }}>
                        {number(item.quantity)} {item.unit}
                      </strong>
                    </div>
                  </div>
                ))}
                {selected.items.length === 0 && (
                  <div
                    style={{
                      padding: 16,
                      textAlign: 'center',
                      color: '#71849a',
                      fontSize: 13,
                    }}
                  >
                    Phiếu chưa có vật tư
                  </div>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  padding: '16px 0 14px',
                }}
              >
                <button
                  onClick={() => setSelected(null)}
                  className="outbound-btn outbound-btn-primary"
                  style={{
                    ...btn,
                    padding: '11px 28px',
                    minWidth: 120,
                  }}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
