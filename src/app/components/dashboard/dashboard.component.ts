import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { forkJoin } from 'rxjs';
import { CourseService } from '../../services/course.service';
import { ProgressService } from '../../services/progress.service';
import { UserService } from '../../services/user.service';
import { LiveSessionService } from '../../services/live-session.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { Course, LearningProgress, StudentLiveSession, UserProfile } from '../../models';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit {
  private readonly courseService = inject(CourseService);
  private readonly progressService = inject(ProgressService);
  private readonly userService = inject(UserService);
  private readonly liveService = inject(LiveSessionService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  profile = signal<UserProfile | null>(null);
  courses = signal<Course[]>([]);
  /** Map courseId → tiến độ học tập */
  progressMap = signal<Map<string, LearningProgress>>(new Map());
  loading = signal(true);
  /** Các buổi live đã đăng ký sắp diễn ra */
  upcomingLive = signal<StudentLiveSession[]>([]);

  /** Khóa học đang học (tra trong danh sách đã tải theo currentCourseId) — dùng để lấy ảnh đại diện */
  currentCourse = computed(() => {
    const id = this.profile()?.currentCourseId;
    return id ? this.courses().find(c => c.courseId === id) ?? null : null;
  });

  /** Tiến độ của khóa đang học — hiển thị trên thẻ "Tiếp tục học" */
  currentProgress = computed(() => {
    const id = this.profile()?.currentCourseId;
    return id ? this.progressMap().get(id) ?? null : null;
  });

  /** Bật/tắt khối thông tin cá nhân (ngày sinh, giới tính) ở dải chào */
  showProfile = signal(false);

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

    this.liveService.myUpcoming(3).subscribe({
      next: list => this.upcomingLive.set(list),
      error: () => undefined
    });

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
