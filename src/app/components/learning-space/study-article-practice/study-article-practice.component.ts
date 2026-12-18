import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { PracticeService } from '../../../services/practice.service';
import { PracticeSubmission, StudentStudyArticle, StudyArticleKind } from '../../../models';
import { STUDY_ARTICLE_KINDS } from '../../../utils/study-article-kinds';
import { LessonContentViewComponent } from '../../shared/lesson-content-view/lesson-content-view.component';
import { PracticeExerciseRunnerComponent } from '../../shared/practice-exercise-runner/practice-exercise-runner.component';

/**
 * Tab "Đọc hiểu" / "Ngữ pháp" (và chế độ "Bài tập" của tab Luyện Kanji) trong trang học:
 * danh sách bài, nội dung, bài tập có giờ làm + nộp bài (app-practice-exercise-runner).
 */
@Component({
  selector: 'app-study-article-practice',
  standalone: true,
  imports: [DatePipe, DecimalPipe, LessonContentViewComponent, PracticeExerciseRunnerComponent],
  templateUrl: './study-article-practice.component.html'
})
export class StudyArticlePracticeComponent {
  private readonly practiceService = inject(PracticeService);

  readonly kind = input.required<StudyArticleKind>();
  readonly courseId = input.required<string>();

  readonly info = computed(() => STUDY_ARTICLE_KINDS[this.kind()]);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<StudentStudyArticle[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(() => this.items().find(x => x.id === this.selectedId()) ?? null);
  readonly selectedPos = computed(() => this.items().findIndex(x => x.id === this.selectedId()));

  /** Các lượt làm bài của học viên (mới nhất trước) */
  readonly submissions = signal<PracticeSubmission[]>([]);
  /** exerciseId → các lượt làm của bài đó */
  readonly submissionsByExercise = computed(() => {
    const map = new Map<string, PracticeSubmission[]>();
    for (const s of this.submissions()) {
      const list = map.get(s.exerciseId) ?? [];
      list.push(s);
      map.set(s.exerciseId, list);
    }
    return map;
  });

  private readonly loadEffect = effect(() => {
    const kind = this.kind();
    const courseId = this.courseId();
    untracked(() => this.load(kind, courseId));
  });

  private load(kind: StudyArticleKind, courseId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.submissions.set([]);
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
    this.loadSubmissions();
  }

  loadSubmissions(): void {
    const kind = this.kind();
    this.practiceService.myPracticeSubmissions(this.courseId(), kind).subscribe({
      next: (list) => {
        if (kind === this.kind()) this.submissions.set(list);
      },
      error: () => undefined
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

  submissionsOf(id: string): PracticeSubmission[] {
    return this.submissionsByExercise().get(id) ?? [];
  }

  /** Lượt đã nộp gần nhất của bài (hiển thị ở danh sách bên trái) */
  latestOf(id: string): PracticeSubmission | null {
    return this.submissionsOf(id).find(s => s.submittedAt) ?? null;
  }

  isDoing(id: string): boolean {
    return this.submissionsOf(id).some(s => !s.submittedAt);
  }
}
