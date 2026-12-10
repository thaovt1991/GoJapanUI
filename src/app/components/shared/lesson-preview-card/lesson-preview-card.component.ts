import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild, signal } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { LessonTitleStyle, LessonVocabulary } from '../../../models';
import { LessonTitleStyleDirective } from '../../../directives/lesson-title-style.directive';
import { LessonContentViewComponent } from '../lesson-content-view/lesson-content-view.component';

/** Số từ vựng hiện khi thẻ đang thu gọn */
const VOCAB_PREVIEW_COUNT = 6;

/**
 * Thẻ xem trước một bài học đã thêm (trang Tạo / Sửa khóa học): tiêu đề, nội dung đã định dạng,
 * từ vựng; có nút Thêm mục con / Sửa / Xóa. Nội dung riêng của từng trang (file đính kèm...) chèn qua ng-content.
 */
@Component({
  selector: 'app-lesson-preview-card',
  standalone: true,
  imports: [LessonContentViewComponent, LessonTitleStyleDirective],
  templateUrl: './lesson-preview-card.component.html',
  host: { class: 'block' }
})
export class LessonPreviewCardComponent implements AfterViewInit, OnDestroy {
  /** FormGroup bài học: title, order, content, vocabularies */
  @Input({ required: true }) group!: FormGroup;
  @Input() disabled = false;
  /** Số hiển thị theo vị trí trong cây, vd "1.2" — rỗng thì hiện Thứ tự */
  @Input() number = '';
  /** Số mục con trực tiếp */
  @Input() childCount = 0;
  /** Hiện nút "+ Mục con" (ẩn khi bài đã ở cấp tối đa) */
  @Input() canAddChild = false;
  @Output() addChild = new EventEmitter<void>();
  @Output() edit = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();

  @ViewChild('contentBox') private contentBox?: ElementRef<HTMLDivElement>;

  readonly expanded = signal(false);
  /** Nội dung dài hơn khung thu gọn */
  readonly contentOverflow = signal(false);
  readonly vocabPreviewCount = VOCAB_PREVIEW_COUNT;

  private resizeObserver?: ResizeObserver;

  get title(): string {
    return String(this.group.get('title')?.value ?? '');
  }

  get titleStyle(): LessonTitleStyle | null {
    return (this.group.get('titleStyle')?.value ?? null) as LessonTitleStyle | null;
  }

  get order(): number {
    return Number(this.group.get('order')?.value);
  }

  get content(): string {
    return String(this.group.get('content')?.value ?? '');
  }

  get vocabularies(): LessonVocabulary[] {
    return (this.group.get('vocabularies')?.value ?? []) as LessonVocabulary[];
  }

  get canExpand(): boolean {
    return this.contentOverflow() || this.vocabularies.length > VOCAB_PREVIEW_COUNT;
  }

  ngAfterViewInit(): void {
    const box = this.contentBox?.nativeElement;
    const inner = box?.firstElementChild;
    if (!box || !inner || typeof ResizeObserver === 'undefined') return;
    // Theo dõi chiều cao nội dung (ảnh tải xong, sửa bài...) để biết có cần nút "Xem đầy đủ"
    this.resizeObserver = new ResizeObserver(() => {
      this.contentOverflow.set(inner.scrollHeight > box.clientHeight + 1 || this.expanded());
    });
    this.resizeObserver.observe(inner);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }
}
