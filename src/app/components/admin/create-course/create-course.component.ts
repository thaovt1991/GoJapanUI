import { Component, inject, OnInit } from '@angular/core';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';

@Component({
  selector: 'app-create-course',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <div class="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div class="mb-8">
        <h1 class="text-3xl font-bold text-slate-900">Tạo khóa học mới</h1>
        <p class="mt-2 text-slate-500">Thiết lập thông tin khóa học và nội dung bài học chi tiết</p>
      </div>

      <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-6">
        <div class="card grid gap-4 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label class="mb-1 block text-sm font-medium">Tiêu đề khóa học</label>
            <input formControlName="title" class="input-field" placeholder="VD: N5 - Tiếng Nhật cơ bản" />
          </div>
          <div class="sm:col-span-2">
            <label class="mb-1 block text-sm font-medium">Mô tả</label>
            <textarea formControlName="description" rows="3" class="input-field" placeholder="Mô tả khóa học..."></textarea>
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium">Giảng viên</label>
            <input formControlName="lecturer" class="input-field" placeholder="Tên giảng viên" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium">Thời lượng</label>
            <input formControlName="duration" class="input-field" placeholder="VD: 8 tuần" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium">Giá (VND)</label>
            <input type="number" formControlName="price" class="input-field" min="0" />
          </div>
        </div>

        <div class="card">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="text-lg font-semibold text-slate-900">Danh sách bài học</h2>
            <button type="button" class="btn-secondary !py-2 !px-3" (click)="addLesson()">+ Thêm bài học</button>
          </div>

          <div formArrayName="lessons" class="space-y-4">
            @for (lesson of lessons.controls; track $index; let i = $index) {
              <div [formGroupName]="i" class="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div class="mb-3 flex items-center justify-between">
                  <span class="text-sm font-semibold text-slate-700">Bài học #{{ i + 1 }}</span>
                  @if (lessons.length > 1) {
                    <button type="button" class="text-sm text-red-500 hover:underline" (click)="removeLesson(i)">Xóa</button>
                  }
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <div class="sm:col-span-2">
                    <label class="mb-1 block text-xs font-medium text-slate-600">Tiêu đề</label>
                    <input formControlName="title" class="input-field" />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium text-slate-600">Thứ tự</label>
                    <input type="number" formControlName="order" class="input-field" min="1" />
                  </div>
                  <div class="sm:col-span-2">
                    <label class="mb-1 block text-xs font-medium text-slate-600">Nội dung / Video URL</label>
                    <textarea formControlName="content" rows="4" class="input-field" placeholder="Nội dung chi tiết hoặc link video..."></textarea>
                  </div>
                </div>
              </div>
            }
          </div>
        </div>

        <div class="flex justify-end gap-3">
          <button type="button" class="btn-secondary" (click)="router.navigate(['/courses'])">Hủy</button>
          <button type="submit" class="btn-primary" [disabled]="form.invalid || loading">
            {{ loading ? 'Đang tạo...' : 'Tạo khóa học' }}
          </button>
        </div>
      </form>
    </div>
  `
})
export class CreateCourseComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  readonly router = inject(Router);

  loading = false;

  form = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: ['', Validators.required],
    lecturer: ['', Validators.required],
    duration: ['', Validators.required],
    price: [0, [Validators.required, Validators.min(0)]],
    lessons: this.fb.array([this.createLessonGroup(1)])
  });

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

  removeLesson(index: number): void {
    this.lessons.removeAt(index);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.courseService.createCourse(this.form.getRawValue()).subscribe({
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
