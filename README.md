# GoJapan Frontend

Angular 19 Standalone Components + Tailwind CSS

## Yêu cầu

- Node.js 18+
- npm

## Cài đặt & Chạy

```bash
cd "UI Angular/GoJapanUI"
npm install
npm start
```

Ứng dụng chạy tại: http://localhost:4200

## Cấu trúc thư mục

```
src/app/
├── components/
│   ├── admin/create-course/   # Admin tạo khóa học
│   ├── course-list/           # Danh sách khóa học
│   ├── dashboard/             # Dashboard học viên
│   ├── learning-space/        # Không gian học tập
│   ├── login/                 # Đăng nhập
│   ├── register/              # Đăng ký
│   └── shared/                # Navbar, Toast
├── guards/                    # AuthGuard, RoleGuard
├── interceptors/              # JWT Interceptor
├── models/                    # TypeScript interfaces
└── services/                  # Auth, Course, Toast
```

## Routes

| Path | Guard | Mô tả |
|------|-------|-------|
| /courses | - | Danh sách khóa học |
| /login | - | Đăng nhập |
| /register | - | Đăng ký |
| /dashboard | Auth + Student | Khóa học đã đăng ký |
| /learning-space/:id | Auth | Học bài |
| /admin/create-course | Auth + Admin | Tạo khóa học |
