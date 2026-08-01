import { Component, inject, OnInit, signal } from '@angular/core';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../../services/quiz.service';
import { ToastService } from '../../../services/toast.service';
import { QuizType, QuizTypeLabels, UpsertQuizRequest } from '../../../models';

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

  courseId = '';
  quizId: string | null = null;
  isNew = true;
  pageLoading = signal(true);
  saving = signal(false);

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

    return this.fb.nonNullable.group({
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
  }

  optionsOf(questionIndex: number): FormArray {
    return this.questions.at(questionIndex).get('options') as FormArray;
  }

  addQuestion(): void {
    const type = this.form.controls.quizType.value;
    const group = this.createQuestionGroup({
      order: this.questions.length + 1,
      isWriting: type === 'ReadingWriting'
    });
    this.questions.push(group);
  }

  removeQuestion(index: number): void {
    if (this.questions.length <= 1) return;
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

  private newId(): string {
    return crypto.randomUUID();
  }
}
