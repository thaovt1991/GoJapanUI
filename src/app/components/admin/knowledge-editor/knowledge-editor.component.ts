import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpEventType } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { KnowledgeMedia, SaveKnowledgePostRequest } from '../../../models';
import { KnowledgeService } from '../../../services/knowledge.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { ToastService } from '../../../services/toast.service';

interface UploadingItem {
  id: number;
  fileName: string;
  progress: number;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const YOUTUBE_ID_REGEX = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i;

@Component({
  selector: 'app-knowledge-editor',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './knowledge-editor.component.html'
})
export class KnowledgeEditorComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly knowledgeService = inject(KnowledgeService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly postId = signal<string | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly media = signal<KnowledgeMedia[]>([]);
  readonly uploading = signal<UploadingItem[]>([]);
  readonly coverImageUrl = signal<string | null>(null);

  title = '';
  summary = '';
  content = '';
  youtubeUrl = '';

  /** PublicId của media upload trong phiên này — dọn trên Cloudinary nếu rời trang mà không lưu. */
  private readonly newlyUploaded = new Set<string>();
  private dirty = false;
  private saved = false;
  private uploadSeq = 0;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;

    this.postId.set(id);
    this.loading.set(true);
    this.knowledgeService.getPost(id).subscribe({
      next: post => {
        this.title = post.title;
        this.summary = post.summary;
        this.content = post.content;
        this.media.set(post.media);
        this.coverImageUrl.set(post.coverImageUrl ?? null);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Không tìm thấy bài viết.');
        this.router.navigate(['/knowledge']);
      }
    });
  }

  ngOnDestroy(): void {
    // Rời trang mà chưa lưu → dọn media vừa upload để không rác trên Cloudinary.
    if (this.saved) return;
    for (const m of this.media()) {
      if (m.publicId && this.newlyUploaded.has(m.publicId)) {
        this.knowledgeService.deleteUploadedMedia(m).subscribe({ error: () => undefined });
      }
    }
  }

  markDirty(): void {
    this.dirty = true;
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';

    for (const file of files) {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      if (!isImage && !isVideo) {
        this.toast.error(`"${file.name}" không phải ảnh hoặc video.`);
        continue;
      }
      if (isImage && file.size > MAX_IMAGE_BYTES) {
        this.toast.error(`Ảnh "${file.name}" vượt quá 10 MB.`);
        continue;
      }
      if (isVideo && file.size > MAX_VIDEO_BYTES) {
        this.toast.error(`Video "${file.name}" vượt quá 100 MB.`);
        continue;
      }
      this.upload(file);
    }
  }

  private upload(file: File): void {
    const item: UploadingItem = { id: ++this.uploadSeq, fileName: file.name, progress: 0 };
    this.uploading.update(list => [...list, item]);
    this.dirty = true;

    const finish = () => this.uploading.update(list => list.filter(u => u.id !== item.id));

    this.knowledgeService.uploadMedia(file).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          const progress = Math.round((event.loaded / event.total) * 100);
          this.uploading.update(list => list.map(u => (u.id === item.id ? { ...u, progress } : u)));
        } else if (event.type === HttpEventType.Response && event.body) {
          const media = event.body;
          if (media.publicId) this.newlyUploaded.add(media.publicId);
          this.media.update(list => [...list, media]);
          if (media.type === 'image' && !this.coverImageUrl()) this.coverImageUrl.set(media.url);
          finish();
        }
      },
      error: err => {
        finish();
        this.toast.error(err.error?.message ?? `Upload "${file.name}" thất bại.`);
      }
    });
  }

  addYoutube(): void {
    const match = YOUTUBE_ID_REGEX.exec(this.youtubeUrl.trim());
    if (!match) {
      this.toast.error('Link YouTube không hợp lệ.');
      return;
    }
    const url = `https://www.youtube.com/embed/${match[1]}`;
    if (this.media().some(m => m.url === url)) {
      this.toast.error('Video này đã có trong bài.');
      return;
    }
    this.media.update(list => [...list, { type: 'youtube', url }]);
    this.youtubeUrl = '';
    this.dirty = true;
  }

  youtubeThumb(m: KnowledgeMedia): string {
    const id = m.url.split('/embed/')[1] ?? '';
    return `https://img.youtube.com/vi/${id}/mqdefault.jpg`;
  }

  setCover(m: KnowledgeMedia): void {
    this.coverImageUrl.set(m.url);
    this.dirty = true;
  }

  move(index: number, delta: number): void {
    const list = [...this.media()];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this.media.set(list);
    this.dirty = true;
  }

  async removeMedia(m: KnowledgeMedia): Promise<void> {
    const label = m.type === 'youtube' ? 'video YouTube' : m.type === 'video' ? 'video' : 'ảnh';
    const name = m.fileName ? ` "${m.fileName}"` : '';
    const ok = await this.confirmDialog.confirm({
      title: `Gỡ ${label}`,
      message: m.type === 'youtube'
        ? `Gỡ ${label} khỏi bài viết?`
        : `Gỡ ${label}${name} khỏi bài viết? File sẽ bị xóa khỏi kho lưu trữ khi bạn lưu bài. Không thể khôi phục.`,
      confirmText: 'Gỡ'
    });
    if (!ok) return;

    this.media.update(list => list.filter(x => x !== m));
    this.dirty = true;

    if (this.coverImageUrl() === m.url) {
      this.coverImageUrl.set(this.media().find(x => x.type === 'image')?.url ?? null);
    }

    // Media mới upload trong phiên, chưa lưu vào bài → xóa luôn trên Cloudinary.
    if (m.publicId && this.newlyUploaded.has(m.publicId)) {
      this.newlyUploaded.delete(m.publicId);
      this.knowledgeService.deleteUploadedMedia(m).subscribe({ error: () => undefined });
    }
  }

  save(): void {
    if (!this.title.trim()) {
      this.toast.error('Vui lòng nhập tiêu đề.');
      return;
    }
    if (this.uploading().length > 0) {
      this.toast.error('Vui lòng chờ upload xong.');
      return;
    }

    const request: SaveKnowledgePostRequest = {
      title: this.title.trim(),
      summary: this.summary.trim(),
      content: this.content.trim(),
      coverImageUrl: this.coverImageUrl(),
      media: this.media()
    };

    const id = this.postId();
    const request$ = id
      ? this.knowledgeService.updatePost(id, request)
      : this.knowledgeService.createPost(request);

    this.saving.set(true);
    request$.subscribe({
      next: post => {
        this.saved = true;
        this.saving.set(false);
        this.toast.success(id ? 'Đã cập nhật bài viết.' : 'Đã đăng bài viết.');
        this.router.navigate(['/knowledge', post.id]);
      },
      error: err => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? 'Lưu bài viết thất bại.');
      }
    });
  }

  async cancel(): Promise<void> {
    if (this.dirty) {
      const ok = await this.confirmDialog.confirm({
        title: 'Hủy thay đổi',
        message: 'Bỏ các thay đổi chưa lưu? Nội dung đã nhập và ảnh/video vừa tải lên sẽ bị mất.',
        confirmText: 'Bỏ thay đổi'
      });
      if (!ok) return;
    }
    const id = this.postId();
    this.router.navigate(id ? ['/knowledge', id] : ['/knowledge']);
  }
}
