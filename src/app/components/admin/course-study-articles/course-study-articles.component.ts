import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PracticeService } from '../../../services/practice.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { FloatingCreateDirective } from '../../../directives/floating-create.directive';
import { StudyArticle, StudyArticleKind, UpsertStudyArticleRequest } from '../../../models';
import { STUDY_ARTICLE_KINDS, toStudyArticleKind } from '../../../utils/study-article-kinds';
import { StudyArticleEditDialogComponent } from './study-article-edit-dialog/study-article-edit-dialog.component';

/**
 * Admin: quản lý bài đọc hiểu, bài ngữ pháp hoặc bài tập Kanji của một khóa học.
 * Loại bài lấy từ route data `kind` (admin/course-reading, admin/course-grammar, admin/course-kanji-exercise /:courseId).
 */
@Component({
  selector: 'app-course-study-articles',
  standalone: true,
  imports: [RouterLink, DatePipe, FloatingCreateDirective, StudyArticleEditDialogComponent],
  templateUrl: './course-study-articles.component.html'
})
export class CourseStudyArticlesComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly practiceService = inject(PracticeService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly kind: StudyArticleKind = toStudyArticleKind(this.route.snapshot.data['kind']);
  readonly info = STUDY_ARTICLE_KINDS[this.kind];

  courseId = '';
  readonly courseTitle = signal('');
  readonly loading = signal(true);
  readonly items = signal<StudyArticle[]>([]);
  readonly deletingId = signal<string | null>(null);

  readonly formOpen = signal(false);
  readonly editing = signal<StudyArticle | null>(null);
  readonly saving = signal(false);

  readonly nextOrder = computed(() => this.items().reduce((m, x) => Math.max(m, x.order), 0) + 1);

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      void this.router.navigate(['/courses']);
      return;
    }

    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (c) => this.courseTitle.set(c.title),
      error: () => undefined
    });

    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.practiceService.listArticlesAdmin(this.kind, this.courseId).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error(`Không thể tải danh sách ${this.info.itemLabel}.`);
        this.loading.set(false);
      }
    });
  }

  // ── Popup tạo / sửa ──

  openCreate(): void {
    this.editing.set(null);
    this.formOpen.set(true);
  }

  openEdit(item: StudyArticle): void {
    this.editing.set(item);
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.formOpen.set(false);
  }

  save(request: UpsertStudyArticleRequest): void {
    if (this.saving()) return;
    const editing = this.editing();
    const call = editing
      ? this.practiceService.updateArticle(this.kind, this.courseId, editing.id, request)
      : this.practiceService.createArticle(this.kind, this.courseId, request);

    this.saving.set(true);
    call.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.items.update(list => (editing
          ? list.map(x => x.id === saved.id ? saved : x)
          : [...list, saved]).sort((a, b) => a.order - b.order));
        this.toast.success(editing ? `Đã cập nhật ${this.info.itemLabel}.` : `Đã tạo ${this.info.itemLabel}.`);
        this.formOpen.set(false);
      },
      error: (err) => {
        // Giữ popup mở để sửa tiếp
        this.saving.set(false);
        this.toast.error(err.error?.message ?? 'Lưu thất bại.');
      }
    });
  }

  async deleteItem(item: StudyArticle): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: `Xóa ${this.info.itemLabel}`,
      message: `Xóa ${this.info.itemLabel} "${item.title}" cùng nội dung${item.questions.length ? `, ${item.questions.length} câu hỏi và các bài học viên đã nộp` : ''}? Không thể khôi phục.`
    });
    if (!ok) return;

    this.deletingId.set(item.id);
    this.practiceService.deleteArticle(this.kind, this.courseId, item.id).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.toast.success(`Đã xóa ${this.info.itemLabel}.`);
        this.items.update(list => list.filter(x => x.id !== item.id));
      },
      error: (err) => {
        this.deletingId.set(null);
        this.toast.error(err.error?.message ?? 'Xóa thất bại.');
      }
    });
  }

  /** Đoạn trích chữ thuần từ nội dung HTML cho danh sách (id → đoạn trích) */
  readonly excerpts = computed(() => new Map(this.items().map(x => [x.id, excerpt(x.content)])));
}

function excerpt(html: string): string {
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  return text.replace(/\s+/g, ' ').trim().slice(0, 160);
}
