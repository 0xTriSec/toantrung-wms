
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

export type ProjectStatus =
  | "PLANNED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export interface ProjectSite {
  id: string;
  code: string;
  name: string;
  customer: string;
  address: string;
  manager: string;
  startDate: string;
  endDate?: string;
  status: ProjectStatus;
  description?: string;

  // Các trường bổ sung theo Figma
  contractCode?: string;
  recipient?: string;
  outboundCount?: number;
  lastOutboundDate?: string;
  materialGroups?: string[];
}

interface ProjectListProps {
  projects?: ProjectSite[];
  loading?: boolean;
  error?: string | null;
  onViewDetail?: (project: ProjectSite) => void;
  onAddProject?: () => void;
  onEditProject?: (project: ProjectSite) => void;
  onDeleteProject?: (project: ProjectSite) => void;
  onRetry?: () => void;
}

export const demoProjects: ProjectSite[] = [
  {
    id: "1",
    code: "CT-001",
    name: "Thi công màn hình LED Quận 1",
    customer: "Công ty ABC",
    address: "Quận 1, TP.HCM",
    manager: "Nguyễn Văn A",
    startDate: "2026-10-01",
    endDate: "2026-12-15",
    status: "IN_PROGRESS",
    contractCode: "HD-LED-001",
    recipient: "Tổ điện - B00916",
    outboundCount: 1,
    lastOutboundDate: "2026-11-01",
    materialGroups: ["Module LED", "Nguồn LED"],
    description: "Lắp đặt hệ thống màn hình LED",
  },
  {
    id: "2",
    code: "CT-002",
    name: "Lắp đặt màn hình LED Bình Thạnh",
    customer: "Công ty XYZ",
    address: "Bình Thạnh, TP.HCM",
    manager: "Trần Văn B",
    startDate: "2026-09-10",
    endDate: "2026-10-30",
    status: "COMPLETED",
    contractCode: "HD-LED-002",
    recipient: "Tổ thi công mạng - B00807",
    outboundCount: 2,
    lastOutboundDate: "2026-10-20",
    materialGroups: ["Card", "Module LED"],
  },
  {
    id: "3",
    code: "CT-003",
    name: "Dự án LED ngoài trời Thủ Đức",
    customer: "Khách hàng Minh Phát",
    address: "Thủ Đức, TP.HCM",
    manager: "Lê Văn C",
    startDate: "2026-11-15",
    status: "PLANNED",
    contractCode: "BG-LED-003",
    recipient: "Đội lắp đặt - B00902",
    outboundCount: 0,
    materialGroups: ["Module LED"],
  },
  {
    id: "4",
    code: "CT-004",
    name: "Công trình bảng LED quảng cáo",
    customer: "Công ty Ánh Dương",
    address: "Quận 7, TP.HCM",
    manager: "Phạm Văn D",
    startDate: "2026-08-01",
    status: "CANCELLED",
    contractCode: "BG-LED-004",
    recipient: "Tổ điện",
    outboundCount: 0,
    materialGroups: ["Nguồn LED"],
  },
];

const BLUE = "#0756a6";
const BORDER = "#d9e5ef";
const PAGE_SIZE = 8;

const selectStyle: CSSProperties = {
  padding: "9px 11px",
  border: `1px solid ${BORDER}`,
  borderRadius: 6,
  background: "#fff",
  color: "#385878",
  fontSize: 12,
  minHeight: 38,
  boxSizing: "border-box",
};

const buttonStyle: CSSProperties = {
  padding: "9px 13px",
  borderRadius: 6,
  border: `1px solid ${BORDER}`,
  background: "#fff",
  color: BLUE,
  fontWeight: 600,
  fontSize: 12,
  cursor: "pointer",
};

const headingStyle: CSSProperties = {
  fontSize: 10,
  color: "#607e9a",
  background: "#f5f8fb",
  fontWeight: 700,
  textAlign: "left",
  padding: "13px 12px",
  borderBottom: `1px solid ${BORDER}`,
  whiteSpace: "nowrap",
};

const cellStyle: CSSProperties = {
  padding: "16px 12px",
  color: "#355575",
  fontSize: 12,
  borderBottom: "1px solid #e9eef5",
  verticalAlign: "middle",
};

const statusLabels: Record<ProjectStatus, string> = {
  PLANNED: "Chưa triển khai",
  IN_PROGRESS: "Đang thi công",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

function formatDate(value?: string): string {
  if (!value) return "—";

  const parts = value.slice(0, 10).split("-");

  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : value;
}

export default function ProjectList({
  projects = demoProjects,
  loading = false,
  error = null,
  onViewDetail,
  onAddProject,
  onEditProject,
  onDeleteProject,
  onRetry,
}: ProjectListProps) {
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("ALL");
  const [materialGroup, setMaterialGroup] = useState("ALL");
  const [page, setPage] = useState(1);

  const groups = useMemo(
    () =>
      Array.from(
        new Set(
          projects.flatMap(
            (project) => project.materialGroups ?? []
          )
        )
      ).sort(),
    [projects]
  );

  const filteredProjects = useMemo(() => {
    const query = keyword.trim().toLowerCase();

    return projects.filter((project) => {
      const matchesSearch =
        !query ||
        [
          project.code,
          project.name,
          project.customer,
          project.contractCode ?? "",
          project.recipient ?? "",
        ].some((value) =>
          value.toLowerCase().includes(query)
        );

      const matchesStatus =
        status === "ALL" || project.status === status;

      const matchesGroup =
        materialGroup === "ALL" ||
        project.materialGroups?.includes(materialGroup);

      return matchesSearch && matchesStatus && matchesGroup;
    });
  }, [projects, keyword, status, materialGroup]);

  const pages = Math.max(
    1,
    Math.ceil(filteredProjects.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, pages);

  const displayedProjects = filteredProjects.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const resetFilters = () => {
    setKeyword("");
    setStatus("ALL");
    setMaterialGroup("ALL");
    setPage(1);
  };

  return (
    <main
      style={{
        minHeight: "100%",
        background: "#f3f7fb",
        padding: "24px 20px",
        fontFamily: "Arial, sans-serif",
        color: "#102c4a",
        boxSizing: "border-box",
      }}
    >
      {/* TIÊU ĐỀ THEO FIGMA */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 18,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 23,
              fontWeight: 700,
              margin: "0 0 7px",
              textAlign: "left",
            }}
          >
            Danh mục công trình
          </h1>

          <p
            style={{
              color: "#6b8098",
              margin: 0,
              fontSize: 12,
            }}
          >
            Danh mục công trình và đối tượng nhận
            lệnh xuất kho
          </p>
        </div>

        {onAddProject && (
          <button
            type="button"
            onClick={onAddProject}
            style={{
              ...buttonStyle,
              padding: "12px 17px",
              color: "#fff",
              background: BLUE,
              borderColor: BLUE,
              boxShadow: "0 2px 6px #0756a620",
            }}
          >
            + Thêm công trình
          </button>
        )}
      </header>

      {/* DANH SÁCH CÔNG TRÌNH */}
      <section
        style={{
          background: "#fff",
          border: `1px solid ${BORDER}`,
          borderRadius: 7,
          overflow: "hidden",
          boxShadow: "0 3px 12px #0b376008",
        }}
      >
        {/* BỘ LỌC */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 9,
            padding: 13,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              border: `1px solid ${BORDER}`,
              borderRadius: 6,
              background: "#fff",
              padding: "0 11px",
              flex: "0 1 265px",
              minWidth: 190,
              minHeight: 38,
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#7088a2"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m16 16 5 5" />
            </svg>

            <input
              type="search"
              aria-label="Tìm mã hoặc tên công trình"
              placeholder="Tìm mã hoặc tên công trình..."
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(1);
              }}
              style={{
                border: "none",
                outline: "none",
                flex: 1,
                minWidth: 0,
                padding: "8px 0",
                fontSize: 12,
                background: "transparent",
                color: "#24466b",
              }}
            />
          </div>

          <select
            aria-label="Trạng thái công trình"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            style={{
              ...selectStyle,
              flex: "0 1 140px",
            }}
          >
            <option value="ALL">Trạng thái</option>
            {Object.entries(statusLabels).map(
              ([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              )
            )}
          </select>

          <select
            aria-label="Nhóm vật tư"
            value={materialGroup}
            onChange={(event) => {
              setMaterialGroup(event.target.value);
              setPage(1);
            }}
            style={{
              ...selectStyle,
              flex: "0 1 145px",
            }}
          >
            <option value="ALL">Nhóm vật tư</option>
            {groups.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={resetFilters}
            style={buttonStyle}
          >
            ⚲ Bộ lọc
          </button>
        </div>

        {loading ? (
          <div
            role="status"
            style={{
              padding: 35,
              textAlign: "center",
              color: "#64748b",
            }}
          >
            Đang tải danh mục công trình...
          </div>
        ) : error ? (
          <div
            role="alert"
            style={{
              padding: 24,
              background: "#fff1f2",
              color: "#b91c1c",
              fontSize: 13,
            }}
          >
            <strong>Không thể tải danh sách công trình.</strong>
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
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  minWidth: 1080,
                  borderCollapse: "collapse",
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr>
                    {[
                      "MÃ CÔNG TRÌNH",
                      "TÊN CÔNG TRÌNH",
                      "SỐ HỢP ĐỒNG / BÁO GIÁ",
                      "ĐỐI TƯỢNG NHẬN LỆNH XUẤT",
                      "SỐ PHIẾU XUẤT",
                      "NGÀY XUẤT GẦN NHẤT",
                      "",
                    ].map((heading, index) => (
                      <th
                        key={index}
                        scope="col"
                        style={headingStyle}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {displayedProjects.map((project) => (
                    <tr key={project.id}>
                      <td
                        style={{
                          ...cellStyle,
                          color: BLUE,
                          fontWeight: 500,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {project.code}
                      </td>

                      <td style={cellStyle}>
                        {project.name}
                      </td>

                      <td style={cellStyle}>
                        {project.contractCode ?? "—"}
                      </td>

                      <td style={cellStyle}>
                        {project.recipient ?? "—"}
                      </td>

                      <td style={cellStyle}>
                        {project.outboundCount ?? "—"}
                      </td>

                      <td
                        style={{
                          ...cellStyle,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatDate(
                          project.lastOutboundDate
                        )}
                      </td>

                      <td
                        style={{
                          ...cellStyle,
                          textAlign: "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <button
                          type="button"
                          disabled={!onViewDetail}
                          onClick={() =>
                            onViewDetail?.(project)
                          }
                          aria-label={`Xem chi tiết ${project.name}`}
                          title="Xem chi tiết công trình"
                          style={{ ...buttonStyle, padding: "6px 9px", marginRight: 4 }}
                        >
                          Xem
                        </button>
                        {onEditProject && <button type="button" onClick={() => onEditProject(project)} aria-label={`Sửa ${project.name}`} style={{ ...buttonStyle, padding: "6px 9px", marginRight: 4 }}>Sửa</button>}
                        {onDeleteProject && <button type="button" onClick={() => onDeleteProject(project)} aria-label={`Xóa ${project.name}`} style={{ ...buttonStyle, padding: "6px 9px", color: "#c62828" }}>Xóa</button>}
                      </td>
                    </tr>
                  ))}

                  {displayedProjects.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: 35,
                          color: "#71849a",
                          fontSize: 13,
                          textAlign: "center",
                        }}
                      >
                        Không tìm thấy công trình phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {filteredProjects.length > PAGE_SIZE && (
              <footer
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  padding: "12px 14px",
                  borderTop: `1px solid ${BORDER}`,
                  color: "#71849a",
                  fontSize: 11,
                }}
              >
                <span>
                  Hiển thị{" "}
                  {(currentPage - 1) * PAGE_SIZE + 1}
                  –
                  {Math.min(
                    currentPage * PAGE_SIZE,
                    filteredProjects.length
                  )}{" "}
                  trong {filteredProjects.length} kết quả
                </span>

                <div
                  style={{
                    display: "flex",
                    gap: 6,
                  }}
                >
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                    style={buttonStyle}
                  >
                    ‹
                  </button>

                  <button
                    type="button"
                    style={{
                      ...buttonStyle,
                      background: BLUE,
                      color: "#fff",
                    }}
                  >
                    {currentPage}
                  </button>

                  <button
                    type="button"
                    disabled={currentPage === pages}
                    onClick={() => setPage(currentPage + 1)}
                    style={buttonStyle}
                  >
                    ›
                  </button>
                </div>
              </footer>
            )}
          </>
        )}
      </section>
    </main>
  );
}
