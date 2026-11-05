
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

export type OutboundType =
  | "PROJECT"
  | "INTERNAL"
  | "LOAN"
  | "WARRANTY"
  | "DISPLAY";

export type OutboundStatus =
  | "DRAFT"
  | "PENDING"
  | "APPROVED"
  | "COMPLETED"
  | "CANCELLED";

export interface OutboundItem {
  materialCode: string;
  materialName: string;
  lotCode: string;
  quantity: number;
  unit: string;
  materialGroup?: string;
  unitPrice?: number;
  amount?: number;
}

export interface OutboundVoucher {
  id: string;
  code: string;
  date: string;
  warehouse: string;
  type: OutboundType;
  receiver: string;
  projectCode?: string;
  productionOrderCode?: string;
  spctCode?: string;
  contractCode?: string;
  nxCode?: string;
  departmentCode?: string;
  description?: string;
  status: OutboundStatus;
  createdBy: string;
  items: OutboundItem[];
}

interface OutboundListProps {
  vouchers?: OutboundVoucher[];
  permissions?: string[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCreate?: () => void;
  onEdit?: (voucher: OutboundVoucher) => void;
  onCancel?: (voucher: OutboundVoucher) => void;
}

// Dữ liệu mẫu để kiểm tra frontend
export const demoOutboundVouchers: OutboundVoucher[] = [
  {
    id: "1",
    code: "PX-2026-001",
    date: "2026-11-01",
    warehouse: "KCTY",
    type: "PROJECT",
    receiver: "Công trình LED Quận 1",
    projectCode: "CT-001",
    status: "COMPLETED",
    createdBy: "Kế toán kho",
    items: [
      {
        materialCode: "LED-P3",
        materialName: "Module LED P3",
        lotCode: "LO-001",
        quantity: 20,
        unit: "Tấm",
        materialGroup: "Module LED",
      },
      {
        materialCode: "PSU-5V",
        materialName: "Nguồn LED 5V",
        lotCode: "LO-002",
        quantity: 10,
        unit: "Cái",
        materialGroup: "Nguồn LED",
      },
    ],
  },
  {
    id: "2",
    code: "PX-2026-002",
    date: "2026-11-02",
    warehouse: "KCTY",
    type: "INTERNAL",
    receiver: "Bộ phận kỹ thuật",
    status: "PENDING",
    createdBy: "Kế toán kho",
    items: [
      {
        materialCode: "PSU-5V",
        materialName: "Nguồn LED 5V",
        lotCode: "LO-002",
        quantity: 10,
        unit: "Cái",
        materialGroup: "Nguồn LED",
      },
    ],
  },
  {
    id: "3",
    code: "PX-2026-003",
    date: "2026-11-03",
    warehouse: "KHOTP",
    type: "WARRANTY",
    receiver: "Bộ phận bảo hành",
    status: "DRAFT",
    createdBy: "Kế toán tổng hợp",
    items: [
      {
        materialCode: "CARD-RV",
        materialName: "Card nhận tín hiệu",
        lotCode: "LO-003",
        quantity: 5,
        unit: "Cái",
        materialGroup: "Card",
      },
    ],
  },
];

const STATUS: Record<
  OutboundStatus,
  { label: string; bg: string; color: string }
> = {
  DRAFT: {
    label: "Nháp",
    bg: "#eef1f4",
    color: "#64748b",
  },
  PENDING: {
    label: "Chờ duyệt",
    bg: "#fff3e1",
    color: "#b4640a",
  },
  APPROVED: {
    label: "Đã duyệt",
    bg: "#e8f2ff",
    color: "#0756a6",
  },
  COMPLETED: {
    label: "Đã ghi nhận",
    bg: "#e7f6ee",
    color: "#10815b",
  },
  CANCELLED: {
    label: "Đã hủy",
    bg: "#fdebed",
    color: "#c72b36",
  },
};

const TYPE: Record<OutboundType, string> = {
  PROJECT: "Xuất công trình",
  INTERNAL: "Xuất nội bộ",
  LOAN: "Cho mượn",
  WARRANTY: "Bảo hành",
  DISPLAY: "Trưng bày",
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
  fontSize: 10,
  color: "#617d9b",
  fontWeight: 700,
  background: "#f6f9fc",
  padding: "12px 10px",
  whiteSpace: "nowrap",
  borderBottom: `1px solid ${border}`,
};

const td: CSSProperties = {
  padding: "13px 10px",
  fontSize: 12,
  color: "#294869",
  borderBottom: "1px solid #e9eff5",
  verticalAlign: "middle",
};

const localDate = (date: string) =>
  date.match(/^\d{4}-\d{2}-\d{2}$/)
    ? date.split("-").reverse().join("/")
    : date;

const number = (value: number) =>
  value.toLocaleString("vi-VN");

export default function OutboundList({
  vouchers = demoOutboundVouchers,
  permissions = [],
  loading = false,
  error = null,
  onRetry,
  onCreate,
  onEdit,
  onCancel,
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
            item.lotCode,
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
      label: "Loại xuất",
      value:
        String(
          new Set(
            vouchers.map((voucher) => voucher.type)
          ).size
        ).padStart(2, "0") + " loại",
      color: "#15a16c",
    },
    {
      label: "Thiếu mã lô",
      value: number(
        rows.filter(
          (row) => !row.item.lotCode?.trim()
        ).length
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
      style={{
        padding: "24px 20px",
        background: "#f3f7fb",
        color: "#102c4a",
        fontFamily: "Arial, sans-serif",
        minHeight: "100%",
        boxSizing: "border-box",
      }}
    >
      {/* TIÊU ĐỀ */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 17,
        }}
      >
        <div>
          <h1
            style={{
              margin: "0 0 7px",
              fontSize: 23,
              fontWeight: 700,
            }}
          >
            Danh sách phiếu xuất kho
          </h1>

          <p
            style={{
              margin: 0,
              color: "#70859d",
              fontSize: 12,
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
              style={{
                ...btn,
                background: blue,
                color: "white",
                padding: "11px 16px",
              }}
            >
              + Tạo phiếu xuất
            </button>
          )}
      </div>

      {/* 4 THẺ KPI */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 12,
          marginBottom: 14,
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
                          {voucher.code}
                        </td>

                        <td
                          style={{
                            ...td,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {localDate(voucher.date)}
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
                          {item.lotCode || (
                            <span
                              style={{
                                color: "#b45309",
                              }}
                            >
                              Thiếu mã lô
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
                          {voucher.receiver}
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
                              "journal:update"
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
                              "journal:cancel"
                            ) &&
                              ["DRAFT", "PENDING", "COMPLETED"].includes(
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

            {/* THANH THÔNG BÁO PHÂN QUYỀN THEO FIGMA */}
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
                Kế toán kho xác nhận phiếu nháp.
                Kế toán tổng hợp là vai trò duy nhất
                được Sửa và Hủy phiếu; khi hủy bắt
                buộc nhập lý do.
              </span>
            </div>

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

      {/* MODAL XEM CHI TIẾT PHIẾU */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết phiếu xuất"
          style={{
            position: "fixed",
            inset: 0,
            display: "grid",
            placeItems: "center",
            background: "#0007",
            zIndex: 1000,
            padding: 16,
          }}
        >
          <div
            style={{
              maxWidth: 580,
              width: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              padding: 24,
              background: "white",
              borderRadius: 12,
              boxSizing: "border-box",
            }}
          >
            <h2>
              Chi tiết phiếu {selected.code}
            </h2>

            <p>
              Ngày: {localDate(selected.date)} · Kho:{" "}
              {selected.warehouse}
            </p>

            <p>
              Loại: {TYPE[selected.type]} · Trạng thái:{" "}
              {STATUS[selected.status].label}
            </p>

            <p>
              Đối tượng nhận: {selected.receiver} ·
              Công trình: {selected.projectCode || "—"}
            </p>

            <p>
              Lệnh xuất/SX: {selected.productionOrderCode || "—"} ·
              SPCT: {selected.spctCode || "—"}
            </p>

            <p>
              Mã HĐ: {selected.contractCode || "—"} · Mã NX: {selected.nxCode || "—"} ·
              Mã BP: {selected.departmentCode || "—"}
            </p>

            <p>Diễn giải: {selected.description || "—"}</p>

            <h3>Vật tư và mã lô</h3>

            {selected.items.map((item, index) => (
              <div
                key={`${item.materialCode}-${index}`}
                style={{
                  padding: "10px 0",
                  borderBottom: `1px solid ${border}`,
                  fontSize: 13,
                }}
              >
                <strong>{item.materialName}</strong>

                <div>
                  {item.materialCode} · Lô{" "}
                  {item.lotCode || "Thiếu mã lô"} ·{" "}
                  {number(item.quantity)} {item.unit}
                  {item.unitPrice !== undefined ? ` · Đơn giá ${number(item.unitPrice)} đ · Thành tiền ${number(item.amount ?? item.quantity * item.unitPrice)} đ` : ""}
                </div>
              </div>
            ))}

            <button
              onClick={() => setSelected(null)}
              style={{
                ...btn,
                marginTop: 20,
              }}
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
