import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild, inject } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { LessonFieldsComponent } from '../lesson-fields/lesson-fields.component';
import { LessonParentOption } from '../../../utils/lesson-tree';
import { FilePickerGuard } from '../../../utils/file-picker-guard';

/** Số popup đang mở — popup cũ có thể hủy SAU khi popup mới (Lưu & thêm tiếp) đã khóa cuộn trang. */
let openDialogs = 0;

/**
 * Popup thêm / sửa một bài học. Làm việc trên BẢN SAO (group) do trang cha tạo:
 * bấm "Lưu" → trang cha áp bản sao vào bài gốc (hoặc thêm bài mới); "Hủy" / ✕ / bấm ra ngoài → bỏ bản sao.
 * Chế độ `create` có thêm nút 'Lưu & thêm tiếp'.
 * Phần riêng của từng trang (file đính kèm...) chèn qua ng-content.
 */
@Component({
  selector: 'app-lesson-edit-dialog',
  standalone: true,
  imports: [LessonFieldsComponent],
  templateUrl: './lesson-edit-dialog.component.html'
})
export class LessonEditDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly confirmDialog = inject(ConfirmDialogService);

  /** Bản sao FormGroup bài học (title, order, content, vocabularies) */
  @Input({ required: true }) group!: FormGroup;
  @Input() heading = 'Sửa bài học';
  /** `create` = thêm bài mới: đổi chữ nút, có "Lưu & thêm tiếp", tự focus ô Tiêu đề */
  @Input() mode: 'create' | 'edit' = 'edit';
  @Input() idPrefix = 'edit-lesson';
  @Input() disabled = false;
  /** Trang cha báo có thay đổi ngoài các ô nhập (vd file chờ upload) */
  @Input() hasExtraChanges = false;
  /** Danh sách chọn bài cha — null thì ẩn ô "Thuộc mục" */
  @Input() parentOptions: LessonParentOption[] | null = null;
  @Output() parentChange = new EventEmitter<string>();
  @Output() save = new EventEmitter<void>();
  /** Chỉ ở chế độ create: thêm bài rồi mở popup trống cho bài kế tiếp */
  @Output() saveAndNext = new EventEmitter<void>();
  /** Không đặt tên `cancel`: trùng sự kiện gốc `cancel` của <input type="file"> (bắn khi đóng cửa sổ chọn file, nổi bọt lên tới thẻ popup) → trang cha đóng nhầm popup. */
  @Output() closed = new EventEmitter<void>();

  @ViewChild('body') private body?: ElementRef<HTMLElement>;

  private snapshot = '';
  private pointerDownOnBackdrop = false;
  private closing = false;
  /** Đóng cửa sổ chọn file (Esc / bấm đúp) không được đóng nhầm popup */
  private readonly filePicker = new FilePickerGuard();

  ngOnInit(): void {
    this.snapshot = JSON.stringify(this.group.getRawValue());
    openDialogs++;
    document.body.classList.add('overflow-hidden');
  }

  ngAfterViewInit(): void {
    if (this.mode === 'create') {
      document.getElementById(`${this.idPrefix}-title`)?.focus({ preventScroll: true });
    }
  }

  ngOnDestroy(): void {
    this.filePicker.destroy();
    openDialogs = Math.max(0, openDialogs - 1);
    if (openDialogs === 0) document.body.classList.remove('overflow-hidden');
  }

  private get changed(): boolean {
    return this.hasExtraChanges || JSON.stringify(this.group.getRawValue()) !== this.snapshot;
  }

  /** Esc = đóng popup, qua cùng luồng xác nhận "Bỏ thay đổi" như nút ✕ */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    // Esc dùng để đóng cửa sổ chọn file (trình duyệt vẫn gửi xuống trang) → bỏ qua
    if (this.filePicker.blocking) return;
    void this.requestClose();
  }

  onBackdropPointerDown(event: Event): void {
    this.pointerDownOnBackdrop = event.target === event.currentTarget;
  }

  onBackdropClick(event: Event): void {
    // Chỉ đóng khi cả nhấn và thả chuột đều ở nền tối (tránh đóng khi kéo chọn chữ ra ngoài)
    if (this.pointerDownOnBackdrop && event.target === event.currentTarget && !this.filePicker.blocking) void this.requestClose();
    this.pointerDownOnBackdrop = false;
  }

  async requestClose(): Promise<void> {
    if (this.closing) return;
    if (this.changed) {
      this.closing = true;
      const ok = await this.confirmDialog.confirm(this.mode === 'create'
        ? {
            title: 'Bỏ bài học đang nhập',
            message: 'Bỏ bài học đang nhập? Nội dung đã nhập sẽ bị mất.',
            confirmText: 'Bỏ bài học',
            cancelText: 'Tiếp tục nhập'
          }
        : {
            title: 'Bỏ thay đổi',
            message: 'Bỏ các thay đổi vừa sửa của bài học này? Nội dung bài học sẽ giữ như trước khi mở popup.',
            confirmText: 'Bỏ thay đổi',
            cancelText: 'Tiếp tục sửa'
          });
      this.closing = false;
      if (!ok) return;
    }
    this.closed.emit();
  }

  /** Footer luôn hiện nên lỗi có thể nằm khuất trong thân form → cuộn tới ô lỗi đầu tiên */
  private scrollToFirstError(): void {
    // Chờ Angular vẽ thông báo lỗi sau markAllAsTouched
    setTimeout(() => {
      const target = this.body?.nativeElement.querySelector<HTMLElement>(
        'input.ng-invalid, textarea.ng-invalid, select.ng-invalid, .field-error'
      );
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (target.matches('input, textarea, select')) target.focus({ preventScroll: true });
    });
  }

  submit(next = false): void {
    if (this.group.invalid) {
      this.group.markAllAsTouched();
      this.scrollToFirstError();
      return;
    }
    if (next) this.saveAndNext.emit();
    else this.save.emit();
  }
}
