import { Component, inject, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { Lesson } from '../../../models';
import { CourseImagePickerComponent } from '../../shared/course-image-picker/course-image-picker.component';
import { LessonVocabularyEditorComponent, createVocabularyArray } from '../../shared/lesson-vocabulary-editor/lesson-vocabulary-editor.component';
import { LessonContentEditorComponent } from '../../shared/lesson-content-editor/lesson-content-editor.component';
import { LessonAttachmentsComponent } from '../lesson-attachments/lesson-attachments.component';
import { discountPercent, normalizeSalePrice, salePriceLowerThanPrice } from '../../../utils/course-price';

@Component({
  selector: 'app-edit-course',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, CourseImagePickerComponent, LessonVocabularyEditorComponent, LessonAttachmentsComponent, LessonContentEditorComponent],
  templateUrl: './edit-course.component.html',
  styleUrls: ['./edit-course.component.css']
})
export class EditCourseComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly route = inject(ActivatedRoute);
  readonly router = inject(Router);

  courseId = '';
  loading = false;
  deleting = false;
  pageLoading = true;
  /** Ảnh đại diện khóa học (data URL base64) */
  imageBase64 = '';

  form = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: ['', Validators.required],
    lecturer: ['', Validators.required],
    duration: ['', Validators.required],
    price: [0, [Validators.required, Validators.min(0)]],
    salePrice: new FormControl<number | null>(null, Validators.min(0)),
    isHidden: [false],
    lessons: this.fb.array([] as ReturnType<typeof this.createLessonGroup>[])
  }, { validators: salePriceLowerThanPrice });

  /** % giảm giá xem trước, 0 nếu không giảm */
  get previewDiscount(): number {
    const { price, salePrice } = this.form.getRawValue();
    return discountPercent(Number(price), normalizeSalePrice(salePrice));
  }

  get lessons(): FormArray {
    return this.form.get('lessons') as FormArray;
  }

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      this.router.navigate(['/courses']);
      return;
    }
    this.loadCourse();
  }

  private loadCourse(): void {
    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (course) => {
        this.form.patchValue({
          title: course.title,
          description: course.description,
          lecturer: course.lecturer,
          duration: course.duration,
          price: course.price,
          salePrice: course.salePrice ?? null,
          isHidden: course.isHidden
        });
        this.imageBase64 = course.imageBase64 ?? '';

        this.lessons.clear();
        const sorted = [...course.lessons].sort((a, b) => a.order - b.order);
        if (sorted.length === 0) {
          this.addLesson();
        } else {
          sorted.forEach(l => this.lessons.push(this.createLessonGroup(l)));
        }
        this.pageLoading = false;
      },
      error: () => {
        this.toast.error('Không thể tải thông tin khóa học.');
        this.router.navigate(['/courses']);
      }
    });
  }

  createLessonGroup(lesson?: Partial<Lesson> & { order?: number }) {
    return this.fb.nonNullable.group({
      lessonId: [lesson?.lessonId ?? ''],
      title: [lesson?.title ?? '', Validators.required],
      content: [lesson?.content ?? '', Validators.required],
      order: [lesson?.order ?? 1, [Validators.required, Validators.min(1)]],
      vocabularies: createVocabularyArray(lesson?.vocabularies)
    });
  }

  /** Thêm bài học; focus = true thì cuộn tới bài mới và đặt con trỏ vào ô Tiêu đề */
  addLesson(focus = false): void {
    this.lessons.push(this.createLessonGroup({ order: this.lessons.length + 1 }));
    if (focus) this.focusLesson(this.lessons.length - 1);
  }

  private focusLesson(index: number): void {
    // Chờ Angular render khung bài học mới rồi mới cuộn tới
    setTimeout(() => {
      const el = document.getElementById(`lesson-${index}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.querySelector<HTMLInputElement>('input[formControlName="title"]')?.focus({ preventScroll: true });
    });
  }

  /** Bài chưa lưu và chưa nhập gì (tiêu đề, nội dung, từ vựng đều trống) */
  private isLessonEmpty(index: number): boolean {
    const v = this.lessons.at(index).getRawValue() as {
      lessonId: string; title: string; content: string;
      vocabularies: { word: string; reading: string; meaning: string }[];
    };
    return !v.lessonId
      && !v.title.trim()
      && !v.content.trim()
      && v.vocabularies.every(w => !w.word.trim() && !w.reading.trim() && !w.meaning.trim());
  }

  async removeLesson(index: number): Promise<void> {
    if (this.isLessonEmpty(index)) {
      const ok = await this.confirmDialog.confirm({
        title: 'Xóa bài học',
        message: `Xóa bài học số ${index + 1}? Bài học này chưa có nội dung.`
      });
      if (ok) this.lessons.removeAt(index);
      return;
    }

    const title = String(this.lessons.at(index).get('title')?.value ?? '').trim();
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài học',
      message: `Gỡ bài học ${title ? `"${title}"` : `số ${index + 1}`} khỏi khóa học? Bài học chỉ bị xóa khi bạn bấm Lưu khóa học. Khi đó ảnh, video và tài liệu đính kèm của bài cũng bị xóa vĩnh viễn. Nếu rời trang mà không lưu, bài học và file vẫn được giữ nguyên.`,
      confirmText: 'Xóa',
      requireTypedCode: true
    });
    if (!ok) return;
    this.lessons.removeAt(index);
  }

  async deleteCourse(): Promise<void> {
    const courseTitle = String(this.form.get('title')?.value ?? '').trim() || this.courseId;
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa vĩnh viễn khóa học',
      message: `Xóa vĩnh viễn khóa học "${courseTitle}"? Bài học, file, bài kiểm tra và tiến độ liên quan cũng sẽ bị xóa và không thể khôi phục.`,
      confirmText: 'Xóa vĩnh viễn',
      requireTypedCode: true
    });
    if (!ok) return;
    this.deleting = true;
    this.courseService.deleteCourse(this.courseId).subscribe({
      next: () => {
        this.toast.success('Đã xóa khóa học.');
        void this.router.navigate(['/courses']);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Xóa khóa học thất bại.');
        this.deleting = false;
      }
    });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    const raw = this.form.getRawValue();

    this.courseService.updateCourse(this.courseId, {
      title: raw.title,
      description: raw.description,
      lecturer: raw.lecturer,
      duration: raw.duration,
      price: raw.price,
      salePrice: normalizeSalePrice(raw.salePrice),
      isHidden: raw.isHidden,
      imageBase64: this.imageBase64,
      lessons: raw.lessons.map(l => ({
        lessonId: l.lessonId || undefined,
        title: l.title,
        content: l.content,
        order: l.order,
        vocabularies: l.vocabularies
      }))
    }).subscribe({
      next: () => {
        this.toast.success('Cập nhật khóa học thành công!');
        this.router.navigate(['/courses']);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Cập nhật khóa học thất bại.');
        this.loading = false;
      },
      complete: () => (this.loading = false)
    });
  }
}
