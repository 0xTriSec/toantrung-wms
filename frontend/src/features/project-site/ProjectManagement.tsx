
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Modal, message } from "antd";

import ProjectList, {
  demoProjects,
  type ProjectSite,
} from "./ProjectList";

import ProjectDetail, {
  type ProjectRecovery,
} from "./ProjectDetail";

import ProjectFormModal from "./ProjectFormModal";
import { deleteProject, getProjects, saveProject } from "./projectStorage";

import { demoOutboundVouchers, type OutboundVoucher, type OutboundReturnRecord } from "./projectSiteOutboundMock";

interface ProjectManagementProps {
  projects?: ProjectSite[];
  vouchers?: OutboundVoucher[];
  returns?: OutboundReturnRecord[];
  recoveries?: ProjectRecovery[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

type PageMode = "LIST" | "DETAIL";

const VOUCHER_KEY = "toantrung_wms_outbound_demo_v1";
const RETURN_KEY = "toantrung_wms_returns_demo_v1";

// DỮ LIỆU THU HỒI DEMO
// Chỉ dùng kiểm thử giao diện khi chưa kết nối API.
const demoRecoveries: ProjectRecovery[] = [
  {
    id: "recovery-demo-001",
    projectCode: "CT-001",
    recoveryCode: "TH-2026-001",
    date: "2026-11-03",
    materialCode: "LED-P3",
    materialName: "Module LED P3",
    lotCode: "LO-001",
    warehouse: "THUHOI",
    quantity: 3,
    unit: "Tấm",
  },
];

const navButton: CSSProperties = {
  padding: "10px 15px",
  borderRadius: 7,
  border: "1px solid #dbe5ef",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

// Đọc dữ liệu demo đã lưu trên trình duyệt.
function readDemoArray<T>(
  key: string,
  fallback: T[]
): T[] {
  try {
    const saved = localStorage.getItem(key);

    if (saved === null) {
      return fallback;
    }

    const parsed: unknown = JSON.parse(saved);

    if (Array.isArray(parsed)) {
      return parsed as T[];
    }
  } catch (error) {
    console.error(
      `Không thể đọc dữ liệu demo ${key}:`,
      error
    );
  }

  return fallback;
}

export default function ProjectManagement({
  projects,
  vouchers,
  returns,
  recoveries = demoRecoveries,
  loading = false,
  error = null,
  onRetry,
}: ProjectManagementProps) {
  const [msg, messageContext] = message.useMessage();
  const [localProjects, setLocalProjects] = useState<ProjectSite[]>(() => {
    if (projects !== undefined) return projects;
    try { return getProjects(); } catch { return demoProjects; }
  });
  const [editingProject, setEditingProject] = useState<ProjectSite | null>();
  const activeProjects = projects ?? localProjects;
  // Màn hình hiện tại.
  const [mode, setMode] = useState<PageMode>("LIST");

  // Công trình được chọn.
  const [selectedProjectId, setSelectedProjectId] =
    useState<string | null>(null);

  // Danh sách phiếu xuất demo.
  const [demoVouchers, setDemoVouchers] = useState<
    OutboundVoucher[]
  >(() =>
    readDemoArray<OutboundVoucher>(
      VOUCHER_KEY,
      demoOutboundVouchers
    )
  );

  // Danh sách phiếu trả demo.
  const [demoReturns, setDemoReturns] = useState<
    OutboundReturnRecord[]
  >(() =>
    readDemoArray<OutboundReturnRecord>(
      RETURN_KEY,
      []
    )
  );

  // Đọc lại dữ liệu sau khi thao tác ở Xuất kho.
  const refreshDemoData = () => {
    if (vouchers === undefined) {
      setDemoVouchers(
        readDemoArray<OutboundVoucher>(
          VOUCHER_KEY,
          demoOutboundVouchers
        )
      );
    }

    if (returns === undefined) {
      setDemoReturns(
        readDemoArray<OutboundReturnRecord>(
          RETURN_KEY,
          []
        )
      );
    }
  };

  useEffect(() => {
    const handleFocus = () => {
      if (projects === undefined) {
        try { setLocalProjects(getProjects()); } catch { /* Giữ dữ liệu đang hiển thị nếu bộ nhớ lỗi. */ }
      }
      if (vouchers === undefined) {
        setDemoVouchers(
          readDemoArray<OutboundVoucher>(
            VOUCHER_KEY,
            demoOutboundVouchers
          )
        );
      }

      if (returns === undefined) {
        setDemoReturns(
          readDemoArray<OutboundReturnRecord>(
            RETURN_KEY,
            []
          )
        );
      }
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [projects, vouchers, returns]);

  // Ưu tiên dữ liệu API do component cha truyền vào.
  const activeVouchers = vouchers ?? demoVouchers;
  const activeReturns = returns ?? demoReturns;

  // Nếu backend cung cấp recoveries, sẽ dùng dữ liệu đó
  // thay vì danh sách thu hồi demo.
  const activeRecoveries = recoveries;

  const selectedProject = activeProjects.find(
    (project) => project.id === selectedProjectId
  );

  // Về danh mục công trình.
  const handleOpenList = () => {
    refreshDemoData();
    setSelectedProjectId(null);
    setMode("LIST");
  };

  // Mở chi tiết công trình.
  const handleViewDetail = (project: ProjectSite) => {
    refreshDemoData();
    setSelectedProjectId(project.id);
    setMode("DETAIL");
  };

  // Quay lại màn hình trước đó.
  const handleBackFromDetail = () => {
    refreshDemoData();
    setSelectedProjectId(null);
    setMode("LIST");
  };

  const handleSaveProject = (value: ProjectSite) => {
    try {
      const next = saveProject(value, editingProject?.id);
      setLocalProjects(next);
      setEditingProject(undefined);
      msg.success(editingProject ? "Đã cập nhật công trình" : "Đã thêm công trình");
    } catch (saveError) {
      msg.error(saveError instanceof Error ? saveError.message : "Không lưu được công trình");
    }
  };

  const handleDeleteProject = (project: ProjectSite) => {
    const hasReference = activeVouchers.some((item) => item.projectCode === project.code)
      || activeReturns.some((item) => item.projectCode === project.code)
      || activeRecoveries.some((item) => item.projectCode === project.code);
    if (hasReference) {
      msg.warning("Không thể xóa công trình đã có phiếu xuất, trả lại hoặc thu hồi. Hãy chuyển trạng thái sang Đã hủy.");
      return;
    }
    Modal.confirm({
      title: "Xóa công trình?",
      content: `Công trình ${project.code} sẽ bị xóa khỏi danh mục.`,
      okText: "Xóa",
      okButtonProps: { danger: true },
      cancelText: "Không",
      onOk: () => {
        try {
          setLocalProjects(deleteProject(project.id));
          msg.success("Đã xóa công trình");
        } catch (deleteError) {
          msg.error(deleteError instanceof Error ? deleteError.message : "Không xóa được công trình");
        }
      },
    });
  };

  return (
    <div
      style={{
        minHeight: "100%",
        background: "#f3f7fb",
        fontFamily: "Arial, sans-serif",
      }}
    >
      {messageContext}
      {/* YÊU CẦU 1: DANH SÁCH CÔNG TRÌNH */}
      {mode === "LIST" && (
        <ProjectList
          projects={activeProjects}
          loading={loading}
          error={error}
          onRetry={onRetry}
          onViewDetail={handleViewDetail}
          onAddProject={projects === undefined ? () => setEditingProject(null) : undefined}
          onEditProject={projects === undefined ? (project) => setEditingProject(project) : undefined}
          onDeleteProject={projects === undefined ? handleDeleteProject : undefined}
        />
      )}

      {/* YÊU CẦU 2, 3, 4, 5:
          CHI TIẾT + XUẤT + TRẢ + THU HỒI */}
      {mode === "DETAIL" && selectedProject && (
        <ProjectDetail
          key={selectedProject.id}
          project={selectedProject}
          vouchers={activeVouchers}
          returns={activeReturns}
          recoveries={activeRecoveries}
          loading={loading}
          error={error}
          onRetry={onRetry}
          onBack={handleBackFromDetail}
        />
      )}

      {/* TRƯỜNG HỢP KHÔNG TÌM THẤY CÔNG TRÌNH */}
      {mode === "DETAIL" && !selectedProject && (
        <section
          role="alert"
          style={{
            margin: 20,
            padding: 24,
            background: "#fff",
            border: "1px solid #dbe5ef",
            borderRadius: 8,
            color: "#294869",
          }}
        >
          <p>
            Không tìm thấy công trình được chọn.
          </p>

          <button
            type="button"
            onClick={handleOpenList}
            style={navButton}
          >
            Quay lại danh mục công trình
          </button>
        </section>
      )}
      <ProjectFormModal
        open={editingProject !== undefined}
        project={editingProject ?? null}
        projects={activeProjects}
        onCancel={() => setEditingProject(undefined)}
        onSave={handleSaveProject}
      />
    </div>
  );
}
