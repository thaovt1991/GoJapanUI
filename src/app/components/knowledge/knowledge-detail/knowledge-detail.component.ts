import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { KnowledgeComment, KnowledgeMedia, KnowledgePost } from '../../../models';
import { AuthService } from '../../../services/auth.service';
import { KnowledgeService } from '../../../services/knowledge.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { ToastService } from '../../../services/toast.service';

/** Chỉ cho nhúng iframe dạng https://www.youtube.com/embed/{id} (backend đã chuẩn hóa). */
const YOUTUBE_EMBED_REGEX = /^https:\/\/www\.youtube\.com\/embed\/[A-Za-z0-9_-]{11}$/;

@Component({
  selector: 'app-knowledge-detail',
  standalone: true,
  imports: [RouterLink, FormsModule, DatePipe],
  templateUrl: './knowledge-detail.component.html'
})
export class KnowledgeDetailComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly knowledgeService = inject(KnowledgeService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly maxCommentLength = 2000;

  readonly post = signal<KnowledgePost | null>(null);
  readonly comments = signal<KnowledgeComment[]>([]);
  readonly loading = signal(true);
  readonly notFound = signal(false);
  readonly sending = signal(false);
  readonly deletingCommentId = signal<string | null>(null);
  readonly lightboxIndex = signal<number | null>(null);
  commentText = '';

  readonly images = computed(() => (this.post()?.media ?? []).filter(m => m.type === 'image'));
  readonly videos = computed(() => (this.post()?.media ?? []).filter(m => m.type !== 'image'));
  readonly lightboxImage = computed(() => {
    const i = this.lightboxIndex();
    return i === null ? null : this.images()[i] ?? null;
  });

  private postId = '';
  private readonly embedCache = new Map<string, SafeResourceUrl>();

  ngOnInit(): void {
    this.postId = this.route.snapshot.paramMap.get('id') ?? '';
    this.knowledgeService.getPost(this.postId).subscribe({
      next: post => {
        this.post.set(post);
        this.loading.set(false);
        this.loadComments();
      },
      error: () => {
        this.loading.set(false);
        this.notFound.set(true);
      }
    });
  }

  private loadComments(): void {
    this.knowledgeService.getComments(this.postId).subscribe({
      next: list => this.comments.set(list),
      error: () => this.toast.error('Không tải được bình luận.')
    });
  }

  youtubeEmbed(media: KnowledgeMedia): SafeResourceUrl | null {
    if (!YOUTUBE_EMBED_REGEX.test(media.url)) return null;
    let safe = this.embedCache.get(media.url);
    if (!safe) {
      safe = this.sanitizer.bypassSecurityTrustResourceUrl(media.url);
      this.embedCache.set(media.url, safe);
    }
    return safe;
  }

  canDeleteComment(comment: KnowledgeComment): boolean {
    return this.auth.isAdmin() || comment.userId === this.auth.userId();
  }

  sendComment(): void {
    const content = this.commentText.trim();
    if (!content || this.sending()) return;

    this.sending.set(true);
    this.knowledgeService.addComment(this.postId, content).subscribe({
      next: comment => {
        this.comments.update(list => [...list, comment]);
        this.post.update(p => (p ? { ...p, commentCount: p.commentCount + 1 } : p));
        this.commentText = '';
        this.sending.set(false);
      },
      error: err => {
        this.sending.set(false);
        this.toast.error(err.error?.message ?? 'Gửi bình luận thất bại.');
      }
    });
  }

  async deleteComment(comment: KnowledgeComment): Promise<void> {
    const preview = comment.content.length > 60 ? comment.content.slice(0, 60) + '…' : comment.content;
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bình luận',
      message: `Xóa bình luận "${preview}" của ${comment.userName}? Không thể khôi phục.`
    });
    if (!ok) return;

    this.deletingCommentId.set(comment.id);
    this.knowledgeService.deleteComment(this.postId, comment.id).subscribe({
      next: () => {
        this.comments.update(list => list.filter(c => c.id !== comment.id));
        this.post.update(p => (p ? { ...p, commentCount: Math.max(0, p.commentCount - 1) } : p));
        this.deletingCommentId.set(null);
        this.toast.success('Đã xóa bình luận.');
      },
      error: err => {
        this.deletingCommentId.set(null);
        this.toast.error(err.error?.message ?? 'Xóa bình luận thất bại.');
      }
    });
  }

  async deletePost(): Promise<void> {
    const post = this.post();
    if (!post) return;

    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài viết',
      message: `Xóa bài viết "${post.title}"? Toàn bộ ảnh, video và bình luận của bài sẽ bị xóa theo. Không thể khôi phục.`
    });
    if (!ok) return;

    this.knowledgeService.deletePost(post.id).subscribe({
      next: () => {
        this.toast.success('Đã xóa bài viết.');
        this.router.navigate(['/knowledge']);
      },
      error: err => this.toast.error(err.error?.message ?? 'Xóa bài viết thất bại.')
    });
  }

  openLightbox(index: number): void {
    this.lightboxIndex.set(index);
  }

  closeLightbox(): void {
    this.lightboxIndex.set(null);
  }

  stepLightbox(delta: number, event: Event): void {
    event.stopPropagation();
    const count = this.images().length;
    const i = this.lightboxIndex();
    if (i === null || count === 0) return;
    this.lightboxIndex.set((i + delta + count) % count);
  }
}
