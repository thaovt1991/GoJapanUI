import { Component, computed, effect, inject, input, OnDestroy, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PracticeService } from '../../../services/practice.service';
import { AuthService } from '../../../services/auth.service';
import { SpeechService } from '../../../services/speech.service';
import { KanjiItem } from '../../../models';
import { loadKnownKanji, saveKnownKanji, shuffle, splitReadings, uniqueGroups } from '../../../utils/practice-progress';
import { StudyArticlePracticeComponent } from '../study-article-practice/study-article-practice.component';
import { PracticeFocusService } from '../../../services/practice-focus.service';

type KanjiMode = 'list' | 'flashcard' | 'quiz';
/** Học chữ (tự luyện) hoặc Bài tập Kanji giáo viên soạn (nộp bài, giáo viên đánh giá) */
type KanjiSection = 'study' | 'exercise';
type QuizKind = 'meaning' | 'reading' | 'character';

interface QuizQuestion {
  kanji: KanjiItem;
  kind: QuizKind;
  prompt: string;
  options: string[];
  answer: string;
}

const QUIZ_LENGTH = 10;

/** Tab "Luyện Kanji" trong trang học: học chữ (danh sách, flashcard, tự kiểm tra) và Bài tập Kanji (nộp bài). */
@Component({
  selector: 'app-kanji-practice',
  standalone: true,
  imports: [FormsModule, StudyArticlePracticeComponent],
  templateUrl: './kanji-practice.component.html'
})
export class KanjiPracticeComponent implements OnDestroy {
  private readonly practiceService = inject(PracticeService);
  private readonly auth = inject(AuthService);
  readonly speech = inject(SpeechService);
  private readonly practiceFocus = inject(PracticeFocusService);

  readonly courseId = input.required<string>();

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<KanjiItem[]>([]);
  readonly mode = signal<KanjiMode>('list');
  readonly section = signal<KanjiSection>('study');

  // ── Lọc ──
  readonly groups = computed(() => uniqueGroups(this.items()));
  readonly groupFilter = signal('');
  readonly onlyUnknown = signal(false);
  readonly filtered = computed(() => {
    const g = this.groupFilter();
    const known = this.known();
    const onlyUnknown = this.onlyUnknown();
    return this.items().filter(k => (!g || k.group === g) && (!onlyUnknown || !known.has(k.id)));
  });

  // ── Đã thuộc (localStorage) ──
  readonly known = signal<Set<string>>(new Set());
  readonly knownCount = computed(() => this.items().filter(k => this.known().has(k.id)).length);
  readonly knownPercent = computed(() => {
    const total = this.items().length;
    return total ? Math.round((this.knownCount() / total) * 100) : 0;
  });

  // ── Chi tiết (popup) ──
  readonly detail = signal<KanjiItem | null>(null);

  // ── Flashcard ──
  readonly deck = signal<KanjiItem[]>([]);
  readonly cardIndex = signal(0);
  readonly flipped = signal(false);
  readonly currentCard = computed(() => this.deck()[this.cardIndex()] ?? null);

  // ── Tự kiểm tra ──
  readonly quiz = signal<QuizQuestion[]>([]);
  readonly quizIndex = signal(0);
  readonly quizPicked = signal<string | null>(null);
  readonly quizCorrect = signal(0);
  readonly quizDone = signal(false);
  readonly currentQuiz = computed(() => this.quiz()[this.quizIndex()] ?? null);
  /** Cần ít nhất 4 chữ để có 4 đáp án khác nhau */
  readonly canQuiz = computed(() => this.filtered().length >= 4);

  /** Thông báo mở bài tập Kanji → chuyển sang mục Bài tập Kanji */
  private readonly focusEffect = effect(() => {
    const f = this.practiceFocus.focus();
    if (f?.kind === 'kanji-exercise' && f.courseId === this.courseId()) untracked(() => this.setSection('exercise'));
  });

  private readonly loadEffect = effect(() => {
    const courseId = this.courseId();
    untracked(() => this.load(courseId));
  });

  /** Đổi bộ lọc → làm mới bộ thẻ / bài kiểm tra cho khớp */
  private readonly filterEffect = effect(() => {
    this.groupFilter();
    this.onlyUnknown();
    untracked(() => {
      if (this.mode() === 'flashcard') this.startFlashcards(false);
      if (this.mode() === 'quiz') this.startQuiz();
    });
  });

  ngOnDestroy(): void {
    this.speech.stop();
  }

  private load(courseId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.known.set(loadKnownKanji(this.auth.userId(), courseId));
    this.practiceService.listKanji(courseId).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.message ?? 'Không thể tải danh sách Kanji.');
        this.loading.set(false);
      }
    });
  }

  setSection(section: KanjiSection): void {
    this.speech.stop();
    this.section.set(section);
  }

  setMode(mode: KanjiMode): void {
    this.speech.stop();
    this.mode.set(mode);
    if (mode === 'flashcard') this.startFlashcards(false);
    if (mode === 'quiz') this.startQuiz();
  }

  // ── Đã thuộc ──

  isKnown(id: string): boolean {
    return this.known().has(id);
  }

  setKnown(id: string, value: boolean): void {
    this.known.update(set => {
      const next = new Set(set);
      if (value) next.add(id); else next.delete(id);
      saveKnownKanji(this.auth.userId(), this.courseId(), next);
      return next;
    });
  }

  // ── Phát âm ──

  /** Đọc chữ Kanji: ưu tiên âm Kun đầu tiên (đọc đơn lẻ tự nhiên hơn), không có thì âm On */
  speakKanji(k: KanjiItem): void {
    const reading = splitReadings(k.kunReading)[0]?.replace(/[.\-（）()]/g, '') || splitReadings(k.onReading)[0] || k.character;
    this.speech.speak(reading, `kanji-${k.id}`);
  }

  speakText(text: string, key: string): void {
    this.speech.speak(text, key);
  }

  // ── Flashcard ──

  startFlashcards(random: boolean): void {
    const list = this.filtered();
    this.deck.set(random ? shuffle(list) : [...list]);
    this.cardIndex.set(0);
    this.flipped.set(false);
  }

  flip(): void {
    this.flipped.update(v => !v);
  }

  moveCard(step: number): void {
    const next = this.cardIndex() + step;
    if (next < 0 || next >= this.deck().length) return;
    this.speech.stop();
    this.cardIndex.set(next);
    this.flipped.set(false);
  }

  /** Đánh dấu thuộc / chưa thuộc rồi sang thẻ tiếp */
  markCard(knownValue: boolean): void {
    const card = this.currentCard();
    if (!card) return;
    this.setKnown(card.id, knownValue);
    if (this.cardIndex() < this.deck().length - 1) this.moveCard(1);
    else this.flipped.set(false);
  }

  // ── Tự kiểm tra ──

  startQuiz(): void {
    const pool = this.filtered();
    this.quizIndex.set(0);
    this.quizPicked.set(null);
    this.quizCorrect.set(0);
    this.quizDone.set(false);
    if (pool.length < 4) {
      this.quiz.set([]);
      return;
    }
    const picked = shuffle(pool).slice(0, Math.min(QUIZ_LENGTH, pool.length));
    this.quiz.set(picked.map(k => buildQuestion(k, pool)));
  }

  pickAnswer(option: string): void {
    const q = this.currentQuiz();
    if (!q || this.quizPicked() !== null) return;
    this.quizPicked.set(option);
    if (option === q.answer) this.quizCorrect.update(n => n + 1);
  }

  nextQuestion(): void {
    if (this.quizIndex() >= this.quiz().length - 1) {
      this.quizDone.set(true);
      return;
    }
    this.quizIndex.update(i => i + 1);
    this.quizPicked.set(null);
  }

  optionLabel(index: number): string {
    return String.fromCharCode(65 + index);
  }
}

/** Tạo câu hỏi: nhìn chữ chọn nghĩa / chọn cách đọc, hoặc nhìn nghĩa chọn chữ. */
function buildQuestion(k: KanjiItem, pool: KanjiItem[]): QuizQuestion {
  const others = shuffle(pool.filter(x => x.id !== k.id));
  const readingOf = (x: KanjiItem) => [x.onReading, x.kunReading].filter(Boolean).join(' · ');
  const meaningOf = (x: KanjiItem) => (x.hanViet ? `${x.hanViet} – ${x.meaning}` : x.meaning);

  const kinds: QuizKind[] = ['meaning', 'character'];
  if (readingOf(k)) kinds.push('reading');
  const kind = kinds[Math.floor(Math.random() * kinds.length)];

  const valueOf = kind === 'meaning' ? meaningOf : kind === 'reading' ? readingOf : (x: KanjiItem) => x.character;
  const answer = valueOf(k);
  const distractors: string[] = [];
  for (const o of others) {
    const v = valueOf(o);
    if (v && v !== answer && !distractors.includes(v)) distractors.push(v);
    if (distractors.length === 3) break;
  }

  const prompt = kind === 'character' ? meaningOf(k) : k.character;
  return { kanji: k, kind, prompt, options: shuffle([answer, ...distractors]), answer };
}
