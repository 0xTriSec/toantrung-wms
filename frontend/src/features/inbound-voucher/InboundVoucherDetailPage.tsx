import ReceiptStatusTag from './ReceiptStatusTag';
import { resolveSavedDisplayStatus } from './receipt.types';
import VoucherPrint02VT from '../../components/VoucherPrint02VT';

import { ArrowLeftOutlined, PrinterOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  Empty,
  Space,
  Tabs,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import ActivityHistoryTab from '../audit-log/ActivityHistoryTab';
import { useAuth } from '../auth/AuthContext';
import { getReceiptById } from './receiptStorage';
import { fetchInboundVoucher } from './inboundVoucherApi';
import type { SavedReceipt } from './receiptForm.types';
import { INBOUND_PATH } from './inboundPaths';

const { Title, Text } = Typography;

function toSavedReceipt(id: string, v: {
  receivedDate: string; supplierId: string; warehouseId: string;
  supplierCode?: string; supplierName?: string;
  warehouseCode?: string; warehouseName?: string;
  projectId?: string; note?: string;
  lines: Array<{ materialId: string; materialName?: string; unit?: string; lotId?: string; lotCode?: string; quantity: string; unitPrice?: string }>;
  status: 'DRAFT' | 'ORDERED' | 'DELIVERING' | 'CONFIRMED' | 'CANCELLED' | 'PENDING'; confirmedBy?: string; confirmedByName?: string; confirmedAt?: string;
  createdBy?: string; createdByName?: string; createdAt?: string;
  receiptNumber?: string;
}): SavedReceipt {
  const [y, m, d] = v.receivedDate.split('-');
  return {
    id,
    documentNumber: v.receiptNumber || id.slice(0, 8).toUpperCase(),
    documentDate: v.receivedDate,
    inboundParty: v.supplierName ? `${v.supplierCode ?? v.supplierId} · ${v.supplierName}` : (v.supplierCode ?? v.supplierId),
    warehouseCode: v.warehouseCode ?? v.warehouseId,
    receiptType: 'Mua hàng',
    description: v.note ?? '',
    materials: v.lines.map((line) => ({
      materialCode: line.materialId,
      materialName: line.materialName || line.materialId,
      quantity: Number(line.quantity),
      lotCode: line.lotCode || line.lotId,
      projectCode: v.projectId,
      unit: line.unit ?? '',
      unitPrice: line.unitPrice !== undefined ? Number(line.unitPrice) : undefined,
      countedQuantity: Number(line.quantity),
      qualityResult: 'passed' as const,
    })),
    status: v.status === 'CONFIRMED' ? 'recorded' : v.status === 'CANCELLED' ? 'cancelled' : 'draft',
    lotCode: (v.lines[0]?.lotCode ?? v.lines[0]?.lotId) ?? null,
    createdAt: v.createdAt ?? `${y}-${m}-${d}T00:00:00.000Z`,
    createdById: v.createdBy,
    createdByName: v.createdByName,
    confirmedBy: v.confirmedBy,
    confirmedByName: v.confirmedByName,
    confirmedAt: v.confirmedAt,
  };
}

export default function InboundVoucherDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [receipt, setReceipt] = useState<SavedReceipt | undefined>(
    id ? getReceiptById(id) : undefined,
  );
  const [loadingApi, setLoadingApi] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id || getReceiptById(id)) return;
    let cancelled = false;
    setLoadingApi(true);
    void fetchInboundVoucher(id)
      .then((v) => {
        if (!cancelled) setReceipt(toSavedReceipt(id, v));
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingApi(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleBack = () => {
    navigate(INBOUND_PATH);
  };

  // Người lập phiếu = tên tài khoản lập ra phiếu (createdByName từ BE),
  // rớt về tài khoản đang đăng nhập cho phiếu local, cuối cùng là '—'.
  const creatorLabel =
    receipt?.createdByName?.trim() ||
    user?.fullName?.trim() ||
    user?.username?.trim() ||
    '—';

  if (!receipt) {
    return (
      <div style={{ padding: 24 }}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label="Về danh sách phiếu nhập"
          onClick={handleBack}
        />

        <Card style={{ marginTop: 16 }}>
          <Empty description={loadingApi ? 'Đang tải phiếu nhập kho...' : notFound ? 'Không tìm thấy phiếu nhập kho' : 'Không tìm thấy phiếu nhập kho'}>
            {!loadingApi && (
              <Button type="primary" onClick={handleBack}>
                Về bảng kê
              </Button>
            )}
          </Empty>
        </Card>
      </div>
    );
  }

  return (
    <div style={{ padding: 24 }} className="inbound-detail-print">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .voucher-02vt, .voucher-02vt * { visibility: visible; }
          .voucher-02vt { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
          .voucher-no-print { display: none !important; }
        }
      `}</style>
      <div className="voucher-no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label="Về danh sách phiếu nhập"
          onClick={handleBack}
        />
        <Space>
          <ReceiptStatusTag status={resolveSavedDisplayStatus(receipt)} />
          <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
            In phiếu
          </Button>
        </Space>
      </div>

      <div className="voucher-no-print" style={{ margin: '16px 0' }}>
        <Title level={4} style={{ marginBottom: 4 }}>
          Chi tiết phiếu nhập kho
        </Title>

        <Text type="secondary">
          Mẫu in 02-VT — Số chứng từ, ngày giờ lập và người lập tự đổ từ phiếu đã lưu
        </Text>
      </div>

      <Tabs
        defaultActiveKey="voucher"
        items={[{
          key: "voucher",
          label: "Nội dung phiếu",
          children: (
      <Card bodyStyle={{ padding: 24 }} style={{ maxWidth: 900, margin: '0 auto', boxShadow: '0 2px 12px rgb(15 60 107 / 8%)' }}>
        <VoucherPrint02VT
          kind="inbound"
          documentNumber={receipt.documentNumber}
          documentDate={receipt.documentDate}
          createdAt={receipt.createdAt}
          partyName={receipt.inboundParty}
          warehouse={receipt.warehouseCode}
          reason={receipt.description || receipt.receiptType}
          location={receipt.lotCode ?? undefined}
          creatorName={creatorLabel}
          lines={(receipt.materials ?? []).map((m) => ({
            materialName: m.materialName,
            materialCode: m.materialCode,
            unit: m.unit,
            quantityOrdered: m.quantity,
            quantityActual: m.countedQuantity ?? m.quantity,
            unitPrice: m.unitPrice,
          }))}
        />
      </Card>
          ),
        },
        {
          key: "activity",
          label: "Lịch sử hoạt động",
          children: (
            <div style={{ maxWidth: 900, margin: '0 auto' }}>
              <ActivityHistoryTab entityId={id ?? ''} actionGroup="inbound" />
            </div>
          ),
        },
      ]}
      />
    </div>
  );
}
