
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type { ProjectSite } from "./ProjectList";
import type { ProjectRecovery } from "./ProjectDetail";

import type { OutboundVoucher } from "../outbound-voucher/OutboundList";
import type { OutboundReturnRecord } from "../outbound-voucher/OutboundReturn";

type TraceType = "ISSUED" | "RETURNED" | "RECOVERED";

interface TraceRow {
  id: string;
  date: string;
  documentCode: string;
  projectCode: string;
  projectName: string;
  warehouse: string;
  materialCode: string;
  materialName: string;
  lotCode: string;
  quantity: number;
  unit: string;
  type: TraceType;
}

interface ProjectTraceProps {
  projects: ProjectSite[];
  vouchers: OutboundVoucher[];
  returns: OutboundReturnRecord[];
  recoveries: ProjectRecovery[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onBack?: () => void;
  onViewProject?: (project: ProjectSite) => void;
}

const BLUE = "#0756a6";
const BORDER = "#dbe5ef";
const MUTED = "#64748b";
const PAGE_SIZE = 10;

const TYPE_LABELS: Record<TraceType, string> = {
  ISSUED: "Đã xuất",
  RETURNED: "Trả lại",
  RECOVERED: "Thu hồi",
};

const TYPE_STYLES: Record<TraceType, CSSProperties> = {
  ISSUED: {
    background: "#e8f2ff",
    color: "#0756a6",
  },
  RETURNED: {
    background: "#e6f7ef",
    color: "#087c53",
  },
  RECOVERED: {
    background: "#fff3e1",
    color: "#b4640a",
  },
};

const inputStyle: CSSProperties = {
  padding: "10px 12px",
  border: `1px solid ${BORDER}`,
  background: "#fff",
  borderRadius: 7,
  color: "#294869",
  fontSize: 12,
  minHeight: 39,
  boxSizing: "border-box",
};

const buttonStyle: CSSProperties = {
  padding: "9px 13px",
  background: "#fff",
  border: `1px solid ${BORDER}`,
  borderRadius: 7,
  color: BLUE,
  fontWeight: 600,
  fontSize: 12,
  cursor: "pointer",
};

const thStyle: CSSProperties = {
  padding: "13px 11px",
  textAlign: "left",
  background: "#f5f8fc",
  color: "#607e9a",
  fontSize: 11,
  fontWeight: 700,
  borderBottom: `1px solid ${BORDER}`,
  whiteSpace: "nowrap",
};

const tdStyle: CSSProperties = {
  padding: "13px 11px",
  borderBottom: "1px solid #e9eef5",
  color: "#355575",
  fontSize: 12,
  verticalAlign: "middle",
};

function formatDate(value: string): string {
  if (!value) return "—";

  const parts = value.slice(0, 10).split("-");

  if (parts.length !== 3) {
    return value;
  }

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatNumber(value: number): string {
  return value.toLocaleString("vi-VN");
}

export default function ProjectTrace({
  projects,
  vouchers,
  returns,
  recoveries,
  loading = false,
  error = null,
  onRetry,
  onBack,
  onViewProject,
}: ProjectTraceProps) {
  const [keyword, setKeyword] = useState("");
  const [warehouse, setWarehouse] = useState("ALL");
  const [year, setYear] = useState("ALL");
  const [type, setType] = useState("ALL");
  const [page, setPage] = useState(1);

  // ===================================================
  // 1. TỔNG HỢP DỮ LIỆU TRUY VẾT THEO CÔNG TRÌNH
  // ===================================================

  const traceRows = useMemo<TraceRow[]>(() => {
    const projectMap = new Map(
      projects.map((project) => [
        project.code,
        project,
      ])
    );

    // Chỉ sử dụng phiếu xuất theo công trình
    // đã hoàn tất.
    const completedVouchers = vouchers.filter(
      (voucher) =>
        voucher.type === "PROJECT" &&
        voucher.status === "COMPLETED" &&
        Boolean(voucher.projectCode)
    );

    const voucherMap = new Map(
      completedVouchers.map((voucher) => [
        voucher.id,
        voucher,
      ])
    );

    // 1A. Vật tư đã xuất
    const issuedRows: TraceRow[] =
      completedVouchers.flatMap((voucher) => {
        const projectCode =
          voucher.projectCode ?? "";

        const project = projectMap.get(
          projectCode
        );

        return voucher.items.map(
          (item, index): TraceRow => ({
            id: `ISSUED-${voucher.id}-${index}`,
            date: voucher.date,
            documentCode: voucher.code,
            projectCode,
            projectName:
              project?.name ?? projectCode,
            warehouse: voucher.warehouse,
            materialCode: item.materialCode,
            materialName: item.materialName,
            lotCode: item.lotCode,
            quantity: item.quantity,
            unit: item.unit,
            type: "ISSUED",
          })
        );
      });

    // 1B. Vật tư trả lại
    // Chỉ nhận bản ghi liên kết với phiếu xuất
    // đã hoàn tất của cùng công trình.
    const returnedRows: TraceRow[] =
      returns.flatMap((record) => {
        const original = voucherMap.get(
          record.voucherId
        );

        if (
          !original ||
          original.projectCode !==
            record.projectCode
        ) {
          return [];
        }

        const projectCode =
          original.projectCode ?? "";

        const project = projectMap.get(
          projectCode
        );

        return [
          {
            id: `RETURNED-${record.id}`,
            date: record.returnDate,
            documentCode: record.returnCode,
            projectCode,
            projectName:
              project?.name ?? projectCode,
            // Đây là kho xuất ban đầu.
            // Chưa có kho tiếp nhận hàng trả.
            warehouse: original.warehouse,
            materialCode:
              record.materialCode,
            materialName:
              record.materialName,
            lotCode: record.lotCode,
            quantity: record.quantity,
            unit: record.unit,
            type: "RETURNED" as const,
          },
        ];
      });

    // 1C. Vật tư thu hồi
    const recoveredRows: TraceRow[] =
      recoveries.map((record) => {
        const project = projectMap.get(
          record.projectCode
        );

        return {
          id: `RECOVERED-${record.id}`,
          date: record.date,
          documentCode:
            record.recoveryCode,
          projectCode:
            record.projectCode,
          projectName:
            project?.name ??
            record.projectCode,
          // ProjectRecovery hiện chưa có
          // trường kho thu hồi.
          warehouse: "Chưa xác định",
          materialCode:
            record.materialCode,
          materialName:
            record.materialName,
          lotCode: record.lotCode,
          quantity: record.quantity,
          unit: record.unit,
          type: "RECOVERED" as const,
        };
      });

    // Gộp các nghiệp vụ và sắp xếp mới nhất.
    return [
      ...issuedRows,
      ...returnedRows,
      ...recoveredRows,
    ].sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.documentCode.localeCompare(
          a.documentCode
        )
    );
  }, [
    projects,
    vouchers,
    returns,
    recoveries,
  ]);

  // ===================================================
  // 2. DANH SÁCH KHO VÀ NĂM ĐỂ LỌC
  // ===================================================

  const warehouses = useMemo(
    () =>
      Array.from(
        new Set(
          traceRows.map(
            (row) => row.warehouse
          )
        )
      ).sort(),
    [traceRows]
  );

  const years = useMemo(
    () =>
      Array.from(
        new Set(
          traceRows
            .map((row) =>
              row.date.slice(0, 4)
            )
            .filter(Boolean)
        )
      ).sort((a, b) =>
        b.localeCompare(a)
      ),
    [traceRows]
  );

  // ===================================================
  // 3. TÌM KIẾM VÀ LỌC DỮ LIỆU
  // ===================================================

  const filteredRows = useMemo(() => {
    const query = keyword
      .trim()
      .toLowerCase();

    return traceRows.filter((row) => {
      const searchableValues = [
        row.documentCode,
        row.materialCode,
        row.materialName,
        row.lotCode,
        row.projectCode,
        row.projectName,
      ];

      const matchesKeyword =
        !query ||
        searchableValues.some(
          (value) =>
            value
              .toLowerCase()
              .includes(query)
        );

      const matchesWarehouse =
        warehouse === "ALL" ||
        row.warehouse === warehouse;

      const matchesYear =
        year === "ALL" ||
        row.date.startsWith(year);

      const matchesType =
        type === "ALL" ||
        row.type === type;

      return (
        matchesKeyword &&
        matchesWarehouse &&
        matchesYear &&
        matchesType
      );
    });
  }, [
    traceRows,
    keyword,
    warehouse,
    year,
    type,
  ]);

  // ===================================================
  // 4. PHÂN TRANG
  // ===================================================

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredRows.length / PAGE_SIZE
    )
  );

  const currentPage = Math.min(
    page,
    totalPages
  );

  const visibleRows = filteredRows.slice(
    (currentPage - 1) *
      PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const firstResult =
    filteredRows.length === 0
      ? 0
      : (currentPage - 1) *
          PAGE_SIZE +
        1;

  const lastResult = Math.min(
    currentPage * PAGE_SIZE,
    filteredRows.length
  );

  const resetFilters = () => {
    setKeyword("");
    setWarehouse("ALL");
    setYear("ALL");
    setType("ALL");
    setPage(1);
  };

  const findProject = (
    projectCode: string
  ) =>
    projects.find(
      (project) =>
        project.code === projectCode
    );

  // ===================================================
  // 5. GIAO DIỆN
  // ===================================================

  return (
    <main
      style={{
        padding: "24px 20px",
        minHeight: "100%",
        background: "#f3f7fb",
        fontFamily:
          "Arial, sans-serif",
        color: "#102c4a",
        boxSizing: "border-box",
      }}
    >
      {/* TIÊU ĐỀ */}
      <header
        style={{
          display: "flex",
          justifyContent:
            "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 23,
              margin: "0 0 7px",
              textAlign: "left",
            }}
          >
            Truy vết vật tư theo
            công trình
          </h1>

          <p
            style={{
              margin: 0,
              color: MUTED,
              fontSize: 12,
            }}
          >
            Theo dõi vật tư, mã lô,
            phiếu xuất, trả lại và
            thu hồi theo công trình.
          </p>
        </div>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={buttonStyle}
          >
            ← Danh sách công trình
          </button>
        )}
      </header>

      {/* KHUNG BẢNG */}
      <section
        style={{
          background: "#fff",
          border: `1px solid ${BORDER}`,
          borderRadius: 8,
          overflow: "hidden",
          boxShadow:
            "0 3px 12px #0b376008",
        }}
      >
        {/* BỘ LỌC */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 9,
            padding: 14,
            alignItems: "center",
          }}
        >
          <input
            type="search"
            aria-label="Tìm kiếm truy vết"
            value={keyword}
            onChange={(event) => {
              setKeyword(
                event.target.value
              );
              setPage(1);
            }}
            placeholder="Tìm mã vật tư, mã lô, công trình..."
            style={{
              ...inputStyle,
              flex: "1 1 250px",
              minWidth: 0,
            }}
          />

          <select
            aria-label="Lọc theo năm"
            value={year}
            onChange={(event) => {
              setYear(
                event.target.value
              );
              setPage(1);
            }}
            style={{
              ...inputStyle,
              flex: "0 1 120px",
            }}
          >
            <option value="ALL">
              Tất cả năm
            </option>

            {years.map((value) => (
              <option
                key={value}
                value={value}
              >
                {value}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo kho"
            value={warehouse}
            onChange={(event) => {
              setWarehouse(
                event.target.value
              );
              setPage(1);
            }}
            style={{
              ...inputStyle,
              flex: "0 1 155px",
            }}
          >
            <option value="ALL">
              Tất cả kho
            </option>

            {warehouses.map(
              (value) => (
                <option
                  key={value}
                  value={value}
                >
                  {value}
                </option>
              )
            )}
          </select>

          <select
            aria-label="Lọc theo nghiệp vụ"
            value={type}
            onChange={(event) => {
              setType(
                event.target.value
              );
              setPage(1);
            }}
            style={{
              ...inputStyle,
              flex: "0 1 150px",
            }}
          >
            <option value="ALL">
              Tất cả nghiệp vụ
            </option>

            {Object.entries(
              TYPE_LABELS
            ).map(
              ([value, label]) => (
                <option
                  key={value}
                  value={value}
                >
                  {label}
                </option>
              )
            )}
          </select>

          <button
            type="button"
            onClick={resetFilters}
            style={buttonStyle}
          >
            ↺ Bộ lọc
          </button>
        </div>

        {/* LOADING */}
        {loading ? (
          <div
            role="status"
            style={{
              padding: 40,
              textAlign: "center",
              color: MUTED,
            }}
          >
            Đang tải lịch sử
            truy vết vật tư...
          </div>
        ) : error ? (
          /* ERROR */
          <div
            role="alert"
            style={{
              padding: 24,
              background: "#fff1f2",
              color: "#b91c1c",
              fontSize: 13,
            }}
          >
            <strong>
              Không thể tải dữ liệu
              truy vết.
            </strong>

            <p>{error}</p>

            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                style={buttonStyle}
              >
                Thử lại
              </button>
            )}
          </div>
        ) : (
          <>
            {/* BẢNG TRUY VẾT */}
            <div
              style={{
                overflowX: "auto",
              }}
            >
              <table
                style={{
                  width: "100%",
                  minWidth: 1190,
                  borderCollapse:
                    "collapse",
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr>
                    {[
                      "NGÀY",
                      "MÃ CHỨNG TỪ",
                      "MÃ VẬT TƯ",
                      "TÊN VẬT TƯ",
                      "MÃ LÔ",
                      "SỐ LƯỢNG",
                      "KHO",
                      "CÔNG TRÌNH",
                      "NGHIỆP VỤ",
                      "CHI TIẾT",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={thStyle}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {visibleRows.map(
                    (row) => {
                      const project =
                        findProject(
                          row.projectCode
                        );

                      return (
                        <tr key={row.id}>
                          <td
                            style={
                              tdStyle
                            }
                          >
                            {formatDate(
                              row.date
                            )}
                          </td>

                          <td
                            style={{
                              ...tdStyle,
                              color: BLUE,
                              fontWeight: 600,
                            }}
                          >
                            {
                              row.documentCode
                            }
                          </td>

                          <td
                            style={
                              tdStyle
                            }
                          >
                            {
                              row.materialCode
                            }
                          </td>

                          <td
                            style={
                              tdStyle
                            }
                          >
                            {
                              row.materialName
                            }
                          </td>

                          <td
                            style={
                              tdStyle
                            }
                          >
                            {row.lotCode ||
                              "—"}
                          </td>

                          <td
                            style={{
                              ...tdStyle,
                              whiteSpace:
                                "nowrap",
                            }}
                          >
                            {formatNumber(
                              row.quantity
                            )}{" "}
                            {row.unit}
                          </td>

                          <td
                            style={
                              tdStyle
                            }
                          >
                            {
                              row.warehouse
                            }
                          </td>

                          <td
                            style={
                              tdStyle
                            }
                          >
                            <div
                              style={{
                                fontWeight:
                                  600,
                              }}
                            >
                              {
                                row.projectCode
                              }
                            </div>

                            <div
                              style={{
                                fontSize:
                                  11,
                                marginTop:
                                  4,
                                color:
                                  MUTED,
                              }}
                            >
                              {
                                row.projectName
                              }
                            </div>
                          </td>

                          <td
                            style={
                              tdStyle
                            }
                          >
                            <span
                              style={{
                                ...TYPE_STYLES[
                                  row.type
                                ],
                                display:
                                  "inline-block",
                                padding:
                                  "6px 9px",
                                borderRadius:
                                  20,
                                fontWeight:
                                  600,
                                fontSize:
                                  11,
                                whiteSpace:
                                  "nowrap",
                              }}
                            >
                              {
                                TYPE_LABELS[
                                  row.type
                                ]
                              }
                            </span>
                          </td>

                          <td
                            style={
                              tdStyle
                            }
                          >
                            <button
                              type="button"
                              disabled={
                                !project ||
                                !onViewProject
                              }
                              onClick={() => {
                                if (
                                  project
                                ) {
                                  onViewProject?.(
                                    project
                                  );
                                }
                              }}
                              style={{
                                ...buttonStyle,
                                padding:
                                  "6px 9px",
                                opacity:
                                  project &&
                                  onViewProject
                                    ? 1
                                    : 0.5,
                                cursor:
                                  project &&
                                  onViewProject
                                    ? "pointer"
                                    : "not-allowed",
                              }}
                            >
                              Xem công
                              trình
                            </button>
                          </td>
                        </tr>
                      );
                    }
                  )}

                  {/* EMPTY STATE */}
                  {visibleRows.length ===
                    0 && (
                    <tr>
                      <td
                        colSpan={10}
                        style={{
                          padding: 36,
                          textAlign:
                            "center",
                          color: MUTED,
                          fontSize: 13,
                        }}
                      >
                        Không có dữ liệu
                        truy vết phù hợp
                        với bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* PHÂN TRANG */}
            <footer
              style={{
                display: "flex",
                justifyContent:
                  "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
                padding:
                  "13px 14px",
                borderTop:
                  `1px solid ${BORDER}`,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  color: MUTED,
                }}
              >
                Hiển thị{" "}
                {firstResult}–
                {lastResult} trong{" "}
                {filteredRows.length}{" "}
                dòng
              </span>

              <div
                style={{
                  display: "flex",
                  gap: 7,
                }}
              >
                <button
                  type="button"
                  disabled={
                    currentPage === 1
                  }
                  style={buttonStyle}
                  onClick={() =>
                    setPage(
                      currentPage - 1
                    )
                  }
                >
                  ‹
                </button>

                <span
                  style={{
                    ...buttonStyle,
                    background: BLUE,
                    borderColor: BLUE,
                    color: "#fff",
                    display:
                      "inline-flex",
                    alignItems:
                      "center",
                  }}
                >
                  {currentPage}
                </span>

                <button
                  type="button"
                  disabled={
                    currentPage ===
                    totalPages
                  }
                  style={buttonStyle}
                  onClick={() =>
                    setPage(
                      currentPage + 1
                    )
                  }
                >
                  ›
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      <p
        style={{
          marginTop: 15,
          fontSize: 11,
          color: MUTED,
          lineHeight: 1.7,
        }}
      >
        Dữ liệu truy vết được tổng hợp
        từ phiếu xuất công trình đã
        hoàn tất, hàng trả lại và
        vật tư thu hồi. Các thông tin
        demo chưa cập nhật tồn kho
        thực tế.
      </p>
    </main>
  );
}
