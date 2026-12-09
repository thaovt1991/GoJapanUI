import { Component, Input, ViewEncapsulation, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { lessonContentToHtml, sanitizeLessonHtml } from '../../../utils/lesson-content';

/**
 * Hiển thị nội dung bài học (HTML từ trình soạn thảo hoặc văn bản thuần kiểu cũ).
 * HTML đã được lọc bằng DOMPurify (chỉ giữ định dạng, ảnh https, iframe YouTube/Vimeo)
 * nên mới bypass sanitizer của Angular — sanitizer Angular xóa style màu chữ và iframe video.
 */
@Component({
  selector: 'app-lesson-content-view',
  standalone: true,
  template: `<div class="ql-editor lesson-content-html" [innerHTML]="html"></div>`,
  styleUrl: './lesson-content-view.component.css',
  encapsulation: ViewEncapsulation.None
})
export class LessonContentViewComponent {
  private readonly sanitizer = inject(DomSanitizer);

  html: SafeHtml = '';

  @Input() set content(value: string | null | undefined) {
    this.html = this.sanitizer.bypassSecurityTrustHtml(sanitizeLessonHtml(lessonContentToHtml(value)));
  }
}
