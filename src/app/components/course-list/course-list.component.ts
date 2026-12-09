import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CoursePriceComponent } from '../shared/course-price/course-price.component';
import { forkJoin, Subscription } from 'rxjs';
import { CourseService } from '../../services/course.service';
import { ProgressService } from '../../services/progress.service';
import { RegistrationService } from '../../services/registration.service';
import { ChatService } from '../../services/chat.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { Course, CourseDetail, LearningProgress, StudentNotification } from '../../models';

import { FloatingCreateDirective } from '../../directives/floating-create.directive';
@Component({
  selector: 'app-course-list',
  standalone: true,
  imports: [RouterLink, CoursePriceComponent, FloatingCreateDirective],
  templateUrl: './course-list.component.html',
  styleUrls: ['./course-list.component.css']
})
export class CourseListComponent implements OnInit, OnDestroy {
  private readonly courseService = inject(CourseService);
  private readonly progressService = inject(ProgressService);
  private readonly registrationService = inject(RegistrationService);
  private readonly chat = inject(ChatService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  courses = signal<Course[]>([]);
  enrolledIds = signal<Set<string>>(new Set());
  /** courseId → Pending | Approved | Rejected */
  registrationMap = signal<Map<string, string>>(new Map());
  progressMap = signal<Map<string, LearningProgress>>(new Map());
  loading = signal(true);
  joiningId = signal<string | null>(null);
  togglingId = signal<string | null>(null);

  private notiSub?: Subscription;

  getProgress(courseId: string): LearningProgress | undefined {
    return this.progressMap().get(courseId);
  }

  registrationStatus(courseId: string): string | undefined {
    return this.registrationMap().get(courseId);
  }

  isPending(courseId: string): boolean {
    return this.registrationStatus(courseId) === 'Pending';
  }

  isRejected(courseId: string): boolean {
    return this.registrationStatus(courseId) === 'Rejected';
  }

  studyLabel(courseId: string): string {
    const prog = this.getProgress(courseId);
    return (prog?.progressPercentage ?? 0) > 0 ? 'Tiếp tục học' : 'Vào học ngay';
  }

  ngOnInit(): void {
    this.loadCourses();
    if (this.auth.isLoggedIn() && this.auth.userId()) {
      this.loadStudentData();
    }

    if (this.auth.isStudent()) {
      this.notiSub = this.chat.studentNotifications$.subscribe(n => this.handleRegistrationUpdate(n));
    }
  }

  ngOnDestroy(): void {
    this.notiSub?.unsubscribe();
  }

  /** Cập nhật UI real-time khi Admin duyệt/từ chối đơn. */
  private handleRegistrationUpdate(n: StudentNotification): void {
    if (n.type !== 'Registration_Update' || !n.courseId) return;

    this.registrationMap.update(map => {
      const next = new Map(map);
      next.set(n.courseId!, n.isApproved ? 'Approved' : 'Rejected');
      return next;
    });

    if (n.isApproved) {
      this.enrolledIds.update(set => new Set([...set, n.courseId!]));
      this.loadStudentData();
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

  private loadStudentData(): void {
    const userId = this.auth.userId();
    if (!userId) return;

    forkJoin({
      enrolled: this.courseService.getMyCourses(userId),
      registrations: this.registrationService.getMyRegistrations()
    }).subscribe({
      next: ({ enrolled, registrations }) => {
        this.enrolledIds.set(new Set(enrolled.map(c => c.courseId)));

        const regMap = new Map<string, string>();
        registrations.forEach(r => regMap.set(r.courseId, r.status));
        this.registrationMap.set(regMap);

        if (enrolled.length === 0) return;

        forkJoin(enrolled.map(c => this.progressService.getProgress(c.courseId))).subscribe({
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

  enterLearning(courseId: string): void {
    const lessonId = this.getProgress(courseId)?.currentLessonId;
    this.router.navigate(['/learning-space', courseId], {
      queryParams: lessonId ? { lessonId } : undefined
    });
  }

  /** Gửi đơn đăng ký chờ Admin phê duyệt. */
  joinCourse(course: Course): void {
    this.joiningId.set(course.courseId);
    this.registrationService.joinCourse(course.courseId).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.registrationMap.update(map => {
          const next = new Map(map);
          next.set(course.courseId, 'Pending');
          return next;
        });
        this.joiningId.set(null);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Gửi đơn đăng ký thất bại.');
        this.joiningId.set(null);
      }
    });
  }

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
