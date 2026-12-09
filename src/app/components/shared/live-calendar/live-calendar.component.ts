import { Component, computed, contentChild, input, OnInit, output, signal, TemplateRef } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  addDays,
  CALENDAR_VIEWS,
  CalendarView,
  dateKey,
  isSameDay,
  monthGrid,
  parseLocalDate,
  shiftAnchor,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  toLocalDateValue,
  viewRange,
  viewTitle,
  WEEK_HEADER,
  WEEKDAY_LABELS
} from '../../../utils/calendar';

/** Dữ liệu tối thiểu một buổi học cần có để hiển thị trên lịch. */
export interface CalendarItem {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  isCancelled: boolean;
  isRegistered?: boolean;
}

export interface CalendarRange {
  from: Date;
  to: Date;
}

const DAY_START_HOUR = 6;
const DAY_END_HOUR = 23;
const MONTH_CELL_LIMIT = 3;

/**
 * Lịch dùng chung (Ngày / Tuần / Tháng / Năm).
 * Trang cha tải dữ liệu khi nhận (rangeChange) và truyền thẻ buổi học đầy đủ qua <ng-template #sessionTpl let-item>.
 * Chế độ Tháng / Năm dùng hiển thị gọn có sẵn.
 */
@Component({
  selector: 'app-live-calendar',
  standalone: true,
  imports: [DatePipe, NgTemplateOutlet],
  templateUrl: './live-calendar.component.html',
  styleUrls: ['./live-calendar.component.css']
})
export class LiveCalendarComponent implements OnInit {
  readonly items = input<CalendarItem[]>([]);
  readonly loading = input(false);
  /** Khóa localStorage để nhớ chế độ xem; để trống = không lưu. */
  readonly storageKey = input('');
  readonly defaultView = input<CalendarView>('week');
  /** Hiện nút "+ Thêm" ở chế độ Ngày / Tuần (Admin). */
  readonly allowAdd = input(false);

  readonly rangeChange = output<CalendarRange>();
  readonly addAt = output<Date>();

  readonly sessionTpl = contentChild<TemplateRef<unknown>>('sessionTpl');

  readonly views = CALENDAR_VIEWS;
  readonly weekHeader = WEEK_HEADER;

  view = signal<CalendarView>('week');
  anchor = signal(startOfDay(new Date()));

  title = computed(() => viewTitle(this.view(), this.anchor()));
  anchorValue = computed(() => toLocalDateValue(this.anchor()));

  /** Buổi học gom theo ngày (yyyy-MM-dd), đã sắp theo giờ. */
  private byDay = computed(() => {
    const map = new Map<string, CalendarItem[]>();
    [...this.items()]
      .sort((a, b) => a.startAt.localeCompare(b.startAt))
      .forEach(it => {
        const key = dateKey(new Date(it.startAt));
        const list = map.get(key);
        if (list) list.push(it);
        else map.set(key, [it]);
      });
    return map;
  });

  // ── Chế độ Ngày: dòng thời gian theo giờ ──
  dayItems = computed(() => this.itemsOn(this.anchor()));
  hourRows = computed(() => {
    const items = this.dayItems();
    let first = DAY_START_HOUR;
    let last = DAY_END_HOUR;
    items.forEach(it => {
      const start = new Date(it.startAt);
      const end = new Date(it.endAt);
      first = Math.min(first, start.getHours());
      // Buổi kéo sang ngày hôm sau → hiện tới 23h
      last = Math.max(last, isSameDay(start, end) ? end.getHours() : 23);
    });
    return Array.from({ length: last - first + 1 }, (_, i) => {
      const hour = first + i;
      return {
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        items: items.filter(it => new Date(it.startAt).getHours() === hour)
      };
    });
  });

  // ── Chế độ Tuần ──
  weekDays = computed(() => {
    const start = startOfWeek(this.anchor());
    return Array.from({ length: 7 }, (_, i) => this.toDayCell(addDays(start, i)));
  });

  // ── Chế độ Tháng ──
  monthCells = computed(() => {
    const month = this.anchor().getMonth();
    return monthGrid(this.anchor()).map(date => ({
      ...this.toDayCell(date),
      inMonth: date.getMonth() === month
    }));
  });

  // ── Chế độ Năm ──
  yearMonths = computed(() => {
    const year = this.anchor().getFullYear();
    return Array.from({ length: 12 }, (_, m) => {
      const first = new Date(year, m, 1);
      const cells = monthGrid(first).map(date => ({
        date,
        inMonth: date.getMonth() === m,
        isToday: isSameDay(date, new Date()),
        count: date.getMonth() === m ? this.itemsOn(date).length : 0
      }));
      return {
        date: first,
        label: `Tháng ${m + 1}`,
        cells,
        total: cells.reduce((sum, c) => sum + c.count, 0)
      };
    });
  });

  readonly monthCellLimit = MONTH_CELL_LIMIT;

  ngOnInit(): void {
    this.view.set(this.readStoredView() ?? this.defaultView());
    this.emitRange();
  }

  setView(view: CalendarView): void {
    if (view === this.view()) return;
    this.view.set(view);
    const key = this.storageKey();
    if (key) {
      try { localStorage.setItem(key, view); } catch { /* bỏ qua */ }
    }
    this.emitRange();
  }

  shift(step: number): void {
    this.anchor.set(shiftAnchor(this.view(), this.anchor(), step));
    this.emitRange();
  }

  goToday(): void {
    this.anchor.set(startOfDay(new Date()));
    this.emitRange();
  }

  jumpTo(value: string): void {
    if (!value) return;
    this.anchor.set(parseLocalDate(value));
    this.emitRange();
  }

  /** Mở một ngày ở chế độ Ngày. */
  openDay(date: Date): void {
    this.anchor.set(startOfDay(date));
    this.setViewAndEmit('day');
  }

  /** Mở một tháng ở chế độ Tháng. */
  openMonth(date: Date): void {
    this.anchor.set(startOfMonth(date));
    this.setViewAndEmit('month');
  }

  /** Mở chế độ Năm của năm đang xem (từ tiêu đề). */
  openYear(): void {
    this.anchor.set(startOfYear(this.anchor()));
    this.setViewAndEmit('year');
  }

  add(date: Date): void {
    this.addAt.emit(date);
  }

  /** Ngày có buổi học nào ở trạng thái bình thường (để tô màu chế độ Năm). */
  intensity(count: number): string {
    if (count === 0) return '';
    if (count === 1) return 'year-day-1';
    if (count <= 3) return 'year-day-2';
    return 'year-day-3';
  }

  private setViewAndEmit(view: CalendarView): void {
    if (view !== this.view()) {
      this.setView(view);
    } else {
      this.emitRange();
    }
  }

  private itemsOn(date: Date): CalendarItem[] {
    return this.byDay().get(dateKey(date)) ?? [];
  }

  private toDayCell(date: Date) {
    return {
      date,
      label: WEEKDAY_LABELS[date.getDay()],
      isToday: isSameDay(date, new Date()),
      items: this.itemsOn(date)
    };
  }

  private emitRange(): void {
    this.rangeChange.emit(viewRange(this.view(), this.anchor()));
  }

  private readStoredView(): CalendarView | null {
    const key = this.storageKey();
    if (!key) return null;
    try {
      const value = localStorage.getItem(key);
      return CALENDAR_VIEWS.some(v => v.value === value) ? (value as CalendarView) : null;
    } catch {
      return null;
    }
  }
}
