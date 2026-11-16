/**
 * Kiểu dữ liệu dùng chung cho màn Danh mục (Giai đoạn 2, P0.2).
 *
 * Ghi chú: dữ liệu thật nằm ở BE và được mô tả trong `catalogApi.ts`.
 * File này chỉ giữ các kiểu chỉ dùng cho điều hướng UI.
 */

/** Loại danh mục mà màn `CatalogEntityPage` hỗ trợ. */
export type EntityKind = 'suppliers' | 'warehouses' | 'units';
