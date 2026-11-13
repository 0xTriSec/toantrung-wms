
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type {
  OutboundVoucher,
  OutboundItem,
  OutboundType,
} from "./OutboundList";
import { isOverAvailable, isPositiveQuantity } from "./outboundDomain";
import { getEntities } from "../material-catalog/materialStorage";

// Kiểu dữ liệu công trình sử dụng riêng cho module Xuất kho.
// Khi tích hợp backend, có thể truyền danh sách thật qua props projects.
type ProjectSite = {
  id: string;
  code: string;
  name: string;
  customer: string;
  recipient?: string;
  address: string;
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
};

// Dữ liệu demo để kiểm thử khi chưa kết nối API Công trình.
const demoProjects: ProjectSite[] = [
  {
    id: "1",
    code: "CT-001",
    name: "Thi công màn hình LED Quận 1",
    customer: "Khách hàng demo",
    address: "Quận 1, TP.HCM",
    status: "IN_PROGRESS",
  },
  {
    id: "2",
    code: "CT-002",
    name: "Lắp đặt hệ thống LED",
    customer: "Khách hàng demo",
    address: "TP.HCM",
    status: "PLANNED",
  },
];

type WarehouseCode = "KCTY" | "KHOTP" | "THUHOI";

interface StockLot {
  warehouse: WarehouseCode;
  materialCode: string;
  materialName: string;
  lotCode: string;
  unit: string;
  available: number;
}

interface FormLine {
  id: number;
  materialCode: string;
  lotCode: string;
  quantity: number;
  unitPrice: number;
}

interface OutboundCreateProps {
  stockLots?: StockLot[];
  projects?: ProjectSite[];
  initialVoucher?: OutboundVoucher;
  onSave?: (
    voucher: OutboundVoucher
  ) => void | Promise<void>;
  onBack?: () => void;
  canConfirm?: boolean;
}

const DEMO_STOCK: StockLot[] = [
  {
    warehouse: "KCTY",
    materialCode: "LED-P3",
    materialName: "Module LED P3",
    lotCode: "LO-001",
    unit: "Tấm",
    available: 120,
  },
  {
    warehouse: "KCTY",
    materialCode: "LED-P3",
    materialName: "Module LED P3",
    lotCode: "LO-004",
    unit: "Tấm",
    available: 50,
  },
  {
    warehouse: "KCTY",
    materialCode: "PSU-5V",
    materialName: "Nguồn LED 5V",
    lotCode: "LO-002",
    unit: "Cái",
    available: 80,
  },
  {
    warehouse: "KHOTP",
    materialCode: "CARD-RV",
    materialName: "Card nhận tín hiệu",
    lotCode: "LO-003",
    unit: "Cái",
    available: 35,
  },
  {
    warehouse: "THUHOI",
    materialCode: "LED-P3",
    materialName: "Module LED P3 thu hồi",
    lotCode: "TH-001",
    unit: "Tấm",
    available: 12,
  },
];

const OUTBOUND_TYPES: {
  value: OutboundType;
  label: string;
}[] = [
  { value: "PROJECT", label: "Xuất theo công trình" },
  { value: "INTERNAL", label: "Xuất nội bộ" },
  { value: "LOAN", label: "Cho mượn" },
  { value: "WARRANTY", label: "Bảo hành" },
  { value: "DISPLAY", label: "Trưng bày" },
];

const WAREHOUSES: {
  code: WarehouseCode;
  name: string;
}[] = [
  { code: "KCTY", name: "KCTY - Kho công ty" },
  { code: "KHOTP", name: "KHOTP - Kho thành phẩm" },
  { code: "THUHOI", name: "THUHOI - Kho thu hồi" },
];

const COLORS = {
  blue: "#0756a6",
  dark: "#102c4a",
  muted: "#64748b",
  border: "#dbe5ef",
  background: "#f3f7fb",
  red: "#dc2626",
  green: "#15803d",
};

const inputStyle: CSSProperties = {
  width: "100%",
  padding: "11px 12px",
  border: `1px solid ${COLORS.border}`,
  borderRadius: 7,
  color: COLORS.dark,
  background: "#fff",
  boxSizing: "border-box",
  fontSize: 13,
  minHeight: 41,
};

const labelStyle: CSSProperties = {
  display: "block",
  marginBottom: 7,
  fontSize: 12,
  fontWeight: 600,
  color: "#294869",
};

const cardStyle: CSSProperties = {
  background: "#fff",
  padding: 20,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 9,
  marginBottom: 18,
};

const buttonStyle: CSSProperties = {
  padding: "10px 16px",
  border: `1px solid ${COLORS.border}`,
  borderRadius: 7,
  background: "#fff",
  color: COLORS.blue,
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 13,
};

function getToday(): string {
  const now = new Date();

  return new Date(
    now.getTime() - now.getTimezoneOffset() * 60000
  )
    .toISOString()
    .slice(0, 10);
}

function createLine(id: number): FormLine {
  return {
    id,
    materialCode: "",
    lotCode: "",
    quantity: 1,
    unitPrice: 0,
  };
}

function formatNumber(value: number): string {
  return value.toLocaleString("vi-VN");
}

export default function OutboundCreate({
  stockLots = DEMO_STOCK,
  projects = demoProjects,
  initialVoucher,
  onSave,
  onBack,
  canConfirm = false,
}: OutboundCreateProps) {
  const isEditing = Boolean(initialVoucher);

  const [warehouse, setWarehouse] = useState<WarehouseCode>(
    (initialVoucher?.warehouse as WarehouseCode) || "KCTY"
  );

  const [type, setType] = useState<OutboundType>(
    initialVoucher?.type || "PROJECT"
  );

  const [date, setDate] = useState(
    initialVoucher?.date || getToday()
  );

  const [projectCode, setProjectCode] = useState(
    initialVoucher?.projectCode || ""
  );

  const [receiver, setReceiver] = useState(
    initialVoucher?.receiver || ""
  );

  const [note, setNote] = useState(initialVoucher?.description || "");
  const [productionOrderCode, setProductionOrderCode] = useState(initialVoucher?.productionOrderCode || "");
  const [spctCode, setSpctCode] = useState(initialVoucher?.spctCode || "");
  const [contractCode, setContractCode] = useState(initialVoucher?.contractCode || "");
  const [nxCode, setNxCode] = useState(initialVoucher?.nxCode || "");
  const [departmentCode, setDepartmentCode] = useState(initialVoucher?.departmentCode || "");

  const [lines, setLines] = useState<FormLine[]>(() => {
    if (initialVoucher?.items.length) {
      return initialVoucher.items.map((item, index) => ({
        id: index + 1,
        materialCode: item.materialCode,
        lotCode: item.lotCode,
        quantity: item.quantity,
        unitPrice: item.unitPrice ?? 0,
      }));
    }

    return [createLine(1)];
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const receiverOptions = useMemo(() => {
    try {
      const partners = getEntities("suppliers").filter(
        (item) => item.isActive && (item.partnerType === "CUSTOMER" || item.partnerType === "TEAM")
      );
      return partners.map((item) => `${item.code} · ${item.name}`);
    } catch {
      return [];
    }
  }, []);

  // Chỉ hiển thị công trình đang lập kế hoạch hoặc đang triển khai.
  const availableProjects = useMemo(
    () =>
      projects.filter(
        (project) =>
          project.status === "PLANNED" ||
          project.status === "IN_PROGRESS"
      ),
    [projects]
  );

  const selectedProject = availableProjects.find(
    (project) => project.code === projectCode
  );

  // Lọc tồn kho theo kho đang chọn.
  const warehouseStock = useMemo(
    () =>
      stockLots.filter(
        (item) => item.warehouse === warehouse
      ),
    [stockLots, warehouse]
  );

  const materials = useMemo(() => {
    const map = new Map<string, string>();

    warehouseStock.forEach((item) => {
      map.set(item.materialCode, item.materialName);
    });

    return Array.from(map, ([code, name]) => ({
      code,
      name,
    }));
  }, [warehouseStock]);

  const recoveredSuggestions = useMemo(() => {
    if (warehouse === "THUHOI") return [];
    const selectedCodes = new Set(lines.map((line) => line.materialCode).filter(Boolean));
    return stockLots.filter((item) => item.warehouse === "THUHOI" && selectedCodes.has(item.materialCode));
  }, [lines, stockLots, warehouse]);

  const useRecoveredStock = (item: StockLot) => {
    setWarehouse("THUHOI");
    setLines([{
      id: 1,
      materialCode: item.materialCode,
      lotCode: item.lotCode,
      quantity: Math.min(1, item.available),
      unitPrice: 0,
    }]);
    setMessage("");
  };

  const getLot = (line: FormLine) => {
    return warehouseStock.find(
      (item) =>
        item.materialCode === line.materialCode &&
        item.lotCode === line.lotCode
    );
  };

  // Tổng số lượng được chọn của cùng một mã lô.
  const allocatedQuantity = (
    materialCode: string,
    lotCode: string
  ): number =>
    lines
      .filter(
        (line) =>
          line.materialCode === materialCode &&
          line.lotCode === lotCode
      )
      .reduce(
        (sum, line) =>
          sum +
          (Number.isFinite(line.quantity)
            ? line.quantity
            : 0),
        0
      );

  const getLineError = (line: FormLine): string => {
    if (!line.materialCode) {
      return "Chưa chọn vật tư";
    }

    if (!line.lotCode) {
      return "Chưa chọn mã lô";
    }

    const lot = getLot(line);

    if (!lot) {
      return "Mã lô không tồn tại trong kho";
    }

    if (!isPositiveQuantity(line.quantity)) {
      return "Số lượng phải lớn hơn 0";
    }

    return "";
  };

  const getLineWarning = (line: FormLine): string => {
    const lot = getLot(line);
    if (!lot || !isPositiveQuantity(line.quantity)) return "";
    const allocated = allocatedQuantity(line.materialCode, line.lotCode);
    return isOverAvailable(allocated, lot.available)
      ? `Cảnh báo vượt tồn khả dụng (${formatNumber(lot.available)} ${lot.unit}); vẫn được phép ghi nhận`
      : "";
  };

  const hasInvalidLines =
    lines.length === 0 ||
    lines.some((line) => Boolean(getLineError(line)));

  const updateLine = (
    id: number,
    changes: Partial<FormLine>
  ) => {
    setLines((current) =>
      current.map((line) =>
        line.id === id
          ? { ...line, ...changes }
          : line
      )
    );

    setMessage("");
  };

  const addLine = () => {
    setLines((current) => [
      ...current,
      createLine(
        Math.max(0, ...current.map((line) => line.id)) + 1
      ),
    ]);
  };

  const removeLine = (id: number) => {
    setLines((current) =>
      current.filter((line) => line.id !== id)
    );
  };

  const changeWarehouse = (value: WarehouseCode) => {
    setWarehouse(value);
    setLines([createLine(1)]);
    setMessage("");
  };

  const changeType = (value: OutboundType) => {
    setType(value);
    setProjectCode("");
    setMessage("");
  };

  const changeProject = (code: string) => {
    setProjectCode(code);

    const project = availableProjects.find(
      (item) => item.code === code
    );

    if (project) {
      setReceiver(project.recipient || `${project.code} · ${project.name}`);
    } else {
      setReceiver("");
    }

    setMessage("");
  };

  const buildItems = (): OutboundItem[] =>
    lines.map((line) => {
      const lot = getLot(line);

      if (!lot) {
        throw new Error(
          "Vật tư hoặc mã lô không còn hợp lệ."
        );
      }

      return {
        materialCode: lot.materialCode,
        materialName: lot.materialName,
        lotCode: lot.lotCode,
        unit: lot.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        amount: line.quantity * line.unitPrice,
      };
    });

  const handleSubmit = async (
    nextStatus: "DRAFT" | "COMPLETED"
  ) => {
    if (saving) return;

    setMessage("");

    if (!date) {
      setMessage("Vui lòng chọn ngày xuất.");
      return;
    }

    if (type === "PROJECT" && !selectedProject) {
      setMessage("Vui lòng chọn công trình hợp lệ.");
      return;
    }

    if (!receiver.trim()) {
      setMessage("Vui lòng nhập đối tượng nhận.");
      return;
    }

    if (type === "INTERNAL" && !note.trim()) {
      setMessage("Vui lòng nhập lý do xuất nội bộ.");
      return;
    }

    if (nextStatus === "COMPLETED" && !canConfirm) {
      setMessage("Bạn không có quyền xác nhận xuất kho.");
      return;
    }

    if (hasInvalidLines) {
      setMessage(
        "Danh sách vật tư chưa hợp lệ. Kiểm tra mã lô và số lượng."
      );
      return;
    }

    if (!onSave) {
      setMessage(
        "Chưa kết nối hàm lưu phiếu từ hệ thống quản lý."
      );
      return;
    }

    setSaving(true);

    try {
      const id =
        initialVoucher?.id || crypto.randomUUID();

      const newVoucher: OutboundVoucher = {
        id,
        code:
          initialVoucher?.code ||
          `PX-${new Date().getFullYear()}-${id
            .slice(0, 8)
            .toUpperCase()}`,
        date,
        warehouse,
        type,
        receiver: receiver.trim(),
        projectCode:
          type === "PROJECT"
            ? projectCode
            : undefined,
        productionOrderCode: productionOrderCode.trim() || undefined,
        spctCode: spctCode.trim() || undefined,
        contractCode: contractCode.trim() || undefined,
        nxCode: nxCode.trim() || undefined,
        departmentCode: departmentCode.trim() || undefined,
        description: note.trim() || undefined,
        status: nextStatus,
        createdBy:
          initialVoucher?.createdBy ||
          "Người dùng demo",
        items: buildItems(),
      };

      await onSave(newVoucher);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Không thể lưu phiếu xuất."
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedLinesCount = lines.length;

  const validQuantity = lines.reduce(
    (total, line) =>
      total +
      (isPositiveQuantity(line.quantity)
        ? line.quantity
        : 0),
    0
  );

  const totalAmount = lines.reduce(
    (total, line) => total + (isPositiveQuantity(line.quantity) && line.unitPrice >= 0 ? line.quantity * line.unitPrice : 0),
    0
  );

  return (
    <main
      style={{
        padding: "24px 20px",
        background: COLORS.background,
        minHeight: "100vh",
        color: COLORS.dark,
        fontFamily: "Arial, sans-serif",
      }}
    >
      {/* HEADER */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 24,
              margin: "0 0 7px",
            }}
          >
            {isEditing
              ? "Chỉnh sửa phiếu xuất kho"
              : "Tạo phiếu xuất kho"}
          </h1>

          <p
            style={{
              color: COLORS.muted,
              margin: 0,
              fontSize: 12,
            }}
          >
            Quản lý xuất vật tư theo kho,
            mã lô và đối tượng nhận
          </p>
        </div>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={buttonStyle}
          >
            ← Quay lại
          </button>
        )}
      </header>

      {/* THÔNG TIN PHIẾU */}
      <section style={cardStyle}>
        <h2
          style={{
            fontSize: 17,
            margin: "0 0 18px",
            paddingBottom: 12,
            borderBottom: `1px solid ${COLORS.border}`,
          }}
        >
          Thông tin phiếu xuất
        </h2>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 18,
          }}
        >
          <div>
            <label style={labelStyle}>
              Ngày xuất *
            </label>

            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>
              Kho xuất *
            </label>

            <select
              value={warehouse}
              onChange={(e) =>
                changeWarehouse(
                  e.target.value as WarehouseCode
                )
              }
              style={inputStyle}
            >
              {WAREHOUSES.map((item) => (
                <option
                  key={item.code}
                  value={item.code}
                >
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={labelStyle}>
              Loại xuất *
            </label>

            <select
              value={type}
              onChange={(e) =>
                changeType(
                  e.target.value as OutboundType
                )
              }
              style={inputStyle}
            >
              {OUTBOUND_TYPES.map((item) => (
                <option
                  key={item.value}
                  value={item.value}
                >
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          {type === "PROJECT" && (
            <div>
              <label style={labelStyle}>
                Công trình *
              </label>

              <select
                value={projectCode}
                onChange={(e) =>
                  changeProject(e.target.value)
                }
                style={inputStyle}
              >
                <option value="">
                  -- Chọn công trình --
                </option>

                {availableProjects.map((project) => (
                  <option
                    key={project.id}
                    value={project.code}
                  >
                    {project.code} - {project.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label style={labelStyle}>
              {type === "PROJECT"
                ? "Đối tượng nhận / Công trình *"
                : "Bộ phận / Đối tượng nhận *"}
            </label>

            <input
              type="text"
              list={type === "PROJECT" ? undefined : "outbound-receiver-options"}
              value={receiver}
              onChange={(e) =>
                setReceiver(e.target.value)
              }
              readOnly={type === "PROJECT"}
              placeholder="Nhập nơi nhận..."
              style={{
                ...inputStyle,
                background:
                  type === "PROJECT"
                    ? "#f8fafc"
                    : "#fff",
              }}
            />
            {type !== "PROJECT" && <datalist id="outbound-receiver-options">{receiverOptions.map((option) => <option key={option} value={option} />)}</datalist>}
          </div>
        </div>

        {type === "PROJECT" && selectedProject && (
          <div
            style={{
              marginTop: 16,
              padding: 13,
              background: "#eff6ff",
              border: "1px solid #bfdbfe",
              borderRadius: 7,
              fontSize: 12,
              color: "#1d4ed8",
            }}
          >
            <strong>
              {selectedProject.code} - {selectedProject.name}
            </strong>

            <div style={{ marginTop: 5 }}>
              Khách hàng: {selectedProject.customer}
            </div>

            <div>
              Địa điểm: {selectedProject.address}
            </div>
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 14,
            marginTop: 18,
          }}
        >
          <div>
            <label style={labelStyle}>Mã lệnh xuất / lệnh sản xuất</label>
            <input value={productionOrderCode} onChange={(e) => setProductionOrderCode(e.target.value)} style={inputStyle} placeholder="Ví dụ: LSX-2026-001" />
          </div>
          <div>
            <label style={labelStyle}>Mã SPCT</label>
            <input value={spctCode} onChange={(e) => setSpctCode(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Mã HĐ</label>
            <input value={contractCode} onChange={(e) => setContractCode(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Mã NX</label>
            <input value={nxCode} onChange={(e) => setNxCode(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Mã BP</label>
            <input value={departmentCode} onChange={(e) => setDepartmentCode(e.target.value)} style={inputStyle} />
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <label style={labelStyle}>
            {type === "INTERNAL" ? "Lý do xuất nội bộ *" : "Diễn giải / Ghi chú"}
          </label>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder={type === "INTERNAL" ? "Nhập lý do xuất nội bộ..." : "Nhập diễn giải hoặc ghi chú..."}
            style={inputStyle}
          />
        </div>
      </section>

      {/* DANH SÁCH VẬT TƯ */}
      <section style={cardStyle}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 18,
          }}
        >
          <h2
            style={{
              fontSize: 17,
              margin: 0,
            }}
          >
            Danh sách vật tư xuất
          </h2>

          <button
            type="button"
            onClick={addLine}
            style={{
              ...buttonStyle,
              color: COLORS.blue,
            }}
          >
            + Thêm vật tư
          </button>
        </div>

        {recoveredSuggestions.length > 0 && (
          <div style={{ marginBottom: 16, padding: 14, border: "1px solid #93c5fd", borderRadius: 8, background: "#eff6ff", color: "#1e40af", fontSize: 13 }}>
            <strong>Gợi ý ưu tiên vật tư thu hồi cùng loại</strong>
            {recoveredSuggestions.map((item) => (
              <div key={`${item.materialCode}-${item.lotCode}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 8 }}>
                <span>{item.materialName} · lô {item.lotCode} · còn {formatNumber(item.available)} {item.unit}</span>
                <button type="button" style={buttonStyle} onClick={() => useRecoveredStock(item)}>Dùng kho thu hồi</button>
              </div>
            ))}
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 1220,
              borderCollapse: "collapse",
              textAlign: "left",
            }}
          >
            <thead style={{ background: "#f4f8fc" }}>
              <tr>
                {[
                  "STT",
                  "VẬT TƯ",
                  "MÃ LÔ",
                  "TỒN KHẢ DỤNG",
                  "SỐ LƯỢNG XUẤT",
                  "ĐƠN GIÁ",
                  "THÀNH TIỀN",
                  "TRẠNG THÁI",
                  "THAO TÁC",
                ].map((heading) => (
                  <th
                    key={heading}
                    style={{
                      padding: 12,
                      color: "#58728d",
                      fontSize: 11,
                      textAlign: "left",
                      borderBottom: `1px solid ${COLORS.border}`,
                    }}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {lines.map((line, index) => {
                const lot = getLot(line);
                const error = getLineError(line);
                const warning = getLineWarning(line);

                const availableLots =
                  warehouseStock.filter(
                    (item) =>
                      item.materialCode ===
                      line.materialCode
                  );

                const allocated = lot
                  ? allocatedQuantity(
                      line.materialCode,
                      line.lotCode
                    )
                  : 0;

                return (
                  <tr
                    key={line.id}
                    style={{
                      borderBottom:
                        "1px solid #e9eff5",
                    }}
                  >
                    <td style={{ padding: 10 }}>
                      {index + 1}
                    </td>

                    <td style={{ padding: 10 }}>
                      <select
                        aria-label="Chọn vật tư"
                        value={line.materialCode}
                        onChange={(e) =>
                          updateLine(line.id, {
                            materialCode: e.target.value,
                            lotCode: "",
                          })
                        }
                        style={inputStyle}
                      >
                        <option value="">
                          -- Chọn vật tư --
                        </option>

                        {materials.map((item) => (
                          <option
                            key={item.code}
                            value={item.code}
                          >
                            {item.name} ({item.code})
                          </option>
                        ))}
                      </select>
                    </td>

                    <td style={{ padding: 10 }}>
                      <select
                        aria-label="Chọn mã lô"
                        value={line.lotCode}
                        disabled={!line.materialCode}
                        onChange={(e) =>
                          updateLine(line.id, {
                            lotCode: e.target.value,
                          })
                        }
                        style={inputStyle}
                      >
                        <option value="">
                          -- Chọn mã lô --
                        </option>

                        {availableLots.map((item) => (
                          <option
                            key={item.lotCode}
                            value={item.lotCode}
                          >
                            {item.lotCode}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td
                      style={{
                        padding: 10,
                        fontWeight: 600,
                        color: COLORS.blue,
                      }}
                    >
                      {lot
                        ? `${formatNumber(
                            lot.available
                          )} ${lot.unit}`
                        : "—"}

                      {lot && allocated > 0 && (
                        <div
                          style={{
                            fontSize: 11,
                            color: COLORS.muted,
                            fontWeight: 400,
                            marginTop: 5,
                          }}
                        >
                          Đang chọn:{" "}
                          {formatNumber(allocated)}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: 10 }}>
                      <input
                        aria-label="Số lượng xuất"
                        type="number"
                        min={0.001}
                        step="any"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.id, {
                            quantity: Number(
                              e.target.value
                            ),
                          })
                        }
                        style={{
                          ...inputStyle,
                          width: 115,
                        }}
                      />
                    </td>

                    <td style={{ padding: 10 }}>
                      <input
                        aria-label="Đơn giá"
                        type="number"
                        min={0}
                        step="any"
                        value={line.unitPrice}
                        onChange={(e) => updateLine(line.id, { unitPrice: Math.max(0, Number(e.target.value)) })}
                        style={{ ...inputStyle, width: 130 }}
                      />
                    </td>

                    <td style={{ padding: 10, whiteSpace: "nowrap" }}>
                      {formatNumber(line.quantity * line.unitPrice)} đ
                    </td>

                    <td
                      style={{
                        padding: 10,
                        fontSize: 12,
                        color: error ? COLORS.red : warning ? "#b4640a" : COLORS.green,
                      }}
                    >
                      {error || warning || "✓ Hợp lệ"}
                    </td>

                    <td style={{ padding: 10 }}>
                      <button
                        type="button"
                        onClick={() =>
                          removeLine(line.id)
                        }
                        style={{
                          ...buttonStyle,
                          color: COLORS.red,
                        }}
                      >
                        Xóa
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {hasInvalidLines && (
          <div
            role="alert"
            style={{
              marginTop: 16,
              padding: 13,
              background: "#fff1f2",
              border: "1px solid #fecdd3",
              borderRadius: 7,
              color: "#b91c1c",
              fontSize: 12,
            }}
          >
            ⚠ Có vật tư chưa hợp lệ. Kiểm tra mã lô và số lượng.
          </div>
        )}

        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            marginTop: 18,
          }}
        >
          <div
            style={{
              padding: 13,
              background: "#eff6ff",
              borderRadius: 7,
              fontSize: 12,
              flex: "1 1 180px",
            }}
          >
            <div>Số dòng vật tư</div>
            <strong
              style={{
                fontSize: 20,
                color: COLORS.blue,
              }}
            >
              {selectedLinesCount}
            </strong>
          </div>

          <div
            style={{
              padding: 13,
              background: "#f0fdf4",
              borderRadius: 7,
              fontSize: 12,
              flex: "1 1 180px",
            }}
          >
            <div>
              Tổng số lượng xuất trên phiếu
            </div>
            <strong
              style={{
                fontSize: 20,
                color: COLORS.green,
              }}
            >
              {formatNumber(validQuantity)}
            </strong>
            <div style={{ fontSize: 11 }}>
              Có thể gồm nhiều đơn vị tính
            </div>
          </div>

          <div
            style={{
              padding: 13,
              background: "#fff7ed",
              borderRadius: 7,
              fontSize: 12,
              flex: "1 1 180px",
            }}
          >
            <div>Tổng thành tiền</div>
            <strong style={{ fontSize: 20, color: "#b4640a" }}>{formatNumber(totalAmount)} đ</strong>
          </div>
        </div>
      </section>

      {/* THÔNG BÁO VÀ THAO TÁC */}
      {message && (
        <div
          role="alert"
          style={{
            padding: 14,
            border: "1px solid #fed7aa",
            background: "#fff7ed",
            color: "#9a3412",
            borderRadius: 7,
            marginBottom: 18,
            fontSize: 13,
          }}
        >
          {message}
        </div>
      )}

      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          padding: 16,
          background: "#fff",
          border: `1px solid ${COLORS.border}`,
          borderRadius: 8,
        }}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={saving}
            style={buttonStyle}
          >
            Hủy thao tác
          </button>
        )}

        <button
          type="button"
          onClick={() => handleSubmit("DRAFT")}
          disabled={
            saving ||
            hasInvalidLines ||
            !onSave
          }
          style={buttonStyle}
        >
          Lưu nháp
        </button>

        <button
          type="button"
          onClick={() => handleSubmit("COMPLETED")}
          disabled={
            saving ||
            hasInvalidLines ||
            !onSave ||
            !canConfirm
          }
          style={{
            ...buttonStyle,
            background: COLORS.blue,
            borderColor: COLORS.blue,
            color: "#fff",
          }}
        >
          {saving ? "Đang lưu..." : "Xác nhận ghi sổ"}
        </button>
      </div>
    </main>
  );
}
