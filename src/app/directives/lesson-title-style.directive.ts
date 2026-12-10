import { Directive, Input } from '@angular/core';
import { LessonTitleStyle } from '../models';
import { lessonTitleColor } from '../utils/lesson-title-style';

/**
 * Áp kiểu chữ / màu tiêu đề bài học do Admin thiết lập: `<span [appLessonTitleStyle]="lesson.titleStyle">`.
 * Màu inline nên luôn đè màu chữ mặc định (kể cả khi bài đang được chọn trong menu).
 */
@Directive({
  selector: '[appLessonTitleStyle]',
  standalone: true,
  host: {
    '[class.font-bold]': '!!titleStyle?.bold',
    '[class.italic]': '!!titleStyle?.italic',
    '[class.underline]': '!!titleStyle?.underline',
    '[class.underline-offset-2]': '!!titleStyle?.underline',
    '[style.color]': 'color'
  }
})
export class LessonTitleStyleDirective {
  @Input('appLessonTitleStyle') titleStyle: LessonTitleStyle | null | undefined = null;

  get color(): string | null {
    return lessonTitleColor(this.titleStyle);
  }
}
