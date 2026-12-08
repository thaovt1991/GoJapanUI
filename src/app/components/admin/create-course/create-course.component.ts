import { Component, inject, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { CourseImagePickerComponent } from '../../shared/course-image-picker/course-image-picker.component';
import { discountPercent, normalizeSalePrice, salePriceLowerThanPrice } from '../../../utils/course-price';

@Component({
  selector: 'app-create-course',
  standalone: true,
  imports: [ReactiveFormsModule, CourseImagePickerComponent],
  templateUrl: './create-course.component.html',
  styleUrls: ['./create-course.component.css']
})
export class CreateCourseComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly router = inject(Router);

  loading = false;
  /** Ảnh đại diện khóa học (data URL base64) */
  imageBase64 = '';

  form = this.fb.nonNullable.group({
    courseId: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9_-]+$/)]],
    title: ['', Validators.required],
    description: ['', Validators.required],
    lecturer: ['', Validators.required],
    duration: ['', Validators.required],
    price: [0, [Validators.required, Validators.min(0)]],
    salePrice: new FormControl<number | null>(null, Validators.min(0)),
    lessons: this.fb.array([this.createLessonGroup(1)])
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
    if (!this.lessons.length) {
      this.addLesson();
    }
  }

  createLessonGroup(order: number) {
    return this.fb.nonNullable.group({
      title: ['', Validators.required],
      content: ['', Validators.required],
      order: [order, [Validators.required, Validators.min(1)]]
    });
  }

  addLesson(): void {
    this.lessons.push(this.createLessonGroup(this.lessons.length + 1));
  }

  async removeLesson(index: number): Promise<void> {
    const title = String(this.lessons.at(index).get('title')?.value ?? '').trim();
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài học',
      message: `Xóa bài học ${title ? `"${title}"` : `số ${index + 1}`}? Nội dung đã nhập sẽ bị mất.`
    });
    if (!ok) return;
    this.lessons.removeAt(index);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    const raw = this.form.getRawValue();
    this.courseService.createCourse({
      ...raw,
      salePrice: normalizeSalePrice(raw.salePrice),
      imageBase64: this.imageBase64
    }).subscribe({
      next: () => {
        this.toast.success('Tạo khóa học thành công!');
        this.router.navigate(['/courses']);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Tạo khóa học thất bại.');
        this.loading = false;
      },
      complete: () => (this.loading = false)
    });
  }
}
