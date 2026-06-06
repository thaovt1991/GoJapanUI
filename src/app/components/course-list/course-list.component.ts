import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { forkJoin } from 'rxjs';
import { CourseService } from '../../services/course.service';
import { ProgressService } from '../../services/progress.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { Course, CourseDetail, LearningProgress } from '../../models';

@Component({
  selector: 'app-course-list',
  standalone: true,
  imports: [RouterLink, CurrencyPipe],
  templateUrl: './course-list.component.html',
  styleUrls: ['./course-list.component.css']
})
export class CourseListComponent implements OnInit {
  private readonly courseService = inject(CourseService);
  private readonly progressService = inject(ProgressService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  courses = signal<Course[]>([]);
  enrolledIds = signal<Set<string>>(new Set());
  progressMap = signal<Map<string, LearningProgress>>(new Map());
  loading = signal(true);
  enrollingId = signal<string | null>(null);
  togglingId = signal<string | null>(null);

  getProgress(courseId: string): LearningProgress | undefined {
    return this.progressMap().get(courseId);
  }

  studyLabel(courseId: string): string {
    const prog = this.getProgress(courseId);
    return (prog?.progressPercentage ?? 0) > 0 ? 'Tiếp tục học' : 'Bắt đầu học';
  }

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
        const ids = new Set(data.map(c => c.courseId));
        this.enrolledIds.set(ids);

        if (data.length === 0) return;

        forkJoin(data.map(c => this.progressService.getProgress(c.courseId))).subscribe({
          next: (progresses) => {
            const map = new Map<string, LearningProgress>();
            progresses.forEach(p => map.set(p.courseId, p));
            this.progressMap.set(map);
          }
        });
      }
    });
  }

  isEnrolled(courseId: string): boolean {
    return this.enrolledIds().has(courseId) || this.auth.isAdmin();
  }

  /** Điều hướng vào học theo CurrentLessonId (bookmark). */
  enterLearning(courseId: string): void {
    const lessonId = this.getProgress(courseId)?.currentLessonId;
    this.router.navigate(['/learning-space', courseId], {
      queryParams: lessonId ? { lessonId } : undefined
    });
  }

  enroll(course: Course): void {
    this.enrollingId.set(course.courseId);
    this.courseService.enroll(course.courseId).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.enrolledIds.update(set => new Set([...set, course.courseId]));
        this.enrollingId.set(null);
        this.loadEnrolled();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Đăng ký thất bại.');
        this.enrollingId.set(null);
      }
    });
  }

  /** Admin bật/tắt ẩn khóa học. */
  toggleVisibility(course: Course): void {
    const nextHidden = !course.isHidden;
    this.togglingId.set(course.courseId);

    this.courseService.setCourseVisibility(course.courseId, nextHidden).subscribe({
      next: (updated) => {
        this.courses.update(list =>
          list.map(c => c.courseId === course.courseId ? { ...c, isHidden: updated.isHidden } : c)
        );
        this.toast.success(updated.isHidden ? 'Đã ẩn khóa học.' : 'Đã hiện khóa học.');
        this.togglingId.set(null);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Không thể cập nhật trạng thái.');
        this.togglingId.set(null);
      }
    });
  }
}
