import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ChangeEvent,
  DragEvent,
  KeyboardEvent,
  ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ROUTES } from "../../routes/paths";
import { notifyInventoryChanged } from "../inventory/inventoryRealtime";

import {
  ArrowDownOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  FilterOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  SearchOutlined,
  WarningOutlined,
} from "@ant-design/icons";

import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Modal,
  Progress,
  Result,
  Select,
  Skeleton,
  Table,
  Tag,
  message,
} from "antd";

import type { TableColumnsType } from "antd";
import dayjs from "dayjs";
import type { Dayjs } from "dayjs";
import { readSheet } from "read-excel-file/browser";

import type {
  AsiaItem,
  AsiaSnapshot,
  BatchStatus,
  CountItem,
  DifferenceItem,
  StocktakeBatch,
  StocktakeStore,
} from "./stocktaketypes";

import {
  getStocktakeData,
  saveStocktakeData,
} from "./stocktakeservice";

import {
  approveStocktake,
  cancelStocktake,
  fetchStocktake,
  fetchStocktakes,
  recordStocktakeCounts,
  stocktakeErrorMessage,
  submitStocktake,
  type StocktakeDoc,
} from "./stocktakeApi";

import { formatViQty, parseViQtyInput } from "./format";
import { getPendingNotice } from "./stocktakeNotice";
import CreateStocktakeModal from "./CreateStocktakeModal";
import ApproveResultNotice, {
  EMPTY_NOTICE,
  type StocktakeNoticeState,
} from "./ApproveResultNotice";

import "./Stocktake.css";

type Access = {
  canView: boolean;
  canCreate: boolean;
  canUpload: boolean;
  canCount: boolean;
  canExplain: boolean;
  canAdjust: boolean;
};

export function getStocktakeAccess(permissions: string[]): Access {
  const canManage = permissions.includes("stocktake:manage");
  const canApprove = permissions.includes("stocktake:approve");
  return {
    canView: canManage,
    canCreate: canManage,
    canUpload: canManage,
    canCount: canManage,
    canExplain: canManage,
    canAdjust: canApprove,
  };
}

function toDisplayDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  if (!year || !month || !day) return iso.slice(0, 10);
  return `${day}/${month}/${year}`;
}

function toIsoDate(input: string): string {
  // Nhận DD/MM/YYYY hoặc YYYY-MM-DD, trả YYYY-MM-DD.
  const trimmed = input.trim();
  const vi = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (vi) return `${vi[3]}-${vi[2]}-${vi[1]}`;
  return trimmed.slice(0, 10);
}

function docProgress(doc: StocktakeDoc): number {
  if (doc.lines.length === 0) return 0;
  const done = doc.lines.filter((line) => line.isCounted).length;
  return Math.round((done / doc.lines.length) * 100);
}

function docToBatch(doc: StocktakeDoc): StocktakeBatch {
  const counted = doc.lines.filter((line) => line.isCounted).length;
  const hasDiff = doc.lines.some(
    (line) =>
      line.isCounted &&
      line.actualQuantity !== null &&
      line.discrepancyQuantity !== null &&
      Number(line.discrepancyQuantity) !== 0,
  );
  let status: BatchStatus = "counting";
  if (doc.status === "APPROVED") status = "completed";
  else if (doc.status === "PENDING_APPROVAL") status = hasDiff ? "difference" : "waiting";
  else if (counted === doc.lines.length && doc.lines.length > 0)
    status = hasDiff ? "difference" : "completed";
  return {
    id: doc.id,
    number: doc.stockTakeNumber,
    warehouse: doc.warehouseCode ?? doc.warehouseId,
    warehouseName: doc.warehouseName ?? (doc.warehouseCode ?? doc.warehouseId),
    startDate: toDisplayDate(doc.stockTakeDate),
    endDate: doc.status === "APPROVED" && doc.approvedAt ? toDisplayDate(doc.approvedAt) : null,
    accountant: doc.stockTakerName ?? doc.stockTakerUsername ?? doc.stockTakerId,
    progress: docProgress(doc),
    status,
  };
}

function formatQty(value: string | null): number | null {
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toCountedString(value: number | null): string | null {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  // Nhận Decimal(18,3): tối đa 3 chữ số thập phân, không ký hiệu khoa học.
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

type PageProps = {
  data: StocktakeStore;
  save: (next: StocktakeStore, notice?: string) => void;
  access: Access;
  // Quy ước dữ liệu: docs === null nghĩa là mất kết nối → báo lỗi.
  // docs === [] nghĩa là rỗng → hiện rỗng, không hiện số giả.
  docs: StocktakeDoc[] | null;
  activeDoc: StocktakeDoc | null;
  backendNotice: string | null;
  refreshDocs: () => Promise<void>;
  refreshActive: (id: string) => Promise<void>;
};

const warehouseOptions = [
  { label: "KCTY — Kho công ty", value: "KCTY" },
  { label: "KHOTP — Kho thành phẩm", value: "KHOTP" },
  { label: "THUHOI — Kho thu hồi", value: "THUHOI" },
];

const statusLabels: Record<BatchStatus, string> = {
  counting: "Đang thực hiện",
  completed: "Đã hoàn tất",
  difference: "Có chênh lệch",
  waiting: "Chờ xử lý",
};

function StatusPill({
  text,
  type = "blue",
}: {
  text: string;
  type?: "blue" | "green" | "orange" | "gray" | "red";
}) {
  return (
    <Tag className={`st-pill st-pill-${type}`}>
      <span className="st-dot" />
      {text}
    </Tag>
  );
}

function PageHeading({
  title,
  subtitle,
  action,
  breadcrumb,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
  breadcrumb?: ReactNode;
}) {
  return (
    <div className="st-page-heading">
      <div>
        {breadcrumb && (
          <div className="st-breadcrumb">{breadcrumb}</div>
        )}
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function StocktakeSteps() {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;
  const batchId = new URLSearchParams(location.search).get("batch");
  const suffix = batchId ? `?batch=${encodeURIComponent(batchId)}` : "";
  const steps = [
    { num: 1, label: "Đợt kiểm kê", to: ROUTES.stocktake, active: path === ROUTES.stocktake },
    { num: 2, label: "Thực hiện kiểm kê", to: `${ROUTES.stocktakeCount}${suffix}`, active: path.startsWith("/stocktake/count") },
    { num: 3, label: "Xử lý chênh lệch", to: `${ROUTES.stocktakeDiscrepancies}${suffix}`, active: path.startsWith("/stocktake/discrepancies") },
    { num: 4, label: "Đối chiếu Asia (tùy chọn)", to: ROUTES.stocktakeAsia, active: path.startsWith("/stocktake/asia") },
  ];
  return (
    <nav className="st-steps" aria-label="Các bước kiểm kê">
      {steps.map((s, i) => (
        <span key={s.num} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className={`st-step${s.active ? " active" : ""}`}
            onClick={() => navigate(s.to)}
            title={s.num === 2 ? "Bước tùy chọn: tải file Asia để đối chiếu độc lập" : `Bước ${s.num}: ${s.label}`}
          >
            <span className="st-step-num">{s.num}</span>
            {s.label}
          </button>
          {i < steps.length - 1 && <span className="st-step-sep">→</span>}
        </span>
      ))}
    </nav>
  );
}

function SearchField({
  placeholder,
  value,
  onChange,
}: {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      className="st-search"
      prefix={<SearchOutlined />}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      allowClear
      suffix={<kbd>⌘ K</kbd>}
    />
  );
}

// =====================================================
// 2. ĐỢT KIỂM KÊ
// =====================================================

function StocktakeBatches({ data, save, access, docs, backendNotice, refreshDocs }: PageProps) {
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StocktakeDoc | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);

  // Logic thật: đợt kiểm kê lấy trực tiếp từ backend.
  // docs === null nghĩa là mất kết nối backend → báo lỗi thật, không hiện số giả.
  const backendFailed = docs === null;
  const batches: StocktakeBatch[] = docs ? docs.map(docToBatch) : [];
  const docById = new Map((docs ?? []).map((d) => [d.id, d]));

  /** G4: ai được xóa ở trạng thái nào (FE chỉ ẩn hiện, BE kiểm tra lại). */
  const deleteEligibility = (doc: StocktakeDoc | undefined): { ok: boolean; why: string } => {
    if (!doc) return { ok: false, why: "" };
    if (doc.status === "APPROVED")
      return { ok: false, why: "Đợt đã duyệt, không thể xóa. Hãy lập đợt kiểm kê mới để điều chỉnh." };
    if (doc.status === "CANCELLED") return { ok: false, why: "Đợt đã xóa." };
    if (doc.status === "PENDING_APPROVAL") {
      if (!access.canAdjust) return { ok: false, why: "Chỉ Kế toán tổng hợp được xóa đợt đang chờ duyệt." };
      return { ok: true, why: "" };
    }
    if (doc.status === "IN_PROGRESS") {
      if (!access.canCreate) return { ok: false, why: "Bạn không có quyền xóa đợt kiểm kê." };
      return { ok: true, why: "" };
    }
    return { ok: false, why: "Đợt không còn ở trạng thái được xóa." };
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const reason = deleteReason.trim();
    if (reason.length < 5) {
      message.error("Lý do xóa đợt phải có ít nhất 5 ký tự.");
      return;
    }
    setDeleting(true);
    try {
      await cancelStocktake(deleteTarget.id, reason);
      message.success(`Đã xóa đợt ${deleteTarget.stockTakeNumber}. Tồn kho không bị ảnh hưởng.`);
      setDeleteTarget(null);
      setDeleteReason("");
      await refreshDocs();
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.status === 403) message.error("Bạn không có quyền xóa đợt kiểm kê.");
      else if (parsed.code === "STOCKTAKE_ALREADY_APPROVED")
        message.error("Đợt đã duyệt, không thể xóa. Hãy lập đợt kiểm kê mới.");
      else message.error(parsed.message);
    } finally {
      setDeleting(false);
    }
  };

  const filtered = batches.filter((batch) => {
    const query = search.trim().toLowerCase();

    const matchesSearch =
      batch.id.toLowerCase().includes(query) ||
      (batch.number ?? "").toLowerCase().includes(query) ||
      batch.warehouse.toLowerCase().includes(query) ||
      batch.warehouseName.toLowerCase().includes(query);

    const matchesStatus =
      status === "all" || batch.status === status;

    return matchesSearch && matchesStatus;
  });

  // Tổng hợp thật: đếm trực tiếp từ batches backend, backend rỗng thì hiện 0.
  const inProgress = batches.filter((b) => b.status === "counting").length;
  const done = batches.filter((b) => b.status === "completed").length;
  const diff = batches.filter((b) => b.status === "difference").length;

  const summaries = [
    { label: "Tổng đợt", value: batches.length, color: "blue" },
    { label: "Đang thực hiện", value: inProgress, color: "orange" },
    { label: "Đã hoàn tất", value: done, color: "green" },
    { label: "Chờ xử lý lệch", value: diff, color: "gray" },
  ];

  const columns: TableColumnsType<StocktakeBatch> = [
    {
      title: "MÃ ĐỢT",
      key: "number",
      width: 190,
      render: (_, batch) => batch.number ?? batch.id.slice(0, 8).toUpperCase(),
    },
    {
      title: "KHO KIỂM KÊ",
      key: "warehouse",
      width: 180,
      render: (_, batch) =>
        `${batch.warehouse} · ${batch.warehouseName}`,
    },
    {
      title: "NGÀY BẮT ĐẦU",
      dataIndex: "startDate",
      width: 135,
    },
    {
      title: "NGÀY KẾT THÚC",
      key: "endDate",
      width: 140,
      render: (_, batch) => batch.endDate ?? "—",
    },
    {
      title: "KẾ TOÁN KHO PHỤ TRÁCH",
      dataIndex: "accountant",
      width: 205,
    },
    {
      title: "TIẾN ĐỘ",
      key: "progress",
      width: 160,
      render: (_, batch) => (
        <div className="st-progress-cell">
          <Progress
            percent={batch.progress}
            showInfo={false}
            strokeColor="#034ea2"
            trailColor="#e8edf3"
            size="small"
          />
          <span>{batch.progress}%</span>
        </div>
      ),
    },
    {
      title: "TRẠNG THÁI",
      key: "status",
      width: 155,
      render: (_, batch) => (
        <StatusPill
          text={statusLabels[batch.status]}
          type={
            batch.status === "counting"
              ? "blue"
              : batch.status === "completed"
                ? "green"
                : "orange"
          }
        />
      ),
    },
    {
      title: "THAO TÁC",
      key: "actions",
      width: 110,
      render: (_, batch) => {
        const doc = docById.get(batch.id);
        const rule = deleteEligibility(doc);
        if (!rule.ok) {
          return (
            <span title={rule.why || "Không thể xóa đợt này"} style={{ color: "#b9c2cc", fontSize: 12 }}>
              {doc?.status === "APPROVED" ? "Đã chốt" : "—"}
            </span>
          );
        }
        return (
          <Button
            danger
            size="small"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget(doc ?? null);
              setDeleteReason("");
            }}
          >
            Xóa đợt
          </Button>
        );
      },
    },
  ];

  const handleCreated = async (doc: StocktakeDoc) => {
    setShowCreate(false);
    await refreshDocs();
    navigate(`${ROUTES.stocktakeCount}?batch=${encodeURIComponent(doc.id)}`);
  };

  return (
    <>
      <StocktakeSteps />
      <PageHeading
        title="Kiểm kê kho"
        subtitle="Mỗi đợt kiểm kê áp dụng cho đúng một kho; số tồn hệ thống được chốt lúc tạo đợt và giữ nguyên để đối chiếu"
        action={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={!access.canCreate}
            onClick={() => setShowCreate(true)}
          >
            Tạo đợt kiểm kê
          </Button>
        }
      />

      {backendFailed ? (
        <Alert
          className="st-asia-alert"
          type="error"
          showIcon
          message="Không tải được danh sách kiểm kê"
          description={backendNotice ?? "Vui lòng kiểm tra mạng và thử lại."}
          style={{ marginBottom: 12 }}
        />
      ) : batches.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message="Chưa có đợt kiểm kê nào"
          description="Nhấn “Tạo đợt kiểm kê” để chốt tồn hiện tại của kho và bắt đầu đếm."
          style={{ marginBottom: 12 }}
        />
      ) : null}

      <div className="st-summary-grid">
        {summaries.map((item) => (
          <div className="st-summary-item" key={item.label}>
            <span className={`st-summary-bar ${item.color}`} />
            <span className="st-summary-label">{item.label}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
      </div>

      <section className="st-panel st-list-panel">
        <div className="st-filter-row">
          <SearchField
            placeholder="Tìm mã đợt kiểm kê..."
            value={search}
            onChange={setSearch}
          />

          <Select
            className="st-filter-select"
            value={status}
            onChange={setStatus}
            options={[
              { label: "Trạng thái", value: "all" },
              { label: "Đang thực hiện", value: "counting" },
              { label: "Đã hoàn tất", value: "completed" },
              { label: "Có chênh lệch", value: "difference" },
              { label: "Chờ xử lý", value: "waiting" },
            ]}
          />

          <Select
            className="st-filter-select"
            placeholder="Nhóm vật tư"
            disabled
            title="Chưa có nhóm vật tư để lọc"
          />

          <Button
            icon={<FilterOutlined />}
            title="Xóa toàn bộ điều kiện tìm kiếm và trạng thái về mặc định"
            onClick={() => {
              setSearch("");
              setStatus("all");
            }}
          >
            Xóa lọc
          </Button>
        </div>

        <Table<StocktakeBatch>
          className="st-table st-clickable-table"
          columns={columns}
          dataSource={filtered}
          rowKey="id"
          pagination={false}
          size="small"
          scroll={{ x: 1130 }}
          locale={{
            emptyText: <Empty description="Không có đợt kiểm kê" />,
          }}
          onRow={(record) => ({
            onClick: () =>
              navigate(
                `${ROUTES.stocktakeCount}?batch=${encodeURIComponent(record.id)}`
              ),
          })}
        />
      </section>

      <CreateStocktakeModal
        open={showCreate}
        onCancel={() => setShowCreate(false)}
        onCreated={handleCreated}
        connectionLost={backendFailed}
        connectionNotice={backendNotice}
      />

      <Modal
        title="Xóa đợt kiểm kê"
        open={!!deleteTarget}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteReason("");
        }}
        onOk={confirmDelete}
        okText="Xóa đợt"
        cancelText="Giữ lại"
        okButtonProps={{ danger: true, loading: deleting, disabled: deleteReason.trim().length < 5 }}
      >
        {deleteTarget && (
          <>
            <p>
              Đợt <strong>{deleteTarget.stockTakeNumber}</strong> sẽ bị gỡ khỏi danh sách và được lưu vết trong
              Nhật ký hoạt động. Tồn kho không bị ảnh hưởng.
            </p>
            <label htmlFor="st-delete-reason" style={{ display: "block", marginBottom: 6 }}>
              Lý do xóa (bắt buộc, ít nhất 5 ký tự)
            </label>
            <Input.TextArea
              id="st-delete-reason"
              rows={3}
              maxLength={500}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Ví dụ: Nhập nhầm kho, tạo lại đợt khác"
            />
          </>
        )}
      </Modal>
    </>
  );
}

// =====================================================
// 3. NHẬP TỒN TỪ ASIA
// =====================================================

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .trim()
    .toLowerCase();
}

function AsiaImport({ data, save, access }: PageProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const [warehouse, setWarehouse] = useState(data.asia.warehouse);
  const [date, setDate] = useState<Dayjs>(() =>
    data.asia.date ? dayjs(data.asia.date.split("/").reverse().join("-")) : dayjs(),
  );
  const [preview, setPreview] = useState<AsiaSnapshot>(data.asia);
  const [hasSelectedFile, setHasSelectedFile] = useState(false);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    setPreview(data.asia);
    setDate(data.asia.date ? dayjs(data.asia.date.split("/").reverse().join("-")) : dayjs());
  }, [data.asia]);

  const parseExcel = async (file: File) => {
    if (!access.canUpload) {
      message.error("Bạn không có quyền nhập dữ liệu Asia.");
      return;
    }

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      message.error("Chỉ chấp nhận file Excel định dạng .xlsx.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      message.error("Kích thước file không được vượt quá 10 MB.");
      return;
    }

    setReading(true);
    setHasSelectedFile(false);

    try {
      const rows = await readSheet(file);

      if (rows.length < 2) {
        throw new Error("File Excel không có dữ liệu hợp lệ.");
      }

      const headers = rows[0].map(normalizeHeader);

      const findColumn = (...names: string[]) =>
        headers.findIndex((header) =>
          names.some((name) => header === name)
        );

      const codeIndex = findColumn("ma vat tu", "ma hang", "item code");
      const nameIndex = findColumn("ten vat tu", "ten hang", "item name");
      const lotIndex = findColumn("ma lo", "lo");
      const unitIndex = findColumn("dvt", "don vi tinh", "unit");
      const warehouseIndex = findColumn("kho", "ma kho", "warehouse");
      const quantityIndex = findColumn(
        "ton asia",
        "so luong ton",
        "so luong",
        "quantity"
      );

      if (
        codeIndex === -1 ||
        nameIndex === -1 ||
        quantityIndex === -1
      ) {
        throw new Error(
          "File phải có các cột: Mã vật tư, Tên vật tư và Tồn Asia."
        );
      }

      const items: AsiaItem[] = [];

      rows.slice(1).forEach((row, index) => {
        const cell = (column: number) =>
          column < 0 ? "" : String(row[column] ?? "").trim();

        const code = cell(codeIndex);

        if (!code) return;

        const name = cell(nameIndex);
        const lot = cell(lotIndex);
        const unit = cell(unitIndex) || "Cái";
        const rowWarehouse = cell(warehouseIndex) || warehouse;

        const quantity = Number(
          cell(quantityIndex).replace(/\s/g, "").replace(",", ".")
        );

        if (!name || !Number.isFinite(quantity) || quantity < 0) {
          throw new Error(
            `Dữ liệu không hợp lệ tại dòng Excel ${index + 2}.`
          );
        }

        if (rowWarehouse.toUpperCase() !== warehouse) {
          throw new Error(
            `Dòng ${index + 2} không thuộc kho ${warehouse}.`
          );
        }

        items.push({
          id: `${code}-${lot}-${index}`,
          code,
          name,
          lot,
          unit,
          warehouse,
          asia: quantity,
        });
      });

      if (items.length === 0) {
        throw new Error("Không tìm thấy dòng vật tư hợp lệ.");
      }

      setPreview({
        fileName: file.name,
        warehouse,
        date: date.format("DD/MM/YYYY"),
        uploadedBy: "Kế toán tổng hợp",
        rowCount: items.length,
        items,
      });

      setHasSelectedFile(true);
      message.success(`Đã đọc ${items.length} dòng dữ liệu Excel.`);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : "Không thể đọc file Excel."
      );
    } finally {
      setReading(false);
    }
  };

  const chooseFile = () => fileRef.current?.click();

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void parseExcel(file);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) void parseExcel(file);
  };

  const handleDropKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      chooseFile();
    }
  };

  const importData = () => {
    if (!hasSelectedFile || !access.canUpload) return;

    const snapshot: AsiaSnapshot = {
      ...preview,
      warehouse,
      date: date.format("DD/MM/YYYY"),
    };

    save(
      { ...data, asia: snapshot },
      "Đã lưu bản đối chiếu Asia để đối chiếu độc lập."
    );

    setHasSelectedFile(false);
  };

  const columns: TableColumnsType<AsiaItem> = [
    { title: "MÃ VẬT TƯ", dataIndex: "code", width: 135 },
    { title: "TÊN VẬT TƯ", dataIndex: "name", width: 230 },
    { title: "MÃ LÔ", dataIndex: "lot", width: 150 },
    { title: "ĐVT", dataIndex: "unit", width: 75 },
    { title: "KHO", dataIndex: "warehouse", width: 90 },
    { title: "TỒN ASIA", dataIndex: "asia", width: 100 },
    {
      title: "KẾT QUẢ KIỂM TRA",
      key: "check",
      width: 170,
      render: () => <StatusPill text="Hợp lệ" type="green" />,
    },
  ];

  return (
    <>
      <StocktakeSteps />
      <PageHeading
        title="Nhập tồn từ Asia"
        subtitle="Tải file Excel tồn kho từ Asia để đối chiếu độc lập với số tồn hệ thống"
        action={
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            onClick={chooseFile}
            disabled={!access.canUpload || reading}
          >
            Chọn file Excel
          </Button>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept=".xlsx"
        hidden
        onChange={handleFileChange}
      />

      <Alert
        className="st-asia-alert"
        type="info"
        showIcon
        icon={<WarningOutlined />}
        message="Dữ liệu đối chiếu độc lập"
        description="WMS chỉ đọc số lượng từ file được tải lên. Không gửi dữ liệu sang Asia và không thay đổi số tồn trên Asia."
      />

      <section className="st-panel st-import-form">
        <div className="st-form-grid">
          <div className="st-field">
            <label>
              Kho đối chiếu <span>*</span>
            </label>
            <Select
              value={warehouse}
              options={warehouseOptions}
              onChange={(value) => {
                setWarehouse(value);
                setHasSelectedFile(false);
              }}
            />
          </div>

          <div className="st-field">
            <label>
              Ngày số liệu Asia <span>*</span>
            </label>
            <DatePicker
              value={date}
              format="DD/MM/YYYY"
              allowClear={false}
              onChange={(value) => {
                if (value) {
                  setDate(value);
                  setHasSelectedFile(false);
                }
              }}
            />
          </div>

          <div className="st-field">
            <label>Người tải lên</label>
            <Input value="Kế toán tổng hợp" readOnly />
          </div>
        </div>

        <div
          className={`st-upload-zone ${
            reading ? "st-upload-reading" : ""
          }`}
          onClick={chooseFile}
          onKeyDown={handleDropKey}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          role="button"
          tabIndex={access.canUpload ? 0 : -1}
          aria-disabled={!access.canUpload}
        >
          <span className="st-upload-circle">
            <ArrowDownOutlined />
          </span>

          <strong>
            {reading
              ? "Đang đọc file Excel..."
              : "Chọn hoặc kéo thả file tồn kho từ Asia"}
          </strong>

          <span>Định dạng Excel .xlsx · Tối đa 10 MB</span>
        </div>
      </section>

      <section className="st-panel st-import-preview">
        <div className="st-preview-header">
          <div>
            <h2>Xem trước dữ liệu</h2>
            <p>
              {preview.fileName
                ? `File: ${preview.fileName} · ${preview.rowCount} dòng hợp lệ · Tải lên bởi ${preview.uploadedBy}`
                : "Chưa có file đối chiếu"}
            </p>
          </div>

          {preview.items.length > 0 && (
            <StatusPill text="Sẵn sàng nhập" type="green" />
          )}
        </div>

        <Table<AsiaItem>
          className="st-table"
          columns={columns}
          dataSource={preview.items.slice(0, 20)}
          rowKey="id"
          size="small"
          pagination={false}
          scroll={{ x: 950 }}
          locale={{
            emptyText: <Empty description="Chưa có dữ liệu Excel" />,
          }}
        />

        <div className="st-panel-footer">
          <span>
            Dữ liệu này sẽ thay thế bản đối chiếu Asia gần nhất của
            kho {warehouse}.
          </span>

          <Button
            type="primary"
            disabled={!hasSelectedFile || !access.canUpload}
            onClick={importData}
          >
            Nhập dữ liệu đối chiếu
          </Button>
        </div>
      </section>
    </>
  );
}

// =====================================================
// 4. THỰC HIỆN KIỂM KÊ
// =====================================================

function StocktakeCounting({ data, access, docs, activeDoc, backendNotice, refreshDocs, refreshActive }: PageProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const batchParam = new URLSearchParams(location.search).get("batch");

  // Logic thật: đợt kiểm kê lấy trực tiếp từ backend.
  // - ?batch=<uuid> → dùng đúng đợt đó (ưu tiên activeDoc, fallback trong docs).
  // - Không có ?batch mà backend đã có danh sách → tự chọn đợt mới nhất (docs[0]).
  // BA 2026-12-06 (V1.2): `activeDoc` là đợt ĐANG MỞ (được nạp đầy đủ `lines`
  // ở Stocktake root). Luôn ưu tiên `activeDoc` để không nhảy sang đợt khác khi
  // F5 / copy link; chỉ fallback `docs[0]` khi chưa có activeDoc.
  const liveDoc: StocktakeDoc | undefined =
    (batchParam && activeDoc && activeDoc.id === batchParam
      ? activeDoc
      : (docs ?? []).find((d) => d.id === batchParam)) ??
    (!batchParam ? (activeDoc ?? (docs ?? [])[0]) : undefined);
  const backendFailed = docs === null;
  const batch = liveDoc ? docToBatch(liveDoc!) : null;
  const effectiveBatchNumber = liveDoc?.stockTakeNumber ?? "—";
  const pendingNotice = liveDoc
    ? getPendingNotice({
        status: liveDoc.status,
        canApprove: access.canAdjust,
        canManage: access.canCount,
        isSubmitter: !!user?.id && liveDoc.stockTakerId === user.id,
        submitterName: liveDoc.stockTakerName ?? null,
        approverName: liveDoc.approvedByName ?? null,
        approvedAt: liveDoc.approvedAt,
      })
    : null;

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [warehouse, setWarehouse] = useState("KCTY");
  const [saving, setSaving] = useState(false);
  // BA 2026-12-06 (V2.11): sau khi Lưu kết quả kiểm kê thành công -> hiện
  // nút "Đến bước kế tiếp" (bước 3: Xử lý chênh lệch) để người dùng không
  // phải tự bấm lên thanh bước phía trên. Chỉ hiện khi vừa lưu xong trong
  // phiên hiện tại (không phải khi F5 -> không gây phiền).
  const [justSaved, setJustSaved] = useState(false);
  // Giữ chuỗi thô đang gõ (không parse ngay khi gõ) để không mất ký tự đầu,
  // không nhảy con trỏ; chỉ parse khi hiển thị lệch và khi Lưu.
  const [draftCounts, setDraftCounts] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    setWarehouse(batch?.warehouse ?? "KCTY");
  }, [batch?.warehouse]);

  useEffect(() => {
    setDraftCounts({});
    setDraftNotes({});
  }, [liveDoc?.id]);

  // Logic thật: rows hiển thị map trực tiếp từ snapshot backend (doc.lines).
  // Asia chỉ để đối chiếu, không phải số tồn hệ thống.
  // BA 2026-12-06: khi CHƯA tải file Asia, `asia` phải là null (không phải 0)
  // để cột "Tồn Asia" hiện rõ "chưa có file" và cột "Lệch so với Asia" không
  // tính ra số giả (đếm 190 - 0 = +190 là sai).
  const hasAsiaFile = data.asia.items.length > 0;
  const liveRows: CountItem[] = (liveDoc?.lines ?? []).map((line) => {
    const asiaHit = data.asia.items.find(
      (a) => a.code === line.materialCode && (a.lot || "") === (line.batchCode || ""),
    );
    return {
      id: line.id,
      code: line.materialCode,
      name: line.materialName ?? line.materialCode,
      lot: line.batchCode ?? "",
      unit: line.unit ?? "",
      warehouse: liveDoc!.warehouseCode ?? liveDoc!.warehouseId,
      asia: asiaHit ? asiaHit.asia : null,
      web: formatQty(line.systemQuantity) ?? 0,
      counted: line.isCounted ? formatQty(line.actualQuantity) : null,
      note: line.discrepancyReason ?? "",
    };
  });

  const displayRows = liveRows;
  const setCountText = (id: string, text: string) => {
    setDraftCounts((prev) => ({ ...prev, [id]: text }));
  };

  const setNote = (id: string, value: string) => {
    setDraftNotes((prev) => ({ ...prev, [id]: value }));
  };

  // Logic thật: giá trị hiển thị = actual đã đếm, hoặc draft đang nhập cho dòng chưa đếm.
  // Draft là chuỗi thô đang gõ — chỉ parse khi tính lệch / khi Lưu.
  const effectiveRows = displayRows.map((item) => {
    const draftText = draftCounts[item.id];
    const draftQty = draftText !== undefined ? parseViQtyInput(draftText) : null;
    return {
      ...item,
      counted: item.counted ?? draftQty ?? null,
      note: draftNotes[item.id] ?? item.note,
    };
  });

  const shown = effectiveRows.filter((item) => {
    const query = search.trim().toLowerCase();

    const matchesSearch = [
      item.code,
      item.name,
      item.lot,
    ].some((value) => value.toLowerCase().includes(query));

    const matchesStatus =
      status === "all" ||
      (status === "counted" && item.counted !== null) ||
      (status === "uncounted" && item.counted === null) ||
      (status === "difference" &&
        item.counted !== null &&
        // BA 2026-12-06: chênh lệch so với Asia chỉ có nghĩa khi ĐÃ có file
        // Asia (asia !== null). Không có file -> chỉ so với tồn hệ thống.
        ((item.asia !== null && item.counted !== item.asia) || item.counted !== item.web));

    return (
      matchesSearch &&
      matchesStatus &&
      item.warehouse === warehouse
    );
  });

  // Tiến độ THẬT: đã kiểm / tổng dòng snapshot backend lúc tạo đợt.
  // Đọc trực tiếp từ Backend (lines.isCounted / lines.length), tự cập nhật sau Lưu / Gửi duyệt.
  const total = liveDoc?.lines.length ?? 0;
  const completed = liveDoc?.lines.filter((l) => l.isCounted).length ?? 0;

  const percent =
    total > 0 ? Math.round((completed / total) * 100) : 0;

  // Dòng nào đang có số gõ dở (chưa Lưu) — dùng để mở/mờ nút Lưu cho đúng,
  // tránh bấm Lưu lần 2 rồi hiện cảnh báo gây hiểu nhầm.
  const pendingDraftCount = liveDoc
    ? liveDoc.lines.filter((line) => {
        if (line.isCounted) return false;
        const text = (draftCounts[line.id] ?? "").trim();
        if (!text) return false;
        return toCountedString(parseViQtyInput(text) ?? null) !== null;
      }).length
    : 0;

  const saveCounts = async () => {
    if (!access.canCount) {
      message.error("Bạn không có quyền ghi số thực kiểm.");
      return;
    }    if (!liveDoc) {
      message.error(
        backendFailed
          ? (backendNotice ?? "Không tải được dữ liệu kiểm kê.")
          : "Chưa có đợt kiểm kê nào. Hãy tạo đợt kiểm kê trước.",
      );
      return;
    }

    // Chỉ gửi dòng CHƯA đếm; dòng đã đếm không được ghi lại.
    const payloadLines: Array<{ detailId: string; actualQuantity: string; discrepancyReason?: string }> = [];
    for (const line of liveDoc.lines) {
      if (line.isCounted) continue;
      const text = draftCounts[line.id] ?? "";
      if (!text.trim()) continue;
      const parsed = parseViQtyInput(text);
      const qty = toCountedString(parsed ?? null);
      if (qty === null) continue;
      const note = (draftNotes[line.id] ?? "").trim();
      const sys = Number(line.systemQuantity);
      const isDiff = Number(qty) !== sys;
      payloadLines.push({
        detailId: line.id,
        actualQuantity: qty,
        ...(isDiff || note ? { discrepancyReason: note || `Chênh lệch ${line.materialCode}` } : {}),
      });
    }
    if (payloadLines.length === 0) {
      message.warning("Chưa có dòng mới để ghi. Dòng đã đếm không được đếm lại.");
      return;
    }
    setSaving(true);
    try {
      await recordStocktakeCounts(liveDoc.id, { lines: payloadLines });
      message.success(`Đã ghi ${payloadLines.length} dòng thực kiểm.`);
      setDraftCounts({});
      setDraftNotes({});
      setJustSaved(true);
      await refreshActive(liveDoc.id);
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.code === "ALREADY_COUNTED") message.error("Dòng đã kiểm đếm; cần quy trình kiểm lại có lưu vết.");
      else if (parsed.code === "STOCKTAKE_LOCKED") message.error(parsed.message);
      else if (parsed.status === 403) message.error("Bạn không có quyền ghi số thực kiểm.");
      else message.error(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  const submitLive = async () => {
    if (!liveDoc) return;
    if (!access.canCount) {
      message.error("Bạn không có quyền gửi duyệt.");
      return;
    }
    const missingReason = liveDoc.lines.some(
      (l) => l.isCounted && l.actualQuantity !== null && Number(l.actualQuantity) !== Number(l.systemQuantity) && !l.discrepancyReason?.trim(),
    );
    if (missingReason) {
      message.error("Còn dòng chênh lệch thiếu lý do. Hãy nhập lý do trước khi gửi duyệt.");
      return;
    }
    setSaving(true);
    try {
      await submitStocktake(liveDoc.id);
      message.success("Đã gửi duyệt. Chờ Kế toán tổng hợp duyệt.");
      await refreshActive(liveDoc.id);
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.code === "DISCREPANCY_REASON_REQUIRED") message.error("Cần lý do cho từng chênh lệch.");
      else if (parsed.code === "STOCKTAKE_INCOMPLETE") message.error("Cần kiểm đếm toàn bộ vật tư trước khi gửi.");
      else message.error(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  const columns: TableColumnsType<CountItem> = [
    { title: "MÃ VẬT TƯ", dataIndex: "code", width: 130 },
    { title: "TÊN VẬT TƯ", dataIndex: "name", width: 230 },
    { title: "MÃ LÔ", dataIndex: "lot", width: 145 },
    { title: "ĐVT", dataIndex: "unit", width: 65 },
    {
      title: "TỒN ASIA",
      key: "asia",
      width: 105,
      render: (_, item) =>
        item.asia === null ? (
          <span className="st-muted" title="Chưa tải file Excel tồn Asia để đối chiếu">
            Chưa có file
          </span>
        ) : (
          formatViQty(item.asia)
        ),
    },
    { title: "TỒN HỆ THỐNG", key: "web", width: 110, render: (_, item) => formatViQty(item.web) },
    {
      title: "THỰC KIỂM",
      key: "counted",
      width: 210,
      render: (_, item) => {
        const liveLine = liveDoc?.lines.find((l) => l.id === item.id);
        const locked = !!liveLine?.isCounted;
        // Khóa sổ sau Lưu: hiện số đã chốt dạng text (không dùng InputNumber để tránh
        // formatter tự chèn dấu "." khi đang gõ làm che mất số đầu).
        if (locked) {
          return (
            <span className="st-counted-locked" title={`Đã chốt: ${formatViQty(item.counted)}`}>
              {formatViQty(item.counted)}
            </span>
          );
        }
        const text = draftCounts[item.id] ?? "";
        return (
          <Input
            className="st-count-input-text"
            inputMode="decimal"
            placeholder="Nhập SL"
            disabled={!access.canCount || liveDoc?.status !== "IN_PROGRESS"}
            value={text}
            onChange={(e) => {
              // Giữ đúng chuỗi đang gõ, không format giữa chừng để không mất số đầu.
              const raw = e.target.value;
              if (/[^0-9\s.,]/.test(raw)) return;
              if (raw.length > 18) return;
              setCountText(item.id, raw);
            }}
            onBlur={(e) => {
              // Rời ô mới tỉa khoảng trắng, giữ nguyên số để lần Lưu parse một lần.
              const raw = e.target.value.trim();
              if (raw !== e.target.value) setCountText(item.id, raw);
            }}
          />
        );
      },
    },
    {
      title: "LỆCH SO VỚI ASIA",
      key: "asiaDifference",
      width: 135,
      render: (_, item) => {
        if (item.counted === null) return "—";
        // BA 2026-12-06: chưa có file Asia -> không có số đối chiếu, KHÔNG
        // tính lệch (trước đây coi Asia = 0 -> ra lệch giả +190/+200).
        if (item.asia === null)
          return <span className="st-muted">Chưa có file</span>;

        const value = item.counted - item.asia;

        return (
          <span className={value < 0 ? "st-negative" : ""}>
            {value > 0 ? `+${formatViQty(value)}` : value < 0 ? `−${formatViQty(Math.abs(value))}` : "0"}
          </span>
        );
      },
    },
    {
      title: "LỆCH SO VỚI TỒN HỆ THỐNG",
      key: "webDifference",
      width: 150,
      render: (_, item) => {
        if (item.counted === null) return "—";
        const value = item.counted - item.web;
        return value > 0 ? `+${formatViQty(value)}` : value < 0 ? `−${formatViQty(Math.abs(value))}` : "0";
      },
    },
    {
      title: "GHI CHÚ",
      key: "note",
      width: 180,
      render: (_, item) => {
        const liveLine = liveDoc?.lines.find((l) => l.id === item.id);
        const locked = !!liveLine?.isCounted;
        return (
          <Input
            className="st-note-input"
            value={item.note}
            disabled={!access.canCount || locked || liveDoc?.status !== "IN_PROGRESS"}
            maxLength={200}
            placeholder={locked ? "Đã chốt" : "Nhập lý do nếu lệch"}
            onChange={(event) =>
              setNote(item.id, event.target.value)
            }
          />
        );
      },
    },
  ];

  return (
    <>
      <StocktakeSteps />
      <PageHeading
        breadcrumb={
          <span className="st-crumb-track" aria-label={`Kiểm kê, kho ${batch?.warehouse ?? "—"}, đợt ${effectiveBatchNumber}`}>
            <span className="st-crumb-seg">Kiểm kê</span>
            <span className="st-crumb-sep" aria-hidden="true">/</span>
            <span className="st-crumb-seg st-crumb-warehouse">{batch?.warehouse ?? "—"}</span>
            <span className="st-crumb-sep" aria-hidden="true">/</span>
            <span className="st-crumb-seg st-crumb-doc">{effectiveBatchNumber}</span>
          </span>
        }
        title="Thực hiện kiểm kê"
        subtitle={
          liveDoc
            ? `Số tồn hệ thống chốt lúc tạo đợt ${liveDoc.stockTakeNumber}; thực kiểm chỉ ghi một lần. Duyệt chênh lệch sẽ ghi bút toán điều chỉnh vào sổ kho theo số thực kiểm.`
            : backendFailed
              ? "Không tải được dữ liệu kiểm kê. Vui lòng kiểm tra mạng và thử lại."
              : "Chưa có đợt kiểm kê nào. Hãy tạo đợt kiểm kê để bắt đầu."
        }
        action={
          <StatusPill
            text={
              !liveDoc
                ? backendFailed
                  ? "Mất kết nối"
                  : "Chưa có đợt"
                : liveDoc.status === "APPROVED"
                  ? "Đã duyệt"
                  : liveDoc.status === "PENDING_APPROVAL"
                    ? "Chờ duyệt"
                    : "Đang kiểm kê"
            }
            type={!liveDoc ? "gray" : liveDoc.status === "APPROVED" ? "green" : liveDoc.status === "PENDING_APPROVAL" ? "orange" : "blue"}
          />
        }
      />

      {backendFailed && (
        <Alert
          type="error"
          showIcon
          message="Không tải được dữ liệu kiểm kê"
          description={backendNotice ?? "Vui lòng kiểm tra mạng và thử lại."}
          style={{ marginBottom: 12 }}
        />
      )}
      {!backendFailed && !liveDoc && (
        <Alert
          type="info"
          showIcon
          message="Chưa có đợt kiểm kê nào"
          description="Nhấn “Tạo đợt kiểm kê” ở trang danh sách để chốt tồn hiện tại của kho và bắt đầu đếm."
          style={{ marginBottom: 12 }}
          action={
            <Button type="primary" onClick={() => navigate(ROUTES.stocktake)}>
              Về danh sách đợt
            </Button>
          }
        />
      )}
      {pendingNotice && liveDoc?.status !== "IN_PROGRESS" && (
        <Alert
          type={liveDoc?.status === "APPROVED" ? "success" : "warning"}
          showIcon
          message={pendingNotice.title}
          description={pendingNotice.description}
          style={{ marginBottom: 12 }}
          action={
            pendingNotice.kind === "mine" && access.canAdjust ? (
              <Button type="primary" onClick={() => navigate(`${ROUTES.stocktakeDiscrepancies}?batch=${encodeURIComponent(liveDoc!.id)}`)}>
                Xem và duyệt chênh lệch
              </Button>
            ) : undefined
          }
        />
      )}

      <section className="st-source-banner">
        <FileExcelOutlined />
        <div>
          <strong>{data.asia.fileName ? `Tồn Asia: file ngày ${data.asia.date || "—"}` : "Chưa tải file Asia"}</strong>
          <span>
            {data.asia.fileName ? `${data.asia.fileName} · Tải lên bởi ${data.asia.uploadedBy || "—"}` : "Tải file Excel để đối chiếu độc lập với số tồn hệ thống."}
          </span>
        </div>
        {data.asia.fileName ? (
          <Button onClick={() => navigate(ROUTES.stocktakeAsia)}>
            Xem file nguồn
          </Button>
        ) : (
          <Button onClick={() => navigate(ROUTES.stocktakeAsia)}>
            Tải file Asia
          </Button>
        )}
      </section>

      <section className="st-panel st-count-progress st-count-progress-glass">
        <div className="st-progress-heading">
          <strong>
            Đã kiểm <b>{completed}</b> / {total} dòng
          </strong>
          <span className="st-progress-percent">{percent}% hoàn thành</span>
        </div>

        <Progress
          percent={percent}
          showInfo={false}
          strokeColor={{ from: "#00b9f2", to: "#034ea2" }}
          trailColor="#e2eef6"
          strokeWidth={10}
          strokeLinecap="round"
          className="st-progress-liquid"
        />
        <div className="st-progress-sub">
          <span>Còn lại {Math.max(total - completed, 0)} dòng chưa kiểm</span>
          <span>{liveDoc ? `Đợt ${liveDoc.stockTakeNumber} · số liệu mới sau khi lưu hoặc gửi duyệt` : backendFailed ? "Không tải được do mất kết nối" : "Chưa có đợt kiểm kê"}</span>
        </div>
      </section>

      <section className="st-panel st-count-panel">
        <div className="st-filter-row">
          <SearchField
            placeholder="Tìm mã vật tư hoặc mã lô..."
            value={search}
            onChange={setSearch}
          />

          <Select
            className="st-warehouse-filter"
            value={warehouse}
            options={warehouseOptions}
            onChange={setWarehouse}
          />

          <Select
            className="st-filter-select"
            value={status}
            onChange={setStatus}
            options={[
              { label: "Tất cả trạng thái", value: "all" },
              { label: "Đã kiểm", value: "counted" },
              { label: "Chưa kiểm", value: "uncounted" },
              { label: "Có chênh lệch", value: "difference" },
            ]}
          />

          <Button
            icon={<FilterOutlined />}
            title="Xóa toàn bộ điều kiện tìm kiếm, kho và trạng thái về mặc định"
            onClick={() => {
              setSearch("");
              setStatus("all");
              setWarehouse(batch?.warehouse ?? "KCTY");
            }}
          >
            Xóa lọc
          </Button>
        </div>

        <Table<CountItem>
          className="st-table st-count-table"
          columns={columns}
          dataSource={shown}
          rowKey="id"
          pagination={false}
          size="small"
          scroll={{ x: 1320 }}
          locale={{
            emptyText: <Empty description="Không có vật tư kiểm kê" />,
          }}
        />

        <div className="st-count-warning">
          <InfoCircleOutlined />
          <span>
            {/* BA 2026-12-06 (V3): quyết định mới thay thế ghi chú cũ "kiểm kê
                không làm thay đổi tồn kho". */}
            Kiểm kê chỉ ghi nhận số thực kiểm; khi duyệt chênh lệch, hệ thống ghi bút toán điều chỉnh vào sổ kho để tồn hệ thống bằng số thực kiểm. Thực kiểm ghi một lần duy nhất; dòng đã đếm cần quy trình kiểm lại có lưu vết. Gửi duyệt yêu cầu đủ 100% dòng đã đếm và đủ lý do chênh lệch.
          </span>
        </div>

        <div className="st-panel-footer">
          <span>
            {liveDoc?.status !== "IN_PROGRESS"
              ? "Đợt đã gửi duyệt/đã chốt — số thực kiểm giữ nguyên từ lúc ghi, không ghi lại."
              : completed === total && total > 0
                ? "Đã ghi đủ 100% dòng — dòng đã chốt hiện số đậm, không ghi lại. Sang bước 4 để giải trình và duyệt."
                : pendingDraftCount > 0
                  ? `Đang gõ dở ${pendingDraftCount} dòng — bấm “Lưu kết quả kiểm kê” để chốt, số đã chốt sẽ hiện đậm và không ghi lại.`
                  : "Tồn Asia chỉ để đối chiếu. Số tồn hệ thống và thực kiểm giữ nguyên từ lúc tạo đợt."}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            {/* BA 2026-12-06 (V2.11): sau khi Lưu kết quả kiểm kê thành công ->
                nút "Đến bước kế tiếp" sang bước 3 (Xử lý chênh lệch).
                Chỉ hiện khi vừa lưu xong; dùng `navigate` nên không gọi thêm
                API nào (giữ nguyên hợp đồng, không ảnh hưởng chức năng khác). */}
            {justSaved && liveDoc && (
              <Button
                type="primary"
                onClick={() =>
                  navigate(
                    `${ROUTES.stocktakeDiscrepancies}?batch=${encodeURIComponent(liveDoc.id)}`,
                  )
                }
                title="Sang bước 3: giải trình nguyên nhân chênh lệch và duyệt"
              >
                Đến bước kế tiếp
              </Button>
            )}
            {liveDoc?.status === "IN_PROGRESS" && (
              <Button disabled={!access.canCount || saving} onClick={submitLive} loading={saving}>
                Gửi duyệt
              </Button>
            )}
            <Button
              type="primary"
              disabled={!access.canCount || liveDoc?.status !== "IN_PROGRESS" || pendingDraftCount === 0}
              title={
                liveDoc?.status !== "IN_PROGRESS"
                  ? "Đợt không còn ở bước nhập liệu"
                  : pendingDraftCount === 0
                    ? "Chưa có số mới để ghi — dòng đã chốt không ghi lại"
                    : `Ghi ${pendingDraftCount} dòng đang gõ dở`
              }
              onClick={saveCounts}
              loading={saving}
            >
              Lưu kết quả kiểm kê
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}

// =====================================================
// 5. XỬ LÝ CHÊNH LỆCH
// =====================================================

function StocktakeDifferences({ data, access, docs, activeDoc, backendNotice, refreshDocs, refreshActive }: PageProps) {
  const location = useLocation();
  const batchParam = new URLSearchParams(location.search).get("batch");
  // Logic thật: docs === null nghĩa là mất kết nối backend → báo lỗi thật.
  // docs === [] nghĩa là backend rỗng → hiện rỗng, không hiện số giả.
  const backendFailed = docs === null;
  const liveDocs = docs ?? [];
  // Không fallback sang toàn bộ danh sách khi đã chọn đợt (?batch=...):
  // tránh duyệt nhầm đợt khác khi đợt đang xem chưa tải kịp.
  // Nếu đợt đang xem chưa nằm trong trang danh sách (phân trang), lấy từ chi tiết đã tải.
  // BA 2026-12-06 (V1.3): luôn bám theo đợt ĐANG CHỌN (activeDoc) để có
  // đầy đủ `lines` (danh sách `docs` chỉ là snapshot trang đầu, có thể thiếu
  // dòng và gây màn trắng khi mở thẳng /stocktake/discrepancies).
  // - Có ?batch=... -> lấy đợt đó từ danh sách, thiếu thì dùng activeDoc.
  // - Không có ?batch=... -> dùng activeDoc (đợt đang mở, đã nạp đầy đủ).
  const batchDocs = batchParam ? liveDocs.filter((d) => d.id === batchParam) : [];
  const effectiveDocs =
    batchParam && batchDocs.length === 0 && activeDoc && activeDoc.id === batchParam
      ? [activeDoc]
      : batchDocs.length > 0
        ? batchDocs
        : activeDoc
          ? [activeDoc]
          : [];

  const liveDiffs = effectiveDocs.flatMap((doc) =>
    doc.lines
      .filter((l) => l.isCounted && l.actualQuantity !== null && Number(l.discrepancyQuantity ?? "0") !== 0)
      .map((l) => ({
        doc,
        line: l,
        id: l.id,
        code: l.materialCode,
        name: l.materialName ?? l.materialCode,
        lot: l.batchCode ?? "",
        unit: l.unit ?? "",
        warehouse: doc.warehouseCode ?? doc.warehouseId,
        asia: 0,
        web: Number(l.systemQuantity),
        counted: Number(l.actualQuantity ?? "0"),
        reason: l.discrepancyReason ?? "",
        handlingNote: "",
        status: (doc.status === "APPROVED" ? "adjusted" : "pending") as DifferenceItem["status"],
      })),
  );

  const [selectedId, setSelectedId] = useState(liveDiffs[0]?.id ?? "");

  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");
  const [handlingNote, setHandlingNote] = useState("");
  const [busy, setBusy] = useState(false);
  // BA 2026-12-06 (V2.12): bảng thông báo kết quả duyệt (20s, có nút tắt).
  const [notice, setNotice] = useState<StocktakeNoticeState>(EMPTY_NOTICE);
  const closeNotice = useCallback(() => setNotice(EMPTY_NOTICE), []);

  // Logic thật: danh sách chênh lệch lấy trực tiếp từ snapshot backend (đã đếm và lệch hệ thống ≠ 0).
  const list: Array<{
    id: string;
    code: string;
    name: string;
    lot: string;
    unit: string;
    warehouse: string;
    asia: number | null;
    web: number;
    counted: number;
    reason: string;
    handlingNote: string;
    status: DifferenceItem["status"];
    doc?: StocktakeDoc;
  }> = liveDiffs.map((d) => {
    const asiaHit = data.asia.items.find(
      (a) => a.code === d.code && (a.lot || "") === (d.lot || ""),
    );
    return { ...d, asia: asiaHit ? asiaHit.asia : null };
  });

  const selected = list.find((item) => item.id === selectedId) ?? null;

  /**
   * BA 2026-12-06 (V2): đợt chỉ sửa được khi còn ở trạng thái nhập
   * (IN_PROGRESS). Đợt đã gửi duyệt / đã duyệt / đã hủy -> khoá toàn bộ ô
   * nhập (số thực kiểm, nguyên nhân giải trình, ghi chú xử lý) và ẩn/disable
   * nút Lưu, Gửi duyệt, Duyệt, Hủy.
   */
  const docLocked =
    !!selected?.doc &&
    selected.doc.status !== "IN_PROGRESS" &&
    selected.doc.status !== "PENDING_APPROVAL";

  /**
   * BA 2026-12-06 (V2.9 - fix "duyệt phải qua 2 bước"): người có quyền
   * duyệt (stocktake:approve) được duyệt THẲNG đợt đang kiểm kê, không
   * bắt buộc bấm "Gửi duyệt" trước ở một tab khác. BE xử lý chuyển
   * IN_PROGRESS -> PENDING_APPROVAL -> APPROVED trong cùng transaction.
   */
  const canApproveSelected =
    !!selected?.doc &&
    (selected.doc.status === "PENDING_APPROVAL" ||
      selected.doc.status === "IN_PROGRESS");

  /**
   * BA 2026-12-06 (V2.12): đợt đang xem đã được duyệt -> nút "Duyệt chênh lệch"
   * hiển thị dạng mờ/khóa với nhãn "Đã duyệt" (tránh bấm nhầm 2 lần).
   */
  const approvedSelected = selected?.doc?.status === "APPROVED";

  useEffect(() => {
    setSelectedId((prev) => {
      if (prev && list.some((i) => i.id === prev)) return prev;
      return list[0]?.id ?? "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveDiffs.length]);

  useEffect(() => {
    setReason(selected?.reason ?? "");
    setHandlingNote(selected?.handlingNote ?? "");
  }, [selected?.id, selected?.reason, selected?.handlingNote]);

  const filtered = list.filter((item) =>
    [item.code, item.name, item.lot].some((text) =>
      text.toLowerCase().includes(search.toLowerCase())
    )
  );

  const submitDoc = async (doc: StocktakeDoc) => {
    if (!access.canCount) {
      message.error("Bạn không có quyền gửi duyệt.");
      return;
    }
    setBusy(true);
    try {
      await submitStocktake(doc.id);
      message.success(`Đã gửi duyệt đợt ${doc.stockTakeNumber}.`);
      await refreshActive(doc.id);
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.code === "DISCREPANCY_REASON_REQUIRED") message.error("Cần lý do cho từng chênh lệch trước khi gửi.");
      else if (parsed.code === "STOCKTAKE_INCOMPLETE") message.error("Cần kiểm đếm toàn bộ vật tư trước khi gửi.");
      else message.error(parsed.message);
    } finally {
      setBusy(false);
    }
  };

  const approveDoc = async (doc: StocktakeDoc) => {
    if (!access.canAdjust) {
      message.error("Chỉ Kế toán tổng hợp được duyệt.");
      return;
    }
    setBusy(true);
    try {
      // BA 2026-12-06 (V2.9 - fix "duyệt phải qua 2 bước"): nếu đợt đang
      // IN_PROGRESS thì gửi duyệt luôn trước khi duyệt, để người dùng chỉ
      // cần 1 lần bấm "Duyệt chênh lệch" ngay tại màn chênh lệch. Backend
      // cũng tự xử lý được (approve nhận IN_PROGRESS) nên đây là lớp an toàn
      // cho FE cũ / client khác -> hành vi luôn nhất quán.
      if (doc.status === "IN_PROGRESS") {
        await submitStocktake(doc.id);
      }
      await approveStocktake(doc.id);
      // BA 2026-12-06 (V3): duyệt đã GHI BÚT TOÁN ĐIỀU CHỈNH vào sổ kho ->
      // tồn kho, thẻ kho, nhật ký và dashboard phải tự tươi (dùng chung kênh
      // realtime với phiếu nhập/xuất, không thêm API).
      notifyInventoryChanged("outbound-changed");
      // BA 2026-12-06 (V2.12): báo rõ bằng BẢNG THÔNG BÁO 20s (có nút tắt)
      // thay cho toast 3s của antd — kế toán cần đọc được tồn đã ghi sổ.
      const diffLines = (doc.lines ?? []).filter(
        (l) =>
          l.isCounted &&
          l.actualQuantity !== null &&
          Number(l.actualQuantity) !== Number(l.systemQuantity),
      );
      const up = diffLines.filter(
        (l) => Number(l.actualQuantity ?? 0) > Number(l.systemQuantity),
      ).length;
      const down = diffLines.length - up;
      setNotice({
        open: true,
        kind: "success",
        title: `Đã duyệt chênh lệch đợt ${doc.stockTakeNumber}`,
        body:
          `Đợt kiểm kê đã được chốt và bút toán điều chỉnh đã ghi sổ kho theo số thực kiểm.\n` +
          `Tồn hệ thống được cập nhật bằng số thực kiểm của ${diffLines.length} dòng chênh lệch` +
          (up || down
            ? ` (${up} dòng tăng, ${down} dòng giảm).`
            : "."),
        hint:
          "Tồn kho, thẻ kho, nhật ký và báo cáo đã được cập nhật. Mỗi dòng bút toán truy ngược được về phiếu kiểm kê gốc.",
      });
      await refreshActive(doc.id);
      await refreshDocs();
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.status === 403) message.error("Bạn không có quyền duyệt.");
      else if (parsed.code === "INSUFFICIENT_STOCK")
        message.error(
          parsed.message ||
            "Không thể duyệt: tồn hiện tại không đủ để ghi bút toán điều chỉnh (đã xuất sau lúc kiểm kê).",
        );
      else if (parsed.code === "DISCREPANCY_REASON_REQUIRED")
        message.error("Cần lý do cho từng chênh lệch trước khi duyệt.");
      else message.error(parsed.message);
    } finally {
      setBusy(false);
    }
  };

  const commit = (nextStatus: DifferenceItem["status"]) => {
    if (!selected) return;

    // Logic thật: backend không có "điều chỉnh tồn" trong kiểm kê và cấm đếm lại.
    const doc = selected.doc;
    if (!doc) return;
    if (nextStatus === "adjusted") {
      void approveDoc(doc);
      return;
    }
    message.warning("Dòng đã kiểm đếm không được ghi lại. Cần quy trình kiểm lại có lưu vết.");
  };

  return (
    <>
      <StocktakeSteps />
      {/* BA 2026-12-06 (V2.12): bảng thông báo kết quả duyệt (20s, có nút ✕
          và nút "Đã hiểu"). Không gọi API, chỉ là lớp hiển thị. */}
      <ApproveResultNotice notice={notice} onClose={closeNotice} />
      <PageHeading
        title="Chênh lệch kiểm kê"
        subtitle="Kế toán kho giải trình; Kế toán tổng hợp duyệt chênh lệch — duyệt sẽ ghi bút toán điều chỉnh vào sổ kho"
        action={
          // BA 2026-12-06 (V2.7): badge trạng thái đợt thống nhất ở mọi màn con.
          selected?.doc ? (
            <StatusPill
              text={
                selected.doc.status === "APPROVED"
                  ? "Đã chốt"
                  : selected.doc.status === "PENDING_APPROVAL"
                    ? "Chờ duyệt"
                    : selected.doc.status === "CANCELLED"
                      ? "Đã hủy"
                      : "Đang kiểm kê"
              }
              type={
                selected.doc.status === "APPROVED"
                  ? "green"
                  : selected.doc.status === "PENDING_APPROVAL"
                    ? "orange"
                    : selected.doc.status === "CANCELLED"
                      ? "gray"
                      : "blue"
              }
            />
          ) : undefined
        }
      />

      {backendFailed ? (
        <Alert
          type="error"
          showIcon
          message="Không tải được dữ liệu chênh lệch"
          description={backendNotice ?? "Vui lòng kiểm tra mạng và thử lại."}
          style={{ marginBottom: 12 }}
        />
      ) : list.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message="Chưa có dòng chênh lệch nào"
          description="Chưa ghi nhận chênh lệch (đã đếm và lệch khác 0). Asia chỉ để đối chiếu."
          style={{ marginBottom: 12 }}
        />
      ) : selected?.doc ? (
        <Alert
          type={selected.doc.status === "APPROVED" ? "success" : selected.doc.status === "PENDING_APPROVAL" ? "warning" : "info"}
          showIcon
          message={
            selected.doc.status === "APPROVED"
              ? `Đợt ${selected.doc.stockTakeNumber} đã duyệt — bút toán điều chỉnh đã ghi sổ, tồn hệ thống đã cập nhật theo số thực kiểm.`
              : selected.doc.status === "PENDING_APPROVAL"
                ? access.canAdjust
                  ? `Đợt ${selected.doc.stockTakeNumber} đang chờ bạn duyệt: kiểm tra lý do rồi bấm “Duyệt chênh lệch”. Duyệt sẽ ghi bút toán điều chỉnh vào sổ kho.`
                  : `Đợt ${selected.doc.stockTakeNumber} đã gửi duyệt, đang chờ Kế toán tổng hợp duyệt. Vui lòng chờ.`
                : access.canAdjust
                  ? `Đợt ${selected.doc.stockTakeNumber} đang kiểm kê — bạn có thể duyệt thẳng tại đây, hệ thống sẽ tự ghi mốc gửi duyệt rồi chốt và ghi bút toán điều chỉnh vào sổ kho. Nếu Kế toán kho đang nhập liệu, hãy chờ họ gửi duyệt.`
                  : `Đợt ${selected.doc.stockTakeNumber} đang kiểm kê — hãy nhập đủ 100% thực kiểm ở bước 2 rồi bấm “Gửi duyệt”. Nút “Duyệt chênh lệch” chỉ mở sau khi gửi duyệt.`
          }
          style={{ marginBottom: 12 }}
        />
      ) : null}

      <div className="st-difference-grid">
        <section className="st-panel st-difference-sidebar">
          <div className="st-difference-search">
            <SearchField
              placeholder="Tìm vật tư, mã lô..."
              value={search}
              onChange={setSearch}
            />
          </div>

          <div className="st-difference-list">
            {filtered.length === 0 ? (
              <Empty description="Không có dòng chênh lệch" />
            ) : (
              filtered.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`st-difference-item ${
                    item.id === selectedId ? "active" : ""
                  }`}
                >
                  <div>
                    <strong>{item.code}</strong>
                    <span>{item.name}</span>
                    <small>{item.lot}</small>
                  </div>

                  <b>
                    {/* BA 2026-12-06: chưa có file Asia -> không hiện lệch giả. */}
                    {item.asia === null ? "—" : item.counted - item.asia}
                  </b>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="st-panel st-difference-detail">
          {!selected ? (
            <Empty description="Chọn một dòng chênh lệch" />
          ) : (
            <>
              <div className="st-difference-detail-heading">
                <div>
                  <span>Dòng chênh lệch · Kho {selected.warehouse}</span>
                  <h2>{selected.name}</h2>
                </div>

                {/* BA 2026-12-06 (V2.8 - fix "không duyệt được"): badge hiển thị
                    TRẠNG THÁI THẬT của đợt. Trước đây dùng `selected.status`
                    ("Chờ giải trình") cho MỌI đợt chưa duyệt -> người dùng
                    tưởng đợt đã gửi duyệt trong khi thực tế vẫn IN_PROGRESS,
                    nên nút "Duyệt chênh lệch" không bật và tưởng lỗi. */}
                <StatusPill
                  text={
                    selected.doc?.status === "APPROVED"
                      ? "Đã chốt"
                      : selected.doc?.status === "PENDING_APPROVAL"
                        ? "Chờ duyệt"
                        : selected.doc?.status === "CANCELLED"
                          ? "Đã hủy"
                          : selected.doc?.status === "IN_PROGRESS"
                            ? "Đang kiểm kê"
                            : selected.status === "recount"
                              ? "Yêu cầu kiểm lại"
                              : "Chờ giải trình"
                  }
                  type={
                    selected.doc?.status === "APPROVED"
                      ? "green"
                      : selected.doc?.status === "PENDING_APPROVAL"
                        ? "orange"
                        : selected.doc?.status === "CANCELLED"
                          ? "gray"
                          : selected.doc?.status === "IN_PROGRESS"
                            ? "blue"
                            : selected.status === "recount"
                              ? "blue"
                              : "orange"
                  }
                />
              </div>

              <div className="st-difference-stats">
                {[
                  {
                    label: "Tồn Asia",
                    // BA 2026-12-06: chưa có file Asia -> hiện rõ "Chưa có file",
                    // không dùng 0 (sẽ sinh lệch giả).
                    value: selected.asia === null ? "Chưa có file" : formatViQty(selected.asia),
                  },
                  { label: "Tồn hệ thống", value: formatViQty(selected.web) },
                  { label: "Thực kiểm", value: formatViQty(selected.counted) },
                  {
                    label: "Lệch với Asia",
                    value: (() => {
                      if (selected.asia === null) return "Chưa có file";
                      const v = selected.counted - selected.asia;
                      return v > 0 ? `+${formatViQty(v)}` : v < 0 ? `−${formatViQty(Math.abs(v))}` : "0";
                    })(),
                  },
                ].map((item, index) => (
                  <div
                    key={item.label}
                    className={
                      index === 3 ? "st-difference-highlight" : ""
                    }
                  >
                    <span>{item.label}</span>
                    <strong>
                      {item.value} <small>{selected.unit}</small>
                    </strong>
                  </div>
                ))}
              </div>

              <div className="st-difference-info">
                <div>
                  <span>Mã vật tư</span>
                  <strong>{selected.code}</strong>
                </div>
                <div>
                  <span>Mã lô</span>
                  <strong>{selected.lot}</strong>
                </div>
              </div>

              <div className="st-difference-form">
                <label htmlFor="st-reason">
                  Nguyên nhân giải trình của Kế toán kho
                  <b> *</b>
                </label>

                <Input.TextArea
                  id="st-reason"
                  rows={3}
                  value={reason}
                  maxLength={1000}
                  // BA 2026-12-06 (V2.6): đợt đã gửi duyệt / đã duyệt / đã hủy
                  // -> KHOÁ ô giải trình. Trước đây chỉ kiểm tra quyền nên
                  // kế toán vẫn sửa được nguyên nhân của đợt đã chốt.
                  disabled={
                    (!access.canExplain && !access.canAdjust) ||
                    docLocked ||
                    selected.status === "adjusted"
                  }
                  onChange={(event) =>
                    setReason(event.target.value)
                  }
                  placeholder={
                    docLocked
                      ? "Đợt đã khóa, không sửa được nguyên nhân"
                      : "Nhập nguyên nhân chênh lệch..."
                  }
                />

                <label htmlFor="st-handling-note">
                  Ghi chú xử lý của Kế toán tổng hợp
                </label>

                <Input.TextArea
                  id="st-handling-note"
                  rows={3}
                  value={handlingNote}
                  maxLength={1000}
                  disabled={!access.canAdjust || docLocked}
                  onChange={(event) =>
                    setHandlingNote(event.target.value)
                  }
                  placeholder={
                    docLocked
                      ? "Đợt đã khóa, không sửa được ghi chú"
                      : "Nhập nội dung xử lý hoặc yêu cầu kiểm lại..."
                  }
                />

                <div className="st-difference-notice">
                  <InfoCircleOutlined />
                  <span>
                    {/* BA 2026-12-06 (V3): quyết định mới — duyệt chênh lệch
                        GHI BÚT TOÁN ĐIỀU CHỈNH để tồn hệ thống bằng số thực
                        kiểm. Thay đổi này thay thế ghi chú cũ "kiểm kê không làm
                        thay đổi tồn kho". */}
                    Duyệt chênh lệch sẽ ghi bút toán điều chỉnh vào sổ kho: tồn hệ thống được cập nhật theo số thực kiểm (delta so với tồn lúc đếm). Mỗi dòng bút toán truy ngược được về phiếu kiểm kê gốc.
                  </span>
                </div>
              </div>

              <div className="st-difference-actions">
                {/* BA 2026-12-06 (V2.8 - fix "không duyệt được"): nút Gửi duyệt
                    hiện cho MỌI người có quyền `stocktake:manage` khi đợt còn
                    IN_PROGRESS. Trước đây điều kiện `&& !access.canAdjust` khiến
                    Kế toán tổng hợp (có cả manage + approve) KHÔNG thấy nút Gửi
                    duyệt ở bước 3 -> không có đường gửi duyệt -> nút "Duyệt
                    chênh lệch" mãi không bật. Đợt PENDING/APPROVED thì ẩn hẳn. */}
                {selected?.doc?.status === "IN_PROGRESS" && (
                  <Button
                    disabled={
                      !selected?.doc ||
                      busy ||
                      !access.canCount ||
                      selected.doc.status !== "IN_PROGRESS"
                    }
                    loading={busy}
                    onClick={() =>
                      selected?.doc && void submitDoc(selected.doc)
                    }
                    title={
                      !access.canCount
                        ? "Bạn chưa có quyền gửi duyệt"
                        : selected?.doc?.status !== "IN_PROGRESS"
                          ? selected?.doc?.status === "PENDING_APPROVAL"
                            ? "Đợt đã gửi duyệt, đang chờ Kế toán tổng hợp duyệt"
                            : "Chỉ gửi duyệt khi đợt đang kiểm kê"
                          : "Gửi duyệt: yêu cầu đủ 100% dòng đã đếm và đủ lý do chênh lệch"
                    }
                  >
                    Gửi duyệt
                  </Button>
                )}

                {/* BA 2026-12-06 (V2.12): sau khi duyệt xong nút phải LÀM MỜ
                    (disabled + mờ chữ) và đổi nhãn "Đã duyệt" để kế toán
                    không bấm nhầm lần 2. `approvedSelected` = đợt đang xem đã
                    APPROVED. Vẫn giữ `canApproveSelected` trong điều kiện disable
                    để không đổi hành vi quyền/luồng cũ. */}
                {approvedSelected ? (
                  <Button
                    disabled
                    className="st-approve-done"
                    style={{ opacity: 0.55 }}
                    title="Đợt kiểm kê đã được duyệt — bút toán điều chỉnh đã ghi sổ kho"
                  >
                    Đã duyệt
                  </Button>
                ) : (
                  <Button
                    type="primary"
                    disabled={
                      !selected?.doc ||
                      busy ||
                      !access.canAdjust ||
                      !canApproveSelected
                    }
                    loading={busy}
                    onClick={() =>
                      selected?.doc && void approveDoc(selected.doc)
                    }
                    title={
                      !access.canAdjust
                        ? "Chỉ Kế toán tổng hợp được duyệt"
                        : !canApproveSelected
                          ? "Chỉ duyệt khi đợt đang kiểm kê hoặc đã gửi duyệt"
                          : selected?.doc?.status === "IN_PROGRESS"
                            ? "Duyệt thẳng: hệ thống tự ghi mốc gửi duyệt rồi chốt, ghi bút toán điều chỉnh tồn kho theo số thực kiểm"
                            : "Duyệt để chốt số liệu đợt kiểm kê"
                    }
                  >
                    Duyệt chênh lệch
                  </Button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}

// =====================================================
// 6. STOCKTAKE ROOT
// =====================================================

export default function Stocktake() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [data, setData] = useState<StocktakeStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docs, setDocs] = useState<StocktakeDoc[] | null>(null);
  const [activeDoc, setActiveDoc] = useState<StocktakeDoc | null>(null);
  const [backendNotice, setBackendNotice] = useState<string | null>(null);

  const access = getStocktakeAccess(user?.permissions ?? []);

  const refreshDocs = useCallback(async () => {
    try {
      const page = await fetchStocktakes(1, 20);
      setDocs(page.items);
      setBackendNotice(null);
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      setDocs(null);
      setBackendNotice(parsed.message);
    }
  }, []);

  const refreshActive = useCallback(async (id: string) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      setActiveDoc(null);
      return;
    }
    try {
      const doc = await fetchStocktake(id);
      setActiveDoc(doc);
      setDocs((prev) => {
        if (!prev) return [doc];
        const idx = prev.findIndex((d) => d.id === doc.id);
        if (idx < 0) return [doc, ...prev];
        const next = [...prev];
        next[idx] = doc;
        return next;
      });
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      message.error(parsed.message);
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const result = await getStocktakeData();
      setData(result);
      await refreshDocs();
      const batchParam = new URLSearchParams(location.search).get("batch");
      const isChildScreen =
        location.pathname.startsWith("/stocktake/count") ||
        location.pathname.startsWith("/stocktake/discrepancies");
      const isUuid = (value: string | null) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          value ?? "",
        );

      if (batchParam && isChildScreen && isUuid(batchParam)) {
        // Co ?batch=<uuid> -> tai chi tiet dot do (co du `lines`).
        try {
          const doc = await fetchStocktake(batchParam);
          setActiveDoc(doc);
        } catch {
          setActiveDoc(null);
        }
      } else if (isChildScreen) {
        // BA 2026-12-06 (V1.1/V1.2): mo thang /stocktake/count hoac
        // /stocktake/discrepancies (ke ca F5 / copy link) chua co ?batch ->
        // tu chon dot DANG MO gan nhat va nap URL de nguoi dung thay dung
        // dot, tranh roi ve "docs[0]" (dot moi nhat) hoac man trang.
        try {
          const page = await fetchStocktakes(1, 50);
          const candidates = page.items.filter(
            (doc) =>
              doc.status === "IN_PROGRESS" || doc.status === "PENDING_APPROVAL",
          );
          const target = candidates[0] ?? page.items[0];
          if (target) {
            const doc = await fetchStocktake(target.id);
            setActiveDoc(doc);
            // Ghi ?batch vao URL (replace) de F5 / copy link giu nguyen dot.
            navigate(
              `${location.pathname}?batch=${encodeURIComponent(doc.id)}`,
              { replace: true },
            );
          } else {
            setActiveDoc(null);
          }
        } catch {
          setActiveDoc(null);
        }
      } else {
        setActiveDoc(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Lỗi tải dữ liệu."
      );
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshDocs]);

  useEffect(() => {
    void loadData();
  }, [loadData, location.search]);

  const save = (next: StocktakeStore, notice?: string) => {
    try {
      saveStocktakeData(next);
      setData(next);

      if (notice) message.success(notice);
    } catch {
      message.error("Không thể lưu dữ liệu đối chiếu Asia.");
    }
  };

  if (!access.canView) {
    return (
      <Result
        status="403"
        title="Không có quyền truy cập"
        subTitle="Tài khoản không có quyền xem chức năng kiểm kê."
      />
    );
  }

  if (loading) {
    return (
      <div className="st-page">
        <Skeleton active paragraph={{ rows: 3 }} />
        <Skeleton active paragraph={{ rows: 6 }} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Result
        status="error"
        title="Không thể tải dữ liệu kiểm kê"
        subTitle={error}
        extra={
          <Button
            type="primary"
            onClick={() => {
              if (location.search.includes("mock=error")) {
                navigate(location.pathname, { replace: true });
              } else {
                void loadData();
              }
            }}
          >
            Thử lại
          </Button>
        }
      />
    );
  }

  const props: PageProps = {
    data,
    save,
    access,
    docs,
    activeDoc,
    backendNotice,
    refreshDocs,
    refreshActive,
  };

  return (
    <div className="st-page">
      {location.pathname.startsWith("/stocktake/asia") ? (
        <AsiaImport {...props} />
      ) : location.pathname.startsWith("/stocktake/count") ? (
        <StocktakeCounting {...props} />
      ) : location.pathname.startsWith("/stocktake/discrepancies") ? (
        <StocktakeDifferences {...props} />
      ) : (
        <StocktakeBatches {...props} />
      )}
    </div>
  );
}
