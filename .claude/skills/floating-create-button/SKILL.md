---
name: floating-create-button
description: Bắt buộc dùng khi thêm hoặc sửa nút tạo / thêm mới chính ở đầu trang trong GoJapanUI (vd "+ Tạo khóa học", "+ Tạo buổi học", "+ Đăng bài", "+ Tạo bài kiểm tra", trang danh sách hoặc lịch mới có nút tạo). Gắn directive appFloatingCreate để khi nút bị cuộn khuất thì hiện nút tròn "+" nổi ở góc dưới phải.
---

# Nút tạo nổi khi bị cuộn khuất

Trong dự án này, **nút tạo / thêm mới chính ở đầu trang** phải gắn directive `appFloatingCreate`. Khi người dùng cuộn xuống làm nút gốc khuất khỏi màn hình (kể cả bị topbar cố định che), một nút tròn "+" hiện ở góc dưới bên phải; bấm vào sẽ thực hiện đúng hành động của nút gốc. Cuộn lên thấy lại nút gốc thì nút tròn tự ẩn.

## Áp dụng cho
- Nút tạo chính nằm ở **header trang** danh sách / lịch / quản lý: "+ Tạo khóa học", "+ Tạo buổi học", "+ Đăng bài", "+ Tạo bài kiểm tra"...
- Mỗi trang **chỉ một** nút tạo chính được gắn directive.

## Không áp dụng cho
- Nút thêm phần tử **bên trong form** ("+ Thêm bài học", "+ Thêm câu") — cuối form đã có nút lặp lại.
- Nút "Tạo ... đầu tiên" trong khối trạng thái rỗng (empty state).
- Nút "+ Thêm" theo từng ngày trong lịch (`app-live-calendar`), nút submit trong modal.

## Cách dùng
Directive: `src/app/directives/floating-create.directive.ts` (style `.fab-create` trong `src/styles.css`).

1. Thêm `FloatingCreateDirective` vào `imports` của component standalone.
2. Gắn thuộc tính `appFloatingCreate="<nhãn hành động>"` lên chính nút gốc. Nhãn dùng làm `aria-label` và tooltip, viết dạng động từ + đối tượng, **không** kèm dấu "+".
3. Không sửa logic: nút tròn gọi `click()` của nút gốc nên dùng được cho cả `(click)` và `routerLink`. Nút gốc đang `disabled` thì nút tròn không làm gì.

```ts
import { FloatingCreateDirective } from '../../../directives/floating-create.directive';

@Component({
  // ...
  imports: [RouterLink, FloatingCreateDirective]
})
```

```html
<!-- (click) -->
<button type="button" appFloatingCreate="Tạo buổi học" class="btn-primary w-full sm:w-auto" (click)="openCreate()">+ Tạo buổi học</button>

<!-- routerLink -->
@if (auth.isAdmin()) {
  <a routerLink="/admin/create-course" appFloatingCreate="Tạo khóa học" class="btn-primary w-full text-center sm:w-auto">+ Tạo khóa học</a>
}
```

Nếu nút gốc nằm trong `@if` theo quyền (vd chỉ Admin) thì nút tròn cũng tự có/không theo, không cần xử lý thêm.

## Hành vi có sẵn (không cần tự làm)
- Theo dõi bằng `IntersectionObserver`, trừ 56px topbar cố định.
- Nút tròn gắn vào `document.body`, `z-index: 40` — nằm dưới modal (`z-[100]`), popup xác nhận và chat box (`z-50`).
- Trang có nút chat nổi của học viên (`app-chat-box` đang hiển thị) → nút tròn tự đẩy lên cao để không đè.
- Tự gỡ khi rời trang hoặc khi nút gốc bị `@if` gỡ khỏi DOM; tôn trọng `prefers-reduced-motion`.

## Tự kiểm tra trước khi báo xong
- [ ] Nút tạo chính ở đầu trang mới đã có `appFloatingCreate="..."` và component đã import `FloatingCreateDirective`.
- [ ] Nhãn rõ nghĩa, không có dấu "+".
- [ ] Không gắn cho nút trong form / empty state / modal.
- [ ] `npx ng build` chạy thành công.
