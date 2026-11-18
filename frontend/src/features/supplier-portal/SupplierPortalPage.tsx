import { useEffect, useState } from 'react';
import { Alert, Button, Card, Table, Tag, Typography } from 'antd';
import { fetchSupplierOrders, describeSupplierOrderError, type SupplierOrder } from './supplierOrderApi';

export default function SupplierPortalPage() {
  const [items, setItems] = useState<SupplierOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (p = 1) => {
    setLoading(true);
    try {
      const res = await fetchSupplierOrders(p, pageSize);
      setItems(res.items);
      setTotal(res.total);
      setPage(res.page);
      setError(null);
    } catch (err) {
      setItems([]);
      setError(describeSupplierOrderError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(1);
  }, []);

  const statusTag = (status: SupplierOrder['status']) =>
    status === 'CONFIRMED' ? (
      <Tag color="green">Đã tiếp nhận</Tag>
    ) : status === 'CANCELLED' ? (
      <Tag color="red">Đã hủy</Tag>
    ) : (
      <Tag color="gold">Nháp / đang giao</Tag>
    );

  return (
    <section style={{ padding: 16 }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        Đơn hàng của nhà cung cấp
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Chỉ hiển thị phiếu nhập thuộc chính nhà cung cấp gắn với tài khoản đăng nhập
        (lọc bắt buộc theo Mã KH ở backend, không tin ID do client gửi).
      </Typography.Paragraph>
      {error ? (
        <Alert
          type="error"
          showIcon
          message="Không tải được đơn hàng"
          description={error}
          action={<Button onClick={() => load(page)}>Thử lại</Button>}
        />
      ) : (
        <Card styles={{ body: { padding: 0 } }}>
          <Table<SupplierOrder>
            rowKey="id"
            loading={loading}
            dataSource={items}
            pagination={{
              current: page,
              pageSize,
              total,
              onChange: (p) => load(p),
              showTotal: (t) => `Tổng ${t} đơn`,
            }}
            locale={{ emptyText: 'Chưa có đơn hàng nào cho nhà cung cấp này' }}
            columns={[
              {
                title: 'Số chứng từ',
                dataIndex: 'receiptNumber',
                render: (_, row) => row.receiptNumber ?? row.id.slice(0, 8).toUpperCase(),
              },
              { title: 'Ngày nhập', dataIndex: 'receivedDate' },
              {
                title: 'Kho nhận',
                render: (_, row) =>
                  row.warehouseName
                    ? `${row.warehouseCode ?? ''} · ${row.warehouseName}`
                    : (row.warehouseCode ?? '—'),
              },
              { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
              {
                title: 'Vật tư',
                render: (_, row) =>
                  row.lines.map((l) => `${l.materialCode} × ${l.quantity}`).join('; '),
              },
            ]}
            expandable={{
              expandedRowRender: (row) => (
                <div>
                  {row.note ? <p>Ghi chú: {row.note}</p> : null}
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {row.lines.map((l, i) => (
                      <li key={i}>
                        {l.materialName ? `${l.materialCode} · ${l.materialName}` : l.materialCode}
                        {l.lotCode ? ` · Lô ${l.lotCode}` : ''} — {l.quantity}{' '}
                        {l.unit ?? ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ),
            }}
          />
        </Card>
      )}
    </section>
  );
}
