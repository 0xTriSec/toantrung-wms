# Thẻ kho khi Core chưa có thứ tự posting chính thức

## Quyết định trong PR #101

Tách triển khai sequence Core/schema thành việc còn mở. `transactionDate` chỉ là ngày nghiệp vụ; rank theo thời gian tạo/duyệt/audit hoặc UUID chỉ phục vụ hiển thị, không được dùng để công bố số dư sau từng giao dịch đã xác minh.

**Không chỉ đổi chú thích:** API thẻ kho ngừng tính và trả số dư lũy kế từng dòng. Không trả số dư tạm kèm một nhãn cảnh báo.

## Contract response

`GET /api/v1/stock-cards/:materialCode`:

```json
{
  "opening": "0.125",
  "inbound": "11.001",
  "outbound": "3.126",
  "closing": "8",
  "runningBalanceStatus": "UNAVAILABLE_PENDING_POSTING_ORDER",
  "orderStatus": "DISPLAY_ONLY",
  "items": [
    { "id": "transaction-id", "quantity": "3.126", "balance": null }
  ]
}
```

- opening/inbound/outbound/closing giữ số thập phân chính xác dạng chuỗi, tính từ toàn bộ biến động trong scope trước khi phân trang. Closing = opening + inbound − outbound, không phụ thuộc rank tạm.
- **Mọi** items[].balance đều null cho đến khi Core cung cấp và Query kiểm chứng contract order chính thức. Không tự bật theo số dòng, ngày khác nhau hay sequence từ nguồn giả.
- Hai trạng thái trả cả khi kỳ rỗng hoặc trang sau; sequence trong dòng chỉ là rank hiển thị.
- Consumer không đổi null/missing sang 0 và không tự tính lũy kế. Frontend thẻ kho hiển thị “—”, có thông báo chưa xác minh, giữ các tổng kỳ. API frontend giữ trạng thái qua từng trang; metadata khác nhau giữa các trang thì không cho hiển thị số dư như verified.
- AI get_stock_card dùng chung nguồn/logic card; rows[].balance=null, kèm trạng thái. Bảng và nội dung AI nêu rõ chưa xác minh; không truyền số dư từng dòng cũ vào raw hoặc diễn giải.
- Đây là thay đổi contract có chủ ý: balance trước đây là chuỗi số, nay null; triển khai frontend và backend tương ứng cùng đợt. Swagger và kiểu dữ liệu đã cập nhật. Client cũ phải bỏ cách `Number(balance ?? 0)`.

## Regression test

- Unit: các giao dịch RETURN/OUT cùng ngày, đảo sequence/thứ tự đầu vào, nhiều trang vẫn giữ đúng tổng Decimal; từng dòng luôn null và trạng thái pending. Kỳ rỗng trả tổng zero và pending.
- HTTP: serialize balance=null/status, không trả chuỗi số cũ.
- PostgreSQL/Core: cả TOT và TAI_SU_DUNG, trả và xuất cùng ngày qua Core thật, thẻ kho giữ tổng nhập 30.375 − xuất 3.125 = cuối 27.25 cho kho được chọn; mọi dòng/trang sau balance=null. Chuỗi gợi ý → xuất → confirm lặp vẫn được kiểm tra, không tự đổi nó thành bằng chứng posting chronology.
- AI: dùng chung source/scope; dù adapter cũ có số dư tạm, tool không phát tán vào text/table/raw.
- Frontend: pending, thiếu status, số dư cũ hoặc null không hiện thành 0/số đã xác minh; các tổng kỳ vẫn hiển thị; trạng thái trang không nhất quán fail closed.

## Phần chưa hoàn tất

Core/DB Owner cần lưu thứ tự ghi nhận thành công ổn định cùng transaction ledger/balance; quy định concurrent posting, thứ tự dòng và legacy unknown. Chưa thêm migration/backfill, không tự tạo giờ. Sau khi có contract/dữ liệu đó, mới sửa query và bổ sung E2E chứng minh thứ tự posting/số dư từng dòng; việc bật lại per-line balance phải đi cùng phiên bản contract và test, không chỉ đổi status.
