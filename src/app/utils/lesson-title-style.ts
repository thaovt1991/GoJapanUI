import { LessonTitleStyle } from '../models';

/**
 * Bảng màu tiêu đề bài học — giữ khớp với backend (LessonMapping.TitleColors).
 * Dùng sắc độ 700: đủ tương phản (≥ 4.5:1) trên nền trắng và nền highlight của menu.
 */
export const LESSON_TITLE_COLORS: readonly { value: string; label: string }[] = [
  { value: '#b91c1c', label: 'Đỏ' },
  { value: '#c2410c', label: 'Cam' },
  { value: '#a16207', label: 'Vàng đậm' },
  { value: '#15803d', label: 'Xanh lá' },
  { value: '#0f766e', label: 'Xanh ngọc' },
  { value: '#1d4ed8', label: 'Xanh dương' },
  { value: '#4338ca', label: 'Chàm' },
  { value: '#7e22ce', label: 'Tím' },
  { value: '#be185d', label: 'Hồng' }
];

const ALLOWED = new Set(LESSON_TITLE_COLORS.map(c => c.value));

/** Màu hợp lệ trong bảng màu, ngược lại null (= màu mặc định) */
export function lessonTitleColor(style: LessonTitleStyle | null | undefined): string | null {
  const color = style?.color?.trim().toLowerCase();
  return color && ALLOWED.has(color) ? color : null;
}

/** Chuẩn hóa: bỏ màu ngoài bảng; không có gì đặc biệt → null */
export function normalizeLessonTitleStyle(style: LessonTitleStyle | null | undefined): LessonTitleStyle | null {
  if (!style) return null;
  const result: LessonTitleStyle = {
    bold: !!style.bold,
    italic: !!style.italic,
    underline: !!style.underline,
    color: lessonTitleColor(style)
  };
  return result.bold || result.italic || result.underline || result.color ? result : null;
}
