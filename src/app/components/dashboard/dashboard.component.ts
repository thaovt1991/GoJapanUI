import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { CourseService } from '../../services/course.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { CourseDetail } from '../../models';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, CurrencyPipe],
  template: `
    <div class="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div class="mb-8">
        <h1 class="text-3xl font-bold text-slate-900">Dashboard học viên</h1>
        <p class="mt-2 text-slate-500">Các khóa học bạn đã đăng ký</p>
      </div>

      @if (loading()) {
        <div class="flex justify-center py-20">
          <div class="h-10 w-10 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600"></div>
        </div>
      } @else if (courses().length === 0) {
        <div class="card py-16 text-center">
          <p class="text-lg text-slate-500">Bạn chưa đăng ký khóa học nào.</p>
          <a routerLink="/courses" class="btn-primary mt-4 inline-flex">Khám phá khóa học</a>
        </div>
      } @else {
        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (course of courses(); track course.id) {
            <article class="card flex flex-col">
              <h2 class="text-lg font-bold text-slate-900">{{ course.title }}</h2>
              <p class="mt-2 flex-1 text-sm text-slate-500">{{ course.description }}</p>
              <div class="mt-4 text-sm text-slate-600">
                <p>👨‍🏫 {{ course.lecturer }}</p>
                <p>📖 {{ course.lessons.length }} bài học</p>
                <p class="font-semibold text-primary-600">{{ course.price | currency:'VND':'symbol':'1.0-0' }}</p>
              </div>
              <a [routerLink]="['/learning-space', course.id]" class="btn-primary mt-6 w-full text-center">
                Tiếp tục học
              </a>
            </article>
          }
        </div>
      }
    </div>
  `
})
export class DashboardComponent implements OnInit {
  private readonly courseService = inject(CourseService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  courses = signal<CourseDetail[]>([]);
  loading = signal(true);

  ngOnInit(): void {
    const userId = this.auth.userId();
    if (!userId) return;

    this.courseService.getMyCourses(userId).subscribe({
      next: (data) => {
        this.courses.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải khóa học của bạn.');
        this.loading.set(false);
      }
    });
  }
}
