import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PracticeService } from '../../../../services/practice.service';
import { ToastService } from '../../../../services/toast.service';
import { ConfirmDialogService } from '../../../../services/confirm-dialog.service';
import { PRACTICE_KIND_LABELS, PracticeSubmission, PracticeSubmissionDetail } from '../../../../models';

const MAX_COMMENT = 5000;

/** Số popup đang mở — popup cũ có thể hủy SAU khi popup mới đã khóa cuộn trang. */
let openDialogs = 0;

/**
 * Popup giáo viên xem bài tập học viên đã nộp và đánh giá (điểm chấm lại + nhận xét) — skill large-form-dialog:
 * header + footer cố định, chỉ thân cuộn; mobile toàn màn hình; Esc / ✕ / Hủy / bấm nền đều qua requestClose().
 */
@Component({
  selector: 'app-practice-review-dialog',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule],
  templateUrl: './practice-review-dialog.component.html'
})
export class PracticeReviewDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly practiceService = inject(PracticeService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  @Input({ required: true }) courseId!: string;
  @Input({ required: true }) submissionId!: string;
  @Output() saved = new EventEmitter<PracticeSubmission>();
  /** Không đặt tên `close` / `cancel` (trùng sự kiện DOM gốc). */
  @Output() closed = new EventEmitter<void>();

  @ViewChild('body') private body?: ElementRef<HTMLElement>;
  @ViewChild('commentInput') private commentInput?: ElementRef<HTMLTextAreaElement>;

  readonly kindLabels = PRACTICE_KIND_LABELS;
  readonly maxComment = MAX_COMMENT;

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly detail = signal<PracticeSubmissionDetail | null>(null);
  readonly saving = signal(false);

  /** Rỗng = giữ điểm tự chấm */
  teacherScore: number | null = null;
  teacherComment = '';
  scoreError: string | null = null;

  private snapshot = '';
  private pointerDownOnBackdrop = false;
  private closing = false;

  ngOnInit(): void {
    openDialogs++;
    document.body.classList.add('overflow-hidden');

    this.practiceService.getPracticeSubmissionAdmin(this.courseId, this.submissionId).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.teacherScore = d.submission.teacherScore;
        this.teacherComment = d.submission.teacherComment;
        this.snapshot = this.formState();
        this.loading.set(false);
        setTimeout(() => this.commentInput?.nativeElement.focus({ preventScroll: true }));
      },
      error: (err) => {
        this.loadError.set(err.error?.message ?? 'Không tải được bài nộp.');
        this.loading.set(false);
      }
    });
  }

  ngAfterViewInit(): void {
    this.body?.nativeElement.scrollTo({ top: 0 });
  }

  ngOnDestroy(): void {
    openDialogs = Math.max(0, openDialogs - 1);
    if (openDialogs === 0) document.body.classList.remove('overflow-hidden');
  }

  private formState(): string {
    return JSON.stringify([this.teacherScore ?? null, this.teacherComment.trim()]);
  }

  // ── Đóng popup ──

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    void this.requestClose();
  }

  onBackdropPointerDown(event: Event): void {
    this.pointerDownOnBackdrop = event.target === event.currentTarget;
  }

  onBackdropClick(event: Event): void {
    if (this.pointerDownOnBackdrop && event.target === event.currentTarget) void this.requestClose();
    this.pointerDownOnBackdrop = false;
  }

  async requestClose(): Promise<void> {
    if (this.closing || this.saving()) return;
    if (this.detail() && this.formState() !== this.snapshot) {
      this.closing = true;
      const ok = await this.confirmDialog.confirm({
        title: 'Bỏ đánh giá đang nhập',
        message: 'Bỏ điểm / nhận xét vừa nhập? Bài nộp sẽ giữ như trước khi mở popup.',
        confirmText: 'Bỏ thay đổi',
        cancelText: 'Tiếp tục sửa'
      });
      this.closing = false;
      if (!ok) return;
    }
    this.closed.emit();
  }

  // ── Hiển thị ──

  optionLabel(index: number): string {
    return String.fromCharCode(65 + index);
  }

  answerOf(questionId: string) {
    return this.detail()?.submission.answers.find(a => a.questionId === questionId) ?? null;
  }

  durationText(s: PracticeSubmission): string {
    if (!s.submittedAt) return '';
    const total = Math.max(0, Math.round((new Date(s.submittedAt).getTime() - new Date(s.startedAt).getTime()) / 1000));
    const m = Math.floor(total / 60);
    return `${m} phút ${total % 60} giây`;
  }

  // ── Lưu ──

  private validateScore(): string | null {
    const v = this.teacherScore;
    if (v === null || (v as unknown) === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 10) return 'Điểm phải từ 0 đến 10 (để trống = dùng điểm tự chấm).';
    return null;
  }

  submit(): void {
    if (this.saving() || !this.detail()) return;
    // Độ dài nhận xét đã chặn bằng maxlength của ô nhập
    this.scoreError = this.validateScore();
    if (this.scoreError) {
      setTimeout(() => {
        const target = this.body?.nativeElement.querySelector<HTMLElement>('.field-error');
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (target?.matches('input, textarea')) target.focus({ preventScroll: true });
      });
      return;
    }

    const raw = this.teacherScore;
    const score = raw === null || (raw as unknown) === '' ? null : Math.round(Number(raw) * 10) / 10;
    this.saving.set(true);
    this.practiceService.reviewPracticeSubmission(this.courseId, this.submissionId, {
      teacherScore: score,
      teacherComment: this.teacherComment.trim()
    }).subscribe({
      next: (s) => {
        this.saving.set(false);
        this.toast.success('Đã lưu đánh giá.');
        this.saved.emit(s);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? 'Lưu đánh giá thất bại.');
      }
    });
  }
}
