# Bàn giao Outbound Voucher

Nhánh feature/be-outbound-voucher, PR #41. Nội dung kỹ thuật mới được thực hiện theo quyền người dùng cho phép hoàn thiện tích hợp.

- AppModule registerAsync với catalog adapter và approval policy thật, đăng ký providers và inject; không dùng new trực tiếp.
- Registry người nhận, issueDate và digest approval được bổ sung bằng migration additive.
- API Giám đốc duyệt trong hệ thống; phiếu phải có context hợp đồng/người nhận trước confirm. Các luồng không hợp đồng/import approval ngoài chưa mở.
- Fix advisory lock Core đã bảo toàn trên nhánh fix/be-inventory-advisory-lock, tách PR riêng theo Leader. PR #41 không chứa thay đổi Core; posting PostgreSQL phụ thuộc fix này được merge trước.
- Kết quả mới: build/typecheck/lint PASS; 48/48 test module, 161/161 unit toàn backend. E2E cũ không được dùng làm bằng chứng PASS cho bản đã loại fix Core; chờ kiểm chứng commit cuối và dependency.
- Migration chỉ được chạy trên DB TV4 test riêng. Production/shared DB chưa bị thay đổi.
- Nhánh cũ và commit AppModule 3029a28 được giữ nguyên để đối chiếu; không xóa trước khi hai PR con merge.

PR chứa phần tích hợp dùng chung cần thiết (AppModule/schema/migration và test E2E riêng), vì vậy không còn chỉ 11 file module như snapshot ban đầu. Mỗi PR vẫn chỉ phục vụ một chức năng; reviewer cần kiểm tra phần dùng chung. PR #41 và #42 đều sửa AppModule/schema; có nguy cơ conflict khi cập nhật nhánh. Sau PR đầu merge, cập nhật develop và chạy lại các checks trên PR còn lại.

Đây là đề nghị review, không phải thông báo đã được approve/merge hoặc nghiệm thu nghiệp vụ. Chi tiết API và các giới hạn ở README.md.
