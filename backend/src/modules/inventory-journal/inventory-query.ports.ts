export const INVENTORY_QUERY_SOURCE = Symbol('INVENTORY_QUERY_SOURCE');

export interface InventoryScope {
  materialGroup?: string;
  materialCode?: string;
  lotCode?: string;
  warehouseCode?: string;
  projectCode?: string;
  stockType?: 'MATERIAL' | 'TOOL' | 'RECOVERED';
}

/** Canonical posted ledger line, including opening entries and signed reversals.
 * Never return drafts, rejected goods, or duplicate voucher joins.
 */
export interface InventoryMovement {
  id: string;
  documentDate: string; // YYYY-MM-DD, business date in Asia/Ho_Chi_Minh
  /** Stable display rank only until Core persists successful posting order.
   * Not evidence of chronology within a business day; do not treat document
   * creation/approval/audit timestamps or UUID as the official posting order.
   */
  sequence: string;
  documentNumber: string;
  operationType: string;
  direction: 'IN' | 'OUT';
  quantity: string; // positive, exact decimal
  materialCode: string;
  materialName: string;
  /** Catalog category, separate from warehouse stockType. */
  materialGroup?: string | null;
  originalCode?: string;
  unit: string;
  lotCode: string | null;
  lotId?: string | null;
  warehouseCode: string;
  projectCode: string | null;
  stockType: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  partnerCode: string | null;
  spctCode: string | null;
  description: string | null;
  status: string;
  sourceType?: string;
  sourceId?: string;
  performedById?: string;
  /**
   * Trạng thái vòng đời của PHIẾU GỐC sinh ra bút toán này. Đây là nguồn sự
   * thật cho cột "Trạng thái" của Nhật ký nhập – xuất (thay cho nhãn chung
   * "Đã ghi sổ"), để trạng thái khớp với Bảng kê phiếu nhập và Danh sách
   * phiếu xuất:
   * - `goods_receipt_notes.status` (phiếu nhập): DRAFT / ORDERED / DELIVERING / CONFIRMED / CANCELLED
   * - `goods_issue_notes.status`   (phiếu xuất): DRAFT / APPROVED / CONFIRMED / CANCELLED
   * - `material_returns.status`    (phiếu thu hồi): chuỗi tự do của module recovery
   * - null khi bút toán không gắn với phiếu nào (ví dụ tồn đầu kỳ, import Excel cũ).
   *
   * Sổ cái chỉ chứa dòng ĐÃ ghi sổ, nhưng phiếu gốc vẫn có thể đã bị hủy
   * (CANCELLED) nên trạng thái này là thông tin cần thiết để hiển thị đúng.
   */
  sourceStatus?: string | null;
  /**
   * Người xác nhận phiếu nhập gốc (`goods_receipt_notes.confirmed_by_id`).
   * Dùng để phân biệt "Đã ghi nhận" (còn thiếu lô/QC) với "Hoàn thành" — đúng
   * quy tắc hiển thị của Bảng kê phiếu nhập (`resolveApiLineDisplayStatus`).
   */
  sourceConfirmedBy?: string | null;
  /** Only an unambiguous return detail can prove reusable condition. */
  recoveryCondition?: string | null;
  recoveryProjectCode?: string | null;
}

export interface InventorySnapshot {
  asOf: string;
  movements: readonly InventoryMovement[];
}

/** Read from the ONE Inventory Core ledger in one consistent DB snapshot.
 * Include ALL history through `through` (inclusive), not only the requested period.
 * Apply scope in SQL; never truncate silently. Reject oversized scans with 503.
 * Opening/migration balances MUST be represented by canonical opening entries.
 */
export interface InventoryQuerySource {
  read(scope: InventoryScope, through: string): Promise<InventorySnapshot>;
}
