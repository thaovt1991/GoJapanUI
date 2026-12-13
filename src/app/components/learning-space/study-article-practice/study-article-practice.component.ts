import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { PracticeService } from '../../../services/practice.service';
import { AuthService } from '../../../services/auth.service';
import { ListeningQuestion, StudyArticle, StudyArticleKind } from '../../../models';
import { ListeningResult, loadArticleResults, saveArticleResults } from '../../../utils/practice-progress';
import { STUDY_ARTICLE_KINDS } from '../../../utils/study-article-kinds';
import { LessonContentViewComponent } from '../../shared/lesson-content-view/lesson-content-view.component';

/** Tab "Đọc hiểu" / "Ngữ pháp" trong trang học: danh sách bài, nội dung, câu trắc nghiệm tự luyện. */
@Component({
  selector: 'app-study-article-practice',
  standalone: true,
  imports: [DatePipe, LessonContentViewComponent],
  templateUrl: './study-article-practice.component.html'
})
export class StudyArticlePracticeComponent {
  private readonly practiceService = inject(PracticeService);
  private readonly auth = inject(AuthService);

  readonly kind = input.required<StudyArticleKind>();
  readonly courseId = input.required<string>();

  readonly info = computed(() => STUDY_ARTICLE_KINDS[this.kind()]);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<StudyArticle[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(() => this.items().find(x => x.id === this.selectedId()) ?? null);
  readonly selectedPos = computed(() => this.items().findIndex(x => x.id === this.selectedId()));

  /** Kết quả gần nhất mỗi bài (localStorage) */
  readonly results = signal<Record<string, ListeningResult>>({});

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
    const kind = this.kind();
    const courseId = this.courseId();
    untracked(() => this.load(kind, courseId));
  });

  /** Đổi bài → làm lại từ đầu */
  private readonly resetEffect = effect(() => {
    this.selectedId();
    untracked(() => this.answers.set({}));
  });

  private load(kind: StudyArticleKind, courseId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.results.set(loadArticleResults(kind, this.auth.userId(), courseId));
    this.practiceService.listArticles(kind, courseId).subscribe({
      next: (list) => {
        this.items.set(list);
        this.selectedId.set(list[0]?.id ?? null);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.message ?? `Không thể tải ${STUDY_ARTICLE_KINDS[kind].itemLabel}.`);
        this.loading.set(false);
      }
    });
  }

  select(id: string): void {
    if (id === this.selectedId()) return;
    this.selectedId.set(id);
  }

  goTo(pos: number): void {
    const item = this.items()[pos];
    if (!item) return;
    this.select(item.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    saveArticleResults(this.kind(), this.auth.userId(), this.courseId(), next);
  }
}
