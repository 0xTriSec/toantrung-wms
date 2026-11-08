# Bàn giao Outbound Voucher

Nhánh feature/be-outbound-voucher, PR #41. Nội dung kỹ thuật mới được thực hiện theo quyền người dùng cho phép hoàn thiện tích hợp.

- AppModule registerAsync với catalog adapter và approval policy thật.
- Registry người nhận, issueDate và digest approval được bổ sung bằng migration additive.
- API Giám đốc duyệt trong hệ thống; phiếu phải có context hợp đồng/người nhận trước confirm. Các luồng không hợp đồng/import approval ngoài chưa mở.
- Advisory lock Core dùng executeRaw thay queryRaw; regression được kiểm tra qua E2E thật, replay, rollback, thiếu tồn và cạnh tranh.
- Kết quả local: build/typecheck/lint PASS; 47/47 test module, 160/160 unit toàn backend, 110/110 E2E toàn backend (8 test E2E Outbound).
- Migration chỉ được chạy trên DB TV4 test riêng. Production/shared DB chưa bị thay đổi.
- Nhánh cũ và commit AppModule 3029a28 được giữ nguyên để đối chiếu; không xóa trước khi hai PR con merge.

PR chứa phần tích hợp dùng chung cần thiết (AppModule/Core/schema/migration/E2E discovery), vì vậy không còn chỉ 11 file module như snapshot ban đầu. Mỗi PR vẫn chỉ phục vụ một chức năng; reviewer cần kiểm tra phần dùng chung. Hai PR đều sửa AppModule/schema ở các hunk khác nhau. Sau PR đầu merge, cập nhật develop và chạy lại các checks trên PR còn lại.

Đây là đề nghị review, không phải thông báo đã được approve/merge hoặc nghiệm thu nghiệp vụ. Chi tiết API và các giới hạn ở README.md.
