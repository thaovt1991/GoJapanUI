import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { CalendarRange, LiveCalendarComponent } from '../shared/live-calendar/live-calendar.component';
import { LiveSessionService } from '../../services/live-session.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { StudentLiveSession } from '../../models';

/** Cho phép vào lớp trước giờ bắt đầu 15 phút. */
const JOIN_EARLY_MS = 15 * 60 * 1000;

@Component({
  selector: 'app-live-schedule',
  standalone: true,
  imports: [DatePipe, LiveCalendarComponent],
  templateUrl: './live-schedule.component.html',
  styleUrls: ['./live-schedule.component.css']
})
export class LiveScheduleComponent {
  private readonly liveService = inject(LiveSessionService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  /** Khoảng thời gian lịch đang hiển thị — do <app-live-calendar> báo lên. */
  range = signal<CalendarRange | null>(null);
  sessions = signal<StudentLiveSession[]>([]);
  loading = signal(true);
  busyId = signal<string | null>(null);
  courseFilter = signal('');
  onlyRegistered = signal(false);
  /** Đồng hồ cập nhật mỗi 30s để bật nút "Vào lớp" đúng lúc. */
  now = signal(Date.now());

  courses = computed(() => {
    const map = new Map<string, string>();
    this.sessions().forEach(s => map.set(s.courseId, s.courseTitle));
    return [...map.entries()].map(([courseId, title]) => ({ courseId, title }));
  });

  filtered = computed(() => this.sessions().filter(s =>
    (!this.courseFilter() || s.courseId === this.courseFilter())
    && (!this.onlyRegistered() || s.isRegistered)));

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  onRangeChange(range: CalendarRange): void {
    this.range.set(range);
    this.load();
  }

  load(): void {
    const range = this.range();
    if (!range) return;
    this.loading.set(true);
    this.liveService.listForStudent(range.from, range.to).subscribe({
      next: list => {
        this.sessions.set(list);
        this.loading.set(false);
      },
      error: err => {
        this.toast.error(err.error?.message ?? 'Không thể tải lịch học live.');
        this.loading.set(false);
      }
    });
  }

  isPast(s: StudentLiveSession): boolean {
    return new Date(s.startAt).getTime() <= this.now();
  }

  isFull(s: StudentLiveSession): boolean {
    return s.registeredCount >= s.capacity;
  }

  canJoin(s: StudentLiveSession): boolean {
    if (!s.isRegistered || s.isCancelled || !s.meetingUrl) return false;
    const start = new Date(s.startAt).getTime();
    const end = new Date(s.endAt).getTime();
    return this.now() >= start - JOIN_EARLY_MS && this.now() <= end;
  }

  isEnded(s: StudentLiveSession): boolean {
    return new Date(s.endAt).getTime() < this.now();
  }

  register(s: StudentLiveSession): void {
    this.busyId.set(s.id);
    this.liveService.register(s.id).subscribe({
      next: res => {
        this.replace(res.session);
        this.toast.success(res.message);
        this.busyId.set(null);
      },
      error: err => {
        this.toast.error(err.error?.message ?? 'Đăng ký thất bại.');
        this.busyId.set(null);
        this.load();
      }
    });
  }

  async unregister(s: StudentLiveSession): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Hủy đăng ký buổi học',
      message: `Hủy đăng ký buổi "${s.title}"? Chỗ của bạn sẽ được nhường cho học viên khác và có thể không đăng ký lại được nếu buổi học đầy.`,
      confirmText: 'Hủy đăng ký',
      cancelText: 'Giữ lại'
    });
    if (!ok) return;

    this.busyId.set(s.id);
    this.liveService.unregister(s.id).subscribe({
      next: res => {
        this.replace(res.session);
        this.toast.success(res.message);
        this.busyId.set(null);
      },
      error: err => {
        this.toast.error(err.error?.message ?? 'Hủy đăng ký thất bại.');
        this.busyId.set(null);
        this.load();
      }
    });
  }

  private replace(updated: StudentLiveSession): void {
    this.sessions.update(list => list.map(x => (x.id === updated.id ? updated : x)));
  }
}
