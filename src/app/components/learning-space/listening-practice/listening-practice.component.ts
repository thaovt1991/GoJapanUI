import { Component, computed, effect, ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { PracticeService } from '../../../services/practice.service';
import { PracticeFocusService } from '../../../services/practice-focus.service';
import { PracticeSubmission, PracticeSubmissionDetail, StudentListeningExercise } from '../../../models';
import { ImageGalleryComponent } from '../../shared/image-gallery/image-gallery.component';
import { PracticeExerciseRunnerComponent } from '../../shared/practice-exercise-runner/practice-exercise-runner.component';

const SPEEDS = [0.75, 1, 1.25] as const;

/**
 * Tab "Luyện nghe" trong trang học: danh sách bài, trình phát audio / video, bài tập có giờ làm + nộp bài.
 * Bài có câu hỏi: lời thoại / bản dịch chỉ xem được sau khi nộp (lấy từ kết quả bài nộp).
 */
@Component({
  selector: 'app-listening-practice',
  standalone: true,
  imports: [DatePipe, DecimalPipe, ImageGalleryComponent, PracticeExerciseRunnerComponent],
  templateUrl: './listening-practice.component.html'
})
export class ListeningPracticeComponent {
  private readonly practiceService = inject(PracticeService);
  private readonly practiceFocus = inject(PracticeFocusService);

  readonly courseId = input.required<string>();

  /** Thẻ <audio> hoặc <video> tùy loại bài — chỉ một thẻ được vẽ tại một thời điểm */
  private readonly player = viewChild<ElementRef<HTMLMediaElement>>('player');

  readonly speeds = SPEEDS;
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<StudentListeningExercise[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(() => this.items().find(x => x.id === this.selectedId()) ?? null);
  readonly selectedPos = computed(() => this.items().findIndex(x => x.id === this.selectedId()));

  /** Các lượt làm bài tập của học viên (mới nhất trước) */
  readonly submissions = signal<PracticeSubmission[]>([]);
  readonly submissionsByExercise = computed(() => {
    const map = new Map<string, PracticeSubmission[]>();
    for (const s of this.submissions()) {
      const list = map.get(s.exerciseId) ?? [];
      list.push(s);
      map.set(s.exerciseId, list);
    }
    return map;
  });

  /** Kết quả bài nộp đang xem — có lời thoại / bản dịch của bài có câu hỏi */
  readonly result = signal<PracticeSubmissionDetail | null>(null);
  /** Lời thoại / bản dịch xem được lúc này: bài không có câu hỏi thì có sẵn, có câu hỏi thì sau khi nộp */
  readonly transcript = computed(() => {
    const ex = this.selected();
    if (!ex) return '';
    if (!ex.questions.length) return ex.transcript;
    const r = this.result();
    return r?.submission.exerciseId === ex.id ? r.transcript : '';
  });
  readonly translation = computed(() => {
    const ex = this.selected();
    if (!ex) return '';
    if (!ex.questions.length) return ex.translation;
    const r = this.result();
    return r?.submission.exerciseId === ex.id ? r.translation : '';
  });

  // ── Trình phát ──
  readonly speed = signal(1);
  readonly loop = signal(false);
  readonly audioError = signal(false);

  // ── Lời thoại ──
  readonly showTranscript = signal(false);
  readonly showTranslation = signal(false);

  /** Bài luyện nghe cần mở sẵn (từ thông báo) */
  private readonly focus = computed(() => {
    const f = this.practiceFocus.focus();
    return f && f.kind === 'listening' && f.courseId === this.courseId() ? f : null;
  });
  readonly openRequest = computed(() => {
    const f = this.focus();
    return f && f.exerciseId === this.selectedId() ? f : null;
  });

  private readonly loadEffect = effect(() => {
    const courseId = this.courseId();
    untracked(() => this.load(courseId));
  });

  /** Có yêu cầu mở bài (thông báo) → chọn bài đó khi danh sách đã tải */
  private readonly focusEffect = effect(() => {
    const f = this.focus();
    const items = this.items();
    if (!f) return;
    untracked(() => {
      if (items.some(x => x.id === f.exerciseId) && f.exerciseId !== this.selectedId()) {
        this.player()?.nativeElement.pause();
        this.selectedId.set(f.exerciseId);
      }
      this.loadSubmissions();
    });
  });

  /** Giáo viên vừa đánh giá (thông báo real-time) → tải lại nhãn "đã nhận xét" */
  private readonly reviewedEffect = effect(() => {
    if (this.practiceFocus.reviewedTick() === 0) return;
    untracked(() => this.loadSubmissions());
  });

  /** Đổi bài → reset trạng thái nghe / trả lời */
  private readonly resetEffect = effect(() => {
    this.selectedId();
    untracked(() => {
      this.result.set(null);
      this.showTranscript.set(false);
      this.showTranslation.set(false);
      this.audioError.set(false);
    });
  });

  /** Áp tốc độ / lặp lại vào thẻ phát (kể cả khi thẻ được tạo lại do đổi bài / đổi loại audio ↔ video) */
  private readonly playerSettingsEffect = effect(() => {
    const el = this.player()?.nativeElement;
    if (!el) return;
    el.playbackRate = this.speed();
    el.loop = this.loop();
  });

  private load(courseId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.submissions.set([]);
    this.practiceService.listListening(courseId).subscribe({
      next: (list) => {
        this.items.set(list);
        const focusId = this.focus()?.exerciseId;
        this.selectedId.set(list.some(x => x.id === focusId) ? focusId! : list[0]?.id ?? null);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.message ?? 'Không thể tải bài luyện nghe.');
        this.loading.set(false);
      }
    });
    this.loadSubmissions();
  }

  loadSubmissions(): void {
    const courseId = this.courseId();
    this.practiceService.myPracticeSubmissions(courseId, 'listening').subscribe({
      next: (list) => {
        if (courseId === this.courseId()) this.submissions.set(list);
      },
      error: () => undefined
    });
  }

  onResultChange(detail: PracticeSubmissionDetail | null): void {
    this.result.set(detail);
    if (!detail) {
      this.showTranscript.set(false);
      this.showTranslation.set(false);
    }
  }

  submissionsOf(id: string): PracticeSubmission[] {
    return this.submissionsByExercise().get(id) ?? [];
  }

  latestOf(id: string): PracticeSubmission | null {
    return this.submissionsOf(id).find(s => s.submittedAt) ?? null;
  }

  isDoing(id: string): boolean {
    return this.submissionsOf(id).some(s => !s.submittedAt);
  }

  select(id: string): void {
    if (id === this.selectedId()) return;
    // Học viên tự chọn bài khác → bỏ yêu cầu mở bài từ thông báo
    if (this.focus()) this.practiceFocus.clear();
    this.player()?.nativeElement.pause();
    this.selectedId.set(id);
  }

  goTo(pos: number): void {
    const item = this.items()[pos];
    if (item) this.select(item.id);
  }

  // ── Trình phát ──

  setSpeed(value: number): void {
    this.speed.set(value);
  }

  /** Tua lại n giây */
  rewind(seconds: number): void {
    const el = this.player()?.nativeElement;
    if (el) el.currentTime = Math.max(0, el.currentTime - seconds);
  }

  onAudioLoaded(): void {
    // Trình duyệt reset playbackRate khi nạp nguồn mới
    const el = this.player()?.nativeElement;
    if (el) el.playbackRate = this.speed();
    this.audioError.set(false);
  }
}
