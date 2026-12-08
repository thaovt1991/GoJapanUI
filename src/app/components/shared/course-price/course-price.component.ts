import { Component, Input } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { discountPercent, hasDiscount } from '../../../utils/course-price';

/**
 * Hiển thị giá khóa học. Nếu có giảm giá: giá khuyến mãi nổi bật (đỏ, đậm),
 * giá gốc gạch ngang và nhãn "-xx%".
 * Dùng: <app-course-price [price]="course.price" [salePrice]="course.salePrice" />
 */
@Component({
  selector: 'app-course-price',
  standalone: true,
  imports: [CurrencyPipe],
  template: `
    @if (discounted) {
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="text-lg font-bold text-red-600">{{ salePrice | currency:'VND':'symbol':'1.0-0' }}</span>
        <span class="text-sm text-slate-400 line-through">{{ price | currency:'VND':'symbol':'1.0-0' }}</span>
        <span class="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white shadow-sm">-{{ percent }}%</span>
      </div>
    } @else {
      <p class="font-semibold text-primary-600">{{ price | currency:'VND':'symbol':'1.0-0' }}</p>
    }
  `
})
export class CoursePriceComponent {
  @Input() price = 0;
  @Input() salePrice: number | null | undefined = null;

  get discounted(): boolean {
    return hasDiscount(this.price, this.salePrice);
  }

  get percent(): number {
    return discountPercent(this.price, this.salePrice);
  }
}
