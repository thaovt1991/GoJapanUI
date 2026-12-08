import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { fileToResizedBase64 } from '../../../utils/image-base64';

/**
 * Khu chọn ảnh đại diện khóa học: xem trước, chọn/đổi ảnh (tự nén về base64), gỡ ảnh.
 * Dùng: <app-course-image-picker [value]="image" (valueChange)="image = $event" [confirmRemove]="true" />
 */
@Component({
  selector: 'app-course-image-picker',
  standalone: true,
  templateUrl: './course-image-picker.component.html'
})
export class CourseImagePickerComponent {
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  /** Ảnh hiện tại (data URL base64), chuỗi rỗng = chưa có ảnh. */
  @Input() value = '';
  /** Hỏi xác nhận trước khi gỡ ảnh (dùng ở form sửa khóa học). */
  @Input() confirmRemove = false;
  /** Tên khóa học — hiển thị trong popup xác nhận gỡ ảnh. */
  @Input() courseTitle = '';
  @Output() valueChange = new EventEmitter<string>();

  processing = false;

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // cho phép chọn lại cùng một file
    if (!file) return;

    this.processing = true;
    try {
      const base64 = await fileToResizedBase64(file);
      this.valueChange.emit(base64);
    } catch (err) {
      this.toast.error(err instanceof Error ? err.message : 'Không thể xử lý ảnh.');
    } finally {
      this.processing = false;
    }
  }

  async removeImage(): Promise<void> {
    if (this.confirmRemove) {
      const name = this.courseTitle.trim();
      const ok = await this.confirmDialog.confirm({
        title: 'Gỡ ảnh đại diện',
        message: `Gỡ ảnh đại diện của khóa học${name ? ` "${name}"` : ''}? Ảnh sẽ bị xóa khi bạn lưu khóa học.`,
        confirmText: 'Gỡ ảnh'
      });
      if (!ok) return;
    }
    this.valueChange.emit('');
  }
}
