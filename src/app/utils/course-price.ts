import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Khóa học có đang giảm giá không: 0 ≤ salePrice < price. */
export function hasDiscount(price: number, salePrice?: number | null): salePrice is number {
  return salePrice !== null && salePrice !== undefined && salePrice >= 0 && salePrice < price;
}

/** % giảm giá làm tròn, 0 nếu không giảm. */
export function discountPercent(price: number, salePrice?: number | null): number {
  if (!hasDiscount(price, salePrice) || price <= 0) return 0;
  return Math.round(((price - salePrice) / price) * 100);
}

/** Chuẩn hóa giá khuyến mãi từ ô nhập: rỗng / không phải số → null. */
export function normalizeSalePrice(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Validator cho FormGroup có control `price` và `salePrice`:
 * giá khuyến mãi (nếu nhập) phải nhỏ hơn giá gốc → lỗi `saleNotLower`.
 */
export const salePriceLowerThanPrice: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const price = Number(group.get('price')?.value ?? 0);
  const sale = normalizeSalePrice(group.get('salePrice')?.value);
  if (sale === null) return null;
  return sale < price ? null : { saleNotLower: true };
};
