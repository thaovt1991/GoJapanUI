import { AfterViewInit, Component, DoCheck, ElementRef, EventEmitter, HostListener, Input, OnDestroy, OnInit, Output, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CourseFileService } from '../../../../services/course-file.service';
import { ToastService } from '../../../../services/toast.service';
import { ConfirmDialogService } from '../../../../services/confirm-dialog.service';
import { QUIZ_IMPORT_ACCEPT, QuizImportService } from '../../../../services/quiz-import.service';
import { ListeningExercise, ListeningMediaType, UpsertListeningRequest } from '../../../../models';
import { guessListeningMediaType, LISTENING_MEDIA_ACCEPT, listeningMediaTypeOfFile } from '../../../../utils/listening-media';
import { QuizImportResult } from '../../../../utils/quiz-import-parser';
import { ImageListEditorComponent } from '../../../shared/image-list-editor/image-list-editor.component';
import { FilePickerGuard } from '../../../../utils/file-picker-guard';
import { MAX_PRACTICE_TIME_LIMIT, validatePracticeTimeLimit } from '../../../../utils/practice-questions';

interface OptionForm {
  optionId: string | null;
  text: string;
}

interface QuestionForm {
  questionId: string | null;
  content: string;
  options: OptionForm[];
  correctIndex: number;
  explanation: string;
}

interface ListeningForm {
  title: string;
  description: string;
  audioUrl: string;
  mediaType: ListeningMediaType;
  transcript: string;
  translation: string;
  /** Ảnh minh họa theo thứ tự hiển thị */
  imageUrls: string[];
  order: number;
  isPublished: boolean;
  /** Thời gian làm bài tập (phút), 0 = không giới hạn */
  timeLimitMinutes: number;
  questions: QuestionForm[];
}

/** Một câu đọc từ file, đã lọc phần không dùng cho luyện nghe — hiển thị ở popup xem trước. */
interface ImportItem {
  content: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  warnings: string[];
}

interface ImportPreview {
  fileName: string;
  items: ImportItem[];
  /** Cảnh báo chung (file, số câu viết bị bỏ, link Audio...) */
  warnings: string[];
  /** Các link "Audio:" khác nhau trong file, theo thứ tự xuất hiện */
  audioUrls: string[];
}

const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
const MAX_OPTIONS = 6;
const MAX_TITLE = 200;
/** Khớp BE: PracticeService.MaxListeningImages */
const MAX_IMAGES = 20;

/** Số popup đang mở — popup cũ có thể hủy SAU khi popup mới đã khóa cuộn trang. */
let openDialogs = 0;

/**
 * Popup tạo / sửa bài luyện nghe (skill large-form-dialog): header + footer cố định, chỉ thân cuộn,
 * Esc / ✕ / Hủy / bấm nền đều qua requestClose(), kiểm tra lỗi tại FE và cuộn tới ô lỗi đầu tiên.
 * Trang cha gọi API lưu khi nhận `save`; lỗi API thì popup vẫn mở để sửa tiếp.
 */
@Component({
  selector: 'app-listening-edit-dialog',
  standalone: true,
  imports: [FormsModule, ImageListEditorComponent],
  templateUrl: './listening-edit-dialog.component.html'
})
export class ListeningEditDialogComponent implements OnInit, AfterViewInit, DoCheck, OnDestroy {
  private readonly courseFileService = inject(CourseFileService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly importService = inject(QuizImportService);

  @Input({ required: true }) courseId!: string;
  /** null = tạo bài mới */
  @Input() item: ListeningExercise | null = null;
  /** Thứ tự mặc định khi tạo mới */
  @Input() nextOrder = 1;
  @Input() saving = false;
  @Output() save = new EventEmitter<UpsertListeningRequest>();
  /** Không đặt tên `cancel`: trùng sự kiện gốc `cancel` của <input type="file"> (bắn khi đóng cửa sổ chọn file, nổi bọt lên tới thẻ popup) → trang cha đóng nhầm popup. */
  @Output() closed = new EventEmitter<void>();

  @ViewChild('body') private body?: ElementRef<HTMLElement>;
  @ViewChild('titleInput') private titleInput?: ElementRef<HTMLInputElement>;

  readonly mediaAccept = LISTENING_MEDIA_ACCEPT;
  readonly maxOptions = MAX_OPTIONS;
  readonly maxTitle = MAX_TITLE;
  readonly maxTimeLimit = MAX_PRACTICE_TIME_LIMIT;
  readonly uploading = signal(false);

  // ── Ảnh minh họa ──
  readonly maxImages = MAX_IMAGES;
  /** Đang có ảnh tải lên (khóa nút Lưu) */
  readonly imageUploading = signal(false);

  // ── Nhập câu hỏi từ file ──
  readonly importAccept = QUIZ_IMPORT_ACCEPT;
  readonly importing = signal(false);
  readonly importPreview = signal<ImportPreview | null>(null);
  readonly importMode = signal<'replace' | 'append'>('append');
  readonly showImportGuide = signal(false);
  private previewPointerDown = false;

  form: ListeningForm = emptyForm();
  /** Lỗi theo khóa ô: title, audio, q{i}.content, q{i}.options, q{i}.correct */
  errors: Record<string, string> = {};
  /** Đã bấm Lưu ít nhất 1 lần → kiểm tra lỗi liên tục khi sửa */
  submitted = false;

  private snapshot = '';
  private pointerDownOnBackdrop = false;
  private closing = false;
  /** Đóng cửa sổ chọn file (Esc / bấm đúp) không được đóng nhầm popup */
  private readonly filePicker = new FilePickerGuard();

  get heading(): string {
    return this.item ? 'Sửa bài luyện nghe' : 'Tạo bài luyện nghe';
  }

  get busy(): boolean {
    return this.saving || this.uploading() || this.importing() || this.imageUploading();
  }

  get errorCount(): number {
    return Object.keys(this.errors).length;
  }

  ngOnInit(): void {
    this.form = this.item ? fromItem(this.item) : { ...emptyForm(), order: this.nextOrder };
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
    if (event.defaultPrevented) return;
    event.preventDefault();
    // Esc dùng để đóng cửa sổ chọn file (trình duyệt vẫn gửi xuống trang) → bỏ qua
    if (this.filePicker.blocking) return;
    // Đang xem trước câu hỏi từ file → Esc chỉ đóng popup xem trước
    if (this.importPreview()) {
      this.cancelImport();
      return;
    }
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
    if (this.closing || this.busy) return;
    if (JSON.stringify(this.form) !== this.snapshot) {
      this.closing = true;
      const ok = await this.confirmDialog.confirm(this.item
        ? {
            title: 'Bỏ thay đổi',
            message: `Bỏ các thay đổi vừa sửa của bài "${this.item.title}"? Bài nghe sẽ giữ như trước khi mở popup.`,
            confirmText: 'Bỏ thay đổi',
            cancelText: 'Tiếp tục sửa'
          }
        : {
            title: 'Bỏ bài đang nhập',
            message: 'Bỏ bài luyện nghe đang nhập? Nội dung đã nhập sẽ bị mất.',
            confirmText: 'Bỏ bài',
            cancelText: 'Tiếp tục nhập'
          });
      this.closing = false;
      if (!ok) return;
    }
    this.closed.emit();
  }

  // ── Audio / video ──

  /** Dán / sửa link: đoán loại theo đuôi file, không đoán được thì giữ lựa chọn hiện tại */
  onMediaUrlChange(url: string): void {
    this.form.audioUrl = url;
    const guessed = guessListeningMediaType(url);
    if (guessed) this.form.mediaType = guessed;
  }

  onMediaSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const mediaType = listeningMediaTypeOfFile(file);
    if (!mediaType) {
      this.toast.error('Định dạng không hỗ trợ. Audio: mp3, wav, m4a, aac, ogg, flac. Video: mp4, webm, mov.');
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      this.toast.error('File audio / video tối đa 100 MB.');
      return;
    }

    const label = mediaType === 'video' ? 'video' : 'audio';
    this.uploading.set(true);
    this.courseFileService.uploadFile(this.courseId, file).subscribe({
      next: (uploaded) => {
        this.uploading.set(false);
        this.form.audioUrl = uploaded.fileUrl;
        this.form.mediaType = mediaType;
        if (!this.form.title.trim()) this.form.title = file.name.replace(/\.[^.]+$/, '');
        this.toast.success(`Đã tải ${label} lên. File cũng hiển thị trong Quản lý file khóa học.`);
      },
      error: (err) => {
        this.uploading.set(false);
        this.toast.error(err.error?.message ?? `Tải ${label} thất bại.`);
      }
    });
  }

  // ── Câu hỏi ──

  addQuestion(): void {
    this.form.questions.push(emptyQuestion());
    // Cuộn tới câu vừa thêm và focus ô nội dung
    const index = this.form.questions.length - 1;
    setTimeout(() => {
      const el = this.body?.nativeElement.querySelector<HTMLInputElement>(`[data-question-content="${index}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    });
  }

  async removeQuestion(index: number): Promise<void> {
    const q = this.form.questions[index];
    if (!q) return;
    const hasContent = q.content.trim() || q.explanation.trim() || q.options.some(o => o.text.trim());
    if (hasContent) {
      const ok = await this.confirmDialog.confirm({
        title: 'Xóa câu hỏi',
        message: `Xóa câu ${index + 1}${q.content.trim() ? ` "${q.content.trim()}"` : ''}? Nội dung đã nhập sẽ bị mất.`
      });
      if (!ok) return;
    }
    this.form.questions.splice(index, 1);
  }

  addOption(q: QuestionForm): void {
    if (q.options.length >= MAX_OPTIONS) return;
    q.options.push({ optionId: null, text: '' });
  }

  async removeOption(q: QuestionForm, index: number): Promise<void> {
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

  optionLabel(index: number): string {
    return String.fromCharCode(65 + index);
  }

  // ── Nhập câu hỏi từ file ──

  async onImportFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // cho phép chọn lại cùng file
    if (!file) return;

    this.importing.set(true);
    try {
      const preview = toPreview(file.name, await this.importService.parseFile(file), !!this.form.audioUrl.trim());
      if (preview.items.length === 0) {
        this.toast.error(preview.warnings[0] ?? 'Không tìm thấy câu hỏi trắc nghiệm nào trong file.');
        return;
      }
      // Chưa có câu nào có nội dung → mặc định thay thế, ngược lại thêm vào cuối
      this.importMode.set(this.hasOnlyEmptyQuestions() ? 'replace' : 'append');
      this.importPreview.set(preview);
    } catch (err) {
      console.error(err);
      this.toast.error(err instanceof Error && err.message ? err.message : 'Không đọc được file.');
    } finally {
      this.importing.set(false);
    }
  }

  importWarningCount(preview: ImportPreview): number {
    return preview.items.filter(x => x.warnings.length > 0).length;
  }

  cancelImport(): void {
    this.importPreview.set(null);
  }

  onPreviewPointerDown(event: Event): void {
    this.previewPointerDown = event.target === event.currentTarget;
  }

  onPreviewBackdropClick(event: Event): void {
    if (this.previewPointerDown && event.target === event.currentTarget && !this.filePicker.blocking) this.cancelImport();
    this.previewPointerDown = false;
  }

  downloadImportTemplate(): void {
    this.importService.downloadListeningTemplate().catch(() => this.toast.error('Không tạo được file mẫu.'));
  }

  async applyImport(): Promise<void> {
    const preview = this.importPreview();
    if (!preview) return;

    const replacing = this.importMode() === 'replace';
    if (replacing && !this.hasOnlyEmptyQuestions()) {
      const ok = await this.confirmDialog.confirm({
        title: 'Thay thế câu hỏi',
        message: `Thay ${this.form.questions.length} câu hỏi hiện có bằng ${preview.items.length} câu từ file? Các câu hiện có sẽ bị xóa khỏi bài (chỉ áp dụng khi bấm Lưu).`,
        confirmText: 'Thay thế'
      });
      if (!ok) return;
    }

    const imported: QuestionForm[] = preview.items.map(x => ({
      questionId: null,
      content: x.content,
      options: x.options.map(text => ({ optionId: null, text })),
      correctIndex: x.correctIndex,
      explanation: x.explanation
    }));
    const firstIndex = replacing ? 0 : this.form.questions.length;
    this.form.questions = replacing ? imported : [...this.form.questions, ...imported];
    this.importPreview.set(null);

    // Bài chưa có audio / video → điền link Audio đầu tiên trong file (loại media đoán theo đuôi link)
    const fileAudio = preview.audioUrls[0];
    const filledAudio = !!fileAudio && !this.form.audioUrl.trim();
    if (filledAudio) this.onMediaUrlChange(fileAudio);

    this.toast.success(`Đã nhập ${imported.length} câu hỏi${filledAudio ? ' và điền link audio / video của bài' : ''}. Kiểm tra lại rồi bấm Lưu.`);

    // Cuộn tới câu đầu tiên vừa nhập
    setTimeout(() => {
      this.body?.nativeElement.querySelector<HTMLElement>(`[data-question-content="${firstIndex}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  private hasOnlyEmptyQuestions(): boolean {
    return this.form.questions.every(q => !q.content.trim() && !q.explanation.trim() && q.options.every(o => !o.text.trim()));
  }

  // ── Lưu ──

  /** Cùng quy tắc với BE (PracticeService.ValidateListening) để báo lỗi ngay tại ô. */
  private validate(): Record<string, string> {
    const f = this.form;
    const errors: Record<string, string> = {};

    const title = f.title.trim();
    if (!title) errors['title'] = 'Chưa nhập tiêu đề.';
    else if (title.length > MAX_TITLE) errors['title'] = `Tiêu đề tối đa ${MAX_TITLE} ký tự.`;

    const audio = f.audioUrl.trim();
    if (!audio) errors['audio'] = 'Chưa có audio / video: tải file lên hoặc dán link.';
    else if (!/^https?:\/\/\S+$/i.test(audio)) errors['audio'] = 'Link phải bắt đầu bằng http:// hoặc https://.';

    f.questions.forEach((q, i) => {
      if (!q.content.trim()) errors[`q${i}.content`] = 'Chưa nhập nội dung câu hỏi.';
      const filled = q.options.filter(o => o.text.trim()).length;
      if (filled < 2) errors[`q${i}.options`] = 'Cần ít nhất 2 đáp án có nội dung.';
      else if (!q.options[q.correctIndex]?.text.trim()) errors[`q${i}.correct`] = 'Đáp án đúng đang để trống: chọn lại nút tròn ở một đáp án có nội dung.';
    });

    const timeError = validatePracticeTimeLimit(f.timeLimitMinutes);
    if (timeError) errors['timeLimit'] = timeError;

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
      audioUrl: f.audioUrl.trim(),
      mediaType: f.mediaType,
      transcript: f.transcript,
      translation: f.translation,
      imageUrls: [...f.imageUrls],
      order: Number(f.order) || 0,
      isPublished: f.isPublished,
      timeLimitMinutes: Number(f.timeLimitMinutes),
      questions: f.questions.map(q => {
        // Bỏ đáp án trống nhưng giữ đúng vị trí đáp án đúng
        const kept = q.options.map((o, i) => ({ o, i })).filter(x => x.o.text.trim());
        return {
          questionId: q.questionId,
          content: q.content.trim(),
          options: kept.map(x => ({ optionId: x.o.optionId, text: x.o.text.trim() })),
          correctOptionIndex: kept.findIndex(x => x.i === q.correctIndex),
          explanation: q.explanation.trim()
        };
      })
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

/**
 * Chuyển kết quả đọc file (dùng chung với bài kiểm tra) sang câu trắc nghiệm luyện nghe.
 * Dòng "Audio:" trong file áp cho nhiều câu → gom thành danh sách link và một cảnh báo chung,
 * không cảnh báo lặp ở từng câu.
 */
function toPreview(fileName: string, result: QuizImportResult, hasAudio: boolean): ImportPreview {
  const warnings = [...result.warnings];
  const items: ImportItem[] = [];
  const audioUrls: string[] = [];
  let skippedWriting = 0;

  for (const q of result.questions) {
    const url = q.audioUrl?.trim();
    if (url && /^https?:\/\/\S+$/i.test(url) && !audioUrls.includes(url)) audioUrls.push(url);
  }

  for (const q of result.questions) {
    if (q.isWriting || q.options.length === 0) {
      skippedWriting++;
      continue;
    }
    const extra: string[] = [];
    if (q.passage) extra.push('Bỏ qua đoạn văn đi kèm.');
    if (q.points !== 1) extra.push('Bỏ qua điểm (luyện nghe không tính điểm).');
    items.push({
      content: q.content,
      options: q.options,
      correctIndex: q.correctIndex ?? 0,
      explanation: q.explanation ?? '',
      warnings: [...q.warnings, ...extra]
    });
  }

  if (skippedWriting > 0) {
    warnings.push(`Bỏ qua ${skippedWriting} câu không có lựa chọn A/B/C/D (luyện nghe chỉ hỗ trợ trắc nghiệm).`);
  }
  if (audioUrls.length > 0) {
    if (hasAudio) {
      warnings.push('File có link Audio nhưng bài đã có audio / video nên giữ nguyên; link trong file được bỏ qua.');
    } else {
      warnings.push(`Sẽ điền link Audio đầu tiên trong file vào ô audio / video của bài: ${audioUrls[0]}`);
    }
    if (audioUrls.length > 1) {
      warnings.push(`File có ${audioUrls.length} link Audio khác nhau; bài luyện nghe dùng chung một audio / video nên các link còn lại được bỏ qua.`);
    }
  }

  return { fileName, items, warnings, audioUrls };
}

function emptyForm(): ListeningForm {
  return {
    title: '',
    description: '',
    audioUrl: '',
    mediaType: 'audio',
    transcript: '',
    translation: '',
    imageUrls: [],
    order: 1,
    isPublished: true,
    timeLimitMinutes: 0,
    questions: []
  };
}

function emptyQuestion(): QuestionForm {
  return {
    questionId: null,
    content: '',
    options: [{ optionId: null, text: '' }, { optionId: null, text: '' }, { optionId: null, text: '' }],
    correctIndex: 0,
    explanation: ''
  };
}

function fromItem(item: ListeningExercise): ListeningForm {
  return {
    title: item.title,
    description: item.description,
    audioUrl: item.audioUrl,
    mediaType: item.mediaType === 'video' ? 'video' : 'audio',
    transcript: item.transcript,
    translation: item.translation,
    imageUrls: [...(item.imageUrls ?? [])],
    order: item.order,
    isPublished: item.isPublished,
    timeLimitMinutes: item.timeLimitMinutes ?? 0,
    questions: item.questions.map(q => ({
      questionId: q.questionId,
      content: q.content,
      options: q.options.map(o => ({ optionId: o.optionId, text: o.text })),
      correctIndex: Math.max(0, q.options.findIndex(o => o.optionId === q.correctOptionId)),
      explanation: q.explanation
    }))
  };
}
