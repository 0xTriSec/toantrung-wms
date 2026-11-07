
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { INBOUND_PATH } from './inboundPaths';
import {
  ExclamationOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  PlusOutlined,
} from '@ant-design/icons';

import {
  Alert,
  Button,
  Card,
  Flex,
  Grid,
  Input,
  Modal,
  Typography,
  message,
} from 'antd';

import ReceiptStats, {
  type ReceiptStat,
} from './ReceiptStats';

import ReceiptFilters, {
  type ReceiptFilterValues,
} from './ReceiptFilters';

import ReceiptTable from './ReceiptTable';
import ReceiptDetailModal from './ReceiptDetailModal';
import ReceiptExcelImportModal from './ReceiptExcelImportModal';

import type { ImportedReceipt } from './ReceiptExcelImportModal';

import {
  getReceiptById,
  getReceiptDocuments,
  cancelReceipt,
} from './receiptStorage';

import { mapSavedReceiptsToRows } from './receiptMapper';


import type { GoodsReceipt } from './receipt.types';
import {
  useReceiptPermissions,
} from './receiptPermissions';
const { TextArea } = Input;

export default function InboundVoucherListPage() {
  const navigate = useNavigate();
  const createPath = `${INBOUND_PATH}/create`;

  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [messageApi, contextHolder] =
    message.useMessage();

  // ==========================================
  // 1. DANH SÁCH PHIẾU
  // ==========================================

  const [savedRows, setSavedRows] = useState<
    GoodsReceipt[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [selectedReceiptId, setSelectedReceiptId] =
    useState<string | null>(null);

  // ==========================================
  // 2. HỦY PHIẾU
  // ==========================================

  const [cancelReceiptId, setCancelReceiptId] =
    useState<string | null>(null);

  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] =
    useState(false);

  // ==========================================
  // 3. BỘ LỌC
  // ==========================================

  const [filters, setFilters] =
    useState<ReceiptFilterValues>({
      search: '',
      status: undefined,
      materialGroup: undefined,
      supplier: undefined,
      warehouse: undefined,
      fromDate: undefined,
      toDate: undefined,
    });

  // ==========================================
  // 4. IMPORT EXCEL
  // ==========================================

  const fileInputRef =
    useRef<HTMLInputElement>(null);

  const [importModalOpen, setImportModalOpen] =
    useState(false);

  const [selectedExcelFile, setSelectedExcelFile] =
    useState<File | null>(null);

  const handleOpenFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleExcelFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];

    // Cho phép chọn lại cùng một file.
    event.target.value = '';

    if (!file) return;

    if (!/\.xlsx$/i.test(file.name)) {
      messageApi.warning(
        'Vui lòng chọn file Excel định dạng .xlsx',
      );
      return;
    }

    setSelectedExcelFile(file);
    setImportModalOpen(true);
  };

  const handleCloseImport = () => {
    setImportModalOpen(false);
    setSelectedExcelFile(null);
  };

  const handleImportReceipt = (
    receipt: ImportedReceipt,
  ) => {
    handleCloseImport();

    navigate(createPath, {
      state: {
        importedReceipt: receipt,
      },
    });
  };

  const permissions = useReceiptPermissions();
  // ==========================================
  // 5. TẢI DỮ LIỆU LOCAL STORAGE
  // ==========================================

  const refreshReceipts = () => {
    try {
      setSavedRows(mapSavedReceiptsToRows(getReceiptDocuments()));
      setLoadError(false);
    } catch {
      setSavedRows([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshReceipts();
  }, []);

  // ==========================================
  // 6. PHIẾU ĐANG XEM
  // ==========================================

  const selectedReceipt = useMemo(() => {
    if (!selectedReceiptId) return null;

    return (
      getReceiptById(selectedReceiptId) ?? null
    );
  }, [selectedReceiptId, savedRows]);

  // ==========================================
  // 7. PHIẾU ĐANG HỦY
  // ==========================================

  const receiptToCancel = useMemo(() => {
    if (!cancelReceiptId) return null;

    return (
      getReceiptById(cancelReceiptId) ?? null
    );
  }, [cancelReceiptId, savedRows]);

  // ==========================================
  // 8. KẾT HỢP DỮ LIỆU
  // ==========================================

  const allReceipts = useMemo(
    () => savedRows,
    [savedRows],
  );

  const stats: ReceiptStat[] = [
    {key:'total',label:'Dòng dữ liệu',value:savedRows.length.toLocaleString('vi-VN'),color:'var(--primary)'},
    {key:'warehouses',label:'Kho nghiệp vụ',value:String(new Set(savedRows.map(row=>row.warehouseCode).filter(Boolean)).size),color:'#f59e0b'},
    {key:'receiptTypes',label:'Loại nhập',value:String(new Set(savedRows.map(row=>row.receiptType).filter(Boolean)).size),color:'var(--success)'},
    {key:'missingLots',label:'Thiếu mã lô',value:String(getReceiptDocuments().filter(receipt=>!receipt.lotCode).length),color:'#a0aec0'},
  ];

  // ==========================================
  // 9. LỌC DỮ LIỆU
  // ==========================================

  const filteredReceipts = useMemo(() => {
    const keyword = filters.search
      .trim()
      .toLocaleLowerCase('vi');

    return allReceipts.filter((receipt) => {
      const matchesSearch =
        !keyword ||
        [
          receipt.documentNumber,
          receipt.materialCode,
          receipt.materialName,
        ].some((text) =>
          (text ?? '')
            .toLocaleLowerCase('vi')
            .includes(keyword),
        );

      const matchesStatus =
        !filters.status ||
        receipt.status === filters.status;

      const matchesMaterialGroup =
        !filters.materialGroup ||
        receipt.materialGroup ===
          filters.materialGroup;

      const matchesSupplier =
        !filters.supplier ||
        receipt.inboundParty === filters.supplier;

      const matchesWarehouse =
        !filters.warehouse ||
        receipt.warehouseCode === filters.warehouse;

      const matchesPeriod =
        (!filters.fromDate || receipt.documentDateIso >= filters.fromDate) &&
        (!filters.toDate || receipt.documentDateIso <= filters.toDate);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesMaterialGroup &&
        matchesSupplier &&
        matchesWarehouse &&
        matchesPeriod
      );
    });
  }, [filters, allReceipts]);

  const supplierOptions = useMemo(() => Array.from(new Set(
    allReceipts.map((receipt) => receipt.inboundParty).filter(Boolean),
  )).sort().map((value) => ({ value, label: value })), [allReceipts]);

  const warehouseOptions = useMemo(() => Array.from(new Set(
    allReceipts.map((receipt) => receipt.warehouseCode).filter(Boolean),
  )).sort().map((value) => ({ value, label: value })), [allReceipts]);

  const handleExportExcel = async () => {
    if (filteredReceipts.length === 0) {
      messageApi.warning('Không có dữ liệu phù hợp để xuất Excel.');
      return;
    }

    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Phiếu nhập');
      worksheet.columns = [
        { header: 'Số CT', key: 'documentNumber', width: 18 },
        { header: 'Ngày CT', key: 'documentDate', width: 14 },
        { header: 'Đối tượng nhập', key: 'inboundParty', width: 28 },
        { header: 'Mã VT', key: 'materialCode', width: 20 },
        { header: 'Tên vật tư', key: 'materialName', width: 34 },
        { header: 'Mã lô', key: 'lotCode', width: 24 },
        { header: 'Số lượng', key: 'quantity', width: 12 },
        { header: 'ĐVT', key: 'unit', width: 10 },
        { header: 'Kho', key: 'warehouseCode', width: 12 },
        { header: 'Loại nhập', key: 'receiptType', width: 18 },
        { header: 'Trạng thái', key: 'status', width: 14 },
      ];
      worksheet.addRows(filteredReceipts);
      worksheet.getRow(1).font = { bold: true };
      worksheet.autoFilter = { from: 'A1', to: 'K1' };

      const buffer = await workbook.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `bang-ke-phieu-nhap-${new Date().toISOString().slice(0, 10)}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
      messageApi.success('Đã xuất bảng kê phiếu nhập.');
    } catch {
      messageApi.error('Không thể xuất Excel. Vui lòng thử lại.');
    }
  };

  // ==========================================
  // 10. MỞ MODAL HỦY
  // ==========================================

  const handleOpenCancel = (receiptId: string) => {
    const receipt = getReceiptById(receiptId);

    if (
      !receipt ||
      receipt.status === 'cancelled'
    ) {
      messageApi.warning(
        'Phiếu không tồn tại hoặc đã bị hủy',
      );
      return;
    }

    setCancelReason('');
    setCancelReceiptId(receiptId);
  };

  // ==========================================
  // 11. ĐÓNG MODAL HỦY
  // ==========================================

  const handleCloseCancel = () => {
    if (isCancelling) return;

    setCancelReceiptId(null);
    setCancelReason('');
  };

  // ==========================================
  // 12. XÁC NHẬN HỦY PHIẾU
  // ==========================================

  const handleConfirmCancel = () => {
    if (
      !permissions.canCancel ||
      !cancelReceiptId ||
      !cancelReason.trim()
    ) {
      return;
    }

    setIsCancelling(true);

    try {
      const success = cancelReceipt(
        cancelReceiptId,
        cancelReason.trim(),
      );

      if (!success) {
        messageApi.error(
          'Không thể hủy phiếu nhập kho',
        );
        return;
      }

      refreshReceipts();

      setCancelReceiptId(null);
      setCancelReason('');

      messageApi.success(
        'Đã hủy phiếu nhập kho thành công',
      );
    } catch {
      messageApi.error(
        'Có lỗi xảy ra khi hủy phiếu nhập kho',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  // ==========================================
  // 13. GIAO DIỆN
  // ==========================================

  return (
    <section>
      {contextHolder}

      {/* Input chọn file ẩn.
          Nút Import Excel sẽ kích hoạt input này. */}
      {permissions.canImport && <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx"
        onChange={handleExcelFileChange}
        style={{ display: 'none' }}
        aria-label="Chọn file Excel nhập kho"
      />}


      {/* =====================================
          HEADER
      ===================================== */}

      <div
        className="page-head"
        style={{
          display: 'flex',
          flexDirection: isMobile
            ? 'column'
            : 'row',
          justifyContent: 'space-between',
          alignItems: isMobile
            ? 'stretch'
            : 'center',
          gap: 16,
        }}
      >
        {/* Tiêu đề */}
        <div
          style={{
            minWidth: 0,
            flex: 1,
          }}
        >
          <h1
            className="page-title"
            style={{
              margin: 0,
            }}
          >
            Bảng kê phiếu nhập kho
          </h1>

          <p
            className="page-subtitle"
            style={{
              marginBottom: 0,
              marginTop: 6,
            }}
          >
            Kế toán kho xác nhận nhập; Kế toán
            tổng hợp được sửa thông tin phiếu
          </p>
        </div>

        {/* Nhóm nút thao tác */}
        <Flex
          align="center"
          gap={10}
          wrap={isMobile ? 'wrap' : 'nowrap'}
          style={{
            flexShrink: 0,
            width: isMobile
              ? '100%'
              : undefined,
          }}
        >
          {/* Tạo phiếu nhập - Chỉ Kế toán kho */}
            {permissions.canCreate && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => navigate(createPath)}
                style={{
                  height: 40,
                  borderRadius: 8,
                  paddingInline: 18,
                  backgroundColor: '#06458e',
                  borderColor: '#06458e',
                  fontSize: 13,
                  fontWeight: 600,
                  boxShadow: '0 2px 5px rgba(6,69,142,0.12)',
                  flex: isMobile ? '1 1 150px' : undefined,
                }}
              >
                Tạo phiếu nhập
              </Button>
            )}

            {/* Import Excel - Chỉ Kế toán kho */}
            {permissions.canImport && (
              <Button
                icon={
                  <FileExcelOutlined
                    style={{
                      color: '#16803c',
                      fontSize: 16,
                    }}
                  />
                }
                onClick={handleOpenFilePicker}
                style={{
                  height: 40,
                  borderRadius: 8,
                  paddingInline: 18,
                  backgroundColor: '#fff',
                  borderColor: '#d5dee9',
                  color: '#34465c',
                  fontSize: 13,
                  fontWeight: 600,
                  boxShadow: '0 1px 3px rgba(15,23,42,0.04)',
                  flex: isMobile ? '1 1 130px' : undefined,
                }}
              >
                Import Excel
              </Button>
            )}

            <Button
              icon={<DownloadOutlined />}
              onClick={handleExportExcel}
              disabled={loadError || filteredReceipts.length === 0}
            >
              Xuất Excel
            </Button>
        </Flex>
      </div>

      {/* =====================================
          THỐNG KÊ
      ===================================== */}

      <ReceiptStats items={stats} />

      {/* =====================================
          BỘ LỌC VÀ BẢNG KÊ
      ===================================== */}

      <Card
        styles={{
          body: {
            padding: 0,
          },
        }}
        style={{
          marginTop: 16,
        }}
      >
        <div style={{ padding: 14 }}>
          <ReceiptFilters
            value={filters}
            onChange={setFilters}
            supplierOptions={supplierOptions}
            warehouseOptions={warehouseOptions}
          />
        </div>

        {loadError && (
          <Alert type="error" showIcon message="Không đọc được dữ liệu phiếu nhập."
            action={<Button onClick={refreshReceipts}>Thử lại</Button>} />
        )}
        <ReceiptTable
            loading={loading}
            canResumeDraft={permissions.canCreate}
            data={filteredReceipts}
            onView={setSelectedReceiptId}
            onEdit={(receiptId) => {
              const draft = getReceiptById(receiptId)?.status === 'draft';
              if (!permissions.canEdit && !(draft && permissions.canCreate)) {
                messageApi.warning(
                  'Bạn không có quyền sửa phiếu nhập kho',
                );
                return;
              }

              navigate(`${INBOUND_PATH}/${receiptId}/edit`);
            }}
            onCancel={(receiptId) => {
              if (!permissions.canCancel) {
                messageApi.warning(
                  'Bạn không có quyền hủy phiếu nhập kho',
                );
                return;
              }

              handleOpenCancel(receiptId);
            }}
            canEdit={permissions.canEdit}
            canCancel={permissions.canCancel}
          />
      </Card>

      {/* =====================================
          MODAL XEM CHI TIẾT
      ===================================== */}

      <ReceiptDetailModal
        open={selectedReceiptId !== null}
        receipt={selectedReceipt}
        onClose={() =>
          setSelectedReceiptId(null)
        }
      />

      {/* =====================================
          MODAL HỦY PHIẾU
      ===================================== */}

      <Modal
        open={cancelReceiptId !== null}
        onCancel={handleCloseCancel}
        footer={null}
        centered
        width={554}
        closable={!isCancelling}
        maskClosable={false}
        destroyOnHidden
        styles={{
          body: {
            padding: '12px 5px 4px',
          },
        }}
      >
        <div>
          {/* Icon cảnh báo */}
          <Flex
            vertical
            align="center"
            style={{
              marginBottom: 20,
              paddingTop: 8,
            }}
          >
            <Flex
              align="center"
              justify="center"
              style={{
                width: 62,
                height: 62,
                borderRadius: '50%',
                background: '#fdebed',
                marginBottom: 18,
              }}
            >
              <ExclamationOutlined
                style={{
                  color: '#ff4d4f',
                  fontSize: 30,
                }}
              />
            </Flex>

            <Typography.Title
              level={4}
              style={{
                margin: 0,
                color: '#405a75',
                fontWeight: 700,
              }}
            >
              Hủy phiếu kho
            </Typography.Title>
          </Flex>

          {/* Thông báo */}
          <Typography.Paragraph
            style={{
              color: '#73849a',
              fontSize: 13,
              textAlign: 'center',
              marginBottom: 24,
            }}
          >
            Phiếu đã ghi nhận chỉ được hủy bởi{' '}
            <strong
              style={{
                color: '#263a50',
              }}
            >
              Kế toán tổng hợp
            </strong>
            . Thao tác này được lưu vào lịch sử.
          </Typography.Paragraph>

          {/* Lý do hủy */}
          <div
            style={{
              marginBottom: 22,
            }}
          >
            <Typography.Text
              strong
              style={{
                display: 'block',
                color: '#506783',
                fontSize: 12,
                marginBottom: 8,
              }}
            >
              Lý do hủy{' '}
              <span
                style={{
                  color: '#ff4d4f',
                }}
              >
                *
              </span>
            </Typography.Text>

            <TextArea
              rows={3}
              value={cancelReason}
              onChange={(event) =>
                setCancelReason(
                  event.target.value,
                )
              }
              placeholder="Bắt buộc nhập lý do hủy phiếu..."
              maxLength={500}
              showCount={false}
              disabled={isCancelling}
              style={{
                borderRadius: 6,
                padding: 12,
                resize: 'vertical',
              }}
            />
          </div>

          {/* Nút thao tác */}
          <Flex
            justify="flex-end"
            align="center"
            gap={10}
          >
            <Button
              size="large"
              onClick={handleCloseCancel}
              disabled={isCancelling}
              style={{
                color: '#405a75',
                fontWeight: 600,
              }}
            >
              Quay lại
            </Button>

            <Button
              type="primary"
              danger
              size="large"
              loading={isCancelling}
              disabled={!cancelReason.trim()}
              onClick={handleConfirmCancel}
              style={{
                fontWeight: 600,
              }}
            >
              Xác nhận hủy
            </Button>
          </Flex>

          {/* Thông tin phiếu đang hủy */}
          {receiptToCancel && (
            <Typography.Text
              type="secondary"
              style={{
                display: 'block',
                textAlign: 'center',
                fontSize: 11,
                marginTop: 16,
              }}
            >
              Số chứng từ:{' '}
              {receiptToCancel.documentNumber}
            </Typography.Text>
          )}
        </div>
      </Modal>

      {/* =====================================
          MODAL IMPORT EXCEL
          QUAN TRỌNG:
          Nằm NGOÀI Modal hủy phiếu.
      ===================================== */}

        {permissions.canImport && <ReceiptExcelImportModal
        open={importModalOpen}
        initialFile={selectedExcelFile}
        onClose={handleCloseImport}
        onImport={handleImportReceipt}
      />}
    </section>
  );
}
