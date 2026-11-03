
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import ProjectList, {
  demoProjects,
  type ProjectSite,
} from "./ProjectList";

import ProjectDetail, {
  type ProjectRecovery,
} from "./ProjectDetail";

import ProjectTrace from "./ProjectTrace";

import {
  demoOutboundVouchers,
  type OutboundVoucher,
} from "../outbound-voucher/OutboundList";

import type {
  OutboundReturnRecord,
} from "../outbound-voucher/OutboundReturn";

interface ProjectManagementProps {
  projects?: ProjectSite[];
  vouchers?: OutboundVoucher[];
  returns?: OutboundReturnRecord[];
  recoveries?: ProjectRecovery[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

type PageMode = "LIST" | "DETAIL" | "TRACE";

const VOUCHER_KEY = "toantrung_wms_outbound_demo_v1";
const RETURN_KEY = "toantrung_wms_returns_demo_v1";

const BLUE = "#0756a6";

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
  projects = demoProjects,
  vouchers,
  returns,
  recoveries = demoRecoveries,
  loading = false,
  error = null,
  onRetry,
}: ProjectManagementProps) {
  // Màn hình hiện tại.
  const [mode, setMode] = useState<PageMode>("LIST");

  // Ghi nhớ màn hình trước khi mở chi tiết.
  const [previousMode, setPreviousMode] = useState<
    "LIST" | "TRACE"
  >("LIST");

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
  }, [vouchers, returns]);

  // Ưu tiên dữ liệu API do component cha truyền vào.
  const activeVouchers = vouchers ?? demoVouchers;
  const activeReturns = returns ?? demoReturns;

  // Nếu backend cung cấp recoveries, sẽ dùng dữ liệu đó
  // thay vì danh sách thu hồi demo.
  const activeRecoveries = recoveries;

  const selectedProject = projects.find(
    (project) => project.id === selectedProjectId
  );

  // Về danh mục công trình.
  const handleOpenList = () => {
    refreshDemoData();
    setSelectedProjectId(null);
    setMode("LIST");
  };

  // Mở truy vết vật tư.
  const handleOpenTrace = () => {
    refreshDemoData();
    setSelectedProjectId(null);
    setMode("TRACE");
  };

  // Mở chi tiết công trình.
  const handleViewDetail = (project: ProjectSite) => {
    refreshDemoData();

    setPreviousMode(
      mode === "TRACE" ? "TRACE" : "LIST"
    );

    setSelectedProjectId(project.id);
    setMode("DETAIL");
  };

  // Quay lại màn hình trước đó.
  const handleBackFromDetail = () => {
    refreshDemoData();
    setSelectedProjectId(null);
    setMode(previousMode);
  };

  const menu = [
    {
      key: "LIST" as const,
      label: "Danh mục công trình",
    },
    {
      key: "TRACE" as const,
      label: "Truy vết vật tư",
    },
  ];

  return (
    <div
      style={{
        minHeight: "100%",
        background: "#f3f7fb",
        fontFamily: "Arial, sans-serif",
      }}
    >
      {/* MENU NỘI BỘ CÔNG TRÌNH */}
      <nav
        aria-label="Điều hướng công trình"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          padding: "16px 20px 0",
        }}
      >
        {menu.map((item) => {
          const active =
            mode === item.key ||
            (mode === "DETAIL" &&
              previousMode === item.key);

          return (
            <button
              key={item.key}
              type="button"
              onClick={
                item.key === "LIST"
                  ? handleOpenList
                  : handleOpenTrace
              }
              style={{
                ...navButton,
                background: active ? BLUE : "#fff",
                borderColor: active
                  ? BLUE
                  : "#dbe5ef",
                color: active ? "#fff" : "#294869",
              }}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* YÊU CẦU 1: DANH SÁCH CÔNG TRÌNH */}
      {mode === "LIST" && (
        <ProjectList
          projects={projects}
          loading={loading}
          error={error}
          onRetry={onRetry}
          onViewDetail={handleViewDetail}
        />
      )}

      {/* YÊU CẦU 6: TRUY VẾT VẬT TƯ */}
      {mode === "TRACE" && (
        <ProjectTrace
          projects={projects}
          vouchers={activeVouchers}
          returns={activeReturns}
          recoveries={activeRecoveries}
          loading={loading}
          error={error}
          onRetry={onRetry}
          onBack={handleOpenList}
          onViewProject={handleViewDetail}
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
    </div>
  );
}
