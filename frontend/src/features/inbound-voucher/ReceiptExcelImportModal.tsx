
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { UploadProps } from 'antd';

import {
  Alert,
  Button,
  Divider,
  Flex,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd';

import {
  CheckCircleOutlined,
  FileExcelOutlined,
  InboxOutlined,
  ReloadOutlined,
} from '@ant-design/icons';

import ExcelJS from 'exceljs';
import dayjs from 'dayjs';

const { Dragger } = Upload;
const { Text, Title } = Typography;

// ==========================================
// 1. TYPES
// ==========================================

export interface ImportedMaterial {
  materialCode: string;
  materialName: string;
  unit: string;
  quantity: number;
  unitPrice?: number;
  lotCode?: string;
  projectCode?: string;
  contractCode?: string;
  sourceDocumentCode?: string;
  counterAccount?: string;
  cost?: number;
  sourceAmount?: number;
  foreignUnitPrice?: number;
  foreignAmount?: number;
  groupName?: string;
  lineDescription?: string;
}

export interface ImportedReceipt {
  documentNumber: string;
  documentDate: string;
  inboundParty: string;
  warehouseCode: string;
  description: string;
  materials: ImportedMaterial[];
}

interface ReceiptExcelImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (receipt: ImportedReceipt) => void;
  initialFile?: File | null;
}

interface ExcelRow {
  documentNumber: string;
  documentDate: string;
  materialCode: string;
  materialName: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice?: number;
  customerCode: string;
  warehouseCode: string;
  lotCode?: string;
  projectCode?: string;
  contractCode?: string;
  sourceDocumentCode?: string;
  counterAccount?: string;
  cost?: number;
  sourceAmount?: number;
  foreignUnitPrice?: number;
  foreignAmount?: number;
  groupName?: string;
  lineDescription?: string;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const REQUIRED_HEADERS = [
  'Ngày ct',
  'Số Ct',
  'Mã Vt',
  'Tên Vt',
  'ĐVT',
  'Số lượng',
  'Mã kho',
];

// ==========================================
// 2. EXCEL HELPERS
// ==========================================

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getCellText(
  value: ExcelJS.CellValue,
): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (value instanceof Date) {
    return dayjs(value).format('DD/MM/YYYY');
  }

  if (typeof value === 'object') {
    if ('result' in value) {
      return getCellText(
        value.result as ExcelJS.CellValue,
      );
    }

    if ('text' in value) {
      return String(value.text ?? '').trim();
    }

    if ('richText' in value) {
      return value.richText
        .map((part) => part.text)
        .join('')
        .trim();
    }

    return '';
  }

  return String(value).trim();
}

function parseNumber(
  value: ExcelJS.CellValue,
): number {
  if (typeof value === 'number') {
    return value;
  }

  const text = getCellText(value).replace(
    /\s/g,
    '',
  );

  if (!text) return NaN;

  // 1.234,56 -> 1234.56
  if (text.includes(',')) {
    return Number(
      text.replace(/\./g, '').replace(',', '.'),
    );
  }

  return Number(text);
}

function parseExcelDate(
  value: ExcelJS.CellValue,
): string {
  if (value instanceof Date) {
    return dayjs(value).format('YYYY-MM-DD');
  }

  // Trường hợp Excel lưu ngày dưới dạng số.
  if (typeof value === 'number') {
    const milliseconds = Math.round(
      (value - 25569) * 86400 * 1000,
    );

    const date = new Date(milliseconds);

    if (Number.isNaN(date.getTime())) {
      return '';
    }

    return date.toISOString().slice(0, 10);
  }

  const text = getCellText(value);

  if (!text) return '';

  // DD/MM/YYYY hoặc DD-MM-YYYY
  const vietnameseDate = text.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/,
  );

  if (vietnameseDate) {
    const [, day, month, year] = vietnameseDate;

    const iso = [
      year,
      month.padStart(2, '0'),
      day.padStart(2, '0'),
    ].join('-');

    return dayjs(iso).format('YYYY-MM-DD') ===
      iso
      ? iso
      : '';
  }

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return dayjs(text).format('YYYY-MM-DD') ===
      text
      ? text
      : '';
  }

  return '';
}

function buildHeaderMap(
  headerRow: ExcelJS.Row,
): Map<string, number> {
  const headerMap = new Map<string, number>();

  headerRow.eachCell((cell, columnNumber) => {
    const header = normalizeHeader(
      getCellText(cell.value),
    );

    if (header) {
      headerMap.set(header, columnNumber);
    }
  });

  return headerMap;
}

function getMappedCell(
  row: ExcelJS.Row,
  headerMap: Map<string, number>,
  header: string,
): ExcelJS.CellValue {
  const columnNumber = headerMap.get(
    normalizeHeader(header),
  );

  if (!columnNumber) return null;

  return row.getCell(columnNumber).value;
}

// ==========================================
// 3. ĐỌC DỮ LIỆU WORKSHEET
// ==========================================

function parseWorksheet(
  worksheet: ExcelJS.Worksheet,
): ExcelRow[] {
  let headerRow = 0;
  let headerMap = new Map<string, number>();
  for (let row = 1; row <= Math.min(worksheet.rowCount, 30); row++) {
    const candidate = buildHeaderMap(worksheet.getRow(row));
    if (REQUIRED_HEADERS.every(header => candidate.has(normalizeHeader(header)))) {
      headerRow = row;
      headerMap = candidate;
      break;
    }
  }
  if (!headerRow) {
    throw new Error(`Không tìm thấy hàng tiêu đề Excel. Các cột bắt buộc: ${REQUIRED_HEADERS.join(', ')}.`);
  }

  const rows: ExcelRow[] = [];

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRow) return;

    const get = (header: string) =>
      getMappedCell(row, headerMap, header);

    const documentNumber = getCellText(
      get('Số Ct'),
    );

    const materialCode = getCellText(
      get('Mã Vt'),
    );

    // Bỏ qua dòng trống.
    if (!documentNumber && !materialCode) {
      return;
    }

    // Bỏ qua dòng tổng cộng.
    const isTotalRow = [
      documentNumber,
      materialCode,
    ].some((value) =>
      /^tổng(?: cộng)?$/i.test(value),
    );

    if (isTotalRow) return;

    if (!documentNumber) {
      throw new Error(
        `Dòng ${rowNumber}: thiếu Số Ct.`,
      );
    }

    if (!materialCode) {
      throw new Error(
        `Dòng ${rowNumber}: thiếu Mã Vt.`,
      );
    }

    const quantity = parseNumber(
      get('Số lượng'),
    );

    if (
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      throw new Error(
        `Dòng ${rowNumber}: Số lượng phải lớn hơn 0.`,
      );
    }

    const documentDate = parseExcelDate(
      get('Ngày ct'),
    );

    if (!documentDate) {
      throw new Error(
        `Dòng ${rowNumber}: Ngày ct không hợp lệ.`,
      );
    }

    const optionalMoney = (header: string) => {
      const cell = get(header);
      if (!getCellText(cell)) return undefined;
      const value = parseNumber(cell);
      if (!Number.isFinite(value)) throw new Error(`Dòng ${rowNumber}: ${header} không hợp lệ.`);
      return value;
    };

    const rawPrice = get('Đơn giá');

    const priceText = getCellText(rawPrice);

    const unitPrice = priceText
      ? parseNumber(rawPrice)
      : undefined;

    if (
      unitPrice !== undefined &&
      (!Number.isFinite(unitPrice) ||
        unitPrice < 0)
    ) {
      throw new Error(
        `Dòng ${rowNumber}: Đơn giá không hợp lệ.`,
      );
    }

    rows.push({
      documentNumber,
      documentDate,

      materialCode,

      materialName: getCellText(
        get('Tên Vt'),
      ),

      description: getCellText(
        get('Diễn giải'),
      ),

      unit: getCellText(get('ĐVT')),

      quantity,
      unitPrice,

      customerCode: getCellText(
        get('Mã KH'),
      ),

      warehouseCode: getCellText(get('Mã kho')).toUpperCase().replace(/^KHOCTY$/, 'KCTY'),

      projectCode: getCellText(get('Mã SPCT')) || getCellText(get('Mã công trình')) || undefined,
      contractCode: getCellText(get('Mã HĐ')) || undefined,
      sourceDocumentCode: getCellText(get('Mã ct')) || undefined,
      counterAccount: getCellText(get('TK đ/ư')) || undefined,
      cost: optionalMoney('Chi phí'),
      sourceAmount: optionalMoney('Thành tiền'),
      foreignUnitPrice: optionalMoney('gia_nt'),
      foreignAmount: optionalMoney('tien_nhap_nt'),
      groupName: getCellText(get('ten_group')) || undefined,
      lineDescription: getCellText(get('Diễn giải')) || undefined,
      lotCode:
        getCellText(get('Mã lô')) || undefined,
    });
  });

  if (rows.length === 0) {
    throw new Error(
      'Không tìm thấy dữ liệu vật tư hợp lệ trong file Excel.',
    );
  }

  return rows;
}

// ==========================================
// 4. NHÓM DỮ LIỆU THEO SỐ CHỨNG TỪ
// ==========================================

function receiptImportKey(receipt: Pick<ImportedReceipt, 'documentNumber' | 'documentDate' | 'warehouseCode' | 'inboundParty'>) {
  return JSON.stringify([receipt.documentNumber, receipt.documentDate, receipt.warehouseCode, receipt.inboundParty]);
}

function groupReceipts(
  rows: ExcelRow[],
): ImportedReceipt[] {
  const groups = new Map<
    string,
    ImportedReceipt
  >();

  for (const row of rows) {
    const key = receiptImportKey({ ...row, inboundParty: row.customerCode });
    const existing = groups.get(key);

    const material: ImportedMaterial = {
      materialCode: row.materialCode,
      materialName: row.materialName,
      unit: row.unit,
      quantity: row.quantity,
      unitPrice: row.unitPrice,
      lotCode: row.lotCode,
      projectCode: row.projectCode,
      contractCode: row.contractCode,
      sourceDocumentCode: row.sourceDocumentCode,
      counterAccount: row.counterAccount,
      cost: row.cost,
      sourceAmount: row.sourceAmount,
      foreignUnitPrice: row.foreignUnitPrice,
      foreignAmount: row.foreignAmount,
      groupName: row.groupName,
      lineDescription: row.lineDescription,
    };

    if (existing) {
      existing.materials.push(material);
    } else {
      groups.set(key, {
        documentNumber: row.documentNumber,
        documentDate: row.documentDate,
        inboundParty: row.customerCode,
        warehouseCode: row.warehouseCode,
        description: row.description,
        materials: [material],
      });
    }
  }

  return Array.from(groups.values());
}

// ==========================================
// 5. COMPONENT
// ==========================================

export default function ReceiptExcelImportModal({
  open,
  onClose,
  onImport,
  initialFile,
}: ReceiptExcelImportModalProps) {
  const [messageApi, contextHolder] =
    message.useMessage();

  const [loading, setLoading] = useState(false);

  const [fileName, setFileName] = useState('');

  const [receipts, setReceipts] = useState<
    ImportedReceipt[]
  >([]);

  const [selectedNumber, setSelectedNumber] =
    useState<string>();

  const [error, setError] = useState('');

  // Tránh đọc lại cùng file khi render.
  const processedFileRef = useRef<File | null>(
    null,
  );

  // Tránh kết quả đọc file cũ ghi đè file mới.
  const requestIdRef = useRef(0);

  // ==========================================
  // 6. RESET
  // ==========================================

  const reset = useCallback(() => {
    setFileName('');
    setReceipts([]);
    setSelectedNumber(undefined);
    setError('');
  }, []);

  // ==========================================
  // 7. ĐỌC FILE EXCEL
  // ==========================================

  const handleFile = useCallback(
    async (file: File) => {
      const requestId = ++requestIdRef.current;

      reset();

      if (!/\.xlsx$/i.test(file.name)) {
        setError(
          'Chỉ hỗ trợ file Excel định dạng .xlsx.',
        );
        return;
      }

      if (file.size === 0) {
        setError('File Excel đang trống.');
        return;
      }

      if (file.size > MAX_FILE_SIZE) {
        setError(
          'Dung lượng file không được vượt quá 10 MB.',
        );
        return;
      }

      setLoading(true);

      try {
        const buffer = await file.arrayBuffer();

        const workbook = new ExcelJS.Workbook();

        await workbook.xlsx.load(buffer);

        const worksheet =
          workbook.worksheets[0];

        if (!worksheet) {
          throw new Error(
            'File Excel không có sheet dữ liệu.',
          );
        }

        const rows = parseWorksheet(worksheet);

        const parsedReceipts =
          groupReceipts(rows);

        // Bỏ kết quả nếu đã chọn file khác
        // hoặc modal đã bị đóng.
        if (requestId !== requestIdRef.current) {
          return;
        }

        setFileName(file.name);

        setReceipts(parsedReceipts);

        setSelectedNumber(
          parsedReceipts[0] ? receiptImportKey(parsedReceipts[0]) : undefined,
        );

        messageApi.success(
          `Đã đọc thành công ${parsedReceipts.length} chứng từ.`,
        );
      } catch (err) {
        if (requestId !== requestIdRef.current) {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : 'Không thể đọc file Excel.',
        );
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [reset, messageApi],
  );

  // ==========================================
  // 8. TỰ ĐỘNG ĐỌC FILE TỪ TRANG DANH SÁCH
  // ==========================================

  useEffect(() => {
    if (!open || !initialFile) {
      processedFileRef.current = null;
      return;
    }

    if (
      processedFileRef.current === initialFile
    ) {
      return;
    }

    processedFileRef.current = initialFile;

    void handleFile(initialFile);
  }, [open, initialFile, handleFile]);

  // ==========================================
  // 9. ĐÓNG MODAL
  // ==========================================

  const handleClose = () => {
    if (loading) return;

    // Vô hiệu hóa kết quả xử lý file cũ.
    requestIdRef.current += 1;

    processedFileRef.current = null;

    reset();
    onClose();
  };

  // ==========================================
  // 10. UPLOAD KÉO THẢ
  // ==========================================

  const uploadProps: UploadProps = {
    accept: '.xlsx',
    multiple: false,
    showUploadList: false,
    disabled: loading,

    beforeUpload: (file) => {
      void handleFile(file);

      // Không gửi file lên server.
      return false;
    },
  };

  // ==========================================
  // 11. CHỨNG TỪ ĐANG CHỌN
  // ==========================================

  const selectedReceipt = useMemo(
    () =>
      receipts.find(
        (receipt) =>
          receiptImportKey(receipt) === selectedNumber,
      ),
    [receipts, selectedNumber],
  );

  const totalMaterials = useMemo(
    () =>
      receipts.reduce(
        (total, receipt) =>
          total + receipt.materials.length,
        0,
      ),
    [receipts],
  );

  // ==========================================
  // 12. CHUYỂN SANG FORM TẠO PHIẾU
  // ==========================================

  const handleImport = () => {
    if (!selectedReceipt || loading) {
      return;
    }

    onImport(selectedReceipt);

    // Parent sẽ đóng modal và điều hướng.
    // Không gọi handleClose lần nữa.
  };

  // ==========================================
  // 13. GIAO DIỆN
  // ==========================================

  return (
    <>
      {contextHolder}

      <Modal
        open={open}
        onCancel={handleClose}
        centered
        width={920}
        destroyOnHidden
        maskClosable={!loading}
        closable={!loading}
        title={
          <Flex align="center" gap={10}>
            <Flex
              align="center"
              justify="center"
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                background: '#eaf7ee',
              }}
            >
              <FileExcelOutlined
                style={{
                  color: '#16803c',
                  fontSize: 19,
                }}
              />
            </Flex>

            <div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 700,
                  color: '#24364b',
                }}
              >
                Import phiếu nhập từ Excel
              </div>

              <Text
                type="secondary"
                style={{
                  fontSize: 12,
                  fontWeight: 400,
                }}
              >
                Tải dữ liệu và kiểm tra trước khi
                tạo phiếu nhập kho
              </Text>
            </div>
          </Flex>
        }
        footer={
          <Flex
            justify="flex-end"
            align="center"
            gap={10}
          >
            <Button
              onClick={handleClose}
              disabled={loading}
              style={{
                borderRadius: 7,
              }}
            >
              Đóng
            </Button>

            <Button
              type="primary"
              disabled={!selectedReceipt}
              loading={loading}
              onClick={handleImport}
              style={{
                background: '#06458e',
                borderRadius: 7,
                fontWeight: 600,
              }}
            >
              Tiếp tục tạo phiếu
            </Button>
          </Flex>
        }
      >
        <Flex
          vertical
          gap={16}
          style={{
            paddingTop: 12,
          }}
        >
          {/* THÔNG BÁO */}
          <Alert
            type="info"
            showIcon
            message="Dữ liệu chưa được lưu"
            description="Sau khi chọn chứng từ, hệ thống sẽ chuyển dữ liệu sang form tạo phiếu nhập để bạn kiểm tra và xác nhận."
          />

          {/* KHU VỰC UPLOAD */}
          <Dragger {...uploadProps}>
            <div
              style={{
                padding: '12px 0',
              }}
            >
              <InboxOutlined
                style={{
                  fontSize: 34,
                  color: '#16803c',
                  marginBottom: 12,
                }}
              />

              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: '#334155',
                }}
              >
                Kéo thả file Excel vào đây
              </div>

              <Text
                type="secondary"
                style={{
                  display: 'block',
                  marginTop: 6,
                  fontSize: 12,
                }}
              >
                Hoặc nhấn để chọn file từ máy tính
              </Text>

              <Tag
                style={{
                  marginTop: 12,
                  marginRight: 0,
                }}
              >
                .xlsx · Tối đa 10 MB
              </Tag>
            </div>
          </Dragger>

          {/* ĐANG XỬ LÝ */}
          {loading && (
            <Flex
              justify="center"
              align="center"
              gap={10}
              style={{
                padding: 16,
              }}
            >
              <Spin size="small" />

              <Text type="secondary">
                Đang đọc và kiểm tra dữ liệu Excel...
              </Text>
            </Flex>
          )}

          {/* LỖI */}
          {error && (
            <Alert
              type="error"
              showIcon
              message="Không thể import file"
              description={error}
            />
          )}

          {/* DỮ LIỆU SAU KHI ĐỌC */}
          {receipts.length > 0 && !loading && (
            <>
              <Divider
                style={{
                  margin: '4px 0',
                }}
              />

              {/* THÔNG TIN FILE */}
              <Flex
                justify="space-between"
                align="center"
                gap={12}
                wrap="wrap"
              >
                <Flex
                  align="center"
                  gap={10}
                  style={{
                    minWidth: 0,
                  }}
                >
                  <CheckCircleOutlined
                    style={{
                      color: '#16a34a',
                      fontSize: 20,
                    }}
                  />

                  <div
                    style={{
                      minWidth: 0,
                    }}
                  >
                    <Text
                      strong
                      style={{
                        display: 'block',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {fileName}
                    </Text>

                    <Text
                      type="secondary"
                      style={{
                        fontSize: 12,
                      }}
                    >
                      Đã đọc dữ liệu thành công
                    </Text>
                  </div>
                </Flex>

                <Space wrap>
                  <Tag color="blue">
                    {receipts.length} chứng từ
                  </Tag>

                  <Tag color="green">
                    {totalMaterials} dòng vật tư
                  </Tag>
                </Space>
              </Flex>

              {/* CHỌN CHỨNG TỪ */}
              <div>
                <Text
                  strong
                  style={{
                    display: 'block',
                    marginBottom: 8,
                  }}
                >
                  Chọn chứng từ cần nhập
                </Text>

                <Select
                  showSearch
                  optionFilterProp="label"
                  style={{
                    width: '100%',
                  }}
                  size="large"
                  value={selectedNumber}
                  onChange={setSelectedNumber}
                  options={receipts.map(
                    (receipt) => ({
                      value: receiptImportKey(receipt),

                      label:
                        `${receipt.documentNumber} · ${receipt.documentDate} · ${receipt.warehouseCode} · ${receipt.inboundParty || "—"} — ` +
                        `${receipt.materials.length} dòng vật tư`,
                    }),
                  )}
                />
              </div>

              {/* XEM TRƯỚC CHỨNG TỪ */}
              {selectedReceipt && (
                <>
                  <div
                    style={{
                      padding: 14,
                      background: '#f8fafc',
                      border: '1px solid #e8edf3',
                      borderRadius: 8,
                    }}
                  >
                    <Title
                      level={5}
                      style={{
                        marginTop: 0,
                        marginBottom: 12,
                        fontSize: 14,
                      }}
                    >
                      Thông tin chứng từ
                    </Title>

                    <Flex gap={10} wrap="wrap">
                      <Tag color="blue">
                        Số CT:{' '}
                        {
                          selectedReceipt.documentNumber
                        }
                      </Tag>

                      <Tag>
                        Ngày:{' '}
                        {dayjs(
                          selectedReceipt.documentDate,
                        ).format('DD/MM/YYYY')}
                      </Tag>

                      <Tag>
                        Kho:{' '}
                        {selectedReceipt.warehouseCode ||
                          'Chưa có'}
                      </Tag>

                      <Tag>
                        Mã KH:{' '}
                        {selectedReceipt.inboundParty ||
                          'Chưa có'}
                      </Tag>
                    </Flex>

                    {selectedReceipt.description && (
                      <Text
                        type="secondary"
                        style={{
                          display: 'block',
                          marginTop: 10,
                          fontSize: 12,
                        }}
                      >
                        Diễn giải:{' '}
                        {selectedReceipt.description}
                      </Text>
                    )}
                  </div>

                  <div>
                    <Flex
                      justify="space-between"
                      align="center"
                      style={{
                        marginBottom: 10,
                      }}
                    >
                      <Text strong>
                        Danh sách vật tư
                      </Text>

                      <Text type="secondary">
                        {
                          selectedReceipt.materials
                            .length
                        }{' '}
                        dòng
                      </Text>
                    </Flex>

                    <Table<ImportedMaterial>
                      rowKey={(_, index) =>
                        String(index)
                      }
                      size="small"
                      bordered
                      scroll={{
                        x: 800,
                      }}
                      pagination={{
                        pageSize: 5,
                        showSizeChanger: false,
                      }}
                      dataSource={
                        selectedReceipt.materials
                      }
                      columns={[
                        {
                          title: 'Mã vật tư',
                          dataIndex: 'materialCode',
                          width: 140,
                        },
                        {
                          title: 'Tên vật tư',
                          dataIndex: 'materialName',
                          width: 220,
                          ellipsis: true,
                        },
                        {
                          title: 'ĐVT',
                          dataIndex: 'unit',
                          width: 80,
                        },
                        {
                          title: 'Số lượng',
                          dataIndex: 'quantity',
                          width: 110,
                          align: 'right',
                          render: (
                            value: number,
                          ) =>
                            value.toLocaleString(
                              'vi-VN',
                            ),
                        },
                        {
                          title: 'Đơn giá',
                          dataIndex: 'unitPrice',
                          width: 120,
                          align: 'right',
                          render: (
                            value?: number,
                          ) =>
                            value === undefined
                              ? '—'
                              : value.toLocaleString(
                                  'vi-VN',
                                ),
                        },
                        {
                          title: 'Mã công trình',
                          dataIndex: 'projectCode',
                          render: (value?: string) => value || '—',
                        },
                        {
                          title: 'Mã lô',
                          dataIndex: 'lotCode',
                          width: 130,
                          render: (
                            value?: string,
                          ) => value || '—',
                        },
                      ]}
                    />
                  </div>

                  <Alert
                    type="success"
                    showIcon
                    message="Sẵn sàng tạo phiếu nhập"
                    description="Nhấn Tiếp tục tạo phiếu để chuyển dữ liệu sang form nhập kho."
                  />
                </>
              )}
            </>
          )}

          {/* HƯỚNG DẪN */}
          {!loading &&
            receipts.length === 0 &&
            !error && (
              <Flex
                align="center"
                gap={8}
                style={{
                  color: '#64748b',
                  fontSize: 12,
                }}
              >
                <ReloadOutlined />

                <span>
                  Bạn có thể chọn file Excel hoặc
                  kéo thả trực tiếp vào khu vực
                  phía trên.
                </span>
              </Flex>
            )}
        </Flex>
      </Modal>
    </>
  );
}
