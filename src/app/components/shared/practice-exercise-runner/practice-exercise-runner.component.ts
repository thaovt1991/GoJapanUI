import { Component, computed, effect, inject, input, OnDestroy, output, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { PracticeService } from '../../../services/practice.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { PracticeFocus } from '../../../services/practice-focus.service';
import { PracticeKind, PracticeQuestion, PracticeStart, PracticeSubmission, PracticeSubmissionDetail } from '../../../models';

/** Bài tập cần cho việc làm bài (luyện nghe / đọc hiểu / ngữ pháp / bài tập Kanji đều có các trường này). */
export interface PracticeExerciseInfo {
  id: string;
  title: string;
  timeLimitMinutes: number;
  questions: PracticeQuestion[];
}

type Phase = 'idle' | 'starting' | 'doing' | 'submitting' | 'result';

/** Chờ sau lần chọn đáp án cuối rồi mới lưu nháp lên server */
const DRAFT_DEBOUNCE_MS = 1200;
/** Còn ít hơn số giây này thì đồng hồ chuyển đỏ */
const WARN_SECONDS = 60;

/**
 * Khối bài tập dùng chung: Bắt đầu làm bài → đồng hồ đếm ngược (nếu bài có giới hạn) → Nộp bài / hết giờ tự nộp
 * → xem điểm, đáp án, giải thích, nhận xét của giáo viên. Trong lúc làm không hiện đúng / sai.
 * Trang cha truyền danh sách lượt làm của học viên với bài này (`submissions`) và tải lại khi nhận `changed`.
 */
@Component({
  selector: 'app-practice-exercise-runner',
  standalone: true,
  imports: [DatePipe, DecimalPipe, NgTemplateOutlet],
  templateUrl: './practice-exercise-runner.component.html'
})
export class PracticeExerciseRunnerComponent implements OnDestroy {
  private readonly practiceService = inject(PracticeService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly courseId = input.required<string>();
  readonly kind = input.required<PracticeKind>();
  readonly exercise = input.required<PracticeExerciseInfo>();
  /** Các lượt làm bài này của học viên, mới nhất trước */
  readonly submissions = input<PracticeSubmission[]>([]);
  /** Tiêu đề khối, vd "Câu hỏi" / "Bài tập" */
  readonly heading = input('Bài tập');
  /** Mở sẵn kết quả lượt nộp (từ thông báo "giáo viên đã nhận xét") — mỗi lần bấm thông báo là object mới */
  readonly openRequest = input<PracticeFocus | null>(null);

  /** Đã bắt đầu / nộp bài → trang cha tải lại danh sách lượt làm */
  readonly changed = output<void>();
  /** Kết quả đang xem (null khi làm lại / đổi bài) — luyện nghe dùng để hiện lời thoại sau khi nộp */
  readonly resultChange = output<PracticeSubmissionDetail | null>();

  readonly phase = signal<Phase>('idle');
  readonly session = signal<PracticeStart | null>(null);
  /** questionId → optionId đang chọn */
  readonly answers = signal<Record<string, string>>({});
  readonly result = signal<PracticeSubmissionDetail | null>(null);
  readonly loadingResultId = signal<string | null>(null);

  /** Giây còn lại, -1 = không giới hạn */
  readonly remaining = signal(-1);
  readonly timeWarning = computed(() => this.remaining() >= 0 && this.remaining() <= WARN_SECONDS);
  readonly timeText = computed(() => formatSeconds(this.remaining()));

  readonly answeredCount = computed(() => Object.keys(this.answers()).length);
  readonly totalQuestions = computed(() => this.exercise().questions.length);

  readonly submitted = computed(() => this.submissions().filter(s => s.submittedAt));
  readonly inProgress = computed(() => this.submissions().find(s => !s.submittedAt) ?? null);

  /** Đáp án đúng / giải thích của kết quả đang xem, theo questionId */
  readonly resultQuestions = computed(() => new Map((this.result()?.questions ?? []).map(q => [q.questionId, q])));
  readonly resultAnswers = computed(() => new Map((this.result()?.submission.answers ?? []).map(a => [a.questionId, a])));

  private timerId: ReturnType<typeof setInterval> | null = null;
  private draftTimer: ReturnType<typeof setTimeout> | null = null;
  private draftDirty = false;
  /** Mốc hết giờ theo đồng hồ máy học viên (tính từ remainingSeconds của server để tránh lệch giờ máy) */
  private deadlineMs = 0;

  /** Đổi bài → lưu nháp bài cũ, về trạng thái ban đầu */
  private readonly resetEffect = effect(() => {
    this.exercise().id;
    untracked(() => this.reset());
  });

  /** Đặt sau resetEffect: đổi bài thì reset trước rồi mới mở kết quả được yêu cầu */
  private readonly openEffect = effect(() => {
    const req = this.openRequest();
    const exerciseId = this.exercise().id;
    if (!req || req.exerciseId !== exerciseId) return;
    const id = req.submissionId;
    untracked(() => {
      // Đang làm bài thì không chen ngang
      if (this.phase() === 'doing' || this.phase() === 'submitting' || this.phase() === 'starting') return;
      // Mở lại để lấy nhận xét mới nhất kể cả khi đang xem đúng lượt này
      this.result.set(null);
      this.viewResult(id);
    });
  });

  ngOnDestroy(): void {
    this.flushDraft();
    this.stopTimer();
  }

  private reset(): void {
    this.flushDraft();
    this.stopTimer();
    this.phase.set('idle');
    this.session.set(null);
    this.answers.set({});
    this.remaining.set(-1);
    this.setResult(null);
  }

  // ── Bắt đầu ──

  start(): void {
    if (this.phase() === 'starting' || this.phase() === 'doing') return;
    const exerciseId = this.exercise().id;
    this.phase.set('starting');
    this.setResult(null);

    this.practiceService.startPractice(this.courseId(), this.kind(), exerciseId).subscribe({
      next: (s) => {
        if (exerciseId !== this.exercise().id) return;
        this.session.set(s);
        this.answers.set(Object.fromEntries(s.answers.filter(a => a.selectedOptionId).map(a => [a.questionId, a.selectedOptionId])));
        this.phase.set('doing');
        if (s.remainingSeconds >= 0) {
          this.deadlineMs = Date.now() + s.remainingSeconds * 1000;
          this.startTimer();
        } else {
          this.remaining.set(-1);
        }
        this.changed.emit();
      },
      error: (err) => {
        this.phase.set('idle');
        this.toast.error(err.error?.message ?? 'Không bắt đầu được bài tập.');
      }
    });
  }

  private startTimer(): void {
    this.stopTimer();
    const tick = () => {
      const left = Math.max(0, Math.ceil((this.deadlineMs - Date.now()) / 1000));
      this.remaining.set(left);
      if (left <= 0) {
        this.stopTimer();
        void this.submit(true);
      }
    };
    tick();
    this.timerId = setInterval(tick, 1000);
  }

  private stopTimer(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  // ── Làm bài ──

  pick(questionId: string, optionId: string): void {
    if (this.phase() !== 'doing') return;
    this.answers.update(a => ({ ...a, [questionId]: optionId }));
    this.scheduleDraft();
  }

  isPicked(questionId: string, optionId: string): boolean {
    return this.answers()[questionId] === optionId;
  }

  private scheduleDraft(): void {
    this.draftDirty = true;
    if (this.draftTimer) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.flushDraft(), DRAFT_DEBOUNCE_MS);
  }

  /** Lưu nháp để hết giờ mà chưa bấm nộp (tắt trang, mất mạng) vẫn được chấm theo câu đã chọn */
  private flushDraft(): void {
    if (this.draftTimer) {
      clearTimeout(this.draftTimer);
      this.draftTimer = null;
    }
    const s = this.session();
    if (!this.draftDirty || !s || this.phase() !== 'doing') return;
    this.draftDirty = false;
    this.practiceService.savePracticeDraft(this.courseId(), s.submissionId, this.answerItems()).subscribe({ error: () => undefined });
  }

  private answerItems() {
    return Object.entries(this.answers()).map(([questionId, selectedOptionId]) => ({ questionId, selectedOptionId }));
  }

  // ── Nộp bài ──

  async submit(auto = false): Promise<void> {
    const s = this.session();
    if (!s || this.phase() !== 'doing') return;

    if (!auto) {
      const missing = this.totalQuestions() - this.answeredCount();
      const ok = await this.confirmDialog.confirm({
        title: 'Nộp bài',
        message: missing > 0
          ? `Bạn còn ${missing} câu chưa trả lời. Nộp bài bây giờ? Sau khi nộp sẽ xem được đáp án, không sửa được nữa.`
          : 'Nộp bài bây giờ? Sau khi nộp sẽ xem được đáp án, không sửa được nữa.',
        confirmText: 'Nộp bài',
        cancelText: 'Làm tiếp',
        danger: false
      });
      // Trong lúc hỏi có thể đã hết giờ và tự nộp
      if (!ok || this.phase() !== 'doing' || this.session() !== s) return;
    }

    this.stopTimer();
    if (this.draftTimer) clearTimeout(this.draftTimer);
    this.draftDirty = false;
    this.phase.set('submitting');

    this.practiceService.submitPractice(this.courseId(), s.submissionId, this.answerItems()).subscribe({
      next: (detail) => {
        if (this.session() !== s) return;
        this.phase.set('result');
        this.setResult(detail);
        if (auto || detail.submission.autoSubmitted) this.toast.show('Hết giờ làm bài — bài đã được tự động nộp.');
        else this.toast.success('Đã nộp bài.');
        this.changed.emit();
      },
      error: (err) => {
        if (this.session() !== s) return;
        this.toast.error(err.error?.message ?? 'Nộp bài thất bại, thử lại.');
        if (this.remaining() === 0) {
          // Hết giờ mà nộp lỗi (mất mạng): server sẽ tự chấm theo bản nháp — xem lại ở danh sách lượt làm
          this.phase.set('idle');
          this.changed.emit();
        } else {
          this.phase.set('doing');
          if (this.remaining() > 0) this.startTimer();
        }
      }
    });
  }

  // ── Xem kết quả ──

  viewResult(submissionId: string): void {
    if (this.phase() === 'doing' || this.phase() === 'submitting') return;
    if (this.result()?.submission.id === submissionId) return;
    const exerciseId = this.exercise().id;
    this.loadingResultId.set(submissionId);
    this.practiceService.getMyPracticeSubmission(this.courseId(), submissionId).subscribe({
      next: (detail) => {
        this.loadingResultId.set(null);
        if (exerciseId !== this.exercise().id) return;
        this.phase.set('result');
        this.setResult(detail);
      },
      error: (err) => {
        this.loadingResultId.set(null);
        this.toast.error(err.error?.message ?? 'Không tải được kết quả.');
      }
    });
  }

  closeResult(): void {
    this.phase.set('idle');
    this.setResult(null);
  }

  private setResult(detail: PracticeSubmissionDetail | null): void {
    this.result.set(detail);
    this.resultChange.emit(detail);
  }

  // ── Hiển thị ──

  optionLabel(index: number): string {
    return String.fromCharCode(65 + index);
  }

  /** Trạng thái một đáp án trong kết quả: correct (đáp án đúng), wrong (chọn sai), none */
  optionState(questionId: string, optionId: string): 'correct' | 'wrong' | 'none' {
    const q = this.resultQuestions().get(questionId);
    if (q?.correctOptionId === optionId) return 'correct';
    if (this.resultAnswers().get(questionId)?.selectedOptionId === optionId) return 'wrong';
    return 'none';
  }

  answerOf(questionId: string) {
    return this.resultAnswers().get(questionId) ?? null;
  }

  explanationOf(questionId: string): string {
    return this.resultQuestions().get(questionId)?.explanation ?? '';
  }

  durationText(s: PracticeSubmission): string {
    if (!s.submittedAt) return '';
    const seconds = Math.max(0, Math.round((new Date(s.submittedAt).getTime() - new Date(s.startedAt).getTime()) / 1000));
    return formatSeconds(seconds);
  }
}

function formatSeconds(total: number): string {
  if (total < 0) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`;
}
