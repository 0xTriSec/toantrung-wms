export type RequestStatus = 'new' | 'delivering' | 'completed' | 'cancelled';
export interface RequestLine {
  materialCode: string;
  materialName: string;
  unit: string;
  quantity: number;
}
export interface DeliveryRequest {
  id: string;
  code: string;
  supplier: string;
  requestedDate: string;
  expectedDate: string;
  warehouse: string;
  note: string;
  lines: RequestLine[];
  status: RequestStatus;
  cancelReason?: string;
}

import { newLocalId } from '../../utils/newLocalId';
const KEY = 'wms_delivery_requests_v1';
const samples: DeliveryRequest[] = [
  {
    id: 'sample-1', code: 'YCG-20261106-001', supplier: 'M00325 · Công ty Thiết bị Hiển thị',
    requestedDate: '2026-11-06', expectedDate: '2026-11-10', warehouse: 'KCTY',
    note: 'Đề nghị giao vật tư phục vụ lắp ráp màn hình LED.',
    lines: [{ materialCode: 'N_A35', materialName: 'Bộ xử lý Colorlight A35', unit: 'Bộ', quantity: 5 }],
    status: 'delivering',
  },
];

export function readRequests(): DeliveryRequest[] {
  const raw = localStorage.getItem(KEY);
  if (raw === null) return structuredClone(samples);
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || value.some(item =>
    !item || typeof item.id !== 'string' || typeof item.code !== 'string' ||
    typeof item.supplier !== 'string' || !['new', 'delivering', 'completed', 'cancelled', 'draft', 'sent'].includes(item.status) ||
    !Array.isArray(item.lines) || item.lines.some((line: RequestLine) =>
      !line || typeof line.materialCode !== 'string' || typeof line.materialName !== 'string' ||
      !Number.isFinite(line.quantity) || line.quantity <= 0
    )
  )) throw new Error('Dữ liệu yêu cầu giao hàng không hợp lệ. Hãy kiểm tra dữ liệu trình duyệt.');
  return value.map((item) => ({
    ...item,
    status: item.status === 'draft' ? 'new' : item.status === 'sent' ? 'delivering' : item.status,
  })) as DeliveryRequest[];
}

export function createRequest(input: Omit<DeliveryRequest, 'id' | 'code' | 'status'>): DeliveryRequest {
  if (!input.supplier.trim() || !input.warehouse || !input.requestedDate || !input.expectedDate ||
      input.expectedDate < input.requestedDate || !input.lines.length ||
      input.lines.some(line => !line.materialCode.trim() || !line.materialName.trim() ||
        !line.unit.trim() || !Number.isFinite(line.quantity) || line.quantity <= 0)) {
    throw new Error('Kiểm tra đối tượng giao hàng, ngày dự kiến và thông tin vật tư.');
  }
  const requests = readRequests();
  const id = newLocalId();
  const request: DeliveryRequest = {
    ...input, supplier: input.supplier.trim(), id,
    code: `YCG-${input.requestedDate.replaceAll('-', '')}-${id.slice(0, 8).toUpperCase()}`,
    status: 'new',
  };
  localStorage.setItem(KEY, JSON.stringify([request, ...requests]));
  return request;
}

export function changeRequestStatus(snapshot: DeliveryRequest, status: 'delivering' | 'completed' | 'cancelled', reason = '') {
  const requests = readRequests();
  const current = requests.find(item => item.id === snapshot.id);
  if (!current || JSON.stringify(current) !== JSON.stringify(snapshot)) {
    throw new Error('Yêu cầu đã thay đổi. Hãy tải lại danh sách.');
  }
  const allowed =
    (status === 'delivering' && current.status === 'new') ||
    (status === 'completed' && current.status === 'delivering') ||
    (status === 'cancelled' && current.status !== 'completed' && current.status !== 'cancelled');
  if (!allowed) {
    throw new Error('Trạng thái yêu cầu không cho phép thao tác này.');
  }
  if (status === 'cancelled' && !reason.trim()) throw new Error('Vui lòng nhập lý do hủy.');
  localStorage.setItem(KEY, JSON.stringify(requests.map(item =>
    item.id === current.id ? { ...item, status, cancelReason: status === 'cancelled' ? reason.trim() : undefined } : item
  )));
}
