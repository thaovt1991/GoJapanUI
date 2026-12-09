import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { KnowledgePostSummary } from '../../../models';
import { AuthService } from '../../../services/auth.service';
import { KnowledgeService } from '../../../services/knowledge.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { ToastService } from '../../../services/toast.service';

import { FloatingCreateDirective } from '../../../directives/floating-create.directive';
@Component({
  selector: 'app-knowledge-list',
  standalone: true,
  imports: [RouterLink, FormsModule, DatePipe, FloatingCreateDirective],
  templateUrl: './knowledge-list.component.html'
})
export class KnowledgeListComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly knowledgeService = inject(KnowledgeService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly pageSize = 12;
  private readonly search$ = new Subject<string>();

  readonly posts = signal<KnowledgePostSummary[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly deletingId = signal<string | null>(null);
  search = '';

  ngOnInit(): void {
    this.search$
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load(true));
    this.load(true);
  }

  onSearchChange(value: string): void {
    this.search$.next(value);
  }

  load(reset: boolean): void {
    const nextPage = reset ? 1 : this.page() + 1;
    reset ? this.loading.set(true) : this.loadingMore.set(true);

    this.knowledgeService.getPosts(this.search, nextPage, this.pageSize).subscribe({
      next: res => {
        this.posts.update(list => (reset ? res.items : [...list, ...res.items]));
        this.total.set(res.total);
        this.page.set(res.page);
        this.loading.set(false);
        this.loadingMore.set(false);
      },
      error: err => {
        this.loading.set(false);
        this.loadingMore.set(false);
        this.toast.error(err.error?.message ?? 'Không tải được danh sách bài viết.');
      }
    });
  }

  async deletePost(post: KnowledgePostSummary, event: Event): Promise<void> {
    event.preventDefault();
    event.stopPropagation();

    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài viết',
      message: `Xóa bài viết "${post.title}"? Toàn bộ ảnh, video và bình luận của bài sẽ bị xóa theo. Không thể khôi phục.`
    });
    if (!ok) return;

    this.deletingId.set(post.id);
    this.knowledgeService.deletePost(post.id).subscribe({
      next: () => {
        this.posts.update(list => list.filter(p => p.id !== post.id));
        this.total.update(t => Math.max(0, t - 1));
        this.deletingId.set(null);
        this.toast.success('Đã xóa bài viết.');
      },
      error: err => {
        this.deletingId.set(null);
        this.toast.error(err.error?.message ?? 'Xóa bài viết thất bại.');
      }
    });
  }
}
