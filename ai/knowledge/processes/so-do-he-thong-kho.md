---
title: Sơ đồ hệ thống kho - State, Context, DFD cho Mela AI beta
updated: 2026-11-13
access: noi-bo
source: "Yêu cầu BA + sơ đồ hệ thống doanh nghiệp"
---

# Sơ đồ hệ thống kho (Mela AI beta được trích dẫn)

## 1. Context Diagram

```mermaid
flowchart LR
    NCC[Nhà cung cấp / Đối tượng nhập] -->|Giao hàng + hóa đơn| NK[Bảng kê phiếu nhập]
    NK -->|POSTED| KHO[(Kho: tồn đầu/nhập/xuất/tồn cuối)]
    SX[Lệnh sản xuất đã duyệt] -->|Yêu cầu vật tư| XK[Danh sách phiếu xuất]
    XK -->|POSTED| KHO
    CT[Công trình] -->|Nhận vật tư| XK
    CT -->|Trả vật tư| TH[Thu hồi]
    TH -->|Tái sử dụng đạt QC| KHO
    KT[Kế toán kho] -->|Lập/duyệt| NK
    KT -->|Lập/duyệt| XK
    KT -->|Kiểm kê| KK[Kiểm kê định kỳ]
    KK -->|Chênh lệch| KHO
    KHO -->|Số liệu thật| MELA[Mela AI beta chỉ đọc + diễn giải]
```

Mela không tạo phiếu, chỉ đọc qua tool chỉ-đọc.

## 2. DFD mức 0

```mermaid
flowchart TB
    P1[P1. Nhập kho] --> D1[(D1 inventories / inventory_transactions)]
    P2[P2. Xuất kho] --> D1
    P3[P3. Thu hồi] --> D1
    P4[P4. Kiểm kê] --> D2[(D2 stock_take_details)]
    D1 --> P5[P5. Mela tổng hợp: get_period_summary / get_low_stock_alerts / list_reusable_recovered]
    D2 --> P5
    P6[P6. Ghi audit_logs] --> D3[(D3 audit_logs)]
    P5 --> RPT[Báo cáo AI 3 tab]
```

## 3. State Diagram

### 3.1 Bảng kê phiếu nhập (GoodsReceiptNote.status)

```mermaid
stateDiagram-v2
    [*] --> PENDING: Lập phiếu nháp
    PENDING --> APPROVED: Duyệt + POSTED kho
    PENDING --> CANCELLED: Hủy (ghi cancelReason)
    APPROVED --> [*]
    CANCELLED --> [*]
```

### 3.2 Danh sách phiếu xuất (GoodsIssueNote.status)

```mermaid
stateDiagram-v2
    [*] --> PENDING: Lập phiếu + gắn lệnh SX
    PENDING --> APPROVED: Duyệt + POSTED xuất kho
    PENDING --> CANCELLED: Hủy
    APPROVED --> [*]
    CANCELLED --> [*]
```

### 3.3 Danh mục vật tư (Material.isActive)

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: Tạo mã
    ACTIVE --> INACTIVE: Ngừng dùng (giữ code baseline)
    INACTIVE --> ACTIVE: Kích hoạt lại
```

### 3.4 Danh mục công trình (ProjectSite)

```mermaid
stateDiagram-v2
    [*] --> IN_PROGRESS: Tạo công trình
    IN_PROGRESS --> DONE: Hoàn thành (ngừng xuất)
    IN_PROGRESS --> PAUSED: Tạm dừng
    PAUSED --> IN_PROGRESS: Tiếp tục
```

## 4. Quy tắc cho Mela trích dẫn

- Khi hỏi trạng thái phiếu: nêu đúng PENDING / APPROVED / CANCELLED + nguồn audit_logs.
- Khi hỏi tồn: nêu kỳ + kho + mã + asOf, không bịa số.
- Thu hồi chỉ gợi ý mã còn tồn > 0 và đạt QC, không tự tạo phiếu xuất.
