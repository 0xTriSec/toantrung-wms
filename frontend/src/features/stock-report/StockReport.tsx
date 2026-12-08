
import { Fragment, useEffect, useMemo, useState } from "react";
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
  /** Chuỗi mở đầu chính xác của BE (giữ phần thập phân). */
  openingRaw?: string;
  /** Chuỗi nhập chính xác của BE (giữ phần thập phân). */
  inboundRaw?: string;
  /** Chuỗi xuất chính xác của BE (giữ phần thập phân). */
  outboundRaw?: string;
  /**
   * BA 2026-12-07: chuỗi tồn cuối CHÍNH XÁC do BE tính (Decimal, 3 chữ số
   * lẻ). Giữ chuỗi thay vì `number` vì `Number` làm mất phần thập phân
   * (vd -95.442893 -> -95.443 khi format). `undefined` = BE không trả
   * (dòng demo / dữ liệu cũ) -> FE tự tính từ opening + inbound - outbound.
   */
  closingRaw?: string;
}

export interface StockReportProps {
  data?: StockReportRow[];
  warehouses?: { code: string; name: string }[];
  loading?: boolean;
  error?: string | null;
  enableFinishedGoods?: boolean;
  onRetry?: () => void;
  /**
   * BA 2026-12-07: báo cáo là màn hình "gần realtime" — khi phiếu nhập/xuất
   * được ghi sổ ở tab khác, báo cáo tự làm mới mà không cần F5.
   * `refreshToken` đổi -> component gọi `onRefresh` (poll hoặc sự kiện realtime).
   */
  refreshToken?: number;
  onRefresh?: () => void;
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
  /** Các số dạng chuỗi chính xác (3 chữ số lẻ) để hiển thị & cộng dồn. */
  openingText: string;
  inboundText: string;
  outboundText: string;
  closingText: string;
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

/**
 * BA 2026-12-07: định dạng số thập phân CHÍNH XÁC theo chuỗi BE trả về.
 *
 * Vì sao không dùng `Number` + `toLocaleString`?
 * - BE tính bằng `Decimal` (precision 65) và trả chuỗi, ví dụ
 *   `-95.442893` (6 chữ số lẻ) cho A200.
 * - `Number("-95.442893").toLocaleString("vi-VN")` -> `-95,443` vì
 *   `Intl` mặc định `maximumFractionDigits: 3` -> MẤT phần thập phân,
 *   số hiển thị KHÔNG khớp số BE, kế toán đối chiếu lệch.
 * - `Intl.NumberFormat` với `maximumFractionDigits: 3` cũng làm tròn.
 *
 * Cách đúng: cộng/tách trên CHỖI THẬP PHÂN dạng chuỗi, rồi format thủ
 * công theo chuẩn vi-VN (dấu chấm hàng nghìn, dấu phẩy thập phân).
 *
 * LƯU Ý: giữ NGUYÊN số chữ số lẻ của dữ liệu (không ép về 3) vì BE có
 * thể trả 6 chữ số lẻ (A200 = -95.442893). Chuỗi BE là nguồn sự thật.
 */

/** Quy ước 3 chữ số lẻ — dùng khi cần tạo chuỗi từ số JS (fallback). */
const DECIMAL_SCALE = 1000;

/**
 * Tách chuỗi số thập phân thành (dấu, phần nguyên, phần thập phân).
 * Phần thập phân giữ nguyên độ dài — không làm tròn, không cắt.
 */
function parseDecimal(value: string): {
  sign: number;
  units: string;
  frac: string;
} {
  const raw = (value ?? "").trim();
  const match = /^(-)?(\d+)(?:[.,](\d+))?$/.exec(raw);
  if (!match) return { sign: 1, units: "0", frac: "" };
  const sign = match[1] ? -1 : 1;
  const units = match[2].replace(/^0+(?=\d)/, "");
  const frac = match[3] ?? "";
  return { sign, units, frac };
}

/** Độ chính xác (số chữ số lẻ) dùng cho phép tính giữa hai chuỗi. */
function fracScale(a: string, b: string): number {
  return Math.max(a.length, b.length);
}

/**
 * Cộng hai chuỗi số thập phân, giữ đủ chữ số lẻ để không mất độ chính xác.
 * Trả về chuỗi chuẩn hóa (phần nguyên không leading zero, phần lẻ giữ nguyên).
 */
function addDecimal(a: string, b: string): string {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  const scale = fracScale(left.frac, right.frac);
  const toUnits = (
    units: string,
    frac: string,
    sign: number,
  ): number =>
    sign *
    (Number(units) * 10 ** scale + Number(frac.padEnd(scale, "0") || "0"));
  const total =
    toUnits(left.units, left.frac, left.sign) +
    toUnits(right.units, right.frac, right.sign);
  return formatDecimalParts(total, scale);
}

/** Trừ hai chuỗi số thập phân, giữ đủ chữ số lẻ. */
function subtractDecimal(a: string, b: string): string {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  const scale = fracScale(left.frac, right.frac);
  const toUnits = (
    units: string,
    frac: string,
    sign: number,
  ): number =>
    sign *
    (Number(units) * 10 ** scale + Number(frac.padEnd(scale, "0") || "0"));
  const total =
    toUnits(left.units, left.frac, left.sign) -
    toUnits(right.units, right.frac, right.sign);
  return formatDecimalParts(total, scale);
}

/** Chuyển tổng nguyên (đã scale) về chuỗi thập phân chuẩn hóa. */
function formatDecimalParts(total: number, scale: number): string {
  const negative = total < 0;
  const abs = Math.abs(total);
  const divisor = 10 ** scale;
  const units = String(Math.floor(abs / divisor));
  const frac = scale
    ? String(abs % divisor).padStart(scale, "0")
    : "";
  return `${negative ? "-" : ""}${units}${frac ? `.${frac}` : ""}`;
}

/** Chuỗi số thập phân -> số JS (chỉ dùng để so sánh dấu / sắp xếp). */
function decimalToNumber(value: string): number {
  return Number(value.replace(",", ".")) || 0;
}

/**
 * Định dạng chuỗi số thập phân theo chuẩn vi-VN:
 * "105.478" -> "105.478", "-95.442893" -> "-95.442,893", "200.920893" -> "200.920,893".
 * Giữ đúng phần thập phân của dữ liệu (không làm tròn, không bỏ số 0 thừa).
 */
function formatDecimal(value: string): string {
  const { sign, units, frac } = parseDecimal(value);
  const grouped = units.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const trimmedFrac = frac.replace(/0+$/, "");
  const decimalPart = trimmedFrac ? `,${trimmedFrac}` : "";
  return `${sign < 0 ? "-" : ""}${grouped}${decimalPart}`;
}

/**
 * Số dư âm = cảnh báo dữ liệu (tồn cuối < 0). Hiển thị dạng badge đỏ để
 * kế toán nhận ra ngay mà không phải đọc chữ số. Không ẩn — vẫn hiện con
 * số để đối chiếu (BA 2026-12-07).
 */
const NEGATIVE_THRESHOLD = -0.0000001;

function isNegativeClosing(value: number): boolean {
  return value < NEGATIVE_THRESHOLD;
}

/** Chuỗi dấu + cho số âm để kế toán đọc nhanh, ví dụ "-95.442,893". */
function formatSignedNumber(value: number): string {
  const text = formatNumber(Math.abs(value));
  return value < 0 ? `-${text}` : text;
}

/** Tồn cuối âm theo CHUỖI (không qua Number để không mất phần thập phân). */
function isNegativeDecimal(value: string): boolean {
  return parseDecimal(value).sign < 0 && decimalToNumber(value) !== 0;
}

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

/**
 * Tổng tồn cuối của nhóm — cộng trên CHUỖI thập phân để giữ đúng phần
 * lẻ (vd -95.442893 + 9 = -86.442893, không phải -86.443).
 */
function getGroupClosingText(rows: SummaryRow[]): string {
  return rows.reduce(
    (total, row) => addDecimal(total, row.closingText),
    "0"
  );
}

/** Tổng một cột số của nhóm, cộng trên chuỗi thập phân. */
function getGroupSumText(
  rows: SummaryRow[],
  key: "openingText" | "inboundText" | "outboundText"
): string {
  return rows.reduce(
    (total, row) => addDecimal(total, row[key]),
    "0"
  );
}

export default function StockReport({
  data = [],
  warehouses = defaultWarehouses,
  loading = false,
  error = null,
  enableFinishedGoods = false,
  onRetry,
  refreshToken = 0,
  onRefresh,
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

  /**
   * BA 2026-12-07: nhóm mở SẴN (mặc định) — kế toán xem ngay số liệu
   * không phải bấm thêm 1 nhóm. `null` = "chưa chọn gì" -> mặc định mở
   * hết; mảng rỗng = đã bấm "Thu gọn tất cả".
   */
  const [expandedGroups, setExpandedGroups] = useState<
    string[] | null
  >(null);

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

  /**
   * BA 2026-12-07: khi trang báo cáo được yêu cầu làm mới (poll hoặc phiếu
   * nhập/xuất vừa ghi sổ ở tab khác), gọi `onRefresh` -> trang cha fetch
   * lại số liệu. Không tự fetch trong component này để giữ 1 nguồn dữ liệu.
   */
  useEffect(() => {
    if (refreshToken === 0) return;
    onRefresh?.();
  }, [refreshToken, onRefresh]);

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

    // Áp dụng bộ lọc mới -> mở lại tất cả nhóm để kế toán thấy ngay số.
    setExpandedGroups(null);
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

      // Tồn cuối: lấy chuỗi CHÍNH XÁC của BE nếu có; không thì tự tính.
      const itemOpening =
        item.openingRaw ?? item.opening.toFixed(DECIMAL_SCALE);
      const itemInbound =
        item.inboundRaw ?? item.inbound.toFixed(DECIMAL_SCALE);
      const itemOutbound =
        item.outboundRaw ?? item.outbound.toFixed(DECIMAL_SCALE);
      const itemClosing =
        item.closingRaw ??
        subtractDecimal(
          addDecimal(itemOpening, itemInbound),
          itemOutbound,
        );

      const existing = map.get(key);

      if (existing) {
        existing.opening += item.opening;
        existing.inbound += item.inbound;
        existing.outbound += item.outbound;

        // Cộng dồn trên CHUỖI thập phân -> không sai số lẻ.
        existing.openingText = addDecimal(
          existing.openingText,
          itemOpening,
        );
        existing.inboundText = addDecimal(
          existing.inboundText,
          itemInbound,
        );
        existing.outboundText = addDecimal(
          existing.outboundText,
          itemOutbound,
        );
        existing.closingText = addDecimal(
          existing.closingText,
          itemClosing,
        );
        existing.closing = decimalToNumber(existing.closingText);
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
          openingText: itemOpening,
          inboundText: itemInbound,
          outboundText: itemOutbound,
          closing: decimalToNumber(itemClosing),
          closingText: itemClosing,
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

  /**
   * BA 2026-12-07: đếm dòng tồn cuối âm để cảnh báo ngay đầu bảng —
   * kế toán không phải lướt tìm ô đỏ.
   */
  const negativeRows = useMemo(
    () =>
      summaryRows.filter((row) => isNegativeClosing(row.closing)),
    [summaryRows],
  );

  /**
   * BA 2026-12-07: nhóm mở sẵn.
   * - `expandedGroups === null` -> mở tất cả (mặc định).
   * - `expandedGroups` là mảng -> chỉ mở các nhóm trong mảng.
   * Từ khóa tìm kiếm luôn mở tất cả (người dùng đang tìm một mã cụ thể).
   */
  const isGroupExpanded = (key: string): boolean =>
    keyword.trim().length > 0 ||
    expandedGroups === null ||
    expandedGroups.includes(key);

  const toggleGroup = (key: string) => {
    setExpandedGroups((previous) => {
      const current =
        previous === null
          ? groupedRows.map((group) => group.key)
          : previous;
      return current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key];
    });
  };

  /** Thu gọn / mở tất cả nhóm (nút một chạm cho kế toán). */
  const allGroupsExpanded =
    expandedGroups === null ||
    expandedGroups.length >= groupedRows.length;

  const toggleAllGroups = () => {
    setExpandedGroups(
      allGroupsExpanded ? [] : groupedRows.map((group) => group.key),
    );
  };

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
        rows: summaryRows.map((row) => ({
          code: row.code,
          name: row.name,
          warehouse: row.warehouse,
          unit: row.unit,
          opening: row.opening,
          inbound: row.inbound,
          outbound: row.outbound,
          closing: row.closing,
          openingText: row.openingText,
          inboundText: row.inboundText,
          outboundText: row.outboundText,
          closingText: row.closingText,
        })),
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
    color: isNegativeClosing(value) ? "#b91c1c" : "#355575",
  });

  /**
   * Ô tồn cuối: số âm -> badge đỏ nổi bật (BA 2026-12-07). Vẫn hiện
   * đủ con số để đối chiếu, chỉ thêm nền/viền cảnh báo.
   */
  const closingCell = (value: number): CSSProperties => ({
    ...tdStyle,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 700,
    color: isNegativeClosing(value) ? "#b91c1c" : BLUE,
  });

  const renderMaterialRow = (
    row: SummaryRow,
    indent = false
  ) => (
    <tr key={row.key} className={indent ? "rpt-row-child" : "rpt-row"}>
      <td
        className="rpt-cell-code"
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
        {formatDecimal(row.openingText)}
      </td>

      <td style={numberCell(row.inbound)}>
        {formatDecimal(row.inboundText)}
      </td>

      <td style={numberCell(row.outbound)}>
        {formatDecimal(row.outboundText)}
      </td>

      {isNegativeClosing(row.closing) ? (
        <td
          className="rpt-cell-closing rpt-cell-negative"
          style={closingCell(row.closing)}
        >
          <span
            className="rpt-neg-badge"
            title="Tồn cuối âm — cần kiểm tra lại số liệu"
          >
            {formatDecimal(row.closingText)}
          </span>
        </td>
      ) : (
        <td className="rpt-cell-closing" style={closingCell(row.closing)}>
          {formatDecimal(row.closingText)}
        </td>
      )}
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
              // Đổi tab -> mở lại tất cả nhóm của tab mới.
              setExpandedGroups(null);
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

              <div
                className="rpt-table-tools"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                {applied.groupMode === "GROUP" &&
                  groupedRows.length > 0 && (
                    <button
                      type="button"
                      className="rpt-btn rpt-btn-ghost"
                      onClick={toggleAllGroups}
                      aria-label={
                        allGroupsExpanded
                          ? "Thu gọn tất cả nhóm"
                          : "Mở tất cả nhóm"
                      }
                    >
                      {allGroupsExpanded
                        ? "▴ Thu gọn tất cả"
                        : "▾ Mở tất cả"}
                    </button>
                  )}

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
            </div>

            {negativeRows.length > 0 && (
              <p
                role="status"
                className="rpt-warn-strip"
                style={{
                  margin: 0,
                  padding: "9px 15px",
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                ⚠ {negativeRows.length} dòng có tồn cuối âm — kiểm tra
                lại số liệu nhập/xuất trước khi dùng để đối chiếu.
              </p>
            )}

            <div
              className="rpt-table-scroll"
              style={{ overflowX: "auto" }}
            >
              <table
                className="rpt-table"
                style={{
                  width: "100%",
                  minWidth: 900,
                  borderCollapse: "separate",
                  borderSpacing: 0,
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
                    ].map((heading, index) => (
                      <th
                        key={heading}
                        scope="col"
                        className={
                          index === 0
                            ? "rpt-sticky-col"
                            : undefined
                        }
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
                      const expanded = isGroupExpanded(group.key);

                      const units = new Set(
                        group.rows.map((row) => row.unit)
                      );

                      const mixedUnits = units.size > 1;

                      const groupTotals = {
                        opening: getTotal(group.rows, "opening"),
                        inbound: getTotal(group.rows, "inbound"),
                        outbound: getTotal(group.rows, "outbound"),
                        closing: getTotal(group.rows, "closing"),
                      };

                      const groupClosingText =
                        getGroupClosingText(group.rows);

                      return (
                        <Fragment key={group.key}>
                          <tr className="rpt-row-group">
                            <td style={tdStyle}>
                              <button
                                type="button"
                                className="rpt-group-toggle"
                                aria-expanded={expanded}
                                onClick={() => toggleGroup(group.key)}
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
                                <span
                                  className="rpt-caret"
                                  aria-hidden="true"
                                >
                                  {expanded ? "▾" : "▸"}
                                </span>{" "}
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
                            ).map((key) => {
                              const value = groupTotals[key];
                              const negative =
                                key === "closing" &&
                                isNegativeDecimal(groupClosingText);

                              if (negative) {
                                return (
                                  <td
                                    key={key}
                                    className="rpt-cell-closing rpt-cell-negative"
                                  >
                                    <span
                                      className="rpt-neg-badge"
                                      title="Tồn cuối âm — cần kiểm tra lại số liệu"
                                    >
                                      {formatDecimal(groupClosingText)}
                                    </span>
                                  </td>
                                );
                              }

                              return (
                                <td
                                  key={key}
                                  style={{
                                    ...tdStyle,
                                    fontWeight: 700,
                                    textAlign: "right",
                                    fontVariantNumeric:
                                      "tabular-nums",
                                  }}
                                >
                                  {mixedUnits
                                    ? "—"
                                    : formatDecimal(
                                        getGroupSumText(
                                          group.rows,
                                          key === "opening"
                                            ? "openingText"
                                            : key === "inbound"
                                              ? "inboundText"
                                              : "outboundText",
                                        ),
                                      )}
                                </td>
                              );
                            })}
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
