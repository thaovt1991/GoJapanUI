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
  templateUrl: './course-list.component.html',
  styleUrls: ['./course-list.component.css']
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
        this.enrolledIds.set(new Set(data.map(c => c.courseId)));
      }
    });
  }

  isEnrolled(courseId: string): boolean {
    return this.enrolledIds().has(courseId) || this.auth.isAdmin();
  }

  enroll(course: Course): void {
    this.enrollingId.set(course.courseId);
    this.courseService.enroll(course.courseId).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.enrolledIds.update(set => new Set([...set, course.courseId]));
        this.enrollingId.set(null);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Đăng ký thất bại.');
        this.enrollingId.set(null);
      }
    });
  }
}
