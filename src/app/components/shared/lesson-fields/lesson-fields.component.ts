import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { LessonContentEditorComponent } from '../lesson-content-editor/lesson-content-editor.component';
import { LessonVocabularyEditorComponent } from '../lesson-vocabulary-editor/lesson-vocabulary-editor.component';
import { LessonParentOption, MAX_LESSON_DEPTH } from '../../../utils/lesson-tree';
import { LessonTitleStyle } from '../../../models';
import { LESSON_TITLE_COLORS, lessonTitleColor, normalizeLessonTitleStyle } from '../../../utils/lesson-title-style';
import { LessonTitleStyleDirective } from '../../../directives/lesson-title-style.directive';

type TitleFormat = 'bold' | 'italic' | 'underline';

/**
 * Các ô nhập của một bài học (Tiêu đề, Thứ tự, Nội dung, Từ vựng).
 * Dùng chung cho form "Thêm bài học mới" và popup "Sửa bài học" ở trang Tạo / Sửa khóa học.
 * FormGroup cần có các control: title, order, content, vocabularies (và parentKey nếu truyền parentOptions,
 * titleStyle nếu cho chỉnh kiểu chữ / màu tiêu đề).
 */
@Component({
  selector: 'app-lesson-fields',
  standalone: true,
  imports: [ReactiveFormsModule, LessonContentEditorComponent, LessonVocabularyEditorComponent, LessonTitleStyleDirective],
  templateUrl: './lesson-fields.component.html'
})
export class LessonFieldsComponent {
  @Input({ required: true }) group!: FormGroup;
  /** Tiền tố id cho ô nhập (ô Tiêu đề có id `${idPrefix}-title` để cuộn / focus) */
  @Input({ required: true }) idPrefix!: string;
  @Input() disabled = false;
  /** Danh sách chọn bài cha — null thì ẩn ô "Thuộc mục" */
  @Input() parentOptions: LessonParentOption[] | null = null;
  /** Người dùng đổi bài cha (giá trị '' = bài cấp 1) */
  @Output() parentChange = new EventEmitter<string>();

  readonly maxDepth = MAX_LESSON_DEPTH;
  readonly colors = LESSON_TITLE_COLORS;
  readonly formats: { key: TitleFormat; text: string; label: string; cls: string }[] = [
    { key: 'bold', text: 'B', label: 'In đậm tiêu đề', cls: 'font-bold' },
    { key: 'italic', text: 'I', label: 'In nghiêng tiêu đề', cls: 'italic font-serif' },
    { key: 'underline', text: 'U', label: 'Gạch chân tiêu đề', cls: 'underline' }
  ];

  get titleStyle(): LessonTitleStyle | null {
    return (this.group.get('titleStyle')?.value ?? null) as LessonTitleStyle | null;
  }

  get titleColor(): string | null {
    return lessonTitleColor(this.titleStyle);
  }

  toggleFormat(key: TitleFormat): void {
    this.updateStyle({ [key]: !this.titleStyle?.[key] });
  }

  setColor(color: string | null): void {
    this.updateStyle({ color });
  }

  private updateStyle(patch: Partial<LessonTitleStyle>): void {
    const control = this.group.get('titleStyle');
    if (!control) return;
    control.setValue(normalizeLessonTitleStyle({ ...(this.titleStyle ?? {}), ...patch }));
    control.markAsDirty();
  }

  isInvalid(name: string, error = 'required'): boolean {
    const c = this.group.get(name);
    return !!c && c.touched && c.hasError(error);
  }
}
