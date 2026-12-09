/** Tiện ích lịch (theo giờ máy người dùng, tuần bắt đầu từ Thứ 2). */

export type CalendarView = 'day' | 'week' | 'month' | 'year';

export const CALENDAR_VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'day', label: 'Ngày' },
  { value: 'week', label: 'Tuần' },
  { value: 'month', label: 'Tháng' },
  { value: 'year', label: 'Năm' }
];

/** Nhãn ngắn theo Date.getDay(): 0 = CN */
export const WEEKDAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
export const WEEKDAY_FULL_LABELS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'] as const;
/** Tiêu đề cột lưới tháng: T2 → CN */
export const WEEK_HEADER = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Cộng tháng, giữ ngày 1 để tránh nhảy tháng (31/01 + 1 tháng). */
export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

/** Thứ 2 của tuần chứa `date`, lúc 00:00. */
export function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const diff = (d.getDay() + 6) % 7; // CN=6, T2=0
  return addDays(d, -diff);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function startOfYear(date: Date): Date {
  return new Date(date.getFullYear(), 0, 1);
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

/** Khóa ngày theo giờ máy: yyyy-MM-dd */
export function dateKey(date: Date): string {
  return toLocalDateValue(date);
}

/** Các ngày của lưới tháng (đủ tuần, bắt đầu Thứ 2). */
export function monthGrid(date: Date): Date[] {
  const first = startOfMonth(date);
  const gridStart = startOfWeek(first);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const totalDays = Math.round((startOfWeek(last).getTime() - gridStart.getTime()) / 86_400_000) + 7;
  return Array.from({ length: totalDays }, (_, i) => addDays(gridStart, i));
}

/** Khoảng thời gian [from, to) cần tải dữ liệu cho chế độ xem. */
export function viewRange(view: CalendarView, anchor: Date): { from: Date; to: Date } {
  switch (view) {
    case 'day': {
      const from = startOfDay(anchor);
      return { from, to: addDays(from, 1) };
    }
    case 'week': {
      const from = startOfWeek(anchor);
      return { from, to: addDays(from, 7) };
    }
    case 'month': {
      const grid = monthGrid(anchor);
      return { from: grid[0], to: addDays(grid[grid.length - 1], 1) };
    }
    case 'year': {
      const from = startOfYear(anchor);
      return { from, to: new Date(from.getFullYear() + 1, 0, 1) };
    }
  }
}

/** Lùi / tiến một kỳ theo chế độ xem. */
export function shiftAnchor(view: CalendarView, anchor: Date, step: number): Date {
  switch (view) {
    case 'day': return addDays(anchor, step);
    case 'week': return addDays(anchor, step * 7);
    case 'month': return addMonths(anchor, step);
    case 'year': return new Date(anchor.getFullYear() + step, 0, 1);
  }
}

export function viewTitle(view: CalendarView, anchor: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dm = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  switch (view) {
    case 'day':
      return `${WEEKDAY_FULL_LABELS[anchor.getDay()]}, ${dm(anchor)}/${anchor.getFullYear()}`;
    case 'week': {
      const from = startOfWeek(anchor);
      const to = addDays(from, 6);
      return `${dm(from)} – ${dm(to)}/${to.getFullYear()}`;
    }
    case 'month':
      return `Tháng ${anchor.getMonth() + 1}, ${anchor.getFullYear()}`;
    case 'year':
      return `Năm ${anchor.getFullYear()}`;
  }
}

/** Chuỗi cho <input type="datetime-local"> theo giờ máy. */
export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Chuỗi cho <input type="date"> theo giờ máy. */
export function toLocalDateValue(date: Date): string {
  return toLocalInputValue(date).slice(0, 10);
}

/** Đọc yyyy-MM-dd thành Date 00:00 giờ máy. */
export function parseLocalDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}
