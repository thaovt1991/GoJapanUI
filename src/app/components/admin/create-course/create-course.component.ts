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
  templateUrl: './create-course.component.html',
  styleUrls: ['./create-course.component.css']
})
export class CreateCourseComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  readonly router = inject(Router);

  loading = false;

  form = this.fb.nonNullable.group({
    courseId: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9_-]+$/)]],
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
