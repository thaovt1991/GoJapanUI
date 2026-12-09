import { Component, OnInit, inject, input, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { LessonFile } from '../../../models';
import { CourseFileService } from '../../../services/course-file.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { ToastService } from '../../../services/toast.service';

interface UploadingItem {
  id: number;
  fileName: string;
  progress: number;
}

const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Quản lý file đính kèm (ảnh / video / tài liệu) của một bài học — dùng trong trang Sửa khóa học. */
@Component({
  selector: 'app-lesson-attachments',
  standalone: true,
  templateUrl: './lesson-attachments.component.html'
})
export class LessonAttachmentsComponent implements OnInit {
  private readonly courseFileService = inject(CourseFileService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly courseId = input.required<string>();
  readonly lessonId = input.required<string>();
  readonly lessonTitle = input<string>('');

  readonly files = signal<LessonFile[]>([]);
  readonly loading = signal(true);
  readonly uploading = signal<UploadingItem[]>([]);
  readonly deletingId = signal<string | null>(null);

  private uploadSeq = 0;

  ngOnInit(): void {
    this.courseFileService.getLessonFiles(this.courseId(), this.lessonId()).subscribe({
      next: files => {
        this.files.set(files);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Không tải được file đính kèm của bài học.');
      }
    });
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const selected = Array.from(input.files ?? []);
    input.value = '';

    for (const file of selected) {
      if (file.size === 0) {
        this.toast.error(`File "${file.name}" rỗng.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        this.toast.error(`File "${file.name}" vượt quá 100 MB.`);
        continue;
      }
      this.upload(file);
    }
  }

  private upload(file: File): void {
    const item: UploadingItem = { id: ++this.uploadSeq, fileName: file.name, progress: 0 };
    this.uploading.update(list => [...list, item]);
    const finish = () => this.uploading.update(list => list.filter(u => u.id !== item.id));

    this.courseFileService.uploadLessonFile(this.courseId(), this.lessonId(), file).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          const progress = Math.round((event.loaded / event.total) * 100);
          this.uploading.update(list => list.map(u => (u.id === item.id ? { ...u, progress } : u)));
        } else if (event.type === HttpEventType.Response && event.body) {
          const f = event.body;
          this.files.update(list => [...list, {
            id: f.id,
            lessonId: f.objectId,
            fileName: f.fileName,
            resourceType: f.resourceType,
            contentType: f.contentType,
            fileSizeBytes: f.fileSizeBytes,
            uploadedAt: f.uploadedAt,
            mediaUrl: f.resourceType === 'image' || f.resourceType === 'video' ? f.fileUrl : null
          }]);
          finish();
          this.toast.success(`Đã tải lên "${file.name}".`);
        }
      },
      error: err => {
        finish();
        this.toast.error(err.error?.message ?? `Upload "${file.name}" thất bại.`);
      }
    });
  }

  async remove(file: LessonFile): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa file đính kèm',
      message: `Xóa file "${file.fileName}" khỏi bài học${this.lessonTitle() ? ` "${this.lessonTitle()}"` : ''}? File bị xóa vĩnh viễn ngay lập tức, kể cả khi bạn không bấm Lưu khóa học. Không thể khôi phục.`
    });
    if (!ok) return;

    this.deletingId.set(file.id);
    this.courseFileService.deleteFile(this.courseId(), file.id).subscribe({
      next: () => {
        this.files.update(list => list.filter(f => f.id !== file.id));
        this.deletingId.set(null);
        this.toast.success('Đã xóa file.');
      },
      error: err => {
        this.deletingId.set(null);
        this.toast.error(err.error?.message ?? 'Xóa file thất bại.');
      }
    });
  }

  icon(file: LessonFile): string {
    if (file.resourceType === 'image') return '🖼️';
    if (file.resourceType === 'video') return '🎬';
    const name = file.fileName.toLowerCase();
    if (name.endsWith('.pdf')) return '📕';
    if (/\.(docx?|txt)$/.test(name)) return '📘';
    if (/\.(xlsx?|csv)$/.test(name)) return '📗';
    if (/\.(pptx?)$/.test(name)) return '📙';
    if (/\.(mp3|wav|m4a|ogg)$/.test(name)) return '🎧';
    return '📄';
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
