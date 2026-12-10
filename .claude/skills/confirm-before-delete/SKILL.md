---
name: confirm-before-delete
description: Bắt buộc dùng khi thêm hoặc sửa bất kỳ thao tác xóa / gỡ / ẩn / xóa sạch / hủy dữ liệu nào trong GoJapanUI (nút Xóa, icon ✕ xóa item, removeAt trong FormArray, gọi API delete, clear lịch sử...). Đảm bảo luôn hiện popup xác nhận ConfirmDialogService trước khi thực sự xóa, không dùng window.confirm(); xóa quan trọng (khóa học, bài học đã lưu, xóa vĩnh viễn tài khoản, file khóa học, xóa hàng loạt) phải bắt nhập mã ngẫu nhiên 6 ký tự (requireTypedCode).
---

# Xác nhận trước khi xóa

Trong dự án này, **mọi thao tác làm mất dữ liệu phải hỏi lại người dùng bằng popup xác nhận** trước khi thực hiện. Chỉ tiến hành xóa khi người dùng bấm nút đồng ý.

## Áp dụng cho
- Gọi API xóa (`*.delete(...)`, `deleteXxx(...)`).
- Xóa phần tử khỏi form/list: `FormArray.removeAt`, `signal.update(list => list.filter(...))` khi do người dùng bấm xóa.
- Xóa sạch / reset: clear lịch sử, xóa bản ghi, xóa nội dung chưa lưu.
- Ẩn / gỡ khỏi danh sách (vd: ẩn học viên khỏi danh sách chat).

Không cần áp dụng cho: xóa tự động do hệ thống (dọn timer, hủy subscription, `Set.delete` nội bộ), đóng popup/modal, bỏ chọn bộ lọc.

## Quy tắc
1. **Dùng `ConfirmDialogService`** (`src/app/services/confirm-dialog.service.ts`). **Không dùng `window.confirm()` / `confirm()`**.
2. Popup đã được gắn sẵn một lần ở `AppComponent` (`<app-confirm-dialog />`), không gắn thêm ở component khác.
3. Hàm xử lý xóa chuyển thành `async ... : Promise<void>` và `await` kết quả; nếu `false` thì `return` ngay, **không** gọi API / không sửa state.
4. Nội dung popup:
   - `title`: ngắn gọn, dạng động từ + đối tượng: "Xóa file", "Xóa bài kiểm tra".
   - `message`: nêu **tên cụ thể** thứ bị xóa (trong dấu ngoặc kép) và **hậu quả** (dữ liệu liên quan bị xóa theo, "Không thể khôi phục.", "Nội dung đã nhập sẽ bị mất.").
   - `confirmText`: mặc định "Xóa"; dùng "Xóa vĩnh viễn", "Xóa tất cả", "Ẩn"... khi rõ nghĩa hơn.
   - `danger`: mặc định `true` (nút đỏ). Chỉ đặt `false` cho xác nhận không phá hủy dữ liệu.
5. Giữ guard có sẵn (vd: không cho xóa câu hỏi cuối cùng) **trước** khi mở popup, để không hỏi vô ích.
6. Sau khi xóa xong: báo kết quả bằng `ToastService` (`success` / `error`) như các chỗ khác trong dự án.

## Mẫu code

```ts
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';

export class XxxComponent {
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  async deleteFile(file: CourseFileItem): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa file',
      message: `Xóa file "${file.fileName}"? Không thể khôi phục.`
    });
    if (!ok) return;

    this.courseFileService.deleteFile(this.courseId, file.id).subscribe({
      next: () => this.toast.success('Đã xóa file.'),
      error: (err) => this.toast.error(err.error?.message ?? 'Xóa file thất bại.')
    });
  }
}
```

Template giữ nguyên `(click)="deleteFile(file)"`, không cần sửa. Nếu hàm nhận `$event` để `stopPropagation()`, gọi `stopPropagation()` **trước** `await`.

## Xóa quan trọng: bắt nhập mã xác nhận

Với thao tác xóa **quan trọng**, thêm `requireTypedCode: true`. Popup sẽ sinh **mã ngẫu nhiên 6 ký tự** (luôn có chữ hoa, chữ thường và số, bỏ ký tự dễ nhầm `0/O/o`, `1/l/I`). Người dùng phải **tự gõ đúng** (phân biệt hoa/thường, không dán được) thì nút xác nhận mới bật.

Bắt buộc dùng cho:
- Xóa vĩnh viễn **khóa học**.
- **Xóa vĩnh viễn tài khoản học viên / người dùng** (tab "Đã xóa" ở Quản lý học viên, `DELETE /api/admin/users/{id}/permanent`).
- Xóa **file trong trang Quản lý file khóa học** (`course-files.component.ts`).
- Xóa **bài học đã lưu** ở trang Sửa khóa học (`edit-course.component.ts` → `removeLesson`), vì kéo theo xóa vĩnh viễn ảnh/video/tài liệu đính kèm của bài. Riêng trang Tạo khóa học (`create-course.component.ts`) bài chưa lưu lên server nên chỉ dùng popup thường. Ở trang Sửa khóa học, bài **chưa lưu và chưa nhập gì** (tiêu đề, nội dung, từ vựng đều trống — `isLessonEmpty`) cũng chỉ dùng popup thường.
- Xóa **bài học có mục con** (cây bài học, `utils/lesson-tree.ts`) ở cả trang Tạo và Sửa khóa học: xóa luôn cả nhánh, message ghi rõ "kèm N mục con".
- Xóa dữ liệu kéo theo xóa hàng loạt dữ liệu khác hoặc ảnh hưởng nhiều người dùng (vd: xóa tất cả, xóa toàn bộ lịch sử của học viên).

Không dùng cho xóa thông thường (file đính kèm bài học, bài kiểm tra, câu hỏi, bài học chưa lưu ở trang Tạo khóa học...) — popup thường là đủ, tránh làm phiền.

**Xóa mềm (khôi phục được)** dùng popup thường, không bắt nhập mã: vd xóa tài khoản học viên (`DELETE /api/admin/users/{id}`) chỉ chuyển vào tab "Đã xóa", giữ 30 ngày rồi backend tự xóa vĩnh viễn. Message phải nói rõ còn khôi phục được trong bao lâu. Nút "Khôi phục" dùng popup với `danger: false`, `confirmText: 'Khôi phục'`.

```ts
async deleteCourse(): Promise<void> {
  const ok = await this.confirmDialog.confirm({
    title: 'Xóa vĩnh viễn khóa học',
    message: `Xóa vĩnh viễn khóa học "${courseTitle}"? Bài học, file, bài kiểm tra và tiến độ liên quan cũng sẽ bị xóa và không thể khôi phục.`,
    confirmText: 'Xóa vĩnh viễn',
    requireTypedCode: true
  });
  if (!ok) return;
  // ... gọi API xóa
}

async permanentDeleteStudent(item: DeletedStudentSummary): Promise<void> {
  const ok = await this.confirmDialog.confirm({
    title: 'Xóa vĩnh viễn tài khoản',
    message: `Xóa vĩnh viễn tài khoản "${item.fullName}" (${item.username})? Khóa học đã gán, tiến độ và lịch sử làm bài của học viên sẽ bị xóa và không thể khôi phục.`,
    confirmText: 'Xóa vĩnh viễn',
    requireTypedCode: true
  });
  if (!ok) return;
  // ... gọi API xóa
}
```

Mã do `ConfirmDialogService` tự sinh (`generateConfirmCode()`), component không tự tạo mã hay tự so sánh.

## Tự kiểm tra trước khi báo xong
- [ ] `grep -rn "[^.a-zA-Z]confirm(" src/app --include=*.ts` không còn chỗ xóa nào dùng `confirm()` gốc.
- [ ] Mọi nút/icon xóa mới thêm đều đi qua `confirmDialog.confirm(...)` trước khi thay đổi dữ liệu.
- [ ] Message có tên đối tượng và hậu quả.
- [ ] Xóa khóa học / xóa vĩnh viễn tài khoản / file khóa học / xóa hàng loạt có `requireTypedCode: true`.
- [ ] `npx ng build` chạy thành công.
