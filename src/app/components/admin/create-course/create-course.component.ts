import { Component, inject, OnDestroy, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { filter, lastValueFrom, tap } from 'rxjs';
import { AbstractControl, FormArray, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { CourseService } from '../../../services/course.service';
import { CourseFileService } from '../../../services/course-file.service';
import { CourseDetail, LessonTitleStyle, LessonVocabulary } from '../../../models';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { CourseImagePickerComponent } from '../../shared/course-image-picker/course-image-picker.component';
import { createVocabularyArray } from '../../shared/lesson-vocabulary-editor/lesson-vocabulary-editor.component';
import { LessonPreviewCardComponent } from '../../shared/lesson-preview-card/lesson-preview-card.component';
import { LessonEditDialogComponent } from '../../shared/lesson-edit-dialog/lesson-edit-dialog.component';
import { discountPercent, normalizeSalePrice, salePriceLowerThanPrice } from '../../../utils/course-price';
import { normalizeLessonTitleStyle } from '../../../utils/lesson-title-style';
import { descendantKeys, flattenLessonTree, LessonTreeMemo, MAX_LESSON_DEPTH, newLessonKey } from '../../../utils/lesson-tree';

/** File Admin chọn đính kèm, chờ upload sau khi khóa học được tạo (lúc đó bài học mới có lessonId). */
interface PendingFile {
  id: number;
  file: File;
  /** Blob URL xem trước — chỉ với ảnh. */
  previewUrl: string | null;
}

const MAX_FILE_BYTES = 100 * 1024 * 1024;

type LessonGroup = ReturnType<CreateCourseComponent['createLessonGroup']>;
type LessonDialogState =
  | { mode: 'create'; original: null; draft: LessonGroup }
  | { mode: 'edit'; original: LessonGroup; draft: LessonGroup };

@Component({
  selector: 'app-create-course',
  standalone: true,
  imports: [ReactiveFormsModule, NgTemplateOutlet, CourseImagePickerComponent, LessonPreviewCardComponent, LessonEditDialogComponent],
  templateUrl: './create-course.component.html',
  styleUrls: ['./create-course.component.css']
})
export class CreateCourseComponent implements OnDestroy {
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
    lessons: this.fb.array([] as LessonGroup[], Validators.minLength(1))
  }, { validators: salePriceLowerThanPrice });

  /**
   * Popup thêm / sửa bài. `create`: `draft` là bài mới, bấm Thêm thì chính group này (kèm file chờ upload) được đưa vào `lessons`.
   * `edit`: `draft` là bản sao của `original`, chỉ áp vào `original` khi bấm Lưu.
   */
  readonly editing = signal<LessonDialogState | null>(null);

  readonly maxDepth = MAX_LESSON_DEPTH;
  private readonly treeMemo = new LessonTreeMemo<LessonGroup>({
    key: g => g.controls.key.value,
    parent: g => g.controls.parentKey.value,
    order: g => Number(g.controls.order.value),
    title: g => g.controls.title.value.trim()
  });

  /** % giảm giá xem trước, 0 nếu không giảm */
  get previewDiscount(): number {
    const { price, salePrice } = this.form.getRawValue();
    return discountPercent(Number(price), normalizeSalePrice(salePrice));
  }

  get lessons(): FormArray {
    return this.form.get('lessons') as FormArray;
  }

  private get lessonGroups(): LessonGroup[] {
    return this.lessons.controls as LessonGroup[];
  }

  /** Bài đã thêm theo thứ tự đọc của cây (cha trước, các con theo Thứ tự) kèm cấp và số "1.2.3" */
  get lessonTree() {
    return this.treeMemo.tree(this.lessonGroups);
  }

  /** Danh sách chọn "Thuộc mục" cho bài `group` (null = bài mới) */
  parentOptionsFor(group: LessonGroup | null) {
    return this.treeMemo.parentOptions(this.lessonGroups, group ? group.controls.key.value : null);
  }

  /** Tiêu đề popup: "Sửa bài học: …", "Thêm mục con vào: 1.2. …" hoặc "Thêm bài học mới" */
  dialogHeading(e: LessonDialogState): string {
    if (e.mode === 'edit') return 'Sửa bài học: ' + e.original.controls.title.value;
    const key = e.draft.controls.parentKey.value;
    const node = key ? this.lessonTree.find(n => n.key === key) : undefined;
    return node ? `Thêm mục con vào: ${node.number}. ${node.item.controls.title.value.trim()}` : 'Thêm bài học mới';
  }

  createLessonGroup(lesson?: { title?: string; content?: string; order?: number; vocabularies?: LessonVocabulary[]; key?: string; parentKey?: string; titleStyle?: LessonTitleStyle | null }) {
    return this.fb.nonNullable.group({
      /** Khóa tạm trong cây — gửi lên làm clientKey để bài con tham chiếu */
      key: [lesson?.key || newLessonKey()],
      /** Khóa bài cha, '' = bài cấp 1 */
      parentKey: [lesson?.parentKey ?? ''],
      title: [lesson?.title ?? '', Validators.required],
      content: [lesson?.content ?? '', Validators.required],
      order: [lesson?.order ?? 1, [Validators.required, Validators.min(1)]],
      vocabularies: createVocabularyArray(lesson?.vocabularies),
      /** Kiểu chữ / màu tiêu đề, null = mặc định */
      titleStyle: new FormControl<LessonTitleStyle | null>(normalizeLessonTitleStyle(lesson?.titleStyle))
    });
  }

  /** Thứ tự gợi ý cho bài mới trong mục `parentKey` */
  private nextOrder(parentKey: string, excludeKey?: string): number {
    return this.treeMemo.nextOrder(this.lessonGroups, parentKey, excludeKey);
  }

  // ── Thêm / sửa bài trong popup ──

  /** Mở popup thêm bài mới vào mục `parentKey` ('' = bài cấp 1) */
  openCreate(parentKey = ''): void {
    this.editing.set({ mode: 'create', original: null, draft: this.createLessonGroup({ parentKey, order: this.nextOrder(parentKey) }) });
  }

  /** Bấm "+ Mục con" trên một bài */
  addChildTo(parent: LessonGroup): void {
    this.openCreate(parent.controls.key.value);
  }

  onDraftParentChange(draft: LessonGroup, parentKey: string): void {
    draft.controls.order.setValue(this.nextOrder(parentKey, draft.controls.key.value));
  }

  openEdit(original: LessonGroup): void {
    const draft = this.createLessonGroup(original.getRawValue());
    this.pendingFiles.update(map => new Map(map).set(draft, [...this.filesOf(original)]));
    this.editing.set({ mode: 'edit', original, draft });
  }

  /** File chờ upload trong popup khác với bài gốc */
  filesChanged(e: LessonDialogState): boolean {
    const before = e.original ? this.filesOf(e.original).map(p => p.id).join(',') : '';
    return this.filesOf(e.draft).map(p => p.id).join(',') !== before;
  }

  /** Bấm Thêm / Lưu trong popup (popup đã kiểm tra hợp lệ). `next` = "Lưu & thêm tiếp". */
  saveEdit(next = false): void {
    const e = this.editing();
    if (!e) return;

    if (e.mode === 'create') {
      // File chờ upload đang gắn với chính group này nên tự đi theo bài vừa thêm
      this.lessons.push(e.draft);
      const title = e.draft.controls.title.value.trim();
      if (next) {
        // Mở popup trống cho bài kế tiếp trong cùng mục
        this.openCreate(e.draft.controls.parentKey.value);
        this.toast.success(`Đã thêm bài học "${title}". Nhập tiếp bài kế tiếp.`);
      } else {
        this.editing.set(null);
        this.toast.success(`Đã thêm bài học "${title}".`);
      }
      return;
    }

    const { original, draft } = e;
    const raw = draft.getRawValue();
    original.patchValue({ title: raw.title, content: raw.content, order: raw.order, parentKey: raw.parentKey, titleStyle: raw.titleStyle });
    original.setControl('vocabularies', draft.controls.vocabularies);

    const oldFiles = this.filesOf(original);
    this.pendingFiles.update(map => {
      const next = new Map(map);
      next.set(original, next.get(draft) ?? []);
      next.delete(draft);
      return next;
    });
    this.revokeUnused(oldFiles);
    this.editing.set(null);
    this.toast.success('Đã cập nhật bài học.');
  }

  cancelEdit(): void {
    const e = this.editing();
    if (!e) return;
    const draftFiles = this.filesOf(e.draft);
    this.pendingFiles.update(map => {
      const next = new Map(map);
      next.delete(e.draft);
      return next;
    });
    this.revokeUnused(draftFiles);
    this.editing.set(null);
  }

  /** Xóa bài học kèm toàn bộ mục con của nó */
  async removeLesson(group: LessonGroup): Promise<void> {
    const node = this.lessonTree.find(n => n.item === group);
    const title = group.controls.title.value.trim();
    const childKeys = descendantKeys(this.lessonTree, group.controls.key.value);
    const removed = [group, ...this.lessonGroups.filter(g => childKeys.has(g.controls.key.value))];
    const files = removed.flatMap(g => this.filesOf(g));
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài học',
      message: `Xóa bài học ${title ? `"${title}"` : `số ${node?.number ?? ''}`}`
        + (childKeys.size > 0 ? ` kèm ${childKeys.size} mục con` : '')
        + '? Nội dung đã nhập sẽ bị mất.'
        + (files.length > 0 ? ` ${files.length} file đã chọn đính kèm cũng sẽ bị bỏ.` : ''),
      // Xóa cả nhánh nhiều bài → bắt nhập mã như xóa hàng loạt
      requireTypedCode: childKeys.size > 0
    });
    if (!ok) return;

    this.pendingFiles.update(map => {
      const next = new Map(map);
      removed.forEach(g => next.delete(g));
      return next;
    });
    this.revokeUnused(files);
    for (let i = this.lessons.length - 1; i >= 0; i--) {
      if (removed.includes(this.lessons.at(i) as LessonGroup)) this.lessons.removeAt(i);
    }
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

    this.pendingFiles.update(map => {
      const next = new Map(map);
      next.set(group, (next.get(group) ?? []).filter(p => p.id !== pending.id));
      return next;
    });
    this.revokeUnused([pending]);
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

  /** Thu hồi blob URL của các file không còn nằm trong danh sách nào (bài gốc và bản sao trong popup dùng chung file) */
  private revokeUnused(files: PendingFile[]): void {
    const used = new Set<number>();
    this.pendingFiles().forEach(list => list.forEach(p => used.add(p.id)));
    files.filter(p => !used.has(p.id)).forEach(p => this.revokePreview(p));
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      if (this.lessons.length === 0) this.toast.error('Khóa học cần ít nhất 1 bài học. Bấm "+ Thêm bài học" để thêm.');
      return;
    }

    this.loading = true;
    const raw = this.form.getRawValue();
    this.courseService.createCourse({
      ...raw,
      salePrice: normalizeSalePrice(raw.salePrice),
      imageBase64: this.imageBase64,
      lessons: raw.lessons.map(l => ({
        title: l.title,
        content: l.content,
        order: l.order,
        vocabularies: l.vocabularies,
        clientKey: l.key,
        parentLessonId: l.parentKey || undefined,
        titleStyle: l.titleStyle
      }))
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
   * Ghép bài trong form với bài trả về theo đúng quy tắc backend (LessonTree.OrderByTree): thứ tự đọc của cây,
   * các con sắp theo Order, giữ thứ tự gốc khi trùng → vị trí thứ k trong 2 danh sách là cùng một bài.
   */
  private async uploadPendingFiles(course: CourseDetail): Promise<void> {
    const formTree = flattenLessonTree(this.lessonGroups, {
      key: g => g.controls.key.value,
      parent: g => g.controls.parentKey.value,
      order: g => Number(g.controls.order.value)
    });

    const jobs: { lessonId: string; file: File }[] = [];
    formTree.forEach((node, k) => {
      const lessonId = course.lessons[k]?.lessonId;
      if (!lessonId) return;
      this.filesOf(node.item).forEach(p => jobs.push({ lessonId, file: p.file }));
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
