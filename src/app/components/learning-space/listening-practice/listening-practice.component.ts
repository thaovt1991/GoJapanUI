import { Component, computed, effect, ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { PracticeService } from '../../../services/practice.service';
import { AuthService } from '../../../services/auth.service';
import { ListeningExercise, ListeningQuestion } from '../../../models';
import { ListeningResult, loadListeningResults, saveListeningResults } from '../../../utils/practice-progress';
import { ImageGalleryComponent } from '../../shared/image-gallery/image-gallery.component';

const SPEEDS = [0.75, 1, 1.25] as const;

/** Tab "Luyện nghe" trong trang học: danh sách bài, trình phát audio / video, lời thoại, câu hỏi tự luyện. */
@Component({
  selector: 'app-listening-practice',
  standalone: true,
  imports: [DatePipe, ImageGalleryComponent],
  templateUrl: './listening-practice.component.html'
})
export class ListeningPracticeComponent {
  private readonly practiceService = inject(PracticeService);
  private readonly auth = inject(AuthService);

  readonly courseId = input.required<string>();

  /** Thẻ <audio> hoặc <video> tùy loại bài — chỉ một thẻ được vẽ tại một thời điểm */
  private readonly player = viewChild<ElementRef<HTMLMediaElement>>('player');

  readonly speeds = SPEEDS;
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<ListeningExercise[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(() => this.items().find(x => x.id === this.selectedId()) ?? null);
  readonly selectedPos = computed(() => this.items().findIndex(x => x.id === this.selectedId()));

  /** Kết quả gần nhất mỗi bài (localStorage) */
  readonly results = signal<Record<string, ListeningResult>>({});

  // ── Trình phát ──
  readonly speed = signal(1);
  readonly loop = signal(false);
  readonly audioError = signal(false);

  // ── Lời thoại ──
  readonly showTranscript = signal(false);
  readonly showTranslation = signal(false);

  // ── Câu hỏi: questionId → optionId đã chọn ──
  readonly answers = signal<Record<string, string>>({});
  readonly answeredCount = computed(() => Object.keys(this.answers()).length);
  readonly correctCount = computed(() => {
    const ex = this.selected();
    const ans = this.answers();
    return ex ? ex.questions.filter(q => ans[q.questionId] === q.correctOptionId).length : 0;
  });
  readonly allAnswered = computed(() => {
    const ex = this.selected();
    return !!ex && ex.questions.length > 0 && this.answeredCount() === ex.questions.length;
  });

  private readonly loadEffect = effect(() => {
    const courseId = this.courseId();
    untracked(() => this.load(courseId));
  });

  /** Đổi bài → reset trạng thái nghe / trả lời */
  private readonly resetEffect = effect(() => {
    this.selectedId();
    untracked(() => {
      this.answers.set({});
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
    this.results.set(loadListeningResults(this.auth.userId(), courseId));
    this.practiceService.listListening(courseId).subscribe({
      next: (list) => {
        this.items.set(list);
        this.selectedId.set(list[0]?.id ?? null);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.message ?? 'Không thể tải bài luyện nghe.');
        this.loading.set(false);
      }
    });
  }

  select(id: string): void {
    if (id === this.selectedId()) return;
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

  // ── Câu hỏi ──

  pick(q: ListeningQuestion, optionId: string): void {
    if (this.answers()[q.questionId]) return;
    this.answers.update(a => ({ ...a, [q.questionId]: optionId }));

    if (this.allAnswered()) this.saveResult();
  }

  pickedOf(q: ListeningQuestion): string | null {
    return this.answers()[q.questionId] ?? null;
  }

  retry(): void {
    this.answers.set({});
  }

  optionLabel(index: number): string {
    return String.fromCharCode(65 + index);
  }

  resultOf(id: string): ListeningResult | null {
    return this.results()[id] ?? null;
  }

  private saveResult(): void {
    const ex = this.selected();
    if (!ex) return;
    const next = {
      ...this.results(),
      [ex.id]: { correct: this.correctCount(), total: ex.questions.length, at: new Date().toISOString() }
    };
    this.results.set(next);
    saveListeningResults(this.auth.userId(), this.courseId(), next);
  }
}
