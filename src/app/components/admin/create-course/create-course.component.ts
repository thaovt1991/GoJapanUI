import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { filter, lastValueFrom, tap } from 'rxjs';
import { AbstractControl, FormArray, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { CourseService } from '../../../services/course.service';
import { CourseFileService } from '../../../services/course-file.service';
import { CourseDetail } from '../../../models';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { CourseImagePickerComponent } from '../../shared/course-image-picker/course-image-picker.component';
import { LessonVocabularyEditorComponent, createVocabularyArray } from '../../shared/lesson-vocabulary-editor/lesson-vocabulary-editor.component';
import { LessonContentEditorComponent } from '../../shared/lesson-content-editor/lesson-content-editor.component';
import { discountPercent, normalizeSalePrice, salePriceLowerThanPrice } from '../../../utils/course-price';

/** File Admin chọn đính kèm, chờ upload sau khi khóa học được tạo (lúc đó bài học mới có lessonId). */
interface PendingFile {
  id: number;
  file: File;
  /** Blob URL xem trước — chỉ với ảnh. */
  previewUrl: string | null;
}

const MAX_FILE_BYTES = 100 * 1024 * 1024;

@Component({
  selector: 'app-create-course',
  standalone: true,
  imports: [ReactiveFormsModule, CourseImagePickerComponent, LessonVocabularyEditorComponent, LessonContentEditorComponent],
  templateUrl: './create-course.component.html',
  styleUrls: ['./create-course.component.css']
})
export class CreateCourseComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly courseService = inject(CourseService);
  private readonly courseFileService = inject(CourseFileService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly router = inject(Router);

  loading = false;

  /** File chờ upload theo từng bài học (key = FormGroup của bài). */
  readonly pendingFiles = signal(new Map<AbstractControl, PendingFile[]>());
  /** Tiến độ upload khi lưu: đang tải file thứ `current`/`total`, `percent` của file hiện tại. */
  readonly uploadState = signal<{ current: number; total: number; fileName: string; percent: number } | null>(null);
  private pendingSeq = 0;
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
      order: [order, [Validators.required, Validators.min(1)]],
      vocabularies: createVocabularyArray()
    });
  }

  /** Thêm bài học; focus = true thì cuộn tới bài mới và đặt con trỏ vào ô Tiêu đề */
  addLesson(focus = false): void {
    this.lessons.push(this.createLessonGroup(this.lessons.length + 1));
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

  async removeLesson(index: number): Promise<void> {
    const group = this.lessons.at(index);
    const title = String(group.get('title')?.value ?? '').trim();
    const fileCount = this.filesOf(group).length;
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài học',
      message: `Xóa bài học ${title ? `"${title}"` : `số ${index + 1}`}? Nội dung đã nhập sẽ bị mất.`
        + (fileCount > 0 ? ` ${fileCount} file đã chọn đính kèm cũng sẽ bị bỏ.` : '')
    });
    if (!ok) return;

    this.filesOf(group).forEach(p => this.revokePreview(p));
    this.pendingFiles.update(map => {
      const next = new Map(map);
      next.delete(group);
      return next;
    });
    this.lessons.removeAt(index);
  }

  ngOnDestroy(): void {
    this.pendingFiles().forEach(list => list.forEach(p => this.revokePreview(p)));
  }

  // ── File đính kèm chờ upload ──

  filesOf(group: AbstractControl): PendingFile[] {
    return this.pendingFiles().get(group) ?? [];
  }

  onLessonFilesSelected(group: AbstractControl, event: Event): void {
    const input = event.target as HTMLInputElement;
    const selected = Array.from(input.files ?? []);
    input.value = '';

    const accepted: PendingFile[] = [];
    for (const file of selected) {
      if (file.size === 0) {
        this.toast.error(`File "${file.name}" rỗng.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        this.toast.error(`File "${file.name}" vượt quá 100 MB.`);
        continue;
      }
      accepted.push({
        id: ++this.pendingSeq,
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      });
    }
    if (accepted.length === 0) return;

    this.pendingFiles.update(map => {
      const next = new Map(map);
      next.set(group, [...(next.get(group) ?? []), ...accepted]);
      return next;
    });
  }

  async removePendingFile(group: AbstractControl, pending: PendingFile): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Bỏ file đính kèm',
      message: `Bỏ file "${pending.file.name}" khỏi bài học? File chưa được tải lên nên sẽ không được lưu.`,
      confirmText: 'Bỏ file'
    });
    if (!ok) return;

    this.revokePreview(pending);
    this.pendingFiles.update(map => {
      const next = new Map(map);
      next.set(group, (next.get(group) ?? []).filter(p => p.id !== pending.id));
      return next;
    });
  }

  fileIcon(file: File): string {
    if (file.type.startsWith('image/')) return '🖼️';
    if (file.type.startsWith('video/')) return '🎬';
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf')) return '📕';
    if (/\.(docx?|txt)$/.test(name)) return '📘';
    if (/\.(xlsx?|csv)$/.test(name)) return '📗';
    if (/\.pptx?$/.test(name)) return '📙';
    if (/\.(mp3|wav|m4a|ogg)$/.test(name)) return '🎧';
    return '📄';
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private revokePreview(p: PendingFile): void {
    if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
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
      next: (course) => void this.uploadPendingFiles(course),
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Tạo khóa học thất bại.');
        this.loading = false;
      }
    });
  }

  /**
   * Upload file đính kèm sau khi khóa học đã tạo.
   * Ghép bài trong form với bài trả về theo đúng quy tắc backend: sắp theo Order, giữ thứ tự gốc khi trùng
   * (LINQ OrderBy ổn định) → vị trí thứ k trong 2 danh sách là cùng một bài.
   */
  private async uploadPendingFiles(course: CourseDetail): Promise<void> {
    const sortedForm = this.lessons.controls
      .map((group, index) => ({ group, index, order: Number(group.get('order')?.value) }))
      .sort((a, b) => a.order - b.order || a.index - b.index);

    const jobs: { lessonId: string; file: File }[] = [];
    sortedForm.forEach((item, k) => {
      const lessonId = course.lessons[k]?.lessonId;
      if (!lessonId) return;
      this.filesOf(item.group).forEach(p => jobs.push({ lessonId, file: p.file }));
    });

    if (jobs.length === 0) {
      this.finishCreate(course, []);
      return;
    }

    const failed: string[] = [];
    for (let i = 0; i < jobs.length; i++) {
      const { lessonId, file } = jobs[i];
      this.uploadState.set({ current: i + 1, total: jobs.length, fileName: file.name, percent: 0 });
      try {
        await lastValueFrom(
          this.courseFileService.uploadLessonFile(course.courseId, lessonId, file).pipe(
            tap(event => {
              if (event.type === HttpEventType.UploadProgress && event.total) {
                const percent = Math.round((event.loaded / event.total) * 100);
                this.uploadState.update(s => (s ? { ...s, percent } : s));
              }
            }),
            filter(event => event.type === HttpEventType.Response)
          )
        );
      } catch {
        failed.push(file.name);
      }
    }

    this.uploadState.set(null);
    this.finishCreate(course, failed);
  }

  private finishCreate(course: CourseDetail, failed: string[]): void {
    this.loading = false;
    if (failed.length === 0) {
      this.toast.success('Tạo khóa học thành công!');
      this.router.navigate(['/courses']);
      return;
    }

    this.toast.error(
      `Khóa học đã được tạo nhưng ${failed.length} file tải lên thất bại: ${failed.join(', ')}. Vui lòng tải lại trong trang Sửa khóa học.`
    );
    this.router.navigate(['/admin/edit-course', course.courseId]);
  }
}
