import ReceiptStatusTag from './ReceiptStatusTag';
import { resolveSavedDisplayStatus } from './receipt.types';
import VoucherPrint02VT from '../../components/VoucherPrint02VT';
import { useAuth } from '../auth/AuthContext';

import { PrinterOutlined } from '@ant-design/icons';
import {
  Button,
  Empty,
  Modal,
  Space,
  Spin,
  Tabs,
} from 'antd';

import ActivityHistoryTab from '../audit-log/ActivityHistoryTab';

import type { SavedReceipt } from './receiptForm.types';

interface ReceiptDetailModalProps {
  open: boolean;
  onClose: () => void;
  receipt: SavedReceipt | null;
  loading?: boolean;
}

export default function ReceiptDetailModal({
  open,
  onClose,
  receipt,
  loading = false,
}: ReceiptDetailModalProps) {
  const { user } = useAuth();
  // Người lập phiếu = tên tài khoản lập ra phiếu (BE trả createdByName),
  // rớt về tài khoản đang đăng nhập cho phiếu local.
  const creatorLabel =
    receipt?.createdByName?.trim() ||
    user?.fullName?.trim() ||
    user?.username?.trim() ||
    '—';
  // PHIẾU THU HỒI (BA 2026-11-29 lần 3): cùng bảng kê nhưng là phiếu thu hồi
  // (vật tư về kho THUHOI từ công trình) -> tiêu đề + nhãn trạng thái phải
  // KHỚP với bảng kê, không gọi nhầm "phiếu nhập kho".
  const isRecovery = Boolean(receipt?.recoveryStatus);
  const voucherTitle = isRecovery
    ? `Phiếu thu hồi${receipt?.documentNumber ? ` · ${receipt.documentNumber}` : ''}`
    : `Phiếu nhập kho${receipt?.documentNumber ? ` · ${receipt.documentNumber}` : ''}`;
  const voucherSubtitle = isRecovery
    ? 'Mẫu in 02-VT — ngày giờ lập và người lập tự đổ từ phiếu đã lưu'
    : 'Mẫu in 02-VT — ngày giờ lập và người lập tự đổ từ phiếu đã lưu';

  return (
    <Modal
      title={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ lineHeight: 1.3 }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0e3a62' }}>
              {voucherTitle}
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 500, color: '#6b879e', marginTop: 2 }}>
              {voucherSubtitle}
            </div>
          </div>
          <Space className="voucher-no-print">
            {receipt && (
              <ReceiptStatusTag
                status={resolveSavedDisplayStatus(receipt)}
                recoveryStatus={receipt.recoveryStatus}
              />
            )}
            <Button size="small" icon={<PrinterOutlined />} onClick={() => window.print()}>
              In phiếu
            </Button>
          </Space>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={null}
      width={1180}
      className="receipt-detail-modal"
      centered
      styles={{
        body: {
          maxHeight: '78vh',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: 16,
          background: '#eef3f8',
        },
      }}
    >
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .voucher-02vt, .voucher-02vt * { visibility: visible; }
          .voucher-02vt { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
          .voucher-no-print { display: none !important; }
        }
      `}</style>
      {!receipt ? (
        loading ? (
          <div style={{ padding: '36px 0', textAlign: 'center', background: '#fff', borderRadius: 12 }}>
            <Spin tip="Đang tải phiếu nhập kho..." />
          </div>
        ) : (
          <Empty
            description={
              isRecovery
                ? 'Không tìm thấy thông tin chi tiết phiếu thu hồi'
                : 'Không tìm thấy thông tin chi tiết phiếu nhập'
            }
            style={{ padding: '36px 0', background: '#fff', borderRadius: 12 }}
          />
        )
      ) : (
        <Tabs
          defaultActiveKey="voucher"
          items={[{
            key: "voucher",
            label: "Nội dung phiếu",
            children: (
        <div style={{ background: '#fff', borderRadius: 24, padding: 24, boxShadow: '0 1px 6px rgb(15 60 107 / 8%)', overflowX: 'auto' }}>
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
              amount: m.sourceAmount ?? m.cost ?? undefined,
            }))}
          />
        </div>
            ),
          },
          {
            key: "activity",
            label: "Lịch sử hoạt động",
            children: (
              <div style={{ background: '#fff', borderRadius: 16, padding: 16, boxShadow: '0 1px 6px rgb(15 60 107 / 8%)' }}>
                <ActivityHistoryTab
                  entityId={receipt?.id ?? ''}
                  actionGroup="inbound"
                />
              </div>
            ),
          },
        ]}
        />
      )}
    </Modal>
  );
}
