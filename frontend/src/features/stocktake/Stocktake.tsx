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
  Form,
  Input,
  InputNumber,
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
  createStocktake,
  fetchStocktake,
  fetchStocktakes,
  recordStocktakeCounts,
  stocktakeErrorMessage,
  submitStocktake,
  type StocktakeDoc,
} from "./stocktakeApi";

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
  // Nhận DD/MM/YYYY hoặc YYYY-MM-DD, trả YYYY-MM-DD cho backend.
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
    warehouse: doc.warehouseCode ?? doc.warehouseId,
    warehouseName: doc.warehouseName ?? (doc.warehouseCode ?? doc.warehouseId),
    startDate: toDisplayDate(doc.stockTakeDate),
    endDate: doc.status === "APPROVED" && doc.approvedAt ? toDisplayDate(doc.approvedAt) : null,
    accountant: doc.stockTakerId,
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
  // Backend nhận Decimal(18,3): tối đa 3 chữ số thập phân, không ký hiệu khoa học.
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

type PageProps = {
  data: StocktakeStore;
  save: (next: StocktakeStore, notice?: string) => void;
  access: Access;
  // Backend thật: null nghĩa là backend chưa sẵn sàng → dùng demo offline.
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
  breadcrumb?: string;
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

type CreateBatchValues = {
  warehouse: string;
  startDate: Dayjs;
  accountant: string;
  materialCode: string;
  batchCode?: string;
};

function StocktakeBatches({ data, save, access, docs, backendNotice, refreshDocs }: PageProps) {
  const navigate = useNavigate();
  const [form] = Form.useForm<CreateBatchValues>();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);

  const liveBatches: StocktakeBatch[] | null = docs ? docs.map(docToBatch) : null;
  const batches = liveBatches ?? data.batches;
  const usingLive = liveBatches !== null;

  const filtered = batches.filter((batch) => {
    const query = search.trim().toLowerCase();

    const matchesSearch =
      batch.id.toLowerCase().includes(query) ||
      batch.warehouse.toLowerCase().includes(query) ||
      batch.warehouseName.toLowerCase().includes(query);

    const matchesStatus =
      status === "all" || batch.status === status;

    return matchesSearch && matchesStatus;
  });

  // Dòng tổng hợp: khi có backend thật thì đếm từ batches thật,
  // khi offline thì giữ số demo cũ để không vỡ layout Figma.
  const isEmpty = batches.length === 0;
  const created = usingLive ? 0 : Math.max(batches.length - 2, 0);

  const inProgress = batches.filter((b) => b.status === "counting").length;
  const done = batches.filter((b) => b.status === "completed").length;
  const diff = batches.filter((b) => b.status === "difference").length;

  const summaries = usingLive
    ? [
        { label: "Tổng đợt", value: batches.length, color: "blue" },
        { label: "Đang thực hiện", value: inProgress, color: "orange" },
        { label: "Đã hoàn tất", value: done, color: "green" },
        { label: "Chờ xử lý lệch", value: diff, color: "gray" },
      ]
    : [
        { label: "Tổng đợt", value: isEmpty ? 0 : 12 + created, color: "blue" },
        { label: "Đang thực hiện", value: isEmpty ? 0 : 2 + created, color: "orange" },
        { label: "Đã hoàn tất", value: isEmpty ? 0 : 9, color: "green" },
        { label: "Chờ xử lý lệch", value: isEmpty ? 0 : 1, color: "gray" },
      ];

  const columns: TableColumnsType<StocktakeBatch> = [
    {
      title: "MÃ ĐỢT",
      dataIndex: "id",
      width: 155,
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
  ];

  const createBatch = async (values: CreateBatchValues) => {
    if (!access.canCreate) {
      message.error("Bạn không có quyền tạo đợt kiểm kê.");
      return;
    }

    const materialCode = values.materialCode?.trim();
    if (!materialCode) {
      message.error("Vui lòng nhập ít nhất một mã vật tư để snapshot tồn.");
      return;
    }
    if (!usingLive) {
      // Offline: giữ đường demo cũ, không chặn thao tác.
      const warehouse = warehouseOptions.find((item) => item.value === values.warehouse);
      const id = `KK-${values.warehouse}-${values.startDate.format("DDMMYY")}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const newBatch: StocktakeBatch = {
        id,
        warehouse: values.warehouse,
        warehouseName: warehouse?.label.split(" — ")[1] ?? values.warehouse,
        startDate: values.startDate.format("DD/MM/YYYY"),
        endDate: null,
        accountant: values.accountant.trim(),
        progress: 0,
        status: "counting",
      };
      save({ ...data, batches: [newBatch, ...data.batches] }, "Đã tạo đợt kiểm kê trong dữ liệu demo (offline).");
      setShowCreate(false);
      form.resetFields();
      return;
    }

    setCreating(true);
    try {
      const dateIso = values.startDate.format("YYYY-MM-DD");
      const stockTakeNumber = `KK-${values.warehouse}-${values.startDate.format("YYYYMMDD")}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const doc = await createStocktake({
        warehouseId: values.warehouse,
        stockTakeNumber,
        stockTakePeriod: values.startDate.format("YYYY-MM"),
        stockTakeDate: dateIso,
        note: values.accountant.trim() ? `Người phụ trách: ${values.accountant.trim()}` : undefined,
        lines: [{ materialCode, batchId: values.batchCode?.trim() || undefined }],
      });
      message.success(`Đã tạo đợt ${doc.stockTakeNumber}, snapshot tồn lúc tạo đợt.`);
      setShowCreate(false);
      form.resetFields();
      await refreshDocs();
      navigate(`${ROUTES.stocktakeCount}?batch=${encodeURIComponent(doc.id)}`);
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.status === 403) message.error("Bạn không có quyền tạo đợt kiểm kê.");
      else message.error(parsed.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <PageHeading
        title="Kiểm kê kho"
        subtitle="Mỗi đợt kiểm kê áp dụng cho đúng một kho; tồn hệ thống được snapshot lúc tạo đợt, không tra lịch sử"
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

      {backendNotice ? (
        <Alert
          className="st-asia-alert"
          type="warning"
          showIcon
          icon={<WarningOutlined />}
          message="Đang dùng dữ liệu demo offline"
          description={backendNotice}
          style={{ marginBottom: 12 }}
        />
      ) : (
        <Alert
          type="info"
          showIcon
          message="Đã kết nối backend kiểm kê"
          description="Danh sách, snapshot tồn, nhập thực kiểm, gửi duyệt và duyệt đều gọi API thật. Kiểm kê không tự điều chỉnh tồn."
          style={{ marginBottom: 12 }}
        />
      )}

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
            title="Đang chờ API nhóm vật tư từ backend"
          />

          <Button
            icon={<FilterOutlined />}
            onClick={() => {
              setSearch("");
              setStatus("all");
            }}
          >
            Bộ lọc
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

      <Modal
        title="Tạo đợt kiểm kê"
        open={showCreate}
        onCancel={() => setShowCreate(false)}
        footer={null}
        destroyOnClose
      >
        <Form<CreateBatchValues>
          form={form}
          layout="vertical"
          initialValues={{
            warehouse: "KCTY",
            startDate: dayjs(),
            accountant: "Kế toán kho",
            materialCode: "",
            batchCode: "",
          }}
          onFinish={createBatch}
        >
          <Form.Item
            label="Kho kiểm kê"
            name="warehouse"
            rules={[{ required: true, message: "Vui lòng chọn kho." }]}
          >
            <Select options={warehouseOptions} />
          </Form.Item>

          <Alert
            type="info"
            showIcon
            message="Snapshot tồn lúc tạo đợt"
            description="Backend chốt tồn hệ thống trong transaction RepeatableRead lúc tạo đợt. stockTakeDate chỉ là ngày nghiệp vụ, không tra tồn lịch sử. Kiểm kê không tự điều chỉnh tồn."
            style={{ marginBottom: 12 }}
          />

          <Form.Item
            label="Mã vật tư snapshot"
            name="materialCode"
            rules={[{ required: true, whitespace: true, message: "Nhập mã vật tư để snapshot tồn." }]}
            tooltip="Nhập mã vật tư kho đang quản lý, ví dụ mã trong danh mục. Có thể tạo nhiều dòng bằng cách tạo nhiều đợt, mỗi đợt snapshot một tập vật tư."
          >
            <Input placeholder="Ví dụ: N_A35" maxLength={50} />
          </Form.Item>

          <Form.Item
            label="Mã lô (không bắt buộc)"
            name="batchCode"
            tooltip="Để trống nếu kiểm kê gộp theo vật tư. Nhập batch_code do Kế toán kho tự nhập nếu kiểm kê theo lô."
          >
            <Input placeholder="Ví dụ: MFZFW8091" maxLength={128} />
          </Form.Item>

          <Form.Item
            label="Ngày bắt đầu"
            name="startDate"
            rules={[
              { required: true, message: "Vui lòng chọn ngày bắt đầu." },
            ]}
          >
            <DatePicker
              format="DD/MM/YYYY"
              style={{ width: "100%" }}
            />
          </Form.Item>

          <Form.Item
            label="Kế toán kho phụ trách"
            name="accountant"
            rules={[
              { required: true, whitespace: true, message: "Nhập người phụ trách." },
            ]}
          >
            <Input maxLength={100} />
          </Form.Item>

          <div className="st-modal-actions">
            <Button onClick={() => setShowCreate(false)}>
              Hủy
            </Button>
            <Button type="primary" htmlType="submit">
              Tạo đợt kiểm kê
            </Button>
          </div>
        </Form>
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
  const [date, setDate] = useState<Dayjs>(
    dayjs(data.asia.date.split("/").reverse().join("-"))
  );
  const [preview, setPreview] = useState<AsiaSnapshot>(data.asia);
  const [hasSelectedFile, setHasSelectedFile] = useState(false);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    setPreview(data.asia);
    setDate(dayjs(data.asia.date.split("/").reverse().join("-")));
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
      "Đã lưu bản đối chiếu Asia vào dữ liệu demo."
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
      <PageHeading
        title="Nhập tồn từ Asia"
        subtitle="Tải file Excel tồn kho từ Asia để đối chiếu độc lập, không kết nối hoặc đồng bộ dữ liệu"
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

function StocktakeCounting({ data, save, access, docs, activeDoc, backendNotice, refreshActive }: PageProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const batchId =
    new URLSearchParams(location.search).get("batch") ??
    "KK-KCTY-240926";

  // Live doc ưu tiên activeDoc, fallback tìm trong docs.
  const liveDoc: StocktakeDoc | undefined =
    activeDoc && activeDoc.id === batchId
      ? activeDoc
      : (docs ?? []).find((d) => d.id === batchId);
  const usingLive = docs !== null && !!liveDoc;
  const batch = usingLive
    ? docToBatch(liveDoc!)
    : data.batches.find((item) => item.id === batchId);

  const [rows, setRows] = useState<CountItem[]>(data.countItems);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [warehouse, setWarehouse] = useState(
    batch?.warehouse ?? "KCTY"
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRows(data.countItems);
  }, [data.countItems]);

  useEffect(() => {
    setWarehouse(batch?.warehouse ?? "KCTY");
  }, [batch?.warehouse]);

  // Map doc.lines -> rows hiển thị khi live. Asia chỉ để đối chiếu.
  const liveRows: CountItem[] = usingLive
    ? liveDoc!.lines.map((line) => {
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
          asia: asiaHit?.asia ?? 0,
          web: formatQty(line.systemQuantity) ?? 0,
          counted: line.isCounted ? formatQty(line.actualQuantity) : null,
          note: line.discrepancyReason ?? "",
        };
      })
    : [];

  const displayRows = usingLive ? liveRows : rows;
  // Ô nhập thực kiểm cho dòng live chưa đếm: lưu tạm trong rows.
  const [draftCounts, setDraftCounts] = useState<Record<string, number | null>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const setCount = (id: string, value: number | null) => {
    if (usingLive) {
      setDraftCounts((prev) => ({ ...prev, [id]: value }));
      return;
    }
    setRows((current) =>
      current.map((item) =>
        item.id === id ? { ...item, counted: value } : item
      )
    );
  };

  const setNote = (id: string, value: string) => {
    if (usingLive) {
      setDraftNotes((prev) => ({ ...prev, [id]: value }));
      return;
    }
    setRows((current) =>
      current.map((item) =>
        item.id === id ? { ...item, note: value } : item
      )
    );
  };

  // Live: giá trị hiển thị = actual đã đếm, hoặc draft đang nhập cho dòng chưa đếm.
  const effectiveRows = usingLive
    ? displayRows.map((item) => ({
        ...item,
        counted: item.counted ?? draftCounts[item.id] ?? null,
        note: draftNotes[item.id] ?? item.note,
      }))
    : rows;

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
        (item.counted !== item.asia || item.counted !== item.web));

    return (
      matchesSearch &&
      matchesStatus &&
      item.warehouse === warehouse
    );
  });

  const countedInSamples = usingLive
    ? liveDoc!.lines.filter((l) => l.isCounted).length
    : rows.filter((item) => item.warehouse === "KCTY" && item.counted !== null).length;

  // Live: tiến độ = số dòng đã đếm / tổng dòng snapshot.
  // Offline: giữ công thức demo cũ của Figma để không vỡ layout.
  const isOriginalBatch = !usingLive && batchId === "KK-KCTY-240926";
  const total = usingLive ? liveDoc!.lines.length : isOriginalBatch ? 160 : rows.length;
  const completed = usingLive
    ? liveDoc!.lines.filter((l) => l.isCounted).length
    : isOriginalBatch
      ? Math.min(146 + Math.max(0, countedInSamples - 3), total)
      : rows.filter((item) => item.counted !== null).length;

  const percent =
    total > 0 ? Math.round((completed / total) * 100) : 0;

  const saveCounts = async () => {
    if (!access.canCount) {
      message.error("Bạn không có quyền ghi số thực kiểm.");
      return;
    }
    if (!usingLive || !liveDoc) {
      const updatedDifferences = [...data.differences];

      rows.forEach((item) => {
        if (item.counted === null || item.counted === item.asia) {
          return;
        }

        const index = updatedDifferences.findIndex(
          (diff) => diff.code === item.code && diff.lot === item.lot
        );

        const difference: DifferenceItem = {
          id: index >= 0
            ? updatedDifferences[index].id
            : `diff-${item.id}`,
          code: item.code,
          name: item.name,
          lot: item.lot,
          unit: item.unit,
          warehouse: item.warehouse,
          asia: item.asia,
          web: item.web,
          counted: item.counted,
          reason:
            index >= 0 ? updatedDifferences[index].reason : "",
          handlingNote:
            index >= 0 ? updatedDifferences[index].handlingNote : "",
          status: index >= 0
            ? updatedDifferences[index].status
            : "pending",
        };

        if (index >= 0) {
          updatedDifferences[index] = difference;
        } else {
          updatedDifferences.push(difference);
        }
      });

      save(
        {
          ...data,
          countItems: rows,
          differences: updatedDifferences,
          batches: data.batches.map((item) =>
            item.id === batchId
              ? { ...item, progress: percent }
              : item
          ),
        },
        "Đã lưu kết quả kiểm kê vào dữ liệu demo."
      );
      return;
    }

    // Live: chỉ gửi dòng CHƯA đếm; backend cấm đếm lại (ALREADY_COUNTED).
    const payloadLines: Array<{ detailId: string; actualQuantity: string; discrepancyReason?: string }> = [];
    for (const line of liveDoc.lines) {
      if (line.isCounted) continue;
      const raw = draftCounts[line.id];
      const qty = toCountedString(raw ?? null);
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
      await refreshActive(liveDoc.id);
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.code === "ALREADY_COUNTED") message.error("Dòng đã kiểm đếm; cần quy trình kiểm lại có lưu vết.");
      else if (parsed.code === "STOCKTAKE_NOT_EDITABLE") message.error("Đợt kiểm kê không còn ở bước nhập liệu.");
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
    { title: "TỒN ASIA", dataIndex: "asia", width: 95 },
    { title: "TỒN HỆ THỐNG", dataIndex: "web", width: 110 },
    {
      title: "THỰC KIỂM",
      key: "counted",
      width: 130,
      render: (_, item) => {
        const liveLine = usingLive ? liveDoc!.lines.find((l) => l.id === item.id) : undefined;
        const locked = !!liveLine?.isCounted;
        return (
          <InputNumber
            className="st-count-input"
            min={0}
            precision={3}
            value={item.counted}
            placeholder={locked ? "Đã chốt" : "Nhập SL"}
            disabled={!access.canCount || locked || (usingLive && liveDoc!.status !== "IN_PROGRESS")}
            onChange={(value) => setCount(item.id, value)}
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

        const value = item.counted - item.asia;

        return (
          <span className={value < 0 ? "st-negative" : ""}>
            {value > 0 ? `+${value}` : value}
          </span>
        );
      },
    },
    {
      title: "LỆCH SO VỚI WEB",
      key: "webDifference",
      width: 130,
      render: (_, item) =>
        item.counted === null ? "—" : item.counted - item.web,
    },
    {
      title: "GHI CHÚ",
      key: "note",
      width: 180,
      render: (_, item) => (
        <Input
          className="st-note-input"
          value={item.note}
          disabled={!access.canCount}
          maxLength={200}
          onChange={(event) =>
            setNote(item.id, event.target.value)
          }
        />
      ),
    },
  ];

  return (
    <>
      <PageHeading
        breadcrumb={`Kiểm kê / ${batch?.warehouse ?? "KCTY"} / ${usingLive ? liveDoc!.stockTakeNumber : batchId}`}
        title="Thực hiện kiểm kê"
        subtitle={
          usingLive
            ? `Tồn hệ thống snapshot lúc tạo đợt ${liveDoc!.stockTakeNumber}; thực kiểm chỉ ghi một lần, không tự điều chỉnh tồn`
            : "Kế toán kho được nhập và chỉnh sửa số thực kiểm, tình trạng và ghi chú"
        }
        action={
          <StatusPill
            text={
              usingLive
                ? liveDoc!.status === "APPROVED"
                  ? "Đã duyệt"
                  : liveDoc!.status === "PENDING_APPROVAL"
                    ? "Chờ duyệt"
                    : "Đang kiểm kê"
                : "Đang kiểm kê"
            }
            type={usingLive && liveDoc!.status === "APPROVED" ? "green" : usingLive && liveDoc!.status === "PENDING_APPROVAL" ? "orange" : "blue"}
          />
        }
      />

      {usingLive && liveDoc!.status !== "IN_PROGRESS" && (
        <Alert
          type={liveDoc!.status === "APPROVED" ? "success" : "warning"}
          showIcon
          message={liveDoc!.status === "APPROVED" ? "Đợt đã duyệt, chỉ đọc" : "Đợt đã gửi duyệt, chờ Kế toán tổng hợp"}
          description="Kiểm kê đã khóa nhập liệu. Mọi điều chỉnh tồn (nếu có) thực hiện ở nghiệp vụ riêng, không ghi trực tiếp từ màn hình này."
          style={{ marginBottom: 12 }}
        />
      )}
      {backendNotice && !usingLive && (
        <Alert type="warning" showIcon message="Đang dùng dữ liệu demo offline" description={backendNotice} style={{ marginBottom: 12 }} />
      )}

      <section className="st-source-banner">
        <FileExcelOutlined />
        <div>
          <strong>Tồn Asia: file ngày {data.asia.date}</strong>
          <span>
            {data.asia.fileName} · Tải lên bởi{" "}
            {data.asia.uploadedBy}
          </span>
        </div>
        <Button onClick={() => navigate(ROUTES.stocktakeAsia)}>
          Xem file nguồn
        </Button>
      </section>

      <section className="st-panel st-count-progress">
        <div className="st-progress-heading">
          <strong>
            Đã kiểm {completed} / {total} dòng
          </strong>
          <span>{percent}% hoàn thành</span>
        </div>

        <Progress
          percent={percent}
          showInfo={false}
          strokeColor="#034ea2"
          trailColor="#e6edf4"
          strokeWidth={5}
        />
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
            onClick={() => {
              setSearch("");
              setStatus("all");
              setWarehouse(batch?.warehouse ?? "KCTY");
            }}
          >
            Bộ lọc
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
            {usingLive
              ? "Kiểm kê không tự điều chỉnh tồn. Thực kiểm ghi một lần duy nhất; dòng đã đếm cần quy trình kiểm lại có lưu vết. Gửi duyệt yêu cầu 100% đã đếm và đủ lý do chênh lệch."
              : "Sau khi lưu, số thực kiểm được liên kết sang báo cáo Tổng hợp nhập – xuất – tồn. Kế toán tổng hợp có quyền hủy phiếu kiểm kê khi cần lập lại."}
          </span>
        </div>

        <div className="st-panel-footer">
          <span>
            {usingLive
              ? "Tồn Asia chỉ để đối chiếu. Tồn hệ thống và thực kiểm là dữ liệu nghiệp vụ, chỉ đọc từ snapshot lúc tạo đợt."
              : "Tồn Asia và tồn trên web là dữ liệu chỉ đọc. Kế toán kho được chỉnh sửa số thực kiểm."}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            {usingLive && liveDoc!.status === "IN_PROGRESS" && (
              <Button disabled={!access.canCount || saving} onClick={submitLive} loading={saving}>
                Gửi duyệt
              </Button>
            )}
            <Button
              type="primary"
              disabled={!access.canCount || (usingLive && liveDoc!.status !== "IN_PROGRESS")}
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

function StocktakeDifferences({ data, save, access, docs, activeDoc, backendNotice, refreshDocs, refreshActive }: PageProps) {
  const location = useLocation();
  const batchParam = new URLSearchParams(location.search).get("batch");
  // Live = backend đã trả lời (kể cả danh sách rỗng). Chỉ khi docs === null mới rơi về demo offline.
  // Quy tắc này chống ngụy trang "tồn bằng 0": backend rỗng thì hiện rỗng, không hiện số demo.
  const usingLive = docs !== null;
  const liveDocs = docs ?? [];
  const scopedDocs = batchParam ? liveDocs.filter((d) => d.id === batchParam) : liveDocs;
  const effectiveDocs = usingLive ? (scopedDocs.length > 0 ? scopedDocs : liveDocs) : [];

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

  const [selectedId, setSelectedId] = useState(
    usingLive ? (liveDiffs[0]?.id ?? "") : (data.differences[0]?.id ?? "")
  );

  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");
  const [handlingNote, setHandlingNote] = useState("");
  const [busy, setBusy] = useState(false);

  // Live: danh sách chênh lệch thật từ backend (lệch hệ thống != 0).
  // Demo: giữ dữ liệu mẫu offline.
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
  }> = usingLive
    ? liveDiffs.map((d) => {
        const asiaHit = data.asia.items.find(
          (a) => a.code === d.code && (a.lot || "") === (d.lot || ""),
        );
        return { ...d, asia: asiaHit ? asiaHit.asia : null };
      })
    : data.differences.map((d) => ({ ...d }));

  const selected = list.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    setSelectedId((prev) => {
      if (prev && list.some((i) => i.id === prev)) return prev;
      return list[0]?.id ?? "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usingLive, liveDiffs.length, data.differences.length]);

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
      message.error("Chỉ Kế toán tổng hợp (stocktake:approve) được duyệt.");
      return;
    }
    setBusy(true);
    try {
      await approveStocktake(doc.id);
      message.success(`Đã duyệt đợt ${doc.stockTakeNumber}. Kiểm kê không tự điều chỉnh tồn.`);
      await refreshActive(doc.id);
    } catch (err) {
      const parsed = stocktakeErrorMessage(err);
      if (parsed.status === 403) message.error("Bạn không có quyền duyệt.");
      else message.error(parsed.message);
    } finally {
      setBusy(false);
    }
  };

  const commit = (nextStatus: DifferenceItem["status"]) => {
    if (!selected) return;

    // Live: backend không có "điều chỉnh tồn" trong kiểm kê và cấm đếm lại.
    if (usingLive) {
      const doc = (selected as { doc?: StocktakeDoc }).doc;
      if (!doc) return;
      if (nextStatus === "adjusted") {
        void approveDoc(doc);
        return;
      }
      message.warning("Backend chưa có quy trình kiểm lại có lưu vết; dòng đã đếm không được ghi lại (ALREADY_COUNTED).");
      return;
    }

    if (!reason.trim()) {
      message.error("Vui lòng nhập nguyên nhân giải trình.");
      return;
    }

    if (nextStatus === "adjusted" && !access.canAdjust) {
      message.error("Bạn không có quyền điều chỉnh tồn.");
      return;
    }

    if (nextStatus === "recount" && !access.canExplain) {
      message.error("Bạn không có quyền yêu cầu kiểm lại.");
      return;
    }

    Modal.confirm({
      title:
        nextStatus === "adjusted"
          ? "Xác nhận điều chỉnh tồn"
          : "Xác nhận yêu cầu kiểm lại",
      content:
        nextStatus === "adjusted"
          ? "Thao tác này chỉ cập nhật dữ liệu demo, chưa ghi vào backend WMS."
          : "Bạn muốn chuyển dòng này sang trạng thái yêu cầu kiểm lại?",
      okText: "Xác nhận",
      cancelText: "Hủy",
      onOk: () => {
        save(
          {
            ...data,
            differences: data.differences.map((item) =>
              item.id === selected.id
                ? {
                    ...item,
                    reason: reason.trim(),
                    handlingNote: handlingNote.trim(),
                    status: nextStatus,
                  }
                : item
            ),
          },
          "Đã cập nhật trạng thái chênh lệch trong dữ liệu demo."
        );
      },
    });
  };

  return (
    <>
      <PageHeading
        title="Chênh lệch kiểm kê"
        subtitle="Kế toán kho giải trình; Kế toán tổng hợp duyệt chênh lệch — kiểm kê không tự điều chỉnh tồn"
      />

      {backendNotice ? (
        <Alert
          type="warning"
          showIcon
          message="Đang dùng dữ liệu demo offline"
          description={backendNotice}
          style={{ marginBottom: 12 }}
        />
      ) : (
        <Alert
          type="info"
          showIcon
          message="Đã kết nối backend kiểm kê"
          description="Danh sách lệch lấy từ snapshot hệ thống (đã đếm và lệch ≠ 0). Gửi duyệt cần stocktake:manage, duyệt cần stocktake:approve. Asia chỉ đối chiếu."
          style={{ marginBottom: 12 }}
        />
      )}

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

                  <b>{item.counted - (item.asia ?? 0)}</b>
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

                <StatusPill
                  text={
                    selected.status === "pending"
                      ? "Chờ giải trình"
                      : selected.status === "recount"
                        ? "Yêu cầu kiểm lại"
                        : "Đã điều chỉnh"
                  }
                  type={
                    selected.status === "pending"
                      ? "orange"
                      : selected.status === "recount"
                        ? "blue"
                        : "green"
                  }
                />
              </div>

              <div className="st-difference-stats">
                {[
                  { label: "Tồn Asia", value: selected.asia },
                  { label: "Tồn trên web", value: selected.web },
                  { label: "Thực kiểm", value: selected.counted },
                  {
                    label: "Lệch với Asia",
                    value: selected.counted - (selected.asia ?? 0),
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
                  disabled={!access.canExplain && !access.canAdjust}
                  onChange={(event) =>
                    setReason(event.target.value)
                  }
                  placeholder="Nhập nguyên nhân chênh lệch..."
                />

                <label htmlFor="st-handling-note">
                  Ghi chú xử lý của Kế toán tổng hợp
                </label>

                <Input.TextArea
                  id="st-handling-note"
                  rows={3}
                  value={handlingNote}
                  maxLength={1000}
                  disabled={!access.canAdjust}
                  onChange={(event) =>
                    setHandlingNote(event.target.value)
                  }
                  placeholder="Nhập nội dung xử lý hoặc yêu cầu kiểm lại..."
                />

                <div className="st-difference-notice">
                  <InfoCircleOutlined />
                  <span>
                    {usingLive
                      ? "Kiểm kê không tự điều chỉnh tồn. Duyệt chỉ chuyển PENDING_APPROVAL -> APPROVED và ghi người/ngày duyệt."
                      : "Chế độ demo offline: điều chỉnh tồn chỉ đổi trạng thái mẫu, chưa ghi vào backend WMS."}
                  </span>
                </div>
              </div>

              <div className="st-difference-actions">
                {usingLive ? (
                  <>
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
                          ? "Cần quyền stocktake:manage để gửi duyệt"
                          : selected?.doc?.status !== "IN_PROGRESS"
                            ? "Chỉ gửi duyệt khi đợt đang kiểm kê"
                            : "Gửi duyệt: yêu cầu 100% đã đếm và đủ lý do chênh lệch"
                      }
                    >
                      Gửi duyệt
                    </Button>

                    <Button
                      type="primary"
                      disabled={
                        !selected?.doc ||
                        busy ||
                        !access.canAdjust ||
                        selected.doc.status !== "PENDING_APPROVAL"
                      }
                      loading={busy}
                      onClick={() =>
                        selected?.doc && void approveDoc(selected.doc)
                      }
                      title={
                        !access.canAdjust
                          ? "Chỉ Kế toán tổng hợp (stocktake:approve) được duyệt"
                          : selected?.doc?.status !== "PENDING_APPROVAL"
                            ? "Chỉ duyệt khi đợt đã gửi duyệt"
                            : "Duyệt: IN_PROGRESS -> PENDING_APPROVAL -> APPROVED, không tự điều chỉnh tồn"
                      }
                    >
                      Duyệt chênh lệch
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      disabled={!access.canExplain}
                      onClick={() => commit("recount")}
                    >
                      Yêu cầu kiểm lại
                    </Button>

                    <Button
                      type="primary"
                      disabled={!access.canAdjust}
                      onClick={() => commit("adjusted")}
                    >
                      Điều chỉnh tồn
                    </Button>
                  </>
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
      setBackendNotice(`${parsed.message} (mã: ${parsed.code ?? "NETWORK"}). Tồn hệ thống lấy từ snapshot backend khi có kết nối; Asia vẫn chỉ đối chiếu.`);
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
      if (
        batchParam &&
        (location.pathname.startsWith("/stocktake/count") ||
          location.pathname.startsWith("/stocktake/discrepancies")) &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(batchParam)
      ) {
        try {
          const doc = await fetchStocktake(batchParam);
          setActiveDoc(doc);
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
      message.error("Không thể lưu dữ liệu demo.");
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
