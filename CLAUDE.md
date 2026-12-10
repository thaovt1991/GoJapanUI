# CLAUDE.md

## Quy tắc làm việc

### Ngôn ngữ
- Mọi giải thích, trao đổi, kế hoạch (plan) và tóm tắt kết quả đều viết bằng **tiếng Việt**.
- Tên biến, hàm, class, comment trong code giữ theo quy ước hiện có của dự án.

### Lập kế hoạch và xin xác nhận trước khi làm
Với **mỗi tính năng hoặc thay đổi** được yêu cầu:
1. Đọc và tìm hiểu phần code liên quan trước.
2. Lập **plan** gồm:
   - Mục tiêu của tính năng.
   - Các file sẽ tạo mới / chỉnh sửa.
   - Các bước thực hiện cụ thể.
   - Ảnh hưởng hoặc rủi ro có thể xảy ra (nếu có).
   - Các điểm cần người dùng quyết định (nếu có).
3. Trình bày plan và **hỏi người dùng xác nhận**.
4. **Chỉ bắt đầu sửa code sau khi người dùng đồng ý.** Nếu người dùng yêu cầu chỉnh plan thì cập nhật plan và hỏi lại.

### Thao tác xóa
- Mọi thao tác xóa / gỡ / ẩn / xóa sạch dữ liệu phải hiện popup xác nhận (`ConfirmDialogService`) trước khi thực hiện, không dùng `window.confirm()`.
- Xóa quan trọng (khóa học, xóa vĩnh viễn tài khoản học viên, file trong Quản lý file khóa học, xóa hàng loạt) phải bắt người dùng gõ lại mã ngẫu nhiên 6 ký tự (`requireTypedCode: true`). Xóa mềm còn khôi phục được (vd xóa tài khoản vào tab "Đã xóa") dùng popup thường. Chi tiết và mẫu code: skill `confirm-before-delete` (`.claude/skills/confirm-before-delete/SKILL.md`).

### Popup form lớn
- Popup / modal chứa form dài (phải cuộn, có trình soạn thảo, nhập nhiều dòng, đính kèm file) phải có **header và footer cố định, chỉ thân form cuộn**; mobile toàn màn hình; Esc đóng; bấm lưu khi lỗi thì cuộn tới ô lỗi đầu tiên. Chi tiết và mẫu code: skill `large-form-dialog` (`.claude/skills/large-form-dialog/SKILL.md`), mẫu chuẩn `shared/lesson-edit-dialog`.
