
import { Fragment, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { exportStockReportExcel } from "./exportExcel";
import "./report-liquid-glass.css";

export type ReportCategory =
  | "MATERIAL"
  | "TOOL"
  | "RECOVERED"
  | "FINISHED";

export interface StockReportRow {
  id: string;
  date: string;
  warehouse: string;
  materialCode: string;
  originalCode: string;
  materialName: string;
  category: ReportCategory;
  unit: string;
  opening: number;
  inbound: number;
  outbound: number;
  materialGroup?: string;
}

export interface StockReportProps {
  data?: StockReportRow[];
  warehouses?: { code: string; name: string }[];
  loading?: boolean;
  error?: string | null;
  enableFinishedGoods?: boolean;
  onRetry?: () => void;
}

type ReportType = "ALL" | ReportCategory;
type Period = "YEAR" | "MONTH" | "CUSTOM";
type GroupMode = "GROUP" | "CODE";

interface SummaryRow {
  key: string;
  code: string;
  name: string;
  warehouse: string;
  unit: string;
  opening: number;
  inbound: number;
  outbound: number;
  closing: number;
  category: ReportCategory;
  materialGroup: string;
}

interface AppliedFilters {
  from: string;
  to: string;
  warehouse: string;
  groupOriginal: boolean;
  groupMode: GroupMode;
}

export const demoReportRows: StockReportRow[] = [
  {
    id: "1",
    date: "2026-11-01",
    warehouse: "KCTY",
    materialCode: "LED-P3-01",
    originalCode: "LED-P3",
    materialName: "Module LED P3",
    category: "MATERIAL",
    materialGroup: "Module LED",
    unit: "Tấm",
    opening: 100,
    inbound: 40,
    outbound: 20,
  },
  {
    id: "2",
    date: "2026-11-01",
    warehouse: "KCTY",
    materialCode: "PSU-5V",
    originalCode: "PSU-5V",
    materialName: "Nguồn LED 5V",
    category: "MATERIAL",
    materialGroup: "Nguồn LED",
    unit: "Cái",
    opening: 80,
    inbound: 20,
    outbound: 10,
  },
  {
    id: "3",
    date: "2026-11-02",
    warehouse: "KCTY",
    materialCode: "TOOL-01",
    originalCode: "TOOL-01",
    materialName: "Máy khoan điện",
    category: "TOOL",
    materialGroup: "Dụng cụ thi công",
    unit: "Cái",
    opening: 15,
    inbound: 5,
    outbound: 2,
  },
  {
    id: "4",
    date: "2026-11-02",
    warehouse: "THUHOI",
    materialCode: "LED-P3-TH",
    originalCode: "LED-P3",
    materialName: "Module LED P3 thu hồi",
    category: "RECOVERED",
    materialGroup: "Module LED thu hồi",
    unit: "Tấm",
    opening: 10,
    inbound: 5,
    outbound: 1,
  },
  {
    id: "5",
    date: "2026-11-03",
    warehouse: "KHOTP",
    materialCode: "LED-CABINET",
    originalCode: "LED-CABINET",
    materialName: "Cabinet LED thành phẩm",
    category: "FINISHED",
    materialGroup: "Thành phẩm LED",
    unit: "Bộ",
    opening: 20,
    inbound: 10,
    outbound: 4,
  },
  {
    id: "6",
    date: "2026-11-03",
    warehouse: "KCTY",
    materialCode: "LED-P3-02",
    originalCode: "LED-P3",
    materialName: "Module LED P3 - đợt 2",
    category: "MATERIAL",
    materialGroup: "Module LED",
    unit: "Tấm",
    opening: 20,
    inbound: 10,
    outbound: 5,
  },
];

const defaultWarehouses = [
  { code: "KCTY", name: "Kho công ty" },
  { code: "KHOTP", name: "Kho thành phẩm" },
  { code: "THUHOI", name: "Kho thu hồi" },
];

const BLUE = "#0756a6";
const BORDER = "#dbe5ef";
const MUTED = "#64748b";

const boxStyle: CSSProperties = {
  background: "rgb(255 255 255 / 92%)",
  border: `1px solid ${BORDER}`,
  borderRadius: 14,
};

const inputStyle: CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  minHeight: 42,
  border: `1px solid #dbe6f1`,
  borderRadius: 10,
  background: "rgb(255 255 255 / 92%)",
  color: "#243d55",
  fontSize: 13.5,
  fontWeight: 500,
  boxSizing: "border-box",
};

const buttonStyle: CSSProperties = {
  padding: "10px 20px",
  minHeight: 42,
  border: `1px solid ${BORDER}`,
  borderRadius: 999,
  background: "#fff",
  color: BLUE,
  fontSize: 13.5,
  fontWeight: 600,
  cursor: "pointer",
};

const thStyle: CSSProperties = {
  padding: "11px 12px",
  background: "linear-gradient(180deg, #f7fafd 0%, #eef4f9 100%)",
  borderBottom: `1px solid #dde8f1`,
  color: "#2c4a63",
  textAlign: "left",
  whiteSpace: "nowrap",
  fontSize: 12.5,
  fontWeight: 700,
};

const tdStyle: CSSProperties = {
  padding: "11px 12px",
  borderBottom: "1px solid #e9eef5",
  color: "#33475b",
  fontSize: 13.5,
};

const reportNames: Record<ReportType, string> = {
  ALL: "Nhập – xuất – tồn",
  MATERIAL: "Vật tư",
  TOOL: "Công cụ dụng cụ (CCDC)",
  RECOVERED: "Vật tư thu hồi",
  FINISHED: "Thành phẩm",
};

const formatNumber = (value: number) =>
  value.toLocaleString("vi-VN");

function getDateRange(
  period: Period,
  year: string,
  month: string,
  fromDate: string,
  toDate: string
) {
  if (period === "YEAR") {
    return {
      from: `${year}-01-01`,
      to: `${year}-12-31`,
    };
  }

  if (period === "MONTH") {
    const [y, m] = month.split("-").map(Number);

    if (!y || !m || m < 1 || m > 12) {
      return { from: "", to: "" };
    }

    const lastDay = new Date(y, m, 0).getDate();

    return {
      from: `${month}-01`,
      to: `${month}-${String(lastDay).padStart(2, "0")}`,
    };
  }

  return {
    from: fromDate,
    to: toDate,
  };
}

function getTotal(
  rows: SummaryRow[],
  key: "opening" | "inbound" | "outbound" | "closing"
) {
  return rows.reduce((total, row) => total + row[key], 0);
}

export default function StockReport({
  data = [],
  warehouses = defaultWarehouses,
  loading = false,
  error = null,
  enableFinishedGoods = false,
  onRetry,
}: StockReportProps) {
  const [period, setPeriod] = useState<Period>("YEAR");
  const [year, setYear] = useState("2026");
  const [month, setMonth] = useState("2026-11");
  const [fromDate, setFromDate] = useState("2026-11-01");
  const [toDate, setToDate] = useState("2026-11-30");

  const [warehouse, setWarehouse] = useState("ALL");
  const [groupMode, setGroupMode] = useState<GroupMode>("GROUP");
  const [groupOriginal, setGroupOriginal] = useState(true);

  const [reportType, setReportType] = useState<ReportType>("ALL");
  const [keyword, setKeyword] = useState("");

  const [applied, setApplied] = useState<AppliedFilters>({
    from: "2026-01-01",
    to: "2026-12-31",
    warehouse: "ALL",
    groupOriginal: true,
    groupMode: "GROUP",
  });

  const [expandedGroups, setExpandedGroups] =
    useState<string[]>([]);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const candidate = getDateRange(
    period,
    year,
    month,
    fromDate,
    toDate
  );

  const invalidPeriod =
    !candidate.from ||
    !candidate.to ||
    candidate.from > candidate.to;

  const filtersChanged =
    candidate.from !== applied.from ||
    candidate.to !== applied.to ||
    warehouse !== applied.warehouse ||
    groupOriginal !== applied.groupOriginal ||
    groupMode !== applied.groupMode;

  const years = useMemo(
    () =>
      Array.from(
        new Set([
          "2026",
          ...data.map((row) => row.date.slice(0, 4)),
        ])
      )
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a)),
    [data]
  );

  // Áp dụng bộ lọc khi người dùng nhấn nút.
  const applyFilters = () => {
    if (invalidPeriod) return;

    setApplied({
      from: candidate.from,
      to: candidate.to,
      warehouse,
      groupOriginal,
      groupMode,
    });

    setExpandedGroups([]);
    setExportError("");
  };

  // Lọc nguồn dữ liệu theo kỳ, kho, loại và từ khóa.
  const filteredData = useMemo(() => {
    const query = keyword.trim().toLowerCase();

    return data.filter((item) => {
      if (
        item.date < applied.from ||
        item.date > applied.to
      ) {
        return false;
      }

      if (
        applied.warehouse !== "ALL" &&
        item.warehouse !== applied.warehouse
      ) {
        return false;
      }

      if (
        !enableFinishedGoods &&
        item.category === "FINISHED"
      ) {
        return false;
      }

      if (
        reportType !== "ALL" &&
        item.category !== reportType
      ) {
        return false;
      }

      return (
        !query ||
        [
          item.materialCode,
          item.originalCode,
          item.materialName,
          item.materialGroup ?? "",
        ].some((value) =>
          value.toLowerCase().includes(query)
        )
      );
    });
  }, [
    data,
    applied,
    keyword,
    reportType,
    enableFinishedGoods,
  ]);

  // Gộp mã theo mã gốc, giữ riêng kho, nhóm, loại và ĐVT.
  const summaryRows = useMemo<SummaryRow[]>(() => {
    const map = new Map<string, SummaryRow>();

    filteredData.forEach((item) => {
      const code = applied.groupOriginal
        ? item.originalCode || item.materialCode
        : item.materialCode;

      const materialGroup =
        item.materialGroup || reportNames[item.category];

      const key = [
        item.warehouse,
        item.category,
        materialGroup,
        code,
        item.unit,
      ].join("::");

      const existing = map.get(key);

      if (existing) {
        existing.opening += item.opening;
        existing.inbound += item.inbound;
        existing.outbound += item.outbound;

        existing.closing =
          existing.opening +
          existing.inbound -
          existing.outbound;
      } else {
        map.set(key, {
          key,
          code,
          name: item.materialName,
          warehouse: item.warehouse,
          unit: item.unit,
          opening: item.opening,
          inbound: item.inbound,
          outbound: item.outbound,
          closing:
            item.opening +
            item.inbound -
            item.outbound,
          category: item.category,
          materialGroup,
        });
      }
    });

    return Array.from(map.values()).sort(
      (a, b) =>
        a.materialGroup.localeCompare(
          b.materialGroup,
          "vi"
        ) ||
        a.code.localeCompare(b.code, "vi")
    );
  }, [filteredData, applied.groupOriginal]);

  // Chia nhóm khi chọn "Phân loại theo nhóm vật tư".
  const groupedRows = useMemo(() => {
    const map = new Map<
      string,
      { name: string; rows: SummaryRow[] }
    >();

    summaryRows.forEach((row) => {
      const key = `${row.category}::${row.materialGroup}`;
      const existing = map.get(key);

      if (existing) {
        existing.rows.push(row);
      } else {
        map.set(key, {
          name: row.materialGroup,
          rows: [row],
        });
      }
    });

    return Array.from(map, ([key, value]) => ({
      key,
      ...value,
    }));
  }, [summaryRows]);

  const uniqueWarehouses = new Set(
    summaryRows.map((row) => row.warehouse)
  ).size;

  const uniqueCodes = new Set(
    summaryRows.map((row) => row.code)
  ).size;

  const warehouseLabel =
    applied.warehouse === "ALL"
      ? "Tất cả kho"
      : warehouses.find(
          (item) => item.code === applied.warehouse
        )?.name ?? applied.warehouse;

  const tabs: ReportType[] = enableFinishedGoods
    ? ["ALL", "MATERIAL", "TOOL", "RECOVERED", "FINISHED"]
    : ["ALL", "MATERIAL", "TOOL", "RECOVERED"];

  // Xuất đúng dữ liệu đã được lọc và tổng hợp.
  const handleExportExcel = async () => {
    if (
      loading ||
      error ||
      exporting ||
      !summaryRows.length
    ) {
      return;
    }

    setExporting(true);
    setExportError("");

    try {
      await exportStockReportExcel({
        rows: summaryRows,
        fromDate: applied.from,
        toDate: applied.to,
        warehouseLabel,
        reportTypeLabel: reportNames[reportType],
        groupOriginal: applied.groupOriginal,
      });
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : "Không thể xuất báo cáo Excel."
      );
    } finally {
      setExporting(false);
    }
  };

  const numberCell = (value: number): CSSProperties => ({
    ...tdStyle,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    color: value < 0 ? "#b91c1c" : "#355575",
  });

  const renderMaterialRow = (
    row: SummaryRow,
    indent = false
  ) => (
    <tr key={row.key}>
      <td
        style={{
          ...tdStyle,
          paddingLeft: indent ? 31 : 12,
        }}
      >
        <strong style={{ fontSize: 14 }}>{row.code}</strong>
        <div
          style={{
            marginTop: 4,
            fontSize: 12.5,
            color: MUTED,
            fontWeight: 400,
          }}
        >
          {row.name}
        </div>
      </td>

      <td style={tdStyle}>{row.warehouse}</td>
      <td style={tdStyle}>{row.unit}</td>

      <td style={numberCell(row.opening)}>
        {formatNumber(row.opening)}
      </td>

      <td style={numberCell(row.inbound)}>
        {formatNumber(row.inbound)}
      </td>

      <td style={numberCell(row.outbound)}>
        {formatNumber(row.outbound)}
      </td>

      <td
        style={{
          ...numberCell(row.closing),
          fontWeight: 700,
          color: row.closing < 0 ? "#b91c1c" : BLUE,
        }}
      >
        {formatNumber(row.closing)}
      </td>
    </tr>
  );

  return (
    <main
      className="rpt-liquid-page"
      style={{
        background: "#f3f7fb",
        padding: "24px 20px",
        minHeight: "100vh",
        boxSizing: "border-box",
        fontFamily: "Arial, sans-serif",
        color: "#102c4a",
      }}
    >
      {/* HEADER */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 14,
          marginBottom: 18,
        }}
      >
        <div className="rpt-head-glass">
          <h1 className="rpt-title"
          >
            Báo cáo tồn kho
          </h1>
          <p className="rpt-subtitle"
          >
            Chi tiết nhập – xuất – tồn theo kỳ,
            kho và nhóm vật tư
          </p>
        </div>

        <button
          type="button"
          className="rpt-btn rpt-btn-primary"
          onClick={handleExportExcel}
          disabled={
            loading ||
            Boolean(error) ||
            exporting ||
            !summaryRows.length
          }
          style={{
            ...buttonStyle,
            opacity:
              loading ||
              error ||
              exporting ||
              !summaryRows.length
                ? 0.5
                : 1,
          }}
        >
          {exporting
            ? "Đang xuất..."
            : "↓ Xuất báo cáo Excel"}
        </button>
      </header>

      {/* BỘ LỌC THEO FIGMA */}
      <section
        className="rpt-glass"
        style={{
          ...boxStyle,
          padding: 16,
          marginBottom: 12,
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 12,
            alignItems: "end",
          }}
        >
          <label style={labelStyle}>
            Kỳ báo cáo
            <select
              value={period}
              onChange={(e) =>
                setPeriod(e.target.value as Period)
              }
              style={{ ...inputStyle, marginTop: 6 }}
            >
              <option value="YEAR">Theo năm</option>
              <option value="MONTH">Theo tháng</option>
              <option value="CUSTOM">
                Tùy chọn ngày
              </option>
            </select>
          </label>

          {period === "YEAR" && (
            <label style={labelStyle}>
              Năm
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                style={{ ...inputStyle, marginTop: 6 }}
              >
                {years.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          )}

          {period === "MONTH" && (
            <label style={labelStyle}>
              Tháng
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                style={{ ...inputStyle, marginTop: 6 }}
              />
            </label>
          )}

          {period === "CUSTOM" && (
            <>
              <label style={labelStyle}>
                Từ ngày
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) =>
                    setFromDate(e.target.value)
                  }
                  style={{ ...inputStyle, marginTop: 6 }}
                />
              </label>
              <label style={labelStyle}>
                Đến ngày
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) =>
                    setToDate(e.target.value)
                  }
                  style={{ ...inputStyle, marginTop: 6 }}
                />
              </label>
            </>
          )}

          <label style={labelStyle}>
            Kho
            <select
              value={warehouse}
              onChange={(e) =>
                setWarehouse(e.target.value)
              }
              style={{ ...inputStyle, marginTop: 6 }}
            >
              <option value="ALL">Tất cả kho</option>
              {warehouses.map((item) => (
                <option
                  key={item.code}
                  value={item.code}
                >
                  {item.code} – {item.name}
                </option>
              ))}
            </select>
          </label>

          {/* TRƯỜNG MỚI: PHÂN LOẠI THEO */}
          <label style={labelStyle}>
            Phân loại theo
            <select
              value={groupMode}
              onChange={(e) =>
                setGroupMode(e.target.value as GroupMode)
              }
              style={{ ...inputStyle, marginTop: 6 }}
            >
              <option value="GROUP">Nhóm vật tư</option>
              <option value="CODE">Mã vật tư</option>
            </select>
          </label>

          <button
            type="button"
            className="rpt-btn rpt-btn-primary"
            onClick={applyFilters}
            disabled={invalidPeriod}
            style={{
              ...buttonStyle,
              background: BLUE,
              borderColor: BLUE,
              color: "#fff",
              opacity: invalidPeriod ? 0.5 : 1,
            }}
          >
            Áp dụng
          </button>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            marginTop: 15,
            paddingTop: 12,
            borderTop: `1px solid ${BORDER}`,
          }}
        >
          <div className="rpt-group-row">
            <button
              type="button"
              role="switch"
              aria-checked={groupOriginal}
              aria-label="Gộp mã theo mã gốc"
              className={groupOriginal ? "rpt-switch rpt-switch-on" : "rpt-switch"}
              onClick={() => setGroupOriginal((prev) => !prev)}
            >
              <span className="rpt-switch-knob" />
            </button>
            <span
              className="rpt-group-text"
              role="presentation"
              onClick={() => setGroupOriginal((prev) => !prev)}
            >
              <strong className="rpt-group-title">Gộp mã theo mã gốc</strong>
              <span className="rpt-group-desc">
                Chỉ gộp các mã cùng gốc, cùng kho,
                nhóm và đơn vị tính
              </span>
            </span>
          </div>

          <span className="rpt-viewing"
          >
            Đang xem: {applied.from} → {applied.to}
            {" · "}
            {warehouseLabel}
          </span>
        </div>

        {invalidPeriod && (
          <p
            role="alert"
            style={{ color: "#b91c1c", fontSize: 12 }}
          >
            Khoảng thời gian không hợp lệ.
          </p>
        )}

        {filtersChanged && !invalidPeriod && (
          <p
            style={{
              color: "#b45309",
              fontSize: 11,
              marginBottom: 0,
            }}
          >
            Bộ lọc đã thay đổi. Nhấn Áp dụng
            để cập nhật báo cáo.
          </p>
        )}
      </section>

      {/* TAB LOẠI BÁO CÁO */}
      <nav
        aria-label="Loại báo cáo"
        className="rpt-glass rpt-tabs"
        style={{
          ...boxStyle,
          padding: "0 15px",
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        {tabs.map((tab) => (
          <button
            key={tab}
            type="button"
            className={reportType === tab ? "rpt-tab rpt-tab-active" : "rpt-tab"}
            onClick={() => {
              setReportType(tab);
              setExpandedGroups([]);
            }}
            style={{
              border: "none",
              background: "transparent",
              cursor: "pointer",
            }}
          >
            {reportNames[tab]}
          </button>
        ))}
      </nav>

      {loading ? (
        <section
          role="status"
          className="rpt-glass rpt-note"
          style={{ ...boxStyle, padding: 28 }}
        >
          Đang tải dữ liệu báo cáo...
        </section>
      ) : error ? (
        <section
          role="alert"
          className="rpt-glass"
          style={{
            ...boxStyle,
            padding: 22,
            color: "#b91c1c",
          }}
        >
          <strong>Không thể tải báo cáo.</strong>
          <p>{error}</p>
          {onRetry && (
            <button
              type="button"
              className="rpt-btn rpt-btn-primary"
              onClick={onRetry}
              style={buttonStyle}
            >
              Thử lại
            </button>
          )}
        </section>
      ) : (
        <>
          {/* THỐNG KÊ */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 12,
              marginBottom: 12,
            }}
          >
            {[
              {
                label: "Kho có dữ liệu",
                value: uniqueWarehouses,
                color: BLUE,
              },
              {
                label: "Mã vật tư trong báo cáo",
                value: uniqueCodes,
                color: "#d97706",
              },
              {
                label: "Nhóm phân loại",
                value: groupedRows.length,
                color: "#15803d",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rpt-glass rpt-kpi"
                style={{
                  ...boxStyle,
                  padding: 16,
                  borderLeft: `4px solid ${item.color}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span
                  style={{ color: MUTED, fontSize: 13 }}
                >
                  {item.label}
                </span>
                <strong
                  style={{
                    color: "#17385b",
                    fontSize: 24,
                  }}
                >
                  {formatNumber(item.value)}
                </strong>
              </div>
            ))}
          </div>

          {/* BẢNG BÁO CÁO */}
          <section
            className="rpt-glass"
            style={{
              ...boxStyle,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "14px 15px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div>
                <strong style={{ fontSize: 16 }}>
                  Báo cáo {reportNames[reportType]}
                </strong>
                <div
                  style={{
                    fontSize: 12.5,
                    color: MUTED,
                    marginTop: 5,
                  }}
                >
                  Tồn cuối = Tồn đầu + Nhập − Xuất
                </div>
              </div>

              <input
                type="search"
                className="rpt-input"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm mã hoặc tên vật tư..."
                aria-label="Tìm vật tư"
                style={{
                  ...inputStyle,
                  maxWidth: 285,
                }}
              />
            </div>

            <div style={{ overflowX: "auto" }}>
              <table
                className="rpt-table"
                style={{
                  width: "100%",
                  minWidth: 900,
                  borderCollapse: "collapse",
                }}
              >
                <thead>
                  <tr>
                    {[
                      "NHÓM / MÃ VẬT TƯ",
                      "KHO",
                      "ĐVT",
                      "TỒN ĐẦU",
                      "NHẬP",
                      "XUẤT",
                      "TỒN CUỐI",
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
                  {applied.groupMode === "CODE" ? (
                    // PHÂN LOẠI THEO MÃ VẬT TƯ:
                    // Hiển thị từng mã trực tiếp.
                    summaryRows.map((row) =>
                      renderMaterialRow(row)
                    )
                  ) : (
                    // PHÂN LOẠI THEO NHÓM VẬT TƯ:
                    // Hiển thị nhóm và mở rộng từng mã.
                    groupedRows.map((group) => {
                      const expanded =
                        keyword.trim().length > 0 ||
                        expandedGroups.includes(group.key);

                      const units = new Set(
                        group.rows.map((row) => row.unit)
                      );

                      const mixedUnits = units.size > 1;

                      return (
                        <Fragment key={group.key}>
                          <tr style={{ background: "#e9f7fd" }}>
                            <td style={tdStyle}>
                              <button
                                type="button"
                                aria-expanded={expanded}
                                onClick={() =>
                                  setExpandedGroups((previous) =>
                                    previous.includes(group.key)
                                      ? previous.filter(
                                          (key) => key !== group.key
                                        )
                                      : [...previous, group.key]
                                  )
                                }
                                style={{
                                  border: "none",
                                  background: "transparent",
                                  color: BLUE,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  padding: 0,
                                  textAlign: "left",
                                }}
                              >
                                {expanded ? "⌄" : "›"}{" "}
                                {group.name}{" "}
                                <span
                                  style={{
                                    fontSize: 10,
                                    color: MUTED,
                                  }}
                                >
                                  ({group.rows.length} mã)
                                </span>
                              </button>
                            </td>

                            <td style={tdStyle}>—</td>

                            <td style={tdStyle}>
                              {mixedUnits
                                ? "Nhiều ĐVT"
                                : group.rows[0].unit}
                            </td>

                            {(
                              [
                                "opening",
                                "inbound",
                                "outbound",
                                "closing",
                              ] as const
                            ).map((key) => (
                              <td
                                key={key}
                                style={{
                                  ...tdStyle,
                                  fontWeight: 700,
                                  textAlign: "right",
                                }}
                              >
                                {mixedUnits
                                  ? "—"
                                  : formatNumber(
                                      getTotal(group.rows, key)
                                    )}
                              </td>
                            ))}
                          </tr>

                          {expanded &&
                            group.rows.map((row) =>
                              renderMaterialRow(row, true)
                            )}
                        </Fragment>
                      );
                    })
                  )}

                  {summaryRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: 35,
                          textAlign: "center",
                          color: MUTED,
                        }}
                      >
                        Không có dữ liệu phù hợp với
                        kỳ, kho và loại báo cáo.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <footer
              className="rpt-note"
              style={{
                padding: "13px 15px",
                borderTop: `1px solid ${BORDER}`,
                color: MUTED,
              }}
            >
              {summaryRows.length} mã kết quả
              {" · "}
              {groupedRows.length} nhóm
              {" · "}
              Phân loại theo:{" "}
              {applied.groupMode === "GROUP"
                ? "Nhóm vật tư"
                : "Mã vật tư"}
            </footer>
          </section>
        </>
      )}

      {exportError && (
        <p
          role="alert"
          style={{
            background: "#fff1f2",
            color: "#b91c1c",
            padding: 12,
            borderRadius: 7,
          }}
        >
          {exportError}
        </p>
      )}

      <p
        className="rpt-note"
        style={{
          color: MUTED,
          marginTop: 14,
          lineHeight: 1.6,
        }}
      >
        Tồn cuối = Tồn đầu + Nhập − Xuất. Số liệu do trang bao đọc từ API
        và truyền vào qua props; component này chỉ trình bày, không sinh số mẫu.
        Không cộng lặp số dư của nhiều kỳ.
      </p>
    </main>
  );
}

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 13,
  fontWeight: 700,
  color: "#243d55",
};
