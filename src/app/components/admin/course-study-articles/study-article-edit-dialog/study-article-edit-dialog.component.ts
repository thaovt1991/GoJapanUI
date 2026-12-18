import {
  AfterViewInit, Component, DoCheck, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild, inject
} from '@angular/core';
import { FormControl, FormsModule } from '@angular/forms';
import { ConfirmDialogService } from '../../../../services/confirm-dialog.service';
import { StudyArticle, StudyArticleKind, UpsertStudyArticleRequest } from '../../../../models';
import { FilePickerGuard } from '../../../../utils/file-picker-guard';
import {
  MAX_PRACTICE_QUESTIONS, MAX_PRACTICE_TIME_LIMIT, PracticeQuestionForm, practiceQuestionsToForm, practiceQuestionsToRequest,
  validatePracticeQuestions, validatePracticeTimeLimit
} from '../../../../utils/practice-questions';
import { STUDY_ARTICLE_KINDS, StudyArticleKindInfo } from '../../../../utils/study-article-kinds';
import { LessonContentEditorComponent } from '../../../shared/lesson-content-editor/lesson-content-editor.component';
import { PracticeQuestionEditorComponent } from '../../../shared/practice-question-editor/practice-question-editor.component';

interface ArticleForm {
  title: string;
  description: string;
  order: number;
  isPublished: boolean;
  /** Thời gian làm bài tập (phút), 0 = không giới hạn */
  timeLimitMinutes: number;
  questions: PracticeQuestionForm[];
}

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 1000;

/** Số popup đang mở — popup cũ có thể hủy SAU khi popup mới đã khóa cuộn trang. */
let openDialogs = 0;

/**
 * Popup tạo / sửa bài đọc hiểu / ngữ pháp (skill large-form-dialog): header + footer cố định, chỉ thân cuộn,
 * Esc / ✕ / Hủy / bấm nền đều qua requestClose(), kiểm tra lỗi tại FE và cuộn tới ô lỗi đầu tiên.
 * Trang cha gọi API lưu khi nhận `save`; lỗi API thì popup vẫn mở để sửa tiếp.
 */
@Component({
  selector: 'app-study-article-edit-dialog',
  standalone: true,
  imports: [FormsModule, LessonContentEditorComponent, PracticeQuestionEditorComponent],
  templateUrl: './study-article-edit-dialog.component.html'
})
export class StudyArticleEditDialogComponent implements OnInit, AfterViewInit, DoCheck, OnDestroy {
  private readonly confirmDialog = inject(ConfirmDialogService);

  @Input({ required: true }) kind!: StudyArticleKind;
  /** null = tạo bài mới */
  @Input() item: StudyArticle | null = null;
  /** Thứ tự mặc định khi tạo mới */
  @Input() nextOrder = 1;
  @Input() saving = false;
  @Output() save = new EventEmitter<UpsertStudyArticleRequest>();
  /** Không đặt tên `cancel` / `close`: trùng sự kiện DOM gốc (xem skill large-form-dialog). */
  @Output() closed = new EventEmitter<void>();

  @ViewChild('body') private body?: ElementRef<HTMLElement>;
  @ViewChild('titleInput') private titleInput?: ElementRef<HTMLInputElement>;

  readonly maxTitle = MAX_TITLE;
  readonly maxDescription = MAX_DESCRIPTION;
  readonly maxTimeLimit = MAX_PRACTICE_TIME_LIMIT;

  form: ArticleForm = emptyForm();
  /** Nội dung HTML — trình soạn thảo dùng FormControl */
  readonly content = new FormControl('', { nonNullable: true });
  /** Lỗi theo khóa ô: title, content, q{i}.content, q{i}.options, q{i}.correct */
  errors: Record<string, string> = {};
  /** Đang đọc file câu hỏi (khối câu hỏi báo lên) */
  importing = false;
  /** Popup xem trước câu hỏi từ file đang mở — khi đó Esc / bấm nền thuộc về popup xem trước */
  importPreviewOpen = false;
  /** Đã bấm Lưu ít nhất 1 lần → kiểm tra lỗi liên tục khi sửa */
  submitted = false;

  private snapshot = '';
  private pointerDownOnBackdrop = false;
  private closing = false;
  /** Trình soạn thảo có ô chọn ảnh: đóng cửa sổ chọn file (Esc / bấm đúp) không được đóng nhầm popup */
  private readonly filePicker = new FilePickerGuard();

  get info(): StudyArticleKindInfo {
    return STUDY_ARTICLE_KINDS[this.kind];
  }

  get heading(): string {
    return `${this.item ? 'Sửa' : 'Tạo'} ${this.info.itemLabel}`;
  }

  /** Còn ảnh đang tải lên trong trình soạn thảo */
  get imageUploading(): boolean {
    return this.content.hasError('imageUploading');
  }

  get busy(): boolean {
    return this.saving || this.imageUploading || this.importing;
  }

  get errorCount(): number {
    return Object.keys(this.errors).length;
  }

  ngOnInit(): void {
    if (this.item) {
      this.form = {
        title: this.item.title,
        description: this.item.description,
        order: this.item.order,
        isPublished: this.item.isPublished,
        timeLimitMinutes: this.item.timeLimitMinutes ?? 0,
        questions: practiceQuestionsToForm(this.item.questions)
      };
      this.content.setValue(this.item.content);
    } else {
      this.form = { ...emptyForm(), order: this.nextOrder };
    }
    this.snapshot = JSON.stringify(this.form);
    openDialogs++;
    document.body.classList.add('overflow-hidden');
  }

  ngAfterViewInit(): void {
    if (!this.item) this.titleInput?.nativeElement.focus({ preventScroll: true });
  }

  ngDoCheck(): void {
    if (this.submitted) this.errors = this.validate();
  }

  ngOnDestroy(): void {
    this.filePicker.destroy();
    openDialogs = Math.max(0, openDialogs - 1);
    if (openDialogs === 0) document.body.classList.remove('overflow-hidden');
  }

  err(key: string): string | null {
    return this.errors[key] ?? null;
  }

  // ── Đóng popup ──

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    // Popup xem trước câu hỏi từ file tự xử lý Esc (chỉ đóng chính nó)
    if (event.defaultPrevented || this.importPreviewOpen) return;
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
    if (this.closing || this.busy || this.importPreviewOpen) return;
    // Trình soạn thảo chỉ đánh dấu dirty khi người dùng sửa (chuẩn hóa HTML lúc nạp không tính)
    if (this.content.dirty || JSON.stringify(this.form) !== this.snapshot) {
      this.closing = true;
      const ok = await this.confirmDialog.confirm(this.item
        ? {
            title: 'Bỏ thay đổi',
            message: `Bỏ các thay đổi vừa sửa của bài "${this.item.title}"? Bài sẽ giữ như trước khi mở popup.`,
            confirmText: 'Bỏ thay đổi',
            cancelText: 'Tiếp tục sửa'
          }
        : {
            title: 'Bỏ bài đang nhập',
            message: `Bỏ ${this.info.itemLabel} đang nhập? Nội dung đã nhập sẽ bị mất.`,
            confirmText: 'Bỏ bài',
            cancelText: 'Tiếp tục nhập'
          });
      this.closing = false;
      if (!ok) return;
    }
    this.closed.emit();
  }

  // ── Lưu ──

  /** Cùng quy tắc với BE (PracticeService.ValidateArticle) để báo lỗi ngay tại ô. */
  private validate(): Record<string, string> {
    const f = this.form;
    const errors: Record<string, string> = {};

    const title = f.title.trim();
    if (!title) errors['title'] = 'Chưa nhập tiêu đề.';
    else if (title.length > MAX_TITLE) errors['title'] = `Tiêu đề tối đa ${MAX_TITLE} ký tự.`;

    // Bài tập Kanji: nội dung (hướng dẫn) không bắt buộc nhưng phải có câu hỏi
    if (this.info.contentRequired && !this.content.value.trim()) errors['content'] = `Chưa nhập nội dung ${this.info.itemLabel}.`;
    if (this.info.questionsRequired && f.questions.length === 0) errors['questions'] = 'Cần ít nhất 1 câu hỏi.';

    const timeError = validatePracticeTimeLimit(f.timeLimitMinutes);
    if (timeError) errors['timeLimit'] = timeError;

    if (f.questions.length > MAX_PRACTICE_QUESTIONS) errors['questions'] = `Tối đa ${MAX_PRACTICE_QUESTIONS} câu hỏi cho một bài.`;
    validatePracticeQuestions(f.questions, errors);

    return errors;
  }

  submit(): void {
    if (this.busy) return;
    this.submitted = true;
    this.errors = this.validate();
    if (this.errorCount > 0) {
      this.scrollToFirstError();
      return;
    }

    const f = this.form;
    this.save.emit({
      title: f.title.trim(),
      description: f.description.trim(),
      content: this.content.value,
      order: Number(f.order) || 0,
      isPublished: f.isPublished,
      questions: practiceQuestionsToRequest(f.questions),
      timeLimitMinutes: Number(f.timeLimitMinutes)
    });
  }

  /** Footer luôn hiện nên lỗi có thể nằm khuất trong thân form → cuộn tới ô lỗi đầu tiên */
  private scrollToFirstError(): void {
    // Chờ Angular vẽ thông báo lỗi
    setTimeout(() => {
      const target = this.body?.nativeElement.querySelector<HTMLElement>('.field-error');
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (target.matches('input, textarea, select')) target.focus({ preventScroll: true });
    });
  }
}

function emptyForm(): ArticleForm {
  return {
    title: '',
    description: '',
    order: 1,
    isPublished: true,
    timeLimitMinutes: 0,
    questions: []
  };
}
