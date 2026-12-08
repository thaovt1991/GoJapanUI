import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CoursePriceComponent } from '../shared/course-price/course-price.component';
import { forkJoin } from 'rxjs';
import { CourseService } from '../../services/course.service';
import { ProgressService } from '../../services/progress.service';
import { UserService } from '../../services/user.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { CourseDetail, LearningProgress, UserProfile } from '../../models';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, CoursePriceComponent, DatePipe],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit {
  private readonly courseService = inject(CourseService);
  private readonly progressService = inject(ProgressService);
  private readonly userService = inject(UserService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  profile = signal<UserProfile | null>(null);
  courses = signal<CourseDetail[]>([]);
  /** Map courseId → tiến độ học tập */
  progressMap = signal<Map<string, LearningProgress>>(new Map());
  loading = signal(true);

  /** Khóa học đang học (tra trong danh sách đã tải theo currentCourseId) — dùng để lấy ảnh đại diện */
  currentCourse = computed(() => {
    const id = this.profile()?.currentCourseId;
    return id ? this.courses().find(c => c.courseId === id) ?? null : null;
  });

  getProgress(courseId: string): LearningProgress | undefined {
    return this.progressMap().get(courseId);
  }

  studyLabel(courseId: string): string {
    const prog = this.getProgress(courseId);
    return (prog?.progressPercentage ?? 0) > 0 ? 'Tiếp tục học' : 'Bắt đầu học';
  }

  ngOnInit(): void {
    const userId = this.auth.userId();
    if (!userId) return;

    this.userService.getProfile(userId).subscribe({
      next: data => this.profile.set(data),
      error: () => this.toast.error('Không thể tải thông tin cá nhân.')
    });

    this.courseService.getMyCourses(userId).subscribe({
      next: (data) => {
        this.courses.set(data);
        if (data.length === 0) {
          this.loading.set(false);
          return;
        }

        // ── Tải tiến độ cho từng khóa học đã đăng ký ──
        forkJoin(
          data.map(c => this.progressService.getProgress(c.courseId))
        ).subscribe({
          next: (progresses) => {
            const map = new Map<string, LearningProgress>();
            progresses.forEach(p => map.set(p.courseId, p));
            this.progressMap.set(map);
            this.loading.set(false);
          },
          error: () => {
            this.loading.set(false);
          }
        });
      },
      error: () => {
        this.toast.error('Không thể tải khóa học của bạn.');
        this.loading.set(false);
      }
    });
  }
}
