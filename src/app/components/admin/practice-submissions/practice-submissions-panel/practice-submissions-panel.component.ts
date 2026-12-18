import { Component, computed, inject, Input, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PracticeService } from '../../../../services/practice.service';
import { ToastService } from '../../../../services/toast.service';
import { AdminPracticeSubmissionsQuery, PRACTICE_KIND_LABELS, PracticeKind, PracticeSubmission } from '../../../../models';
import { PracticeReviewDialogComponent } from '../practice-review-dialog/practice-review-dialog.component';

type StatusFilter = NonNullable<AdminPracticeSubmissionsQuery['status']>;

const KINDS = Object.keys(PRACTICE_KIND_LABELS) as PracticeKind[];

/**
 * Bộ lọc + danh sách bài tập học viên đã nộp của một khóa học (luyện nghe, đọc hiểu, ngữ pháp, bài tập Kanji)
 * + popup xem bài làm, chấm điểm, nhận xét.
 * Dùng trong trang "Bài tập đã nộp" và tab "Bài tập" của trang "Lịch sử làm bài".
 */
@Component({
  selector: 'app-practice-submissions-panel',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, PracticeReviewDialogComponent],
  templateUrl: './practice-submissions-panel.component.html'
})
export class PracticeSubmissionsPanelComponent implements OnInit {
  private readonly practiceService = inject(PracticeService);
  private readonly toast = inject(ToastService);

  @Input({ required: true }) courseId!: string;
  /** Loại bài tập lọc sẵn khi mở (vd từ ?kind=listening) */
  @Input() initialKind: PracticeKind | '' = '';

  readonly kinds = KINDS;
  readonly kindLabels = PRACTICE_KIND_LABELS;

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
    if (this.initialKind && (KINDS as string[]).includes(this.initialKind)) this.kind = this.initialKind;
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
