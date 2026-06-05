import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { CourseService } from '../../services/course.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { Course, CourseDetail } from '../../models';

@Component({
  selector: 'app-course-list',
  standalone: true,
  imports: [RouterLink, CurrencyPipe],
  template: `
    <div class="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div class="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 class="text-3xl font-bold text-slate-900">Khóa học tiếng Nhật</h1>
          <p class="mt-2 text-slate-500">Khám phá và đăng ký các khóa học phù hợp với bạn</p>
        </div>
        @if (auth.isAdmin()) {
          <a routerLink="/admin/create-course" class="btn-primary">+ Tạo khóa học</a>
        }
      </div>

      @if (loading()) {
        <div class="flex justify-center py-20">
          <div class="h-10 w-10 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600"></div>
        </div>
      } @else if (courses().length === 0) {
        <div class="card py-16 text-center">
          <p class="text-lg text-slate-500">Chưa có khóa học nào.</p>
        </div>
      } @else {
        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (course of courses(); track course.id) {
            <article class="card flex flex-col transition hover:shadow-md">
              <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-2xl">📚</div>
              <h2 class="text-lg font-bold text-slate-900">{{ course.title }}</h2>
              <p class="mt-2 flex-1 text-sm text-slate-500 line-clamp-3">{{ course.description }}</p>
              <div class="mt-4 space-y-1 text-sm text-slate-600">
                <p>👨‍🏫 {{ course.lecturer }}</p>
                <p>⏱️ {{ course.duration }}</p>
                <p>📖 {{ course.lessons.length }} bài học</p>
                <p class="font-semibold text-primary-600">{{ course.price | currency:'VND':'symbol':'1.0-0' }}</p>
              </div>
              <div class="mt-6">
                @if (isEnrolled(course.id)) {
                  <a [routerLink]="['/learning-space', course.id]" class="btn-primary w-full text-center">
                    Vào học
                  </a>
                } @else if (auth.isStudent()) {
                  <button type="button" class="btn-primary w-full" (click)="enroll(course)" [disabled]="enrollingId() === course.id">
                    {{ enrollingId() === course.id ? 'Đang đăng ký...' : 'Đăng ký học' }}
                  </button>
                } @else if (!auth.isLoggedIn()) {
                  <a routerLink="/login" class="btn-secondary w-full text-center">Đăng nhập để đăng ký</a>
                }
              </div>
            </article>
          }
        </div>
      }
    </div>
  `
})
export class CourseListComponent implements OnInit {
  private readonly courseService = inject(CourseService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  courses = signal<Course[]>([]);
  enrolledIds = signal<Set<string>>(new Set());
  loading = signal(true);
  enrollingId = signal<string | null>(null);

  ngOnInit(): void {
    this.loadCourses();
    if (this.auth.isLoggedIn() && this.auth.userId()) {
      this.loadEnrolled();
    }
  }

  loadCourses(): void {
    this.courseService.getCourses().subscribe({
      next: (data) => {
        this.courses.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách khóa học.');
        this.loading.set(false);
      }
    });
  }

  loadEnrolled(): void {
    const userId = this.auth.userId();
    if (!userId) return;

    this.courseService.getMyCourses(userId).subscribe({
      next: (data: CourseDetail[]) => {
        this.enrolledIds.set(new Set(data.map(c => c.id)));
      }
    });
  }

  isEnrolled(courseId: string): boolean {
    return this.enrolledIds().has(courseId) || this.auth.isAdmin();
  }

  enroll(course: Course): void {
    this.enrollingId.set(course.id);
    this.courseService.enroll(course.id).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.enrolledIds.update(set => new Set([...set, course.id]));
        this.enrollingId.set(null);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Đăng ký thất bại.');
        this.enrollingId.set(null);
      }
    });
  }
}
