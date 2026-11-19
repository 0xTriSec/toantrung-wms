import { Alert, Button, Descriptions, Empty, Space, Tag } from 'antd';
import { ArrowLeftOutlined, EditOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { usePermission } from '../auth/AuthContext';
import { useCatalogData } from './useCatalogData';
import { CATALOG_BASE } from './CatalogLayout';

/**
 * Chi tiết vật tư đọc từ API BE (Giai đoạn 2, P0.2).
 *
 * Chỉ hiển thị trường có thật trong bảng `materials`. Thông tin tồn kho,
 * lô hàng và lịch sử biến động thuộc về màn Báo cáo tồn / Thẻ kho.
 *
 * Quy ước trạng thái hiển thị (BA 2026-11-19, FE suy ra, không đổi API/BE):
 * isActive=false -> "Ngưng sử dụng"; nhóm "VẬT TƯ THU HỒI" -> "Vật tư thu hồi";
 * còn lại -> "Đang sử dụng".
 */
function isRecoveredMaterialGroup(category?: string | null): boolean {
  const group = String(category ?? '').trim().toUpperCase();
  if (!group) return false;
  return group.includes('VẬT TƯ THU HỒI') || group.includes('VAT TU THU HOI');
}

function resolveMaterialStatusLabel(item: { isActive: boolean; category: string }): string {
  if (!item.isActive) return 'Ngưng sử dụng';
  if (isRecoveredMaterialGroup(item.category)) return 'Vật tư thu hồi';
  return 'Đang sử dụng';
}

function resolveMaterialStatusColor(item: { isActive: boolean; category: string }): string {
  if (!item.isActive) return 'default';
  if (isRecoveredMaterialGroup(item.category)) return 'blue';
  return 'success';
}
export default function MaterialDetailPage() {
  const { code } = useParams();
  const data = useCatalogData();
  const navigate = useNavigate();
  const canManage = usePermission('catalog:manage');
  const item = data.materials.find((material) => material.code === code);

  return (
    <section>
      <Button className="mc-back" type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate(CATALOG_BASE)}>
        Danh mục vật tư
      </Button>

      {data.error ? (
        <Alert type="error" showIcon message={data.error} action={<Button onClick={data.reload}>Thử lại</Button>} />
      ) : !item ? (
        <Empty description={data.loading ? 'Đang tải vật tư…' : 'Không tìm thấy vật tư'} />
      ) : (
        <>
          <div className="mc-head">
            <div>
              <h1>{item.name}</h1>
              <Space>
                <span className="mc-code">{item.code}</span>
                <Tag color={resolveMaterialStatusColor(item)}>
                  {resolveMaterialStatusLabel(item)}
                </Tag>
              </Space>
            </div>
            {canManage && (
              <Button
                className="mc-primary"
                type="primary"
                icon={<EditOutlined />}
                onClick={() => navigate(`${CATALOG_BASE}/materials/${encodeURIComponent(item.code)}/edit`)}
              >
                Chỉnh sửa vật tư
              </Button>
            )}
          </div>

          <div className="mc-card">
            <div className="mc-section-head">
              <span className="mc-section-no">01</span>
              <div>
                <h2>Thông tin vật tư</h2>
                <p>Thông tin vận hành lưu trong danh mục trung tâm</p>
              </div>
            </div>
            <div className="mc-form-body">
              <Descriptions
                column={{ xs: 1, sm: 2, lg: 3 }}
                size="small"
                layout="vertical"
                items={[
                  { key: 'code', label: 'Mã vật tư', children: item.code },
                  { key: 'name', label: 'Tên vật tư', children: item.name },
                  { key: 'category', label: 'Nhóm vật tư', children: item.category },
                  { key: 'unit', label: 'Đơn vị tính', children: item.unit },
                  { key: 'spct', label: 'Mã SPCT', children: item.spctCode || '—' },
                  { key: 'status', label: 'Trạng thái', children: resolveMaterialStatusLabel(item) },
                  { key: 'note', label: 'Ghi chú', children: item.description || '—' },
                ]}
              />
            </div>
          </div>

          <Alert
            className="mc-rule"
            showIcon
            type="info"
            message="Tồn kho và lịch sử biến động"
            description="Số tồn, tồn đầu kỳ – nhập – xuất – tồn cuối kỳ và lịch sử biến động được tra cứu ở màn Báo cáo tồn và Thẻ kho, cùng nguồn dữ liệu với nghiệp vụ nhập/xuất."
          />
        </>
      )}
    </section>
  );
}
