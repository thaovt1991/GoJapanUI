import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../../services/quiz.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { QuizType, QuizTypeLabels, UpsertQuizRequest } from '../../../models';
import { QUIZ_IMPORT_ACCEPT, QuizImportService } from '../../../services/quiz-import.service';
import { QuizImportResult } from '../../../utils/quiz-import-parser';
import { CourseFileService } from '../../../services/course-file.service';
import {
  isAudioFileUrl, isEmbedVideoUrl, isSupportedMediaFile, isVideoFileUrl,
  QUIZ_MEDIA_ACCEPT, QUIZ_MEDIA_MAX_BYTES, toEmbedVideoUrl
} from '../../../utils/media-url';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ImageListEditorComponent } from '../../shared/image-list-editor/image-list-editor.component';

/** Ảnh minh họa gắn theo đoạn nghe (lưu chép vào từng câu) — khớp BE: QuizService.MaxQuestionImages */
const MAX_QUESTION_IMAGES = 10;

@Component({
  selector: 'app-quiz-editor',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, ImageListEditorComponent],
  templateUrl: './quiz-editor.component.html',
  styleUrls: ['./quiz-editor.component.css']
})
export class QuizEditorComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly quizService = inject(QuizService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly importService = inject(QuizImportService);
  private readonly courseFileService = inject(CourseFileService);
  private readonly sanitizer = inject(DomSanitizer);

  courseId = '';
  quizId: string | null = null;
  isNew = true;
  pageLoading = signal(true);
  saving = signal(false);

  // ── Tải audio / video cho câu Nghe ──
  readonly mediaAccept = QUIZ_MEDIA_ACCEPT;
  /** Các câu (theo control, không theo chỉ số vì chỉ số đổi khi xóa câu) đang tải file lên */
  private readonly uploadingControls = signal<ReadonlySet<AbstractControl>>(new Set());
  /** Các câu đang tải ảnh minh họa lên */
  private readonly imageUploadingControls = signal<ReadonlySet<AbstractControl>>(new Set());
  readonly anyUploading = computed(() => this.uploadingControls().size > 0 || this.imageUploadingControls().size > 0);
  readonly maxQuestionImages = MAX_QUESTION_IMAGES;
  private readonly embedUrlCache = new Map<string, SafeResourceUrl>();

  // ── Import câu hỏi từ file ──
  readonly importAccept = QUIZ_IMPORT_ACCEPT;
  readonly optionLetters = ['A', 'B', 'C', 'D'];
  importing = signal(false);
  importFileName = signal('');
  importResult = signal<QuizImportResult | null>(null);
  importMode = signal<'replace' | 'append'>('replace');
  showImportGuide = signal(false);

  readonly quizTypes: { value: QuizType; label: string }[] = [
    { value: 'MultipleChoice', label: QuizTypeLabels.MultipleChoice },
    { value: 'Listening', label: QuizTypeLabels.Listening },
    { value: 'ReadingWriting', label: QuizTypeLabels.ReadingWriting }
  ];

  form = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: [''],
    quizType: ['MultipleChoice' as QuizType | string, Validators.required],
    timeLimitMinutes: [30, [Validators.required, Validators.min(0)]],
    passingScorePercent: [60, [Validators.required, Validators.min(0), Validators.max(100)]],
    order: [1, [Validators.required, Validators.min(1)]],
    isPublished: [false],
    questions: this.fb.array([] as ReturnType<typeof this.createQuestionGroup>[])
  });

  get questions(): FormArray {
    return this.form.get('questions') as FormArray;
  }

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    const id = this.route.snapshot.paramMap.get('quizId');
    this.isNew = !id || id === 'new';
    this.quizId = this.isNew ? null : id;

    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      void this.router.navigate(['/courses']);
      return;
    }

    if (this.isNew) {
      this.addQuestion();
      this.pageLoading.set(false);
      return;
    }

    this.quizService.getAdmin(this.courseId, this.quizId!).subscribe({
      next: (quiz) => {
        this.form.patchValue({
          title: quiz.title,
          description: quiz.description,
          quizType: quiz.quizType,
          timeLimitMinutes: quiz.timeLimitMinutes,
          passingScorePercent: quiz.passingScorePercent,
          order: quiz.order,
          isPublished: quiz.isPublished
        });
        this.questions.clear();
        const sorted = [...quiz.questions].sort((a, b) => a.order - b.order);
        if (sorted.length === 0) {
          this.addQuestion();
        } else {
          sorted.forEach((q, idx) => this.questions.push(this.createQuestionGroup({
            ...q,
            sharedAudio: idx > 0 && !!q.audioUrl && q.audioUrl === sorted[idx - 1].audioUrl
          })));
          this.consolidateGroupImages();
        }
        this.pageLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải bài kiểm tra.');
        void this.router.navigate(['/admin/course-quizzes', this.courseId]);
      }
    });
  }

  createQuestionGroup(q?: {
    questionId?: string;
    content?: string;
    audioUrl?: string | null;
    passage?: string | null;
    imageUrls?: string[];
    isWriting?: boolean;
    options?: { optionId: string; text: string }[];
    correctOptionId?: string | null;
    correctTextAnswer?: string | null;
    points?: number;
    order?: number;
    /** Câu dùng chung audio / video với câu ngay trên (cùng đoạn nghe) — chỉ dùng trên giao diện */
    sharedAudio?: boolean;
  }) {
    const optionIdA = q?.options?.[0]?.optionId || this.newId();
    const optionIdB = q?.options?.[1]?.optionId || this.newId();
    const optionIdC = q?.options?.[2]?.optionId || this.newId();
    const optionIdD = q?.options?.[3]?.optionId || this.newId();

    const options = this.fb.array([
      this.fb.nonNullable.group({
        optionId: [optionIdA],
        text: [q?.options?.[0]?.text ?? '', Validators.required]
      }),
      this.fb.nonNullable.group({
        optionId: [optionIdB],
        text: [q?.options?.[1]?.text ?? '', Validators.required]
      }),
      this.fb.nonNullable.group({
        optionId: [optionIdC],
        text: [q?.options?.[2]?.text ?? '']
      }),
      this.fb.nonNullable.group({
        optionId: [optionIdD],
        text: [q?.options?.[3]?.text ?? '']
      })
    ]);

    const group = this.fb.nonNullable.group({
      questionId: [q?.questionId ?? ''],
      content: [q?.content ?? '', Validators.required],
      audioUrl: [q?.audioUrl ?? ''],
      sharedAudio: [q?.sharedAudio ?? false],
      passage: [q?.passage ?? ''],
      imageUrls: this.fb.nonNullable.control<string[]>([...(q?.imageUrls ?? [])]),
      isWriting: [q?.isWriting ?? false],
      correctOptionId: [q?.correctOptionId ?? optionIdA],
      correctTextAnswer: [q?.correctTextAnswer ?? ''],
      points: [q?.points ?? 1, [Validators.required, Validators.min(1)]],
      order: [q?.order ?? this.questions.length + 1, [Validators.required, Validators.min(1)]],
      options
    });

    // Câu viết không có lựa chọn → bỏ bắt buộc ở lựa chọn A/B để form vẫn hợp lệ
    const syncOptionValidators = (isWriting: boolean) => {
      [0, 1].forEach(i => {
        const ctrl = options.at(i).controls.text;
        ctrl.setValidators(isWriting ? [] : [Validators.required]);
        ctrl.updateValueAndValidity({ emitEvent: false });
      });
    };
    syncOptionValidators(group.controls.isWriting.value);
    group.controls.isWriting.valueChanges.subscribe(syncOptionValidators);

    return group;
  }

  optionsOf(questionIndex: number): FormArray {
    return this.questions.at(questionIndex).get('options') as FormArray;
  }

  /** Thêm câu hỏi; focus = true thì cuộn tới câu mới và đặt con trỏ vào ô nội dung */
  addQuestion(focus = false): void {
    const type = this.form.controls.quizType.value;
    const group = this.createQuestionGroup({
      order: this.questions.length + 1,
      isWriting: type === 'ReadingWriting'
    });
    this.questions.push(group);
    if (focus) this.focusQuestion(this.questions.length - 1);
  }

  private focusQuestion(index: number): void {
    // Chờ Angular render khung câu hỏi mới rồi mới cuộn tới
    setTimeout(() => {
      const el = document.getElementById(`question-${index}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.querySelector<HTMLTextAreaElement>('textarea[formControlName="content"]')?.focus({ preventScroll: true });
    });
  }

  async removeQuestion(index: number): Promise<void> {
    if (this.questions.length <= 1) return;
    if (this.isUploading(index)) {
      this.toast.error('Câu này đang tải file audio / video hoặc ảnh, vui lòng đợi xong rồi xóa.');
      return;
    }
    // Câu duy nhất của đoạn nghe → ảnh của đoạn mất theo
    const lostImages = this.isListening && this.isGroupHead(index) && this.isGroupEnd(index) ? this.imagesAt(index).length : 0;
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa câu hỏi',
      message: `Xóa câu hỏi số ${index + 1}? Nội dung câu hỏi và các đáp án đã nhập sẽ bị mất.${lostImages ? ` Đây là câu duy nhất của đoạn nghe nên ${lostImages} ảnh minh họa của đoạn cũng bị xóa vĩnh viễn khi bấm Lưu.` : ''}`
    });
    if (!ok) return;

    // Xóa câu đầu đoạn nghe → câu kế tiếp trong đoạn nhận lại audio, đoạn nghe không mất
    const next = this.questions.at(index + 1);
    if (this.isGroupHead(index) && next?.get('sharedAudio')?.value) {
      next.patchValue({
        sharedAudio: false,
        audioUrl: this.questions.at(index).get('audioUrl')?.value ?? '',
        imageUrls: this.imagesAt(index)
      });
    }
    this.questions.removeAt(index);
    if (index === 0 && this.questions.length > 0) this.questions.at(0).patchValue({ sharedAudio: false });
  }

  onQuizTypeChange(): void {
    const type = this.form.controls.quizType.value;
    for (let i = 0; i < this.questions.length; i++) {
      const q = this.questions.at(i);
      if (type === 'ReadingWriting') {
        // giữ nguyên isWriting — admin tự chọn
      } else if (type === 'Listening' || type === 'MultipleChoice') {
        q.patchValue({ isWriting: false });
      }
    }
  }

  // ───────────────────────── Audio / video câu Nghe ─────────────────────────

  get isListening(): boolean {
    return this.form.controls.quizType.value === 'Listening';
  }

  /** Câu đầu một đoạn nghe (nơi nhập audio / video dùng chung). */
  isGroupHead(index: number): boolean {
    return index === 0 || !this.questions.at(index).get('sharedAudio')?.value;
  }

  /** Câu cuối một đoạn nghe. */
  isGroupEnd(index: number): boolean {
    return index === this.questions.length - 1 || this.isGroupHead(index + 1);
  }

  /** Số thứ tự đoạn nghe (1, 2...) của câu đầu đoạn. */
  groupNumber(index: number): number {
    let n = 0;
    for (let i = 0; i <= index; i++) if (this.isGroupHead(i)) n++;
    return n;
  }

  /** Nhãn "Câu 1–3" của đoạn nghe bắt đầu tại câu head. */
  groupRangeLabel(head: number): string {
    let end = head;
    while (!this.isGroupEnd(end)) end++;
    return end === head ? `Câu ${head + 1}` : `Câu ${head + 1}–${end + 1}`;
  }

  /** Thêm câu mới vào cuối đoạn nghe (end = chỉ số câu cuối đoạn). */
  addQuestionToGroup(end: number): void {
    const group = this.createQuestionGroup({ sharedAudio: true, isWriting: false });
    this.questions.insert(end + 1, group);
    this.renumberOrders();
    this.focusQuestion(end + 1);
  }

  /** Tách câu thành đoạn nghe mới (các câu dùng chung phía sau đi theo); đoạn mới chưa có ảnh. */
  splitGroup(index: number): void {
    this.questions.at(index).patchValue({ sharedAudio: false, audioUrl: '', imageUrls: [] });
  }

  /** Gộp đoạn nghe bắt đầu tại câu index vào đoạn phía trên (bỏ audio của đoạn này). */
  async mergeIntoPrevGroup(index: number): Promise<void> {
    if (index === 0 || this.isUploading(index)) return;
    const url = (this.questions.at(index).get('audioUrl')?.value ?? '').trim();
    const images = this.imagesAt(index);
    const head = this.groupHeadOf(index - 1);
    const merged = [...this.imagesAt(head), ...images.filter(u => !this.imagesAt(head).includes(u))];
    if (merged.length > MAX_QUESTION_IMAGES) {
      this.toast.error(`Gộp xong đoạn nghe sẽ có ${merged.length} ảnh, vượt quá ${MAX_QUESTION_IMAGES} ảnh / đoạn. Hãy xóa bớt ảnh trước khi gộp.`);
      return;
    }
    if (url) {
      const ok = await this.confirmDialog.confirm({
        title: 'Gộp vào đoạn nghe trên',
        message: `Gộp đoạn nghe ${this.groupNumber(index)} vào đoạn nghe phía trên? Audio / video của đoạn này sẽ bị gỡ khỏi bài (file vẫn còn trong Quản lý file khóa học).${images.length ? ` ${images.length} ảnh minh họa được chuyển sang đoạn nghe phía trên.` : ''}`
      });
      if (!ok) return;
    }
    this.questions.at(head).patchValue({ imageUrls: merged });
    this.questions.at(index).patchValue({ sharedAudio: true, audioUrl: '', imageUrls: [] });
  }

  // ───────────────────────── Ảnh minh họa theo đoạn nghe ─────────────────────────
  // Ảnh của đoạn nằm ở control imageUrls của câu đầu đoạn; câu sau trong đoạn để rỗng. Khi lưu chép vào từng câu.

  private imagesAt(index: number): string[] {
    return [...((this.questions.at(index)?.get('imageUrls')?.value as string[] | undefined) ?? [])];
  }

  private groupHeadOf(index: number): number {
    let i = index;
    while (i > 0 && !this.isGroupHead(i)) i--;
    return i;
  }

  /** Mở đề: gộp ảnh của mọi câu trong đoạn lên câu đầu đoạn (theo thứ tự câu, bỏ trùng). */
  private consolidateGroupImages(): void {
    for (let i = 0; i < this.questions.length; i++) {
      if (this.isGroupHead(i)) continue;
      const head = this.groupHeadOf(i);
      const headImages = this.imagesAt(head);
      const extra = this.imagesAt(i).filter(u => !headImages.includes(u));
      if (extra.length) this.questions.at(head).patchValue({ imageUrls: [...headImages, ...extra] });
      this.questions.at(i).patchValue({ imageUrls: [] });
    }
  }

  /** Đánh lại thứ tự 1..n theo vị trí — câu chèn giữa đoạn nghe không bị đẩy xuống cuối khi lưu. */
  private renumberOrders(): void {
    this.questions.controls.forEach((c, i) => c.patchValue({ order: i + 1 }));
  }

  isUploading(index: number): boolean {
    const ctrl = this.questions.at(index);
    return this.uploadingControls().has(ctrl) || this.imageUploadingControls().has(ctrl);
  }

  /** Ảnh minh họa của đoạn nghe đang tải lên / tải xong (khóa Lưu, Xóa câu, Gộp đoạn trong lúc tải) */
  setImageUploading(ctrl: AbstractControl, on: boolean): void {
    const next = new Set(this.imageUploadingControls());
    if (on) next.add(ctrl); else next.delete(ctrl);
    this.imageUploadingControls.set(next);
  }

  private setUploading(ctrl: AbstractControl, on: boolean): void {
    const next = new Set(this.uploadingControls());
    if (on) next.add(ctrl); else next.delete(ctrl);
    this.uploadingControls.set(next);
  }

  onMediaSelected(event: Event, index: number): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // cho phép chọn lại cùng file
    if (!file) return;

    if (!isSupportedMediaFile(file)) {
      this.toast.error('Chỉ hỗ trợ file audio (mp3, wav, m4a, aac, ogg, flac) hoặc video (mp4, webm, mov).');
      return;
    }
    if (file.size > QUIZ_MEDIA_MAX_BYTES) {
      this.toast.error('File audio / video tối đa 100 MB.');
      return;
    }

    const ctrl = this.questions.at(index);
    this.setUploading(ctrl, true);
    this.courseFileService.uploadFile(this.courseId, file).subscribe({
      next: (uploaded) => {
        this.setUploading(ctrl, false);
        ctrl.patchValue({ audioUrl: uploaded.fileUrl });
        this.toast.success('Đã tải file lên. File cũng hiển thị trong Quản lý file khóa học.');
      },
      error: (err) => {
        this.setUploading(ctrl, false);
        this.toast.error(err.error?.message ?? 'Tải file thất bại.');
      }
    });
  }

  mediaKind(url: string | null | undefined): 'embed' | 'video' | 'audio' | null {
    const u = (url ?? '').trim();
    if (!/^https?:\/\//i.test(u)) return null;
    if (isEmbedVideoUrl(u)) return 'embed';
    if (isVideoFileUrl(u)) return 'video';
    if (isAudioFileUrl(u)) return 'audio';
    return null;
  }

  embedUrl(url: string): SafeResourceUrl {
    const u = url.trim();
    let safe = this.embedUrlCache.get(u);
    if (!safe) {
      safe = this.sanitizer.bypassSecurityTrustResourceUrl(toEmbedVideoUrl(u));
      this.embedUrlCache.set(u, safe);
    }
    return safe;
  }

  submit(): void {
    if (this.anyUploading()) {
      this.toast.error('Đang tải file audio / video hoặc ảnh, vui lòng đợi xong rồi lưu.');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('Vui lòng điền đầy đủ thông tin bắt buộc.');
      return;
    }

    const raw = this.form.getRawValue();
    const quizType = raw.quizType;

    // Câu dùng chung audio lấy link của câu đầu đoạn nghe
    let groupAudio = '';
    let groupNo = 0;
    let missingAudioGroup = 0;
    const audioOf = raw.questions.map((q, idx) => {
      if (idx === 0 || !q.sharedAudio) {
        groupNo++;
        groupAudio = q.audioUrl?.trim() ?? '';
        if (!groupAudio && !missingAudioGroup) missingAudioGroup = groupNo;
      }
      return groupAudio;
    });
    // Ảnh minh họa của đoạn nghe (nằm ở câu đầu đoạn) chép vào mọi câu trong đoạn
    let groupImages: string[] = [];
    const imagesOf = raw.questions.map((q, idx) => {
      if (idx === 0 || !q.sharedAudio) groupImages = [...(q.imageUrls ?? [])];
      return groupImages;
    });
    if (quizType === 'Listening' && missingAudioGroup) {
      this.toast.error(`Đoạn nghe ${missingAudioGroup} chưa có audio / video: tải file lên hoặc dán link.`);
      return;
    }

    const questions = raw.questions.map((q, idx) => {
      const filledOptions = q.options
        .filter(o => o.text.trim().length > 0)
        .map(o => ({ optionId: o.optionId || this.newId(), text: o.text.trim() }));

      const isWriting = quizType === 'ReadingWriting' && q.isWriting;

      return {
        questionId: q.questionId || undefined,
        content: q.content.trim(),
        audioUrl: quizType === 'Listening' ? (audioOf[idx] || null) : null,
        passage: quizType === 'ReadingWriting' ? (q.passage?.trim() || null) : null,
        // Đổi sang loại khác Nghe: ảnh ẩn khỏi giao diện nhưng vẫn giữ, không xóa
        imageUrls: quizType === 'Listening' ? [...imagesOf[idx]] : [...(q.imageUrls ?? [])],
        isWriting,
        options: isWriting ? [] : filledOptions,
        correctOptionId: isWriting ? null : (q.correctOptionId || filledOptions[0]?.optionId || null),
        correctTextAnswer: isWriting ? (q.correctTextAnswer?.trim() || null) : null,
        points: q.points,
        order: q.order || idx + 1
      };
    });

    for (const q of questions) {
      if (!q.isWriting && q.options.length < 2) {
        this.toast.error('Mỗi câu trắc nghiệm cần ít nhất 2 lựa chọn có nội dung.');
        return;
      }
      if (q.isWriting && !q.correctTextAnswer) {
        this.toast.error('Câu viết cần có đáp án đúng.');
        return;
      }
    }

    const request: UpsertQuizRequest = {
      title: raw.title.trim(),
      description: raw.description.trim(),
      quizType,
      timeLimitMinutes: raw.timeLimitMinutes,
      passingScorePercent: raw.passingScorePercent,
      order: raw.order,
      isPublished: raw.isPublished,
      questions
    };

    this.saving.set(true);
    const obs = this.isNew
      ? this.quizService.create(this.courseId, request)
      : this.quizService.update(this.courseId, this.quizId!, request);

    obs.subscribe({
      next: () => {
        this.toast.success(this.isNew ? 'Tạo bài kiểm tra thành công!' : 'Cập nhật thành công!');
        void this.router.navigate(['/admin/course-quizzes', this.courseId]);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Lưu thất bại.');
        this.saving.set(false);
      },
      complete: () => this.saving.set(false)
    });
  }

  // ───────────────────────── Import từ file ─────────────────────────

  async onImportFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // cho phép chọn lại cùng file
    if (!file) return;

    this.importing.set(true);
    try {
      const result = await this.importService.parseFile(file);
      if (result.questions.length === 0) {
        this.toast.error(result.warnings[0] ?? 'Không tìm thấy câu hỏi nào trong file.');
        return;
      }
      this.importFileName.set(file.name);
      // Nếu đang chỉ có 1 câu trống thì mặc định thay thế, ngược lại thêm vào cuối
      this.importMode.set(this.hasOnlyEmptyQuestions() ? 'replace' : 'append');
      this.importResult.set(result);
    } catch (err) {
      console.error(err);
      this.toast.error(err instanceof Error && err.message ? err.message : 'Không đọc được file.');
    } finally {
      this.importing.set(false);
    }
  }

  importWarningCount(result: QuizImportResult): number {
    return result.questions.filter(q => q.warnings.length > 0).length;
  }

  cancelImport(): void {
    this.importResult.set(null);
  }

  downloadImportTemplate(): void {
    this.importService.downloadExcelTemplate().catch(() => this.toast.error('Không tạo được file mẫu.'));
  }

  applyImport(): void {
    const result = this.importResult();
    if (!result) return;

    const hasWriting = result.questions.some(q => q.isWriting);
    const hasPassage = result.questions.some(q => !!q.passage);
    const hasAudio = result.questions.some(q => !!q.audioUrl);
    const currentType = this.form.controls.quizType.value;
    if ((hasWriting || hasPassage) && currentType !== 'ReadingWriting') {
      this.form.controls.quizType.setValue('ReadingWriting');
      this.toast.show('Đã chuyển loại bài sang "Đọc viết" vì file có câu viết / đoạn văn.');
    } else if (hasAudio && !hasWriting && !hasPassage && currentType === 'MultipleChoice') {
      this.form.controls.quizType.setValue('Listening');
      this.toast.show('Đã chuyển loại bài sang "Nghe" vì file có link audio.');
    }

    if (this.importMode() === 'replace') this.questions.clear();

    for (const q of result.questions) {
      const options = q.options.map(text => ({ optionId: this.newId(), text }));
      const prev = this.questions.length > 0 ? this.questions.at(this.questions.length - 1) : null;
      const prevAudio = prev ? this.groupAudioOf(this.questions.length - 1) : '';
      this.questions.push(this.createQuestionGroup({
        sharedAudio: !!prev && !!q.audioUrl && q.audioUrl === prevAudio,
        content: q.content,
        audioUrl: q.audioUrl,
        passage: q.passage,
        isWriting: q.isWriting,
        options,
        correctOptionId: q.isWriting ? null : (options[q.correctIndex ?? 0]?.optionId ?? null),
        correctTextAnswer: q.correctText,
        points: q.points,
        order: this.questions.length + 1
      }));
    }

    const { meta } = result;
    if (meta.title && !this.form.controls.title.value.trim()) this.form.controls.title.setValue(meta.title);
    if (meta.description && !this.form.controls.description.value.trim()) this.form.controls.description.setValue(meta.description);
    if (meta.timeLimitMinutes !== undefined) this.form.controls.timeLimitMinutes.setValue(meta.timeLimitMinutes);

    this.toast.success(`Đã nhập ${result.questions.length} câu hỏi. Kiểm tra lại rồi bấm Lưu.`);
    this.importResult.set(null);
  }

  /** Link audio của đoạn nghe chứa câu index. */
  private groupAudioOf(index: number): string {
    let i = index;
    while (!this.isGroupHead(i)) i--;
    return (this.questions.at(i).get('audioUrl')?.value ?? '').trim();
  }

  private hasOnlyEmptyQuestions(): boolean {
    return this.questions.controls.every(c => {
      const v = c.getRawValue() as { content: string; options: { text: string }[] };
      return !v.content.trim() && v.options.every(o => !o.text.trim());
    });
  }

  private newId(): string {
    return crypto.randomUUID();
  }
}
