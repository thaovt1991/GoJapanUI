---
name: large-form-dialog
description: Bắt buộc dùng khi tạo mới hoặc sửa popup / modal chứa form lớn trong GoJapanUI (form dài phải cuộn, có trình soạn thảo, danh sách nhập nhiều dòng, file đính kèm... — vd popup Thêm / Sửa bài học, bài kiểm tra, buổi học live). Đảm bảo header và footer cố định, chỉ thân form cuộn; mobile toàn màn hình; Esc đóng; bấm lưu khi lỗi thì cuộn tới ô lỗi đầu tiên.
---

# Popup form lớn: header + footer cố định

Form dài đặt trong popup thì người dùng phải cuộn. Nếu cả popup cuộn theo, nút Lưu / Hủy và tiêu đề trôi mất. Quy tắc của dự án: **header và footer luôn đứng yên, chỉ phần thân form cuộn**.

Mẫu chuẩn: `src/app/components/shared/lesson-edit-dialog/` (popup Thêm / Sửa bài học).

## Áp dụng khi
- Popup có form dài hơn khoảng 1 màn hình, hoặc chứa trình soạn thảo, danh sách nhập nhiều dòng, khu đính kèm file.
- Không áp dụng cho popup xác nhận ngắn (`ConfirmDialogService`), toast, popup xem ảnh / file.

## Quy tắc
1. **Bố cục 3 phần dọc** trong khung `flex flex-col overflow-hidden`:
   - `header`: `shrink-0 border-b` — tiêu đề (`truncate`, có `[title]` để xem đủ) + nút ✕ (`h-9 w-9`, `aria-label="Đóng"`).
   - Thân: `min-h-0 flex-1 overflow-y-auto overscroll-contain` — **chỉ phần này cuộn**. Thiếu `min-h-0` thì flex con không co lại và cả popup sẽ tràn.
   - `footer`: `shrink-0 border-t bg-white` + bóng nhẹ phía trên; chứa thông báo lỗi chung (bên trái) và các nút (bên phải). Đệm dưới `pb-[max(0.75rem,env(safe-area-inset-bottom))]` cho iPhone có thanh home.
2. **Kích thước**:
   - Mobile (< `sm`): **toàn màn hình** `h-[100dvh] w-full`, không bo góc, không lề. Nút footer xếp dọc `flex-col-reverse`, nút chính ở dưới cùng.
   - Từ `sm`: hộp giữa màn hình `sm:h-auto sm:max-h-[calc(100dvh-4rem)] sm:max-w-3xl sm:rounded-xl`, nền tối `sm:p-6`.
   - Dùng `dvh` (không dùng `vh`) để thanh địa chỉ trình duyệt mobile không che footer.
3. **Khóa cuộn trang nền**: thêm class `overflow-hidden` vào `body` khi mở, gỡ khi đóng. Dùng bộ đếm số popup đang mở (biến module) để popup cũ hủy muộn không mở khóa nhầm khi popup mới đã mở (vd "Lưu & thêm tiếp").
4. **Đóng popup**: nút ✕, nút Hủy, phím **Esc** (`@HostListener('document:keydown.escape')`) và bấm nền tối (chỉ khi cả nhấn và thả chuột đều trên nền) đều đi qua **một** hàm `requestClose()`. Có thay đổi chưa lưu thì hỏi lại bằng `ConfirmDialogService`. Dùng cờ `closing` để không mở 2 popup xác nhận cùng lúc.
   - **Không đặt tên output trùng sự kiện DOM gốc** (`cancel`, `close`, `change`, `input`, `submit`, `select`, `toggle`...): Angular nghe cả sự kiện DOM cùng tên nổi bọt lên thẻ component. Vd output `cancel` → đóng cửa sổ chọn file (`<input type="file">` bắn `cancel` nổi bọt) làm trang cha đóng luôn popup. Dùng `closed` cho sự kiện đóng popup.
   - **Popup có ô chọn file** (`<input type="file">`, kể cả trong component con): bắt buộc dùng `FilePickerGuard` (`utils/file-picker-guard.ts`). Người dùng bấm Esc để đóng cửa sổ chọn file của hệ điều hành thì trình duyệt vẫn gửi Esc xuống trang (bấm đúp chọn file cũng có thể rơi cú bấm xuống nền tối) → popup bị đóng nhầm. Trong `onEscape` và `onBackdropClick` bỏ qua khi `filePicker.blocking`; `ngOnDestroy` gọi `filePicker.destroy()`.
5. **Lỗi validate**: bấm Lưu khi form chưa hợp lệ → `markAllAsTouched()` rồi **cuộn thân form tới ô lỗi đầu tiên** (`input/textarea/select.ng-invalid` hoặc phần tử có class `field-error`) và focus nếu là ô nhập. Thông báo lỗi của các control tự viết (trình soạn thảo...) gắn class `field-error` để tìm được.
6. **Form trống ở chế độ thêm mới**: tự focus ô đầu tiên trong `ngAfterViewInit` (`preventScroll: true`).
7. Trang cha cần vẽ lại popup trống (vd sau "Lưu & thêm tiếp") thì bọc bằng `@for (e of [state]; track e)` để tạo instance mới.
8. Popup có `role="dialog"`, `aria-modal="true"`, `aria-labelledby` trỏ tới id tiêu đề.

## Khung mẫu

```html
<div
  class="fixed inset-0 z-[100] flex bg-slate-900/50 sm:items-center sm:justify-center sm:p-6"
  (pointerdown)="onBackdropPointerDown($event)"
  (click)="onBackdropClick($event)">
  <div
    class="flex h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-xl sm:h-auto sm:max-h-[calc(100dvh-4rem)] sm:max-w-3xl sm:rounded-xl"
    role="dialog" aria-modal="true" aria-labelledby="xxx-dialog-title">
    <header class="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
      <h2 id="xxx-dialog-title" class="min-w-0 truncate text-base font-semibold text-slate-900" [title]="heading">{{ heading }}</h2>
      <button type="button" class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        title="Đóng (Esc)" aria-label="Đóng" (click)="requestClose()">✕</button>
    </header>

    <div #body class="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
      <!-- các ô nhập -->
    </div>

    <footer class="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_-8px_rgba(15,23,42,0.18)] sm:flex-row sm:items-center sm:justify-end sm:px-6">
      @if (form.invalid && form.touched) {
        <p class="text-xs text-red-500 sm:mr-auto">Vui lòng điền đủ các thông tin bắt buộc.</p>
      }
      <button type="button" class="btn-secondary w-full sm:w-auto" (click)="requestClose()">Hủy</button>
      <button type="button" class="btn-primary w-full sm:w-auto" [disabled]="disabled" (click)="submit()">Lưu</button>
    </footer>
  </div>
</div>
```

```ts
let openDialogs = 0;

export class XxxDialogComponent implements OnInit, OnDestroy {
  @ViewChild('body') private body?: ElementRef<HTMLElement>;
  /** Chỉ cần khi popup có ô chọn file */
  private readonly filePicker = new FilePickerGuard();

  ngOnInit(): void {
    openDialogs++;
    document.body.classList.add('overflow-hidden');
  }

  ngOnDestroy(): void {
    this.filePicker.destroy();
    openDialogs = Math.max(0, openDialogs - 1);
    if (openDialogs === 0) document.body.classList.remove('overflow-hidden');
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (this.filePicker.blocking) return; // Esc vừa dùng để đóng cửa sổ chọn file
    void this.requestClose();
  }

  onBackdropClick(event: Event): void {
    if (this.pointerDownOnBackdrop && event.target === event.currentTarget && !this.filePicker.blocking) void this.requestClose();
    this.pointerDownOnBackdrop = false;
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.scrollToFirstError();
      return;
    }
    this.save.emit();
  }

  private scrollToFirstError(): void {
    setTimeout(() => {
      const target = this.body?.nativeElement.querySelector<HTMLElement>(
        'input.ng-invalid, textarea.ng-invalid, select.ng-invalid, .field-error'
      );
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (target.matches('input, textarea, select')) target.focus({ preventScroll: true });
    });
  }
}
```

## Kiểm tra trước khi xong
- Form dài: cuộn thân thì header / footer đứng yên; trang nền không cuộn theo.
- Mobile (DevTools ~375px): popup phủ kín màn hình, footer không bị thanh địa chỉ che.
- Esc / ✕ / Hủy / bấm nền khi có thay đổi → hỏi xác nhận; không thay đổi → đóng ngay.
- Bấm Lưu khi thiếu ô bắt buộc → cuộn tới ô lỗi đầu tiên.
- Có ô chọn file: mở cửa sổ chọn file rồi bấm Esc / Cancel / nút ✕ của cửa sổ → popup vẫn mở.
