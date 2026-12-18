import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PracticeService } from '../../../services/practice.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { AdminPracticeSubmissionsQuery, PRACTICE_KIND_LABELS, PracticeKind, PracticeSubmission } from '../../../models';
import { PracticeReviewDialogComponent } from './practice-review-dialog/practice-review-dialog.component';

type StatusFilter = NonNullable<AdminPracticeSubmissionsQuery['status']>;

const KINDS = Object.keys(PRACTICE_KIND_LABELS) as PracticeKind[];

/**
 * Admin: bài tập học viên đã nộp (luyện nghe, đọc hiểu, ngữ pháp, bài tập Kanji) của một khóa học — xem bài làm, chấm điểm, nhận xét.
 * Route: admin/practice-submissions/:courseId?kind=listening
 */
@Component({
  selector: 'app-practice-submissions',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe, FormsModule, PracticeReviewDialogComponent],
  templateUrl: './practice-submissions.component.html'
})
export class PracticeSubmissionsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly practiceService = inject(PracticeService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);

  readonly kinds = KINDS;
  readonly kindLabels = PRACTICE_KIND_LABELS;

  courseId = '';
  readonly courseTitle = signal('');
  readonly loading = signal(true);
  readonly items = signal<PracticeSubmission[]>([]);

  // ── Bộ lọc ──
  kind: PracticeKind | '' = '';
  status: StatusFilter = 'pending';
  studentSearch = '';
  /** Lọc theo bài (chọn từ danh sách bài có trong kết quả) */
  readonly exerciseFilter = signal('');

  /** Các bài có trong kết quả hiện tại (để lọc nhanh theo bài) */
  readonly exercises = computed(() => {
    const seen = new Map<string, string>();
    for (const s of this.items()) {
      const key = `${s.kind}:${s.exerciseId}`;
      if (!seen.has(key)) seen.set(key, `${PRACTICE_KIND_LABELS[s.kind]} – ${s.exerciseTitle}`);
    }
    return [...seen].map(([key, label]) => ({ key, label }));
  });

  readonly visible = computed(() => {
    const f = this.exerciseFilter();
    return f ? this.items().filter(s => `${s.kind}:${s.exerciseId}` === f) : this.items();
  });

  readonly pendingCount = computed(() => this.visible().filter(s => !s.reviewedAt).length);

  readonly reviewingId = signal<string | null>(null);

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      void this.router.navigate(['/courses']);
      return;
    }

    const kind = this.route.snapshot.queryParamMap.get('kind');
    if (kind && (KINDS as string[]).includes(kind)) this.kind = kind as PracticeKind;

    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (c) => this.courseTitle.set(c.title),
      error: () => undefined
    });

    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.exerciseFilter.set('');
    this.practiceService.listPracticeSubmissionsAdmin(this.courseId, {
      kind: this.kind,
      status: this.status,
      studentSearch: this.studentSearch
    }).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Không tải được danh sách bài nộp.');
        this.loading.set(false);
      }
    });
  }

  clearFilters(): void {
    this.kind = '';
    this.status = 'all';
    this.studentSearch = '';
    this.search();
  }

  openReview(s: PracticeSubmission): void {
    this.reviewingId.set(s.id);
  }

  closeReview(): void {
    this.reviewingId.set(null);
  }

  onReviewed(updated: PracticeSubmission): void {
    this.reviewingId.set(null);
    // Đang lọc "Chưa đánh giá" thì bài vừa chấm rời khỏi danh sách
    this.items.update(list => this.status === 'pending'
      ? list.filter(x => x.id !== updated.id)
      : list.map(x => x.id === updated.id ? updated : x));
  }

  durationText(s: PracticeSubmission): string {
    if (!s.submittedAt) return '';
    const total = Math.max(0, Math.round((new Date(s.submittedAt).getTime() - new Date(s.startedAt).getTime()) / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
}
