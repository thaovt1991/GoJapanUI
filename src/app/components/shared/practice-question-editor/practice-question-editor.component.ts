import { Component, ElementRef, EventEmitter, HostListener, Input, OnDestroy, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { ToastService } from '../../../services/toast.service';
import { QUIZ_IMPORT_ACCEPT, QuizImportService } from '../../../services/quiz-import.service';
import { FilePickerGuard } from '../../../utils/file-picker-guard';
import {
  emptyPracticeQuestion, importItemsToForm, MAX_PRACTICE_OPTIONS, MAX_PRACTICE_QUESTIONS, PracticeImportPreview,
  PracticeQuestionForm, practiceQuestionHasContent, toPracticeImportPreview
} from '../../../utils/practice-questions';

/**
 * Khối soạn câu trắc nghiệm tự luyện (đọc hiểu, ngữ pháp): thêm / xóa câu, đáp án, chọn đáp án đúng, giải thích.
 * Sửa trực tiếp mảng `questions` của popup cha; popup cha kiểm tra lỗi bằng validatePracticeQuestions()
 * và truyền vào `errors` (ô lỗi gắn class field-error để popup cuộn tới).
 *
 * `importKind` khác null → có nút "Nhập từ file" (Word / Excel / PDF / TXT) + popup xem trước.
 * Popup cha phải: nhường phím Esc khi `previewOpenChange` = true, khóa nút Lưu khi `busyChange` = true.
 */
@Component({
  selector: 'app-practice-question-editor',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './practice-question-editor.component.html'
})
export class PracticeQuestionEditorComponent implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly importService = inject(QuizImportService);

  @Input({ required: true }) questions!: PracticeQuestionForm[];
  /** Lỗi theo khóa q{i}.content, q{i}.options, q{i}.correct */
  @Input() errors: Record<string, string> = {};
  /** Tiền tố tên nhóm nút tròn — tránh trùng khi có nhiều khối trên trang */
  @Input() namePrefix = 'practice';
  @Input() title = 'Câu hỏi tự luyện';
  @Input() hint = 'Không bắt buộc. Học viên chọn đáp án và biết đúng / sai ngay.';
  /** Loại file mẫu khi bật nhập từ file; null = tắt */
  @Input() importKind: 'grammar' | 'reading' | null = null;
  /** Đang đọc file */
  @Output() busyChange = new EventEmitter<boolean>();
  /** Popup xem trước câu hỏi từ file đang mở */
  @Output() previewOpenChange = new EventEmitter<boolean>();

  readonly maxOptions = MAX_PRACTICE_OPTIONS;
  readonly maxQuestions = MAX_PRACTICE_QUESTIONS;

  // ── Nhập câu hỏi từ file ──
  readonly importAccept = QUIZ_IMPORT_ACCEPT;
  readonly importing = signal(false);
  readonly importPreview = signal<PracticeImportPreview | null>(null);
  readonly importMode = signal<'replace' | 'append'>('append');
  readonly showImportGuide = signal(false);
  private previewPointerDown = false;
  /** Đóng cửa sổ chọn file (Esc / bấm đúp) không được đóng nhầm popup xem trước */
  private readonly filePicker = new FilePickerGuard();

  ngOnDestroy(): void {
    this.filePicker.destroy();
  }

  err(key: string): string | null {
    return this.errors[key] ?? null;
  }

  optionLabel(index: number): string {
    return String.fromCharCode(65 + index);
  }

  addQuestion(): void {
    if (this.questions.length >= MAX_PRACTICE_QUESTIONS) {
      this.toast.error(`Tối đa ${MAX_PRACTICE_QUESTIONS} câu hỏi cho một bài.`);
      return;
    }
    this.questions.push(emptyPracticeQuestion());
    // Cuộn tới câu vừa thêm và focus ô nội dung
    const index = this.questions.length - 1;
    setTimeout(() => {
      const el = this.host.nativeElement.querySelector<HTMLInputElement>(`[data-question-content="${index}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    });
  }

  async removeQuestion(index: number): Promise<void> {
    const q = this.questions[index];
    if (!q) return;
    if (practiceQuestionHasContent(q)) {
      const ok = await this.confirmDialog.confirm({
        title: 'Xóa câu hỏi',
        message: `Xóa câu ${index + 1}${q.content.trim() ? ` "${q.content.trim()}"` : ''}? Nội dung đã nhập sẽ bị mất.`
      });
      if (!ok) return;
    }
    this.questions.splice(index, 1);
  }

  addOption(q: PracticeQuestionForm): void {
    if (q.options.length >= MAX_PRACTICE_OPTIONS) return;
    q.options.push({ optionId: null, text: '' });
  }

  async removeOption(q: PracticeQuestionForm, index: number): Promise<void> {
    if (q.options.length <= 2) {
      this.toast.error('Mỗi câu cần ít nhất 2 đáp án.');
      return;
    }
    const opt = q.options[index];
    if (opt.text.trim()) {
      const ok = await this.confirmDialog.confirm({
        title: 'Xóa đáp án',
        message: `Xóa đáp án "${opt.text.trim()}"? Nội dung đã nhập sẽ bị mất.`
      });
      if (!ok) return;
    }
    q.options.splice(index, 1);
    if (q.correctIndex === index) q.correctIndex = 0;
    else if (q.correctIndex > index) q.correctIndex--;
  }

  // ── Nhập câu hỏi từ file ──

  async onImportFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // cho phép chọn lại cùng file
    if (!file || this.importing()) return;

    this.setImporting(true);
    try {
      const preview = toPracticeImportPreview(file.name, await this.importService.parseFile(file));
      if (preview.items.length === 0) {
        this.toast.error(preview.warnings[0] ?? 'Không tìm thấy câu hỏi trắc nghiệm nào trong file.');
        return;
      }
      // Chưa có câu nào có nội dung → mặc định thay thế, ngược lại thêm vào cuối
      this.importMode.set(this.hasOnlyEmptyQuestions() ? 'replace' : 'append');
      this.setPreview(preview);
    } catch (err) {
      console.error(err);
      this.toast.error(err instanceof Error && err.message ? err.message : 'Không đọc được file.');
    } finally {
      this.setImporting(false);
    }
  }

  importWarningCount(preview: PracticeImportPreview): number {
    return preview.items.filter(x => x.warnings.length > 0).length;
  }

  /** Số câu sau khi nhập theo chế độ đang chọn */
  importTotal(preview: PracticeImportPreview): number {
    return this.importMode() === 'replace' ? preview.items.length : this.questions.length + preview.items.length;
  }

  cancelImport(): void {
    this.setPreview(null);
  }

  /** Popup cha nhường phím Esc khi popup xem trước đang mở → Esc chỉ đóng popup xem trước */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.importPreview() || event.defaultPrevented) return;
    event.preventDefault();
    if (this.filePicker.blocking) return;
    this.cancelImport();
  }

  onPreviewPointerDown(event: Event): void {
    this.previewPointerDown = event.target === event.currentTarget;
  }

  onPreviewBackdropClick(event: Event): void {
    if (this.previewPointerDown && event.target === event.currentTarget && !this.filePicker.blocking) this.cancelImport();
    this.previewPointerDown = false;
  }

  downloadImportTemplate(): void {
    if (!this.importKind) return;
    this.importService.downloadPracticeTemplate(this.importKind).catch(() => this.toast.error('Không tạo được file mẫu.'));
  }

  async applyImport(): Promise<void> {
    const preview = this.importPreview();
    if (!preview) return;

    if (this.importTotal(preview) > MAX_PRACTICE_QUESTIONS) {
      this.toast.error(`Tối đa ${MAX_PRACTICE_QUESTIONS} câu hỏi cho một bài: sau khi nhập sẽ có ${this.importTotal(preview)} câu. Hãy chọn "Thay thế" hoặc bớt câu trong file.`);
      return;
    }

    const replacing = this.importMode() === 'replace';
    if (replacing && !this.hasOnlyEmptyQuestions()) {
      const ok = await this.confirmDialog.confirm({
        title: 'Thay thế câu hỏi',
        message: `Thay ${this.questions.length} câu hỏi hiện có bằng ${preview.items.length} câu từ file? Các câu hiện có sẽ bị xóa khỏi bài (chỉ áp dụng khi bấm Lưu).`,
        confirmText: 'Thay thế'
      });
      if (!ok) return;
    }

    const imported = importItemsToForm(preview.items);
    const firstIndex = replacing ? 0 : this.questions.length;
    // Sửa trực tiếp mảng của popup cha
    this.questions.splice(replacing ? 0 : this.questions.length, replacing ? this.questions.length : 0, ...imported);
    this.setPreview(null);
    this.toast.success(`Đã nhập ${imported.length} câu hỏi. Kiểm tra lại rồi bấm Lưu.`);

    // Cuộn tới câu đầu tiên vừa nhập
    setTimeout(() => {
      this.host.nativeElement.querySelector<HTMLElement>(`[data-question-content="${firstIndex}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  private hasOnlyEmptyQuestions(): boolean {
    return this.questions.every(q => !practiceQuestionHasContent(q));
  }

  private setImporting(value: boolean): void {
    this.importing.set(value);
    this.busyChange.emit(value);
  }

  private setPreview(preview: PracticeImportPreview | null): void {
    this.importPreview.set(preview);
    this.previewOpenChange.emit(!!preview);
  }
}
