import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CoursePriceComponent } from '../shared/course-price/course-price.component';
import { forkJoin } from 'rxjs';
import { CourseService } from '../../services/course.service';
import { ProgressService } from '../../services/progress.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { CourseDetail, LearningProgress } from '../../models';

@Component({
  selector: 'app-course-overview',
  standalone: true,
  imports: [RouterLink, CoursePriceComponent],
  templateUrl: './course-overview.component.html',
  styleUrls: ['./course-overview.component.css']
})
export class CourseOverviewComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly courseService = inject(CourseService);
  private readonly progressService = inject(ProgressService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  course = signal<CourseDetail | null>(null);
  progress = signal<LearningProgress | null>(null);
  loading = signal(true);
  forbidden = signal(false);

  /** Nút "Tiếp tục học" khi đã có tiến độ > 0%, ngược lại "Bắt đầu học". */
  studyButtonLabel = () =>
    (this.progress()?.progressPercentage ?? 0) > 0 ? 'Tiếp tục học' : 'Bắt đầu học';

  ngOnInit(): void {
    const courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!courseId) return;

    forkJoin({
      course: this.courseService.getCourseDetail(courseId),
      progress: this.progressService.getProgress(courseId)
    }).subscribe({
      next: ({ course, progress }) => {
        this.course.set(course);
        this.progress.set(progress);
        this.loading.set(false);
      },
      error: (err) => {
        if (err.status === 403) this.forbidden.set(true);
        else this.toast.error('Không thể tải thông tin khóa học.');
        this.loading.set(false);
      }
    });
  }

  /** Điều hướng thẳng vào bài học đang dở (CurrentLessonId). */
  enterLearning(): void {
    const courseId = this.course()?.courseId;
    const lessonId = this.progress()?.currentLessonId;
    if (!courseId) return;

    this.router.navigate(['/learning-space', courseId], {
      queryParams: lessonId ? { lessonId } : undefined
    });
  }
}
