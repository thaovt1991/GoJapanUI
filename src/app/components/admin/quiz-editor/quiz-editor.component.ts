import { Component, inject, OnInit, signal } from '@angular/core';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../../services/quiz.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { QuizType, QuizTypeLabels, UpsertQuizRequest } from '../../../models';
import { QUIZ_IMPORT_ACCEPT, QuizImportService } from '../../../services/quiz-import.service';
import { QuizImportResult } from '../../../utils/quiz-import-parser';

@Component({
  selector: 'app-quiz-editor',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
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

  courseId = '';
  quizId: string | null = null;
  isNew = true;
  pageLoading = signal(true);
  saving = signal(false);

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
          sorted.forEach(q => this.questions.push(this.createQuestionGroup(q)));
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
    isWriting?: boolean;
    options?: { optionId: string; text: string }[];
    correctOptionId?: string | null;
    correctTextAnswer?: string | null;
    points?: number;
    order?: number;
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
      passage: [q?.passage ?? ''],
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
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa câu hỏi',
      message: `Xóa câu hỏi số ${index + 1}? Nội dung câu hỏi và các đáp án đã nhập sẽ bị mất.`
    });
    if (!ok) return;
    this.questions.removeAt(index);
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

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('Vui lòng điền đầy đủ thông tin bắt buộc.');
      return;
    }

    const raw = this.form.getRawValue();
    const quizType = raw.quizType;

    const questions = raw.questions.map((q, idx) => {
      const filledOptions = q.options
        .filter(o => o.text.trim().length > 0)
        .map(o => ({ optionId: o.optionId || this.newId(), text: o.text.trim() }));

      const isWriting = quizType === 'ReadingWriting' && q.isWriting;

      return {
        questionId: q.questionId || undefined,
        content: q.content.trim(),
        audioUrl: quizType === 'Listening' ? (q.audioUrl?.trim() || null) : null,
        passage: quizType === 'ReadingWriting' ? (q.passage?.trim() || null) : null,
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
      if (quizType === 'Listening' && !q.audioUrl) {
        this.toast.error('Câu nghe cần có URL audio/video.');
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
      this.questions.push(this.createQuestionGroup({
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
