
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  TruckOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Flex,
  Grid,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';

import {
  acceptCompletedRedelivery,
  getAcceptedRedeliveryQuantity,
  getRemainingRedeliveryQuantity,
  getSupplierReturns,
  needsRedeliveryAcceptance,
} from './supplierReturnStorage';
import { getSavedReceipts } from './supplierReturnReceiptAdapter';

import SupplierReturnFormModal from './SupplierReturnFormModal';
import RedeliveryModal from './RedeliveryModal';

import type {
  SupplierReturn,
  SupplierReturnReason,
  SupplierReturnStatus,
} from './supplierReturn.types';

const { Title, Text } = Typography;

type StatusFilter = SupplierReturnStatus | 'all';

const STATUS_OPTIONS = [
  { label: 'Tất cả trạng thái', value: 'all' },
  { label: 'Chờ giao lại', value: 'waiting_redelivery' },
  {
    label: 'Đã giao một phần',
    value: 'partially_redelivered',
  },
  { label: 'Đã giao đủ', value: 'completed' },
];

const REASON_LABELS: Record<
  SupplierReturnReason,
  string
> = {
  quality_failed: 'Không đạt chất lượng',
  quantity_shortage: 'Không đủ số lượng',
  other: 'Lý do khác',
};

function renderStatus(status: SupplierReturnStatus) {
  switch (status) {
    case 'waiting_redelivery':
      return <Tag color="orange">Chờ giao lại</Tag>;

    case 'partially_redelivered':
      return <Tag color="blue">Giao một phần</Tag>;

    case 'completed':
      return <Tag color="green">Đã giao đủ</Tag>;

    default:
      return <Tag>Không xác định</Tag>;
  }
}

function formatDate(value: string): string {
  if (!value) return '—';

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('vi-VN');
}

export default function SupplierReturnPage() {
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [messageApi, contextHolder] =
    message.useMessage();

  const [returns, setReturns] = useState<
    SupplierReturn[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [appliedReturnIds, setAppliedReturnIds] = useState<string[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>('all');

  const [selectedReturnId, setSelectedReturnId] =
    useState<string | null>(null);

  const [createModalOpen, setCreateModalOpen] =
    useState(false);

  const [redeliveryReturnId, setRedeliveryReturnId] =
    useState<string | null>(null);

  // ==========================================
  // 1. TẢI DỮ LIỆU
  // ==========================================

  const refreshData = () => {
    try {
      setReturns(getSupplierReturns());
      setAppliedReturnIds(getSavedReceipts().flatMap(receipt => receipt.appliedReturnIds ?? []));
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  // ==========================================
  // 2. LỌC DANH SÁCH
  // ==========================================

  const filteredReturns = useMemo(() => {
    const keyword = search
      .trim()
      .toLocaleLowerCase('vi');

    return returns.filter((item) => {
      const matchesSearch =
        !keyword ||
        [
          item.returnCode,
          item.documentNumber,
          item.supplierName,
          item.material.materialCode,
          item.material.materialName,
        ].some((value) =>
          (value ?? '')
            .toLocaleLowerCase('vi')
            .includes(keyword),
        );

      const matchesStatus =
        statusFilter === 'all' ||
        item.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [returns, search, statusFilter]);

  // ==========================================
  // 3. THỐNG KÊ
  // ==========================================

  const stats = useMemo(() => {
    return {
      total: returns.length,
      waiting: returns.filter(
        (item) =>
          item.status === 'waiting_redelivery',
      ).length,
      partial: returns.filter(
        (item) =>
          item.status === 'partially_redelivered',
      ).length,
      completed: returns.filter(
        (item) => item.status === 'completed',
      ).length,
    };
  }, [returns]);

  // ==========================================
  // 4. CHI TIẾT
  // ==========================================

  const selectedReturn = useMemo(
    () =>
      returns.find(
        (item) => item.id === selectedReturnId,
      ) ?? null,
    [returns, selectedReturnId],
  );

  // ==========================================
  // 5. CỘT BẢNG
  // ==========================================

  const columns: TableColumnsType<SupplierReturn> = [
    {
      title: 'MÃ TRẢ HÀNG',
      dataIndex: 'returnCode',
      key: 'returnCode',
      width: 180,
      fixed: isMobile ? undefined : 'left',
      render: (value: string) => (
        <Text
          strong
          style={{ color: '#06458e' }}
        >
          {value}
        </Text>
      ),
    },
    {
      title: 'PHIẾU NHẬP',
      dataIndex: 'documentNumber',
      key: 'documentNumber',
      width: 150,
    },
    {
      title: 'NHÀ CUNG CẤP',
      dataIndex: 'supplierName',
      key: 'supplierName',
      width: 200,
      ellipsis: true,
    },
    {
      title: 'VẬT TƯ',
      key: 'material',
      width: 230,
      render: (_, item) => (
        <Space direction="vertical" size={2}>
          <Text strong>
            {item.material.materialCode}
          </Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {item.material.materialName}
          </Text>
        </Space>
      ),
    },
    {
      title: 'LÝ DO',
      dataIndex: 'reason',
      key: 'reason',
      width: 180,
      render: (reason: SupplierReturnReason) =>
        REASON_LABELS[reason] ?? 'Khác',
    },
    {
      title: 'CẦN GIAO',
      key: 'returnQuantity',
      width: 115,
      align: 'right',
      render: (_, item) =>
        item.material.returnQuantity.toLocaleString(
          'vi-VN',
        ),
    },
    {
      title: 'ĐÃ GIAO ĐẠT',
      key: 'acceptedQuantity',
      width: 130,
      align: 'right',
      render: (_, item) =>
        getAcceptedRedeliveryQuantity(
          item,
        ).toLocaleString('vi-VN'),
    },
    {
      title: 'CÒN THIẾU',
      key: 'remainingQuantity',
      width: 110,
      align: 'right',
      render: (_, item) => (
        <Text
          strong={
            getRemainingRedeliveryQuantity(item) > 0
          }
          type={
            getRemainingRedeliveryQuantity(item) > 0
              ? 'danger'
              : 'success'
          }
        >
          {getRemainingRedeliveryQuantity(
            item,
          ).toLocaleString('vi-VN')}
        </Text>
      ),
    },
    {
      title: 'TRẠNG THÁI',
      dataIndex: 'status',
      key: 'status',
      width: 165,
      render: renderStatus,
    },
    {
      title: 'NGÀY TẠO',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 165,
      render: formatDate,
    },
    {
      title: 'THAO TÁC',
      key: 'actions',
      width: 190,
      fixed: isMobile ? undefined : 'right',
      render: (_, item) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() =>
              setSelectedReturnId(item.id)
            }
          >
            Xem
          </Button>

          {needsRedeliveryAcceptance(item, appliedReturnIds) && (
            <Button type="link" onClick={() => {
              try { acceptCompletedRedelivery(item.id); messageApi.success('Đã cập nhật tiếp nhận; hàng thay thế cần kiểm tra lại chất lượng.'); refreshData(); }
              catch (error) { messageApi.error(error instanceof Error ? error.message : 'Không cập nhật được'); }
            }}>Xác nhận tiếp nhận</Button>
          )}
          {item.status !== 'completed' && (
            <Button
              type="link"
              size="small"
              icon={<TruckOutlined />}
              onClick={() =>
                setRedeliveryReturnId(item.id)
              }
            >
              Giao bù
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <section>
      {contextHolder}
      <Button
        icon={<ArrowLeftOutlined />}
        onClick={() => navigate('/inbound-voucher')}
        style={{ marginBottom: 16 }}
      >
        Về danh sách phiếu nhập
      </Button>

      {/* HEADER */}
      <Flex
        justify="space-between"
        align={isMobile ? 'stretch' : 'center'}
        vertical={isMobile}
        gap={16}
        style={{ marginBottom: 20 }}
      >
        <div>
          <h1
            className="page-title"
            style={{ margin: 0 }}
          >
            Trả hàng nhà cung cấp
          </h1>

          <p
            className="page-subtitle"
            style={{
              marginTop: 6,
              marginBottom: 0,
            }}
          >
            Quản lý trả hàng không đạt và theo dõi
            các lần nhà cung cấp giao bù
          </p>
        </div>

        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={refreshData}
          >
            Làm mới
          </Button>

          <Button
            type="primary"
            disabled={loading || loadError}
            icon={<PlusOutlined />}
            onClick={() =>
              setCreateModalOpen(true)
            }
            style={{
              background: '#06458e',
              borderColor: '#06458e',
              fontWeight: 600,
            }}
          >
            Tạo yêu cầu trả hàng
          </Button>
        </Space>
      </Flex>

      {loadError && (
        <Alert type="error" showIcon message="Không đọc được danh sách trả hàng. Hãy thử làm mới." />
      )}

      {/* THỐNG KÊ */}
      <Row gutter={[16, 16]}>
        <Col xs={12} lg={6}>
          <Card>
            <Statistic
              title="Tổng yêu cầu"
              value={stats.total}
              prefix={<TruckOutlined />}
            />
          </Card>
        </Col>

        <Col xs={12} lg={6}>
          <Card>
            <Statistic
              title="Chờ giao lại"
              value={stats.waiting}
              prefix={<ClockCircleOutlined />}
              valueStyle={{ color: '#d97706' }}
            />
          </Card>
        </Col>

        <Col xs={12} lg={6}>
          <Card>
            <Statistic
              title="Giao một phần"
              value={stats.partial}
              prefix={<TruckOutlined />}
              valueStyle={{ color: '#1677ff' }}
            />
          </Card>
        </Col>

        <Col xs={12} lg={6}>
          <Card>
            <Statistic
              title="Đã giao đủ"
              value={stats.completed}
              prefix={<CheckCircleOutlined />}
              valueStyle={{ color: '#16a34a' }}
            />
          </Card>
        </Col>
      </Row>

      {/* DANH SÁCH */}
      <Card
        style={{ marginTop: 16 }}
        styles={{ body: { padding: 0 } }}
      >
        <Flex
          gap={12}
          wrap
          style={{ padding: 16 }}
        >
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Tìm mã trả hàng, phiếu nhập, NCC, vật tư..."
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            style={{
              width: isMobile ? '100%' : 370,
            }}
          />

          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_OPTIONS}
            style={{
              width: isMobile ? '100%' : 220,
            }}
          />
        </Flex>

        <Table<SupplierReturn>
          rowKey="id"
          loading={loading}
          dataSource={loadError ? [] : filteredReturns}
          columns={columns}
          scroll={{ x: 1650 }}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showTotal: (total) =>
              `Tổng ${total} yêu cầu`,
          }}
          locale={{
            emptyText: (
              <Empty description={loadError ? 'Dữ liệu chưa tải được' : search.trim() || statusFilter !== 'all' ? 'Không có yêu cầu phù hợp' : 'Chưa có yêu cầu trả hàng'} />
            ),
          }}
        />
      </Card>

      {/* MODAL CHI TIẾT */}
      <Modal
        title="Chi tiết yêu cầu trả hàng"
        open={selectedReturn !== null}
        onCancel={() =>
          setSelectedReturnId(null)
        }
        footer={
          <Button
            onClick={() =>
              setSelectedReturnId(null)
            }
          >
            Đóng
          </Button>
        }
        width={760}
        destroyOnHidden
      >
        {selectedReturn && (
          <Space
            direction="vertical"
            size={16}
            style={{ width: '100%' }}
          >
            <Descriptions
              bordered
              size="small"
              column={isMobile ? 1 : 2}
              items={[
                {
                  key: 'code',
                  label: 'Mã trả hàng',
                  children:
                    selectedReturn.returnCode,
                },
                {
                  key: 'status',
                  label: 'Trạng thái',
                  children: renderStatus(
                    selectedReturn.status,
                  ),
                },
                {
                  key: 'receipt',
                  label: 'Phiếu nhập',
                  children:
                    selectedReturn.documentNumber,
                },
                {
                  key: 'supplier',
                  label: 'Nhà cung cấp',
                  children:
                    selectedReturn.supplierName,
                },
                {
                  key: 'material',
                  label: 'Mã vật tư',
                  children:
                    selectedReturn.material.materialCode,
                },
                {
                  key: 'materialName',
                  label: 'Tên vật tư',
                  children:
                    selectedReturn.material.materialName,
                },
                {
                  key: 'expected',
                  label: 'SL chứng từ',
                  children:
                    selectedReturn.material.expectedQuantity,
                },
                {
                  key: 'counted',
                  label: 'SL kiểm đếm',
                  children:
                    selectedReturn.material.countedQuantity ?? 'Chưa kiểm đếm',
                },
                {
                  key: 'return',
                  label: 'SL cần giao lại',
                  children:
                    selectedReturn.material.returnQuantity,
                },
                {
                  key: 'remaining',
                  label: 'SL còn thiếu',
                  children:
                    getRemainingRedeliveryQuantity(
                      selectedReturn,
                    ),
                },
                {
                  key: 'reason',
                  label: 'Lý do',
                  children:
                    REASON_LABELS[
                      selectedReturn.reason
                    ],
                },
                {
                  key: 'created',
                  label: 'Ngày tạo',
                  children: formatDate(
                    selectedReturn.createdAt,
                  ),
                },
              ]}
            />

            {selectedReturn.reasonNote && (
              <Text type="secondary">
                Ghi chú: {selectedReturn.reasonNote}
              </Text>
            )}

            <Title level={5}>
              Lịch sử nhà cung cấp giao lại
            </Title>

            <Table
              rowKey="id"
              scroll={{ x: 500 }}
              size="small"
              pagination={false}
              dataSource={
                selectedReturn.redeliveries
              }
              columns={[
                {
                  title: 'THỜI GIAN',
                  dataIndex: 'deliveredAt',
                  render: formatDate,
                },
                {
                  title: 'SỐ LƯỢNG',
                  dataIndex: 'quantity',
                },
                {
                  title: 'CHẤT LƯỢNG',
                  dataIndex: 'qualityResult',
                  render: (result: string) =>
                    result === 'passed' ? (
                      <Tag color="green">Đạt</Tag>
                    ) : (
                      <Tag color="red">
                        Không đạt
                      </Tag>
                    ),
                },
                {
                  title: 'GHI CHÚ',
                  dataIndex: 'note',
                },
              ]}
            />
          </Space>
        )}
      </Modal>


<SupplierReturnFormModal
  open={createModalOpen}
  returns={returns}
  onClose={() => setCreateModalOpen(false)}
  onSuccess={refreshData}
/>

<RedeliveryModal
  open={redeliveryReturnId !== null}
  supplierReturn={
    returns.find(
      (item) => item.id === redeliveryReturnId,
    ) ?? null
  }
  onClose={() => setRedeliveryReturnId(null)}
  onSuccess={refreshData}
/>

    </section>
  );
}
