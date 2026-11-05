
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type { ProjectSite } from "./ProjectList";
import type { OutboundVoucher, OutboundReturnRecord } from "./projectSiteOutboundMock";

export interface ProjectRecovery {
  id: string;
  projectCode: string;
  recoveryCode: string;
  date: string;
  materialCode: string;
  materialName: string;
  lotCode: string;
  warehouse: "THUHOI" | "KCTY" | "KHOTP";
  quantity: number;
  unit: string;
}

interface ProjectDetailProps {
  project: ProjectSite;
  vouchers?: OutboundVoucher[];
  returns?: OutboundReturnRecord[];
  recoveries?: ProjectRecovery[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onBack?: () => void;
}

type Tab = "ISSUED" | "RETURNED" | "RECOVERED";

const BLUE = "#0756a6";
const BORDER = "#dbe5ef";
const MUTED = "#64748b";

const cardStyle: CSSProperties = {
  background: "#fff",
  border: `1px solid ${BORDER}`,
  borderRadius: 8,
  padding: 20,
};

const thStyle: CSSProperties = {
  padding: "12px 13px",
  textAlign: "left",
  background: "#f5f8fc",
  color: "#607e9a",
  fontSize: 11,
  borderBottom: `1px solid ${BORDER}`,
  whiteSpace: "nowrap",
};

const tdStyle: CSSProperties = {
  padding: "14px 13px",
  borderBottom: "1px solid #e9eef5",
  color: "#355575",
  fontSize: 12,
};

const buttonStyle: CSSProperties = {
  padding: "10px 14px",
  border: `1px solid ${BORDER}`,
  borderRadius: 7,
  background: "#fff",
  color: BLUE,
  fontWeight: 600,
  fontSize: 12,
  cursor: "pointer",
};

function formatDate(date?: string): string {
  if (!date) return "—";

  const parts = date.slice(0, 10).split("-");

  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : date;
}

function formatNumber(value: number): string {
  return value.toLocaleString("vi-VN");
}

function getStatusLabel(status: ProjectSite["status"]) {
  const labels = {
    PLANNED: "Chưa triển khai",
    IN_PROGRESS: "Đang thi công",
    COMPLETED: "Hoàn thành",
    CANCELLED: "Đã hủy",
  };

  return labels[status];
}

function getStatusStyle(
  status: ProjectSite["status"]
): CSSProperties {
  switch (status) {
    case "IN_PROGRESS":
      return {
        background: "#eff6ff",
        color: "#1d4ed8",
      };
    case "COMPLETED":
      return {
        background: "#dcfce7",
        color: "#15803d",
      };
    case "CANCELLED":
      return {
        background: "#fee2e2",
        color: "#b91c1c",
      };
    default:
      return {
        background: "#f1f5f9",
        color: "#475569",
      };
  }
}

function InfoField({
  label,
  value,
}: {
  label: string;
  value?: string | number;
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          color: MUTED,
          fontSize: 11,
          marginBottom: 7,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontWeight: 600,
          fontSize: 13,
          color: "#294869",
          overflowWrap: "anywhere",
        }}
      >
        {value === undefined || value === ""
          ? "—"
          : value}
      </div>
    </div>
  );
}

function EmptyTable({
  message,
  columns,
}: {
  message: string;
  columns: number;
}) {
  return (
    <tr>
      <td
        colSpan={columns}
        style={{
          padding: 35,
          color: MUTED,
          fontSize: 13,
          textAlign: "center",
        }}
      >
        {message}
      </td>
    </tr>
  );
}

export default function ProjectDetail({
  project,
  vouchers = [],
  returns = [],
  recoveries = [],
  loading = false,
  error = null,
  onRetry,
  onBack,
}: ProjectDetailProps) {
  const [activeTab, setActiveTab] = useState<Tab>("ISSUED");

  // Chỉ tính phiếu xuất công trình đã hoàn tất.
  const projectVouchers = useMemo(
    () =>
      vouchers.filter(
        (voucher) =>
          voucher.type === "PROJECT" &&
          voucher.projectCode === project.code &&
          voucher.status === "COMPLETED"
      ),
    [vouchers, project.code]
  );

  // Mỗi vật tư trong một phiếu xuất là một dòng.
  const issuedItems = useMemo(
    () =>
      projectVouchers.flatMap((voucher) =>
        voucher.items.map((item, index) => ({
          id: `${voucher.id}-${index}`,
          voucherId: voucher.id,
          voucherCode: voucher.code,
          date: voucher.date,
          warehouse: voucher.warehouse,
          materialCode: item.materialCode,
          materialName: item.materialName,
          lotCode: item.lotCode,
          quantity: item.quantity,
          unit: item.unit,
        }))
      ),
    [projectVouchers]
  );

  const projectVoucherIds = useMemo(
    () => new Set(projectVouchers.map((v) => v.id)),
    [projectVouchers]
  );

  // Chỉ lấy hàng trả thuộc phiếu xuất của công trình.
  const projectReturns = useMemo(
    () =>
      returns.filter(
        (record) =>
          record.projectCode === project.code &&
          projectVoucherIds.has(record.voucherId)
      ),
    [returns, project.code, projectVoucherIds]
  );

  const projectRecoveries = useMemo(
    () =>
      recoveries.filter(
        (record) => record.projectCode === project.code
      ),
    [recoveries, project.code]
  );

  const tabItems = [
    {
      key: "ISSUED" as Tab,
      label: "Vật tư đã xuất",
      count: issuedItems.length,
    },
    {
      key: "RETURNED" as Tab,
      label: "Vật tư trả lại",
      count: projectReturns.length,
    },
    {
      key: "RECOVERED" as Tab,
      label: "Vật tư thu hồi",
      count: projectRecoveries.length,
    },
  ];

  return (
    <main
      style={{
        background: "#f3f7fb",
        padding: "24px 20px",
        minHeight: "100%",
        color: "#102c4a",
        fontFamily: "Arial, sans-serif",
        boxSizing: "border-box",
      }}
    >
      {/* ĐẦU TRANG */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
          marginBottom: 20,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              color: MUTED,
              marginBottom: 8,
            }}
          >
            Công trình / {project.code}
          </div>

          <h1
            style={{
              fontSize: 23,
              margin: "0 0 8px",
              textAlign: "left",
            }}
          >
            Chi tiết công trình
          </h1>

          <p
            style={{
              color: MUTED,
              fontSize: 12,
              margin: 0,
            }}
          >
            Thông tin công trình và lịch sử vật tư
          </p>
        </div>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={buttonStyle}
          >
            ← Quay lại danh sách
          </button>
        )}
      </header>

      {loading ? (
        <section role="status" style={cardStyle}>
          Đang tải thông tin công trình...
        </section>
      ) : error ? (
        <section
          role="alert"
          style={{
            ...cardStyle,
            color: "#b91c1c",
            background: "#fff7f7",
          }}
        >
          <strong>Không thể tải chi tiết công trình.</strong>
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
        </section>
      ) : (
        <>
          {/* THÔNG TIN CƠ BẢN */}
          <section
            style={{
              ...cardStyle,
              marginBottom: 18,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                paddingBottom: 16,
                borderBottom: `1px solid ${BORDER}`,
                marginBottom: 18,
              }}
            >
              <div>
                <h2
                  style={{
                    fontSize: 17,
                    margin: "0 0 6px",
                    color: "#102c4a",
                  }}
                >
                  {project.name}
                </h2>

                <span
                  style={{
                    fontSize: 12,
                    color: BLUE,
                    fontWeight: 600,
                  }}
                >
                  {project.code}
                </span>
              </div>

              <span
                style={{
                  ...getStatusStyle(project.status),
                  padding: "8px 12px",
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {getStatusLabel(project.status)}
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(190px, 1fr))",
                columnGap: 24,
                rowGap: 23,
              }}
            >
              <InfoField
                label="Mã công trình"
                value={project.code}
              />

              <InfoField
                label="Khách hàng"
                value={project.customer}
              />

              <InfoField
                label="Số hợp đồng / Báo giá"
                value={project.contractCode}
              />

              <InfoField
                label="Đối tượng nhận lệnh xuất"
                value={project.recipient}
              />

              <InfoField
                label="Người phụ trách"
                value={project.manager}
              />

              <InfoField
                label="Địa điểm thi công"
                value={project.address}
              />

              <InfoField
                label="Ngày bắt đầu"
                value={formatDate(project.startDate)}
              />

              <InfoField
                label="Ngày kết thúc"
                value={formatDate(project.endDate)}
              />
            </div>

            {project.description && (
              <div
                style={{
                  marginTop: 20,
                  paddingTop: 16,
                  borderTop: `1px solid ${BORDER}`,
                }}
              >
                <InfoField
                  label="Mô tả công trình"
                  value={project.description}
                />
              </div>
            )}
          </section>

          {/* SỐ LIỆU TỔNG QUAN */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(165px, 1fr))",
              gap: 13,
              marginBottom: 18,
            }}
          >
            {[
              {
                label: "Phiếu xuất hoàn tất",
                value: projectVouchers.length,
                color: BLUE,
              },
              {
                label: "Dòng vật tư đã xuất",
                value: issuedItems.length,
                color: "#0e7490",
              },
              {
                label: "Lượt trả lại",
                value: projectReturns.length,
                color: "#15803d",
              },
              {
                label: "Lượt thu hồi",
                value: projectRecoveries.length,
                color: "#b45309",
              },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  ...cardStyle,
                  padding: 16,
                  borderTop: `3px solid ${item.color}`,
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    color: MUTED,
                    marginBottom: 10,
                  }}
                >
                  {item.label}
                </div>
                <div
                  style={{
                    fontSize: 24,
                    fontWeight: 700,
                    color: item.color,
                  }}
                >
                  {formatNumber(item.value)}
                </div>
              </div>
            ))}
          </div>

          {/* CÁC TAB VẬT TƯ */}
          <section
            style={{
              background: "#fff",
              border: `1px solid ${BORDER}`,
              borderRadius: 8,
              overflow: "hidden",
            }}
          >
            <div
              role="tablist"
              aria-label="Lịch sử vật tư công trình"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 4,
                padding: "12px 15px 0",
                borderBottom: `1px solid ${BORDER}`,
              }}
            >
              {tabItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === item.key}
                  onClick={() => setActiveTab(item.key)}
                  style={{
                    padding: "12px 15px",
                    border: "none",
                    borderBottom:
                      activeTab === item.key
                        ? `3px solid ${BLUE}`
                        : "3px solid transparent",
                    background: "transparent",
                    color:
                      activeTab === item.key
                        ? BLUE
                        : MUTED,
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {item.label} ({item.count})
                </button>
              ))}
            </div>

            <div
              role="tabpanel"
              aria-label={
                tabItems.find(
                  (item) => item.key === activeTab
                )?.label
              }
              style={{ overflowX: "auto" }}
            >
              {/* YÊU CẦU 3: VẬT TƯ ĐÃ XUẤT */}
              {activeTab === "ISSUED" && (
                <table
                  style={{
                    width: "100%",
                    minWidth: 850,
                    borderCollapse: "collapse",
                  }}
                >
                  <thead>
                    <tr>
                      {[
                        "PHIẾU XUẤT",
                        "NGÀY XUẤT",
                        "MÃ VẬT TƯ",
                        "TÊN VẬT TƯ",
                        "MÃ LÔ",
                        "SỐ LƯỢNG",
                        "KHO XUẤT",
                      ].map((heading) => (
                        <th key={heading} style={thStyle}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {issuedItems.map((item) => (
                      <tr key={item.id}>
                        <td
                          style={{
                            ...tdStyle,
                            color: BLUE,
                            fontWeight: 600,
                          }}
                        >
                          {item.voucherCode}
                        </td>

                        <td style={tdStyle}>
                          {formatDate(item.date)}
                        </td>

                        <td style={tdStyle}>
                          {item.materialCode}
                        </td>

                        <td style={tdStyle}>
                          {item.materialName}
                        </td>

                        <td style={tdStyle}>
                          {item.lotCode}
                        </td>

                        <td style={tdStyle}>
                          {formatNumber(item.quantity)}{" "}
                          {item.unit}
                        </td>

                        <td style={tdStyle}>
                          {item.warehouse}
                        </td>
                      </tr>
                    ))}

                    {issuedItems.length === 0 && (
                      <EmptyTable
                        columns={7}
                        message="Chưa có vật tư xuất kho hoàn tất cho công trình này."
                      />
                    )}
                  </tbody>
                </table>
              )}

              {/* YÊU CẦU 4: VẬT TƯ TRẢ LẠI */}
              {activeTab === "RETURNED" && (
                <table
                  style={{
                    width: "100%",
                    minWidth: 830,
                    borderCollapse: "collapse",
                  }}
                >
                  <thead>
                    <tr>
                      {[
                        "MÃ PHIẾU TRẢ",
                        "NGÀY TRẢ",
                        "MÃ VẬT TƯ",
                        "TÊN VẬT TƯ",
                        "MÃ LÔ",
                        "KHO NHẬN",
                        "SỐ LƯỢNG TRẢ",
                        "LÝ DO",
                      ].map((heading) => (
                        <th key={heading} style={thStyle}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {projectReturns.map((record) => (
                      <tr key={record.id}>
                        <td
                          style={{
                            ...tdStyle,
                            color: BLUE,
                            fontWeight: 600,
                          }}
                        >
                          {record.returnCode}
                        </td>

                        <td style={tdStyle}>
                          {formatDate(record.returnDate)}
                        </td>

                        <td style={tdStyle}>
                          {record.materialCode}
                        </td>

                        <td style={tdStyle}>
                          {record.materialName}
                        </td>

                        <td style={tdStyle}>
                          {record.lotCode}
                        </td>

                        <td style={tdStyle}>
                          {record.receivingWarehouse || "—"}
                        </td>

                        <td style={tdStyle}>
                          {formatNumber(record.quantity)}{" "}
                          {record.unit}
                        </td>

                        <td style={tdStyle}>{record.reason || "—"}</td>
                      </tr>
                    ))}

                    {projectReturns.length === 0 && (
                      <EmptyTable
                        columns={8}
                        message="Chưa có bản ghi vật tư trả lại cho công trình này."
                      />
                    )}
                  </tbody>
                </table>
              )}

              {/* YÊU CẦU 5: VẬT TƯ THU HỒI */}
              {activeTab === "RECOVERED" && (
                <table
                  style={{
                    width: "100%",
                    minWidth: 830,
                    borderCollapse: "collapse",
                  }}
                >
                  <thead>
                    <tr>
                      {[
                        "MÃ PHIẾU THU HỒI",
                        "NGÀY THU HỒI",
                        "MÃ VẬT TƯ",
                        "TÊN VẬT TƯ",
                        "MÃ LÔ",
                        "KHO NHẬN",
                        "SỐ LƯỢNG THU HỒI",
                      ].map((heading) => (
                        <th key={heading} style={thStyle}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {projectRecoveries.map((record) => (
                      <tr key={record.id}>
                        <td
                          style={{
                            ...tdStyle,
                            color: BLUE,
                            fontWeight: 600,
                          }}
                        >
                          {record.recoveryCode}
                        </td>

                        <td style={tdStyle}>
                          {formatDate(record.date)}
                        </td>

                        <td style={tdStyle}>
                          {record.materialCode}
                        </td>

                        <td style={tdStyle}>
                          {record.materialName}
                        </td>

                        <td style={tdStyle}>
                          {record.lotCode}
                        </td>

                        <td style={tdStyle}>
                          {record.warehouse}
                        </td>

                        <td style={tdStyle}>
                          {formatNumber(record.quantity)}{" "}
                          {record.unit}
                        </td>
                      </tr>
                    ))}

                    {projectRecoveries.length === 0 && (
                      <EmptyTable
                        columns={7}
                        message="Chưa có dữ liệu thu hồi cho công trình này."
                      />
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <p
            style={{
              fontSize: 11,
              color: MUTED,
              marginTop: 15,
            }}
          >
            Dữ liệu vật tư đã xuất được lấy từ phiếu xuất
            công trình có trạng thái Hoàn tất. Dữ liệu
            trả lại và thu hồi lấy từ các bản ghi tương ứng. Hàng trả
            được đồng bộ sang sổ tồn kiểm thử theo kho tiếp nhận.
          </p>
        </>
      )}
    </main>
  );
}
