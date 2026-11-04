import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ChangeEvent,
  DragEvent,
  KeyboardEvent,
  ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";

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

import "./Stocktake.css";

// =====================================================
// 1. DEMO PERMISSIONS
// Thay bằng contract của team Authentication khi tích hợp.
// =====================================================

type Access = {
  canView: boolean;
  canCreate: boolean;
  canUpload: boolean;
  canCount: boolean;
  canExplain: boolean;
  canAdjust: boolean;
};

function getDemoAccess(): Access {
  const role =
    import.meta.env.VITE_STOCKTAKE_DEMO_ROLE ?? "demo-all";

  return {
    canView: role !== "deny",
    canCreate: ["demo-all", "general"].includes(role),
    canUpload: ["demo-all", "general"].includes(role),
    canCount: ["demo-all", "warehouse"].includes(role),
    canExplain: ["demo-all", "warehouse"].includes(role),
    canAdjust: ["demo-all", "general"].includes(role),
  };
}

type PageProps = {
  data: StocktakeStore;
  save: (next: StocktakeStore, notice?: string) => void;
  access: Access;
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
};

function StocktakeBatches({ data, save, access }: PageProps) {
  const navigate = useNavigate();
  const [form] = Form.useForm<CreateBatchValues>();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);

  const filtered = data.batches.filter((batch) => {
    const query = search.trim().toLowerCase();

    const matchesSearch =
      batch.id.toLowerCase().includes(query) ||
      batch.warehouse.toLowerCase().includes(query) ||
      batch.warehouseName.toLowerCase().includes(query);

    const matchesStatus =
      status === "all" || batch.status === status;

    return matchesSearch && matchesStatus;
  });

  // Dòng tổng hợp trong Figma có 12 đợt nhưng chỉ hiện 2
  // vì dữ liệu là bản xem trước.
  const isEmpty = data.batches.length === 0;
  const created = Math.max(data.batches.length - 2, 0);

  const summaries = [
    {
      label: "Tổng đợt",
      value: isEmpty ? 0 : 12 + created,
      color: "blue",
    },
    {
      label: "Đang thực hiện",
      value: isEmpty ? 0 : 2 + created,
      color: "orange",
    },
    {
      label: "Đã hoàn tất",
      value: isEmpty ? 0 : 9,
      color: "green",
    },
    {
      label: "Chờ xử lý lệch",
      value: isEmpty ? 0 : 1,
      color: "gray",
    },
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

  const createBatch = (values: CreateBatchValues) => {
    if (!access.canCreate) {
      message.error("Bạn không có quyền tạo đợt kiểm kê.");
      return;
    }

    const warehouse = warehouseOptions.find(
      (item) => item.value === values.warehouse
    );

    const id = `KK-${values.warehouse}-${values.startDate.format(
      "DDMMYY"
    )}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

    const newBatch: StocktakeBatch = {
      id,
      warehouse: values.warehouse,
      warehouseName:
        warehouse?.label.split(" — ")[1] ?? values.warehouse,
      startDate: values.startDate.format("DD/MM/YYYY"),
      endDate: null,
      accountant: values.accountant.trim(),
      progress: 0,
      status: "counting",
    };

    save(
      {
        ...data,
        batches: [newBatch, ...data.batches],
      },
      "Đã tạo đợt kiểm kê trong dữ liệu demo."
    );

    setShowCreate(false);
    form.resetFields();
  };

  return (
    <>
      <PageHeading
        title="Kiểm kê kho"
        subtitle="Màn hình làm việc chính của Kế toán kho; mỗi đợt kiểm kê áp dụng cho đúng một kho"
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
                `/stocktake/count?batch=${encodeURIComponent(record.id)}`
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

function StocktakeCounting({ data, save, access }: PageProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const batchId =
    new URLSearchParams(location.search).get("batch") ??
    "KK-KCTY-240926";

  const batch = data.batches.find((item) => item.id === batchId);

  const [rows, setRows] = useState<CountItem[]>(data.countItems);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [warehouse, setWarehouse] = useState(
    batch?.warehouse ?? "KCTY"
  );

  useEffect(() => {
    setRows(data.countItems);
  }, [data.countItems]);

  useEffect(() => {
    setWarehouse(batch?.warehouse ?? "KCTY");
  }, [batch?.warehouse]);

  const setCount = (id: string, value: number | null) => {
    setRows((current) =>
      current.map((item) =>
        item.id === id ? { ...item, counted: value } : item
      )
    );
  };

  const setNote = (id: string, value: string) => {
    setRows((current) =>
      current.map((item) =>
        item.id === id ? { ...item, note: value } : item
      )
    );
  };

  const shown = rows.filter((item) => {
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

  const countedInSamples = rows.filter(
    (item) =>
      item.warehouse === "KCTY" && item.counted !== null
  ).length;

  // 146/160 là tiến độ mock của toàn bộ file trên Figma.
  // Bốn dòng trong bảng chỉ là dữ liệu hiển thị mẫu.
  const isOriginalBatch = batchId === "KK-KCTY-240926";
  const total = isOriginalBatch ? 160 : rows.length;
  const completed = isOriginalBatch
    ? Math.min(146 + Math.max(0, countedInSamples - 3), total)
    : rows.filter((item) => item.counted !== null).length;

  const percent =
    total > 0 ? Math.round((completed / total) * 100) : 0;

  const saveCounts = () => {
    if (!access.canCount) {
      message.error("Bạn không có quyền ghi số thực kiểm.");
      return;
    }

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
  };

  const columns: TableColumnsType<CountItem> = [
    { title: "MÃ VẬT TƯ", dataIndex: "code", width: 130 },
    { title: "TÊN VẬT TƯ", dataIndex: "name", width: 230 },
    { title: "MÃ LÔ", dataIndex: "lot", width: 145 },
    { title: "ĐVT", dataIndex: "unit", width: 65 },
    { title: "TỒN ASIA", dataIndex: "asia", width: 95 },
    { title: "TỒN TRÊN WEB", dataIndex: "web", width: 110 },
    {
      title: "THỰC KIỂM",
      key: "counted",
      width: 120,
      render: (_, item) => (
        <InputNumber
          className="st-count-input"
          min={0}
          precision={0}
          value={item.counted}
          placeholder="Nhập SL"
          disabled={!access.canCount}
          onChange={(value) => setCount(item.id, value)}
        />
      ),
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
        breadcrumb={`Kiểm kê / ${batch?.warehouse ?? "KCTY"} / ${batchId}`}
        title="Thực hiện kiểm kê"
        subtitle="Kế toán kho được nhập và chỉnh sửa số thực kiểm, tình trạng và ghi chú"
        action={<StatusPill text="Đang kiểm kê" type="blue" />}
      />

      <section className="st-source-banner">
        <FileExcelOutlined />
        <div>
          <strong>Tồn Asia: file ngày {data.asia.date}</strong>
          <span>
            {data.asia.fileName} · Tải lên bởi{" "}
            {data.asia.uploadedBy}
          </span>
        </div>
        <Button onClick={() => navigate("/stocktake/asia")}>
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
            Sau khi lưu, số thực kiểm được liên kết sang báo cáo
            Tổng hợp nhập – xuất – tồn. Kế toán tổng hợp có quyền
            hủy phiếu kiểm kê khi cần lập lại.
          </span>
        </div>

        <div className="st-panel-footer">
          <span>
            Tồn Asia và tồn trên web là dữ liệu chỉ đọc.
            Kế toán kho được chỉnh sửa số thực kiểm.
          </span>

          <Button
            type="primary"
            disabled={!access.canCount}
            onClick={saveCounts}
          >
            Lưu kết quả kiểm kê
          </Button>
        </div>
      </section>
    </>
  );
}

// =====================================================
// 5. XỬ LÝ CHÊNH LỆCH
// =====================================================

function StocktakeDifferences({ data, save, access }: PageProps) {
  const [selectedId, setSelectedId] = useState(
    data.differences[0]?.id ?? ""
  );

  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");
  const [handlingNote, setHandlingNote] = useState("");

  const selected = data.differences.find(
    (item) => item.id === selectedId
  );

  useEffect(() => {
    setReason(selected?.reason ?? "");
    setHandlingNote(selected?.handlingNote ?? "");
  }, [selected]);

  const filtered = data.differences.filter((item) =>
    [item.code, item.name, item.lot].some((text) =>
      text.toLowerCase().includes(search.toLowerCase())
    )
  );

  const commit = (nextStatus: DifferenceItem["status"]) => {
    if (!selected) return;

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
        subtitle="Kế toán kho giải trình; Kế toán tổng hợp điều chỉnh tồn hoặc yêu cầu kiểm lại"
      />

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

                  <b>{item.counted - item.asia}</b>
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
                    value: selected.counted - selected.asia,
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
                    Chỉ Kế toán tổng hợp được điều chỉnh tồn sau
                    kiểm kê. Mọi thay đổi phải được lưu trong
                    nhật ký hoạt động.
                  </span>
                </div>
              </div>

              <div className="st-difference-actions">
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

  const [data, setData] = useState<StocktakeStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const access = getDemoAccess();

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const result = await getStocktakeData();
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Lỗi tải dữ liệu."
      );
    } finally {
      setLoading(false);
    }
  }, []);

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