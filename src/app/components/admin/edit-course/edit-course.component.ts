import { Component, inject, OnInit, signal } from '@angular/core';
import { FormArray, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { Lesson, LessonTitleStyle } from '../../../models';
import { CourseImagePickerComponent } from '../../shared/course-image-picker/course-image-picker.component';
import { createVocabularyArray } from '../../shared/lesson-vocabulary-editor/lesson-vocabulary-editor.component';
import { LessonPreviewCardComponent } from '../../shared/lesson-preview-card/lesson-preview-card.component';
import { LessonEditDialogComponent } from '../../shared/lesson-edit-dialog/lesson-edit-dialog.component';
import { LessonAttachmentsComponent } from '../lesson-attachments/lesson-attachments.component';
import { discountPercent, normalizeSalePrice, salePriceLowerThanPrice } from '../../../utils/course-price';
import { normalizeLessonTitleStyle } from '../../../utils/lesson-title-style';
import { descendantKeys, LessonTreeMemo, MAX_LESSON_DEPTH, newLessonKey } from '../../../utils/lesson-tree';

type LessonGroup = ReturnType<EditCourseComponent['createLessonGroup']>;
type LessonDialogState =
  | { mode: 'create'; original: null; draft: LessonGroup }
  | { mode: 'edit'; original: LessonGroup; draft: LessonGroup };

@Component({
  selector: 'app-edit-course',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, CourseImagePickerComponent, LessonAttachmentsComponent, LessonPreviewCardComponent, LessonEditDialogComponent],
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
    lessons: this.fb.array([] as LessonGroup[], Validators.minLength(1))
  }, { validators: salePriceLowerThanPrice });

  /**
   * Popup thêm / sửa bài. `create`: `draft` là bài mới, bấm Thêm thì chính group này được đưa vào `lessons`.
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
        const ids = new Set(course.lessons.map(l => l.lessonId));
        course.lessons.forEach(l => this.lessons.push(this.createLessonGroup({
          ...l,
          // Bài cha không còn tồn tại → coi là bài cấp 1 để lưu lại không bị lỗi
          parentLessonId: l.parentLessonId && ids.has(l.parentLessonId) ? l.parentLessonId : ''
        })));
        this.pageLoading = false;
      },
      error: () => {
        this.toast.error('Không thể tải thông tin khóa học.');
        this.router.navigate(['/courses']);
      }
    });
  }

  createLessonGroup(lesson?: Partial<Lesson> & { order?: number; key?: string; parentKey?: string }) {
    return this.fb.nonNullable.group({
      lessonId: [lesson?.lessonId ?? ''],
      /** Khóa trong cây: lessonId với bài đã lưu, khóa tạm với bài mới */
      key: [lesson?.key || lesson?.lessonId || newLessonKey()],
      /** Khóa bài cha, '' = bài cấp 1 */
      parentKey: [lesson?.parentKey ?? lesson?.parentLessonId ?? ''],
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

  openEdit(original: LessonGroup): void {
    this.editing.set({ mode: 'edit', original, draft: this.createLessonGroup(original.getRawValue()) });
  }

  onDraftParentChange(draft: LessonGroup, parentKey: string): void {
    draft.controls.order.setValue(this.nextOrder(parentKey, draft.controls.key.value));
  }

  /** Bấm Thêm / Lưu trong popup (popup đã kiểm tra hợp lệ). `next` = "Lưu & thêm tiếp". */
  saveEdit(next = false): void {
    const e = this.editing();
    if (!e) return;

    if (e.mode === 'create') {
      this.lessons.push(e.draft);
      const title = e.draft.controls.title.value.trim();
      if (next) {
        // Mở popup trống cho bài kế tiếp trong cùng mục
        this.openCreate(e.draft.controls.parentKey.value);
        this.toast.success(`Đã thêm bài học "${title}". Nhập tiếp bài kế tiếp.`);
      } else {
        this.editing.set(null);
        this.toast.success(`Đã thêm bài học "${title}". Bấm "Lưu thay đổi" để lưu vào khóa học.`);
      }
      return;
    }

    const { original, draft } = e;
    const raw = draft.getRawValue();
    original.patchValue({ title: raw.title, content: raw.content, order: raw.order, parentKey: raw.parentKey, titleStyle: raw.titleStyle });
    original.setControl('vocabularies', draft.controls.vocabularies);
    this.editing.set(null);
    this.toast.success('Đã cập nhật bài học. Bấm "Lưu thay đổi" để lưu vào khóa học.');
  }

  cancelEdit(): void {
    this.editing.set(null);
  }

  /** Xóa bài học kèm toàn bộ mục con của nó */
  async removeLesson(group: LessonGroup): Promise<void> {
    const node = this.lessonTree.find(n => n.item === group);
    const title = group.controls.title.value.trim();
    const label = title ? `"${title}"` : `số ${node?.number ?? ''}`.trim();
    const childKeys = descendantKeys(this.lessonTree, group.controls.key.value);
    const removed = [group, ...this.lessonGroups.filter(g => childKeys.has(g.controls.key.value))];
    const hasSaved = removed.some(g => !!g.controls.lessonId.value);
    const childText = childKeys.size > 0 ? ` kèm ${childKeys.size} mục con` : '';

    const ok = await this.confirmDialog.confirm(hasSaved
      ? {
          title: 'Xóa bài học',
          message: `Gỡ bài học ${label}${childText} khỏi khóa học? Bài học chỉ bị xóa khi bạn bấm Lưu khóa học. Khi đó ảnh, video và tài liệu đính kèm của các bài này cũng bị xóa vĩnh viễn. Nếu rời trang mà không lưu, bài học và file vẫn được giữ nguyên.`,
          confirmText: 'Xóa',
          requireTypedCode: true
        }
      : {
          title: 'Xóa bài học',
          message: `Xóa bài học ${label}${childText}? Các bài này chưa được lưu nên nội dung đã nhập sẽ bị mất.`,
          // Xóa cả nhánh nhiều bài → bắt nhập mã như xóa hàng loạt
          requireTypedCode: childKeys.size > 0
        });
    if (ok) this.removeGroups(removed);
  }

  private removeGroups(removed: LessonGroup[]): void {
    for (let i = this.lessons.length - 1; i >= 0; i--) {
      if (removed.includes(this.lessons.at(i) as LessonGroup)) this.lessons.removeAt(i);
    }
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
      if (this.lessons.length === 0) this.toast.error('Khóa học cần ít nhất 1 bài học. Bấm "+ Thêm bài học" để thêm.');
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
        clientKey: l.lessonId ? undefined : l.key,
        parentLessonId: l.parentKey || undefined,
        titleStyle: l.titleStyle,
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
