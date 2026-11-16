# Gói bàn giao BA — Điền 729 mã ánh xạ (Giai đoạn 3)

Trạng thái kỹ thuật: **xong** — P1.2 (PR #78), P1.4 (PR #79), P2 (PR #80),
sửa test hồi quy (PR #81), tài liệu kiểm chứng (PR #82) đã merge vào `develop`.
Kiểm thử: backend `import:real:test` **67 pass**, frontend **24 file / 137 test pass**,
E2E chỉ đọc **30 PASS / 4 nhóm ghi bỏ qua có chủ ý**, đối chiếu 3 chiều **5/14 cặp khớp**.

## 1. Việc BA cần làm (chặn apply thật)

| # | Việc | File / cột | Số lượng |
|---|---|---|---|
| 1 | Điền mã danh mục cho dòng `can_ba_dien` | `qa/data/mapping-proposal.csv`, cột `catalog_code` | 729 |
| 2 | Xác nhận 37 đề xuất của máy (`de_xuat`) | cùng file, đối chiếu cột `de_xuat_ma` → copy sang `catalog_code` nếu đồng ý | 37 |
| 3 | Bỏ qua 164 dòng hợp đồng/báo giá | `trang_thai = hop_dong_bao_gia`, không điền | 164 |
| 4 | Chốt Q10: `sourceId` có thêm mã kho `{IN|OUT}:{ngày}:{số}:{kho}` | trả lời A (đồng ý) / B (giữ cũ) | 1 |
| 5 | Chốt cutoff chạy thật: `2026-09-24` hay `2026-10-31` | trả lời ngày | 1 |

Quy tắc điền:

- Chỉ điền mã có trong danh mục 287 mã (`qa/data/catalog-lookup.csv`).
- Mã có dấu `/` là hợp đồng/báo giá — để trống.
- Không sửa file gốc Excel; chỉ sửa cột `catalog_code` trong `mapping-proposal.csv`.
- Xong gửi lại file → Dev chạy `measure-mapping-gap.py` → `--apply` trên DB `_test` → chạy lại E2E đủ ghi + đối chiếu 3 chiều.

## 2. File rút gọn cho BA

`qa/data/mapping-ba-fill.csv` — chỉ 766 dòng cần hành động
(729 `can_ba_dien` + 37 `de_xuat`), đã loại 164 dòng hợp đồng.
BA chỉ cần điền cột `catalog_code`.
