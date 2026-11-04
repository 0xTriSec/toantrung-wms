
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";

import type {
  OutboundVoucher,
  OutboundItem,
  OutboundType,
} from "./OutboundList";

// Kiểu dữ liệu công trình sử dụng riêng cho module Xuất kho.
// Khi tích hợp backend, có thể truyền danh sách thật qua props projects.
type ProjectSite = {
  id: string;
  code: string;
  name: string;
  customer: string;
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
}

interface OutboundCreateProps {
  stockLots?: StockLot[];
  projects?: ProjectSite[];
  initialVoucher?: OutboundVoucher;
  onSave?: (
    voucher: OutboundVoucher
  ) => void | Promise<void>;
  onBack?: () => void;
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

  const [note, setNote] = useState("");

  const [lines, setLines] = useState<FormLine[]>(() => {
    if (initialVoucher?.items.length) {
      return initialVoucher.items.map((item, index) => ({
        id: index + 1,
        materialCode: item.materialCode,
        lotCode: item.lotCode,
        quantity: item.quantity,
      }));
    }

    return [createLine(1)];
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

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

    if (
      !Number.isInteger(line.quantity) ||
      line.quantity <= 0
    ) {
      return "Số lượng phải là số nguyên dương";
    }

    if (
      allocatedQuantity(
        line.materialCode,
        line.lotCode
      ) > lot.available
    ) {
      return `Vượt tồn khả dụng (${formatNumber(
        lot.available
      )} ${lot.unit})`;
    }

    return "";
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
      setReceiver(project.name);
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
      };
    });

  const handleSubmit = async (
    nextStatus: "DRAFT" | "PENDING"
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

    if (hasInvalidLines) {
      setMessage(
        "Danh sách vật tư chưa hợp lệ. Kiểm tra mã lô, số lượng và tồn khả dụng."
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
      (Number.isInteger(line.quantity) &&
      line.quantity > 0
        ? line.quantity
        : 0),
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

        <div style={{ marginTop: 18 }}>
          <label style={labelStyle}>
            Ghi chú nội bộ
          </label>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Ghi chú bổ sung (chưa lưu trong dữ liệu demo)..."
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

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: 950,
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
                        min={1}
                        step={1}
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

                    <td
                      style={{
                        padding: 10,
                        fontSize: 12,
                        color: error
                          ? COLORS.red
                          : COLORS.green,
                      }}
                    >
                      {error || "✓ Hợp lệ"}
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
            ⚠ Có vật tư chưa hợp lệ. Kiểm tra
            mã lô, số lượng và tồn khả dụng.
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
              Tổng số lượng nhập trên phiếu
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
          onClick={() => handleSubmit("PENDING")}
          disabled={
            saving ||
            hasInvalidLines ||
            !onSave
          }
          style={{
            ...buttonStyle,
            background: COLORS.blue,
            borderColor: COLORS.blue,
            color: "#fff",
          }}
        >
          {saving ? "Đang lưu..." : "Gửi duyệt"}
        </button>
      </div>
    </main>
  );
}
