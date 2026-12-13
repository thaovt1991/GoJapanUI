import { Component, computed, inject, input, model, output, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { filter, lastValueFrom, map } from 'rxjs';
import { CourseFileService } from '../../../services/course-file.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { LessonContentImage } from '../../../models';

/** Khớp BE: LessonContentImageService.MaxFileSize */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];
const IMAGE_ACCEPT = [...IMAGE_EXTENSIONS, 'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp'].join(',');

/**
 * Soạn danh sách ảnh minh họa (bài luyện nghe, câu hỏi bài kiểm tra): tải nhiều ảnh, dán link,
 * đổi thứ tự, xóa (có popup xác nhận). Ảnh tải lên folder Cloudinary "lesson-content/" qua uploadContentImage;
 * BE xóa file khi lưu mà ảnh không còn dùng, ảnh tải lên nhưng không lưu được job hằng ngày dọn.
 *
 * Dùng: `<app-image-list-editor [(images)]="form.imageUrls" (uploadingChange)="..." />`
 * Mỗi thay đổi phát ra một mảng mới (không sửa mảng đầu vào).
 */
@Component({
  selector: 'app-image-list-editor',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './image-list-editor.component.html'
})
export class ImageListEditorComponent {
  private readonly courseFileService = inject(CourseFileService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly images = model<string[]>([]);
  readonly maxImages = input(20);
  readonly label = input('Ảnh minh họa');
  readonly hint = input('');
  /** Thu gọn: ẩn khung viền, dùng trong khung câu hỏi */
  readonly compact = input(false);
  /** true khi bắt đầu có ảnh đang tải, false khi tải xong hết */
  readonly uploadingChange = output<boolean>();

  readonly imageAccept = IMAGE_ACCEPT;
  readonly uploads = signal(0);
  readonly slotsLeft = computed(() => Math.max(0, this.maxImages() - this.images().length - this.uploads()));
  urlDraft = '';

  async onFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;

    const valid: File[] = [];
    for (const file of files) {
      const dot = file.name.lastIndexOf('.');
      const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
      if (!file.type.startsWith('image/') && !IMAGE_EXTENSIONS.includes(ext)) {
        this.toast.error(`"${file.name}" không phải ảnh. Hỗ trợ: jpg, png, gif, webp, bmp.`);
      } else if (file.size > MAX_IMAGE_BYTES) {
        this.toast.error(`Ảnh "${file.name}" vượt quá 10 MB.`);
      } else {
        valid.push(file);
      }
    }

    const slots = this.slotsLeft();
    if (valid.length > slots) {
      this.toast.error(`Tối đa ${this.maxImages()} ảnh — chỉ tải thêm ${slots} ảnh đầu tiên.`);
      valid.splice(slots);
    }
    if (valid.length === 0) return;

    this.setUploads(valid.length);
    // Tải song song nhưng thêm vào danh sách đúng thứ tự đã chọn
    const results = await Promise.all(valid.map(async file => {
      try {
        return await this.upload(file);
      } catch (err: unknown) {
        const message = (err as { error?: { message?: string } })?.error?.message;
        this.toast.error(message || `Tải ảnh "${file.name}" lên thất bại, vui lòng thử lại.`);
        return null;
      } finally {
        this.setUploads(-1);
      }
    }));
    const urls = results.filter((u): u is string => !!u);
    if (urls.length === 0) return;
    // Lấy danh sách hiện tại lúc tải xong (người dùng có thể đã xóa / đổi thứ tự trong lúc chờ)
    this.images.set([...this.images(), ...urls.filter(u => !this.images().includes(u))]);
    this.toast.success(`Đã tải ${urls.length} ảnh lên.`);
  }

  private setUploads(delta: number): void {
    const before = this.uploads();
    this.uploads.set(before + delta);
    if (before === 0 && this.uploads() > 0) this.uploadingChange.emit(true);
    else if (before > 0 && this.uploads() === 0) this.uploadingChange.emit(false);
  }

  private async upload(file: File): Promise<string> {
    const image = await lastValueFrom(
      this.courseFileService.uploadContentImage(file).pipe(
        filter(e => e.type === HttpEventType.Response),
        map(e => (e as { body: LessonContentImage | null }).body)
      )
    );
    if (!image?.url) throw new Error('empty');
    return image.url;
  }

  addUrl(): void {
    const url = this.urlDraft.trim();
    if (!url) return;
    if (!/^https?:\/\/\S+$/i.test(url)) {
      this.toast.error('Link ảnh phải bắt đầu bằng http:// hoặc https://.');
      return;
    }
    if (this.images().includes(url)) {
      this.toast.error('Ảnh này đã có trong danh sách.');
      return;
    }
    if (this.slotsLeft() === 0) {
      this.toast.error(`Tối đa ${this.maxImages()} ảnh.`);
      return;
    }
    this.images.set([...this.images(), url]);
    this.urlDraft = '';
  }

  move(index: number, delta: -1 | 1): void {
    const list = [...this.images()];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this.images.set(list);
  }

  async remove(index: number): Promise<void> {
    if (!this.images()[index]) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa ảnh',
      message: `Xóa ảnh ${index + 1}? Ảnh tải lên hệ thống sẽ bị xóa vĩnh viễn khi bấm Lưu (rời trang / bấm Hủy trước khi lưu thì ảnh vẫn giữ nguyên).`
    });
    if (!ok) return;
    this.images.set(this.images().filter((_, i) => i !== index));
  }

  onImageError(event: Event): void {
    (event.target as HTMLImageElement).classList.add('opacity-30');
  }
}
