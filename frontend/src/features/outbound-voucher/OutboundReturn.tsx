
import { useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import type {
  OutboundVoucher,
  OutboundItem,
} from "./OutboundList";
import type { WarehouseCode } from "../inventory/inventoryData";
import { isPositiveQuantity } from "./outboundDomain";

// Tình trạng vật tư khi được trả về
export type ReturnCondition =
  | "GOOD"
  | "DAMAGED"
  | "NEED_INSPECTION";

export interface OutboundReturnRecord {
  id: string;
  returnCode: string;
  voucherId: string;
  voucherCode: string;
  projectCode?: string;
  materialCode: string;
  materialName: string;
  lotCode: string;
  unit: string;
  quantity: number;
  condition: ReturnCondition;
  receivingWarehouse: WarehouseCode;
  returnDate: string;
  reason: string;
  receiver: string;
  createdAt: string;
}

interface OutboundReturnProps {
  vouchers: OutboundVoucher[];
  returns: OutboundReturnRecord[];
  canCreate?: boolean;
  onSave: (
    record: OutboundReturnRecord
  ) => void | Promise<void>;
  onBack?: () => void;
}

const conditionLabels: Record<ReturnCondition, string> = {
  GOOD: "Còn sử dụng tốt",
  DAMAGED: "Hư hỏng",
  NEED_INSPECTION: "Cần kiểm tra",
};

const inputStyle: CSSProperties = {
  width: "100%",
  padding: "11px 12px",
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  backgroundColor: "#ffffff",
  color: "#172b4d",
  boxSizing: "border-box",
};

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 14,
  fontWeight: 600,
  marginBottom: 7,
};

const buttonStyle: CSSProperties = {
  padding: "11px 18px",
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  backgroundColor: "#ffffff",
  color: "#172b4d",
  cursor: "pointer",
  fontWeight: 600,
};

const cardStyle: CSSProperties = {
  backgroundColor: "#ffffff",
  padding: 24,
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  marginBottom: 20,
};

function getToday(): string {
  const date = new Date();

  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );

  return localDate.toISOString().slice(0, 10);
}

function getItemKey(item: OutboundItem): string {
  return `${item.materialCode}::${item.lotCode}`;
}

export default function OutboundReturn({
  vouchers,
  returns,
  canCreate = false,
  onSave,
  onBack,
}: OutboundReturnProps) {
  const [voucherId, setVoucherId] = useState("");
  const [itemKey, setItemKey] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [condition, setCondition] =
    useState<ReturnCondition>("GOOD");
  const [receivingWarehouse, setReceivingWarehouse] =
    useState<WarehouseCode>("THUHOI");
  const [returnDate, setReturnDate] = useState(getToday());
  const [reason, setReason] = useState("");
  const [receiver, setReceiver] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  // Chỉ được trả hàng từ phiếu đã hoàn tất xuất kho.
  const completedVouchers = useMemo(
    () =>
      vouchers.filter(
        (voucher) => voucher.status === "COMPLETED"
      ),
    [vouchers]
  );

  const selectedVoucher = useMemo(
    () =>
      completedVouchers.find(
        (voucher) => voucher.id === voucherId
      ),
    [completedVouchers, voucherId]
  );

  // Gom các dòng có cùng mã vật tư và mã lô.
  const items = useMemo(() => {
    const result = new Map<string, OutboundItem>();

    selectedVoucher?.items.forEach((item) => {
      const key = getItemKey(item);
      const existing = result.get(key);

      if (existing) {
        existing.quantity += item.quantity;
      } else {
        result.set(key, { ...item });
      }
    });

    return Array.from(result.values());
  }, [selectedVoucher]);

  const selectedItem = useMemo(
    () => items.find((item) => getItemKey(item) === itemKey),
    [items, itemKey]
  );

  // Số lượng vật tư đã trả về trước đó.
  const returnedQuantity = useMemo(() => {
    if (!selectedVoucher || !selectedItem) return 0;

    return returns
      .filter(
        (record) =>
          record.voucherId === selectedVoucher.id &&
          record.materialCode === selectedItem.materialCode &&
          record.lotCode === selectedItem.lotCode
      )
      .reduce((total, record) => total + record.quantity, 0);
  }, [returns, selectedVoucher, selectedItem]);

  const issuedQuantity = selectedItem?.quantity ?? 0;

  const remainingQuantity = Math.max(
    0,
    issuedQuantity - returnedQuantity
  );

  const invalidQuantity =
    !isPositiveQuantity(quantity) ||
    quantity > remainingQuantity;

  const handleVoucherChange = (id: string) => {
    setVoucherId(id);
    setItemKey("");
    setQuantity(1);
    setMessage("");
    setSuccess(false);
  };

  const handleItemChange = (key: string) => {
    setItemKey(key);
    setQuantity(1);
    setMessage("");
    setSuccess(false);
  };

  const resetForm = () => {
    setVoucherId("");
    setItemKey("");
    setQuantity(1);
    setCondition("GOOD");
    setReceivingWarehouse("THUHOI");
    setReturnDate(getToday());
    setReason("");
    setReceiver("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    setSuccess(false);

    if (!canCreate) {
      setMessage("Bạn không có quyền ghi nhận hàng trả về.");
      return;
    }

    if (!selectedVoucher || !selectedItem) {
      setMessage("Vui lòng chọn phiếu xuất và vật tư.");
      return;
    }

    if (invalidQuantity) {
      setMessage(
        `Số lượng trả phải từ 1 đến ${remainingQuantity} ${selectedItem.unit}.`
      );
      return;
    }

    if (!returnDate || !receiver.trim() || !reason.trim()) {
      setMessage(
        "Vui lòng nhập đầy đủ ngày trả, người nhận và lý do trả."
      );
      return;
    }

    if (returnDate < selectedVoucher.date) {
      setMessage("Ngày trả không được trước ngày xuất kho.");
      return;
    }

    if (returnDate > getToday()) {
      setMessage("Ngày trả không được lớn hơn ngày hiện tại.");
      return;
    }

    const now = new Date();
    const id = crypto.randomUUID();

    const record: OutboundReturnRecord = {
      id,
      returnCode: `TH-${now.getFullYear()}-${id.slice(0, 8).toUpperCase()}`,
      voucherId: selectedVoucher.id,
      voucherCode: selectedVoucher.code,
      projectCode: selectedVoucher.projectCode,
      materialCode: selectedItem.materialCode,
      materialName: selectedItem.materialName,
      lotCode: selectedItem.lotCode,
      unit: selectedItem.unit,
      quantity,
      condition,
      receivingWarehouse,
      returnDate,
      reason: reason.trim(),
      receiver: receiver.trim(),
      createdAt: now.toISOString(),
    };

    try {
      setSaving(true);

      await onSave(record);

      resetForm();
      setSuccess(true);
      setMessage(
        `Đã lưu ghi nhận hàng trả về ${record.returnCode} (demo).`
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Không thể lưu thông tin hàng trả về."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <main
      style={{
        padding: 24,
        minHeight: "100vh",
        backgroundColor: "#f3f7fb",
        color: "#172b4d",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
          marginBottom: 24,
        }}
      >
        <div>
          <h1 style={{ fontSize: 26, margin: "0 0 8px" }}>
            Ghi nhận hàng trả về
          </h1>
          <p style={{ color: "#64748b", margin: 0 }}>
            Theo dõi vật tư hoàn trả theo phiếu xuất và mã lô
          </p>
        </div>

        {onBack && (
          <button
            type="button"
            style={buttonStyle}
            onClick={onBack}
          >
            ← Quay lại
          </button>
        )}
      </header>

      <form onSubmit={handleSubmit}>
        <section style={cardStyle}>
          <h2 style={{ fontSize: 18, marginTop: 0 }}>
            Thông tin phiếu xuất gốc
          </h2>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(230px, 1fr))",
              gap: 18,
            }}
          >
            <div>
              <label style={labelStyle}>
                Phiếu xuất kho *
              </label>
              <select
                style={inputStyle}
                value={voucherId}
                onChange={(e) =>
                  handleVoucherChange(e.target.value)
                }
                disabled={!canCreate}
              >
                <option value="">
                  -- Chọn phiếu đã xuất --
                </option>

                {completedVouchers.map((voucher) => (
                  <option
                    key={voucher.id}
                    value={voucher.id}
                  >
                    {voucher.code} – {voucher.receiver}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={labelStyle}>
                Công trình / Đối tượng nhận
              </label>
              <input
                readOnly
                style={{
                  ...inputStyle,
                  backgroundColor: "#f8fafc",
                }}
                value={selectedVoucher?.receiver ?? ""}
                placeholder="Tự động hiển thị"
              />
            </div>

            <div>
              <label style={labelStyle}>Mã công trình</label>
              <input
                readOnly
                style={{
                  ...inputStyle,
                  backgroundColor: "#f8fafc",
                }}
                value={selectedVoucher?.projectCode ?? ""}
                placeholder="Không áp dụng"
              />
            </div>

            <div>
              <label style={labelStyle}>Kho xuất ban đầu</label>
              <input
                readOnly
                style={{
                  ...inputStyle,
                  backgroundColor: "#f8fafc",
                }}
                value={selectedVoucher?.warehouse ?? ""}
              />
            </div>
          </div>

          {completedVouchers.length === 0 && (
            <p style={{ color: "#b45309" }}>
              Chưa có phiếu hoàn tất xuất kho để ghi nhận trả hàng.
            </p>
          )}
        </section>

        <section style={cardStyle}>
          <h2 style={{ fontSize: 18, marginTop: 0 }}>
            Vật tư trả về
          </h2>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(230px, 1fr))",
              gap: 18,
            }}
          >
            <div>
              <label style={labelStyle}>Vật tư / Mã lô *</label>

              <select
                value={itemKey}
                style={inputStyle}
                onChange={(e) =>
                  handleItemChange(e.target.value)
                }
                disabled={!selectedVoucher || !canCreate}
              >
                <option value="">
                  -- Chọn vật tư --
                </option>

                {items.map((item) => (
                  <option
                    key={getItemKey(item)}
                    value={getItemKey(item)}
                  >
                    {item.materialName} – {item.lotCode}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={labelStyle}>
                Số lượng đã xuất
              </label>
              <input
                readOnly
                value={
                  selectedItem
                    ? `${issuedQuantity} ${selectedItem.unit}`
                    : ""
                }
                style={{
                  ...inputStyle,
                  backgroundColor: "#f8fafc",
                }}
              />
            </div>

            <div>
              <label style={labelStyle}>
                Số lượng đã trả trước đó
              </label>
              <input
                readOnly
                value={
                  selectedItem
                    ? `${returnedQuantity} ${selectedItem.unit}`
                    : ""
                }
                style={{
                  ...inputStyle,
                  backgroundColor: "#f8fafc",
                }}
              />
            </div>

            <div>
              <label style={labelStyle}>
                Số lượng còn được trả
              </label>
              <input
                readOnly
                value={
                  selectedItem
                    ? `${remainingQuantity} ${selectedItem.unit}`
                    : ""
                }
                style={{
                  ...inputStyle,
                  backgroundColor: "#eff6ff",
                  fontWeight: 600,
                }}
              />
            </div>

            <div>
              <label style={labelStyle}>
                Số lượng trả lần này *
              </label>
              <input
                aria-label="Số lượng trả lần này"
                type="number"
                min="0.001"
                step="any"
                max={remainingQuantity || undefined}
                value={quantity}
                onChange={(e) => {
                  setQuantity(Number(e.target.value));
                  setMessage("");
                }}
                style={{
                  ...inputStyle,
                  borderColor:
                    selectedItem && invalidQuantity
                      ? "#dc2626"
                      : "#cbd5e1",
                }}
                disabled={!selectedItem || !canCreate}
              />
            </div>

            <div>
              <label style={labelStyle}>
                Tình trạng hàng trả *
              </label>
              <select
                value={condition}
                onChange={(e) =>
                  setCondition(e.target.value as ReturnCondition)
                }
                style={inputStyle}
                disabled={!canCreate}
              >
                {Object.entries(conditionLabels).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label style={labelStyle}>Kho tiếp nhận *</label>
              <select
                value={receivingWarehouse}
                onChange={(e) => setReceivingWarehouse(e.target.value as WarehouseCode)}
                style={inputStyle}
                disabled={!canCreate}
              >
                <option value="THUHOI">THUHOI - Kho thu hồi</option>
                <option value="KCTY">KCTY - Kho công ty</option>
                <option value="KHOTP">KHOTP - Kho thành phẩm</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Ngày trả *</label>
              <input
                type="date"
                value={returnDate}
                max={getToday()}
                onChange={(e) =>
                  setReturnDate(e.target.value)
                }
                style={inputStyle}
                disabled={!canCreate}
              />
            </div>

            <div>
              <label style={labelStyle}>
                Người tiếp nhận *
              </label>
              <input
                value={receiver}
                onChange={(e) =>
                  setReceiver(e.target.value)
                }
                placeholder="Nhập người nhận hàng trả"
                style={inputStyle}
                disabled={!canCreate}
              />
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <label style={labelStyle}>
              Lý do trả hàng *
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ví dụ: Công trình còn dư vật tư sau lắp đặt"
              rows={3}
              style={inputStyle}
              disabled={!canCreate}
            />
          </div>

          {selectedItem && invalidQuantity && (
            <div
              role="alert"
              style={{
                marginTop: 18,
                padding: 14,
                borderRadius: 8,
                border: "1px solid #fecaca",
                backgroundColor: "#fef2f2",
                color: "#b91c1c",
              }}
            >
              Cảnh báo: Số lượng trả không hợp lệ.
              Bạn chỉ được trả tối đa {remainingQuantity}{" "}
              {selectedItem.unit}.
            </div>
          )}

          <div
            style={{
              marginTop: 18,
              padding: 14,
              borderRadius: 8,
              border: "1px solid #bfdbfe",
              backgroundColor: "#eff6ff",
              color: "#1e40af",
              fontSize: 14,
            }}
          >
            Khi lưu, hệ thống tạo giao dịch nhập hàng trả và cộng số
            lượng vào kho tiếp nhận trong dữ liệu kiểm thử. Khi tích hợp
            API, Backend sẽ thực hiện giao dịch tồn kho tương ứng.
          </div>
        </section>

        {message && (
          <div
            role="status"
            style={{
              padding: 14,
              borderRadius: 8,
              marginBottom: 18,
              backgroundColor: success
                ? "#f0fdf4"
                : "#fff7ed",
              color: success ? "#15803d" : "#9a3412",
            }}
          >
            {message}
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              style={buttonStyle}
            >
              Hủy thao tác
            </button>
          )}

          <button
            type="submit"
            disabled={
              !canCreate ||
              saving ||
              !selectedVoucher ||
              !selectedItem ||
              invalidQuantity
            }
            style={{
              ...buttonStyle,
              backgroundColor: "#0756a6",
              borderColor: "#0756a6",
              color: "#ffffff",
              opacity:
                !canCreate ||
                saving ||
                !selectedVoucher ||
                !selectedItem ||
                invalidQuantity
                  ? 0.5
                  : 1,
            }}
          >
            {saving
              ? "Đang lưu..."
              : "Lưu ghi nhận trả hàng"}
          </button>
        </div>
      </form>
    </main>
  );
}
