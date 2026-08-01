import { Component, inject, OnInit } from '@angular/core';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { Lesson } from '../../../models';

@Component({
  selector: 'app-edit-course',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './edit-course.component.html',
  styleUrls: ['./edit-course.component.css']
})
export class EditCourseComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  readonly router = inject(Router);

  courseId = '';
  loading = false;
  deleting = false;
  pageLoading = true;

  form = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: ['', Validators.required],
    lecturer: ['', Validators.required],
    duration: ['', Validators.required],
    price: [0, [Validators.required, Validators.min(0)]],
    isHidden: [false],
    lessons: this.fb.array([] as ReturnType<typeof this.createLessonGroup>[])
  });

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
          isHidden: course.isHidden
        });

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
      order: [lesson?.order ?? 1, [Validators.required, Validators.min(1)]]
    });
  }

  addLesson(): void {
    this.lessons.push(this.createLessonGroup({ order: this.lessons.length + 1 }));
  }

  removeLesson(index: number): void {
    this.lessons.removeAt(index);
  }

  deleteCourse(): void {
    if (!confirm(`Xóa vĩnh viễn khóa học "${this.courseId}"? Bài học, file, bài kiểm tra và tiến độ liên quan cũng sẽ bị xóa.`)) {
      return;
    }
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
      isHidden: raw.isHidden,
      lessons: raw.lessons.map(l => ({
        lessonId: l.lessonId || undefined,
        title: l.title,
        content: l.content,
        order: l.order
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
