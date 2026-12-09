import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { LiveSessionService } from '../../../services/live-session.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { AdminLiveSession, Course, LiveSessionAttendee, LiveSessionSlot } from '../../../models';
import { addDays, parseLocalDate, toLocalDateValue, WEEKDAY_LABELS } from '../../../utils/calendar';
import { CalendarRange, LiveCalendarComponent } from '../../shared/live-calendar/live-calendar.component';

import { FloatingCreateDirective } from '../../../directives/floating-create.directive';
const MAX_SLOTS = 100;

interface SessionForm {
  courseId: string;
  title: string;
  description: string;
  teacher: string;
  meetingUrl: string;
  capacity: number;
  /** yyyy-MM-dd (giờ máy) */
  date: string;
  /** HH:mm */
  startTime: string;
  /** HH:mm */
  endTime: string;
  repeat: boolean;
  /** Các thứ lặp: 0 = CN ... 6 = T7 */
  repeatDays: number[];
  /** yyyy-MM-dd */
  repeatUntil: string;
}

@Component({
  selector: 'app-live-sessions',
  standalone: true,
  imports: [DatePipe, FormsModule, LiveCalendarComponent, FloatingCreateDirective],
  templateUrl: './live-sessions.component.html',
  styleUrls: ['./live-sessions.component.css']
})
export class LiveSessionsComponent implements OnInit {
  private readonly liveService = inject(LiveSessionService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  /** Thứ tự hiển thị checkbox lặp: T2 → CN */
  readonly repeatDayOptions = [1, 2, 3, 4, 5, 6, 0].map(d => ({ value: d, label: WEEKDAY_LABELS[d] }));

  /** Khoảng thời gian lịch đang hiển thị — do <app-live-calendar> báo lên. */
  range = signal<CalendarRange | null>(null);
  sessions = signal<AdminLiveSession[]>([]);
  courses = signal<Course[]>([]);
  courseFilter = signal('');
  loading = signal(true);
  busyId = signal<string | null>(null);

  // ── Modal tạo / sửa ──
  formOpen = signal(false);
  editing = signal<AdminLiveSession | null>(null);
  saving = signal(false);
  form: SessionForm = this.emptyForm();

  // ── Modal danh sách học viên ──
  attendeesOf = signal<AdminLiveSession | null>(null);
  attendees = signal<LiveSessionAttendee[]>([]);
  attendeesLoading = signal(false);

  ngOnInit(): void {
    this.courseService.getCourses().subscribe({
      next: list => this.courses.set(list),
      error: () => this.toast.error('Không thể tải danh sách khóa học.')
    });
  }

  onRangeChange(range: CalendarRange): void {
    this.range.set(range);
    this.load();
  }

  load(): void {
    const range = this.range();
    if (!range) return;
    this.loading.set(true);
    this.liveService.listAdmin(range.from, range.to, this.courseFilter() || undefined).subscribe({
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

  setCourseFilter(courseId: string): void {
    this.courseFilter.set(courseId);
    this.load();
  }

  isPast(s: AdminLiveSession): boolean {
    return new Date(s.startAt).getTime() <= Date.now();
  }

  // ───────────── Tạo / sửa ─────────────

  openCreate(date?: Date): void {
    this.editing.set(null);
    this.form = this.emptyForm(date);
    this.formOpen.set(true);
  }

  openEdit(s: AdminLiveSession): void {
    const start = new Date(s.startAt);
    const end = new Date(s.endAt);
    this.editing.set(s);
    this.form = {
      ...this.emptyForm(start),
      courseId: s.courseId,
      title: s.title,
      description: s.description,
      teacher: s.teacher,
      meetingUrl: s.meetingUrl,
      capacity: s.capacity,
      startTime: this.toTime(start),
      endTime: this.toTime(end)
    };
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.formOpen.set(false);
  }

  toggleRepeatDay(day: number, checked: boolean): void {
    const set = new Set(this.form.repeatDays);
    if (checked) set.add(day);
    else set.delete(day);
    this.form.repeatDays = [...set];
  }

  /** Trải lịch (đơn hoặc lặp) thành các khung giờ UTC. Trả về chuỗi lỗi nếu dữ liệu không hợp lệ. */
  buildSlots(): LiveSessionSlot[] | string {
    const f = this.form;
    if (!f.date || !f.startTime || !f.endTime) return 'Vui lòng chọn ngày và giờ học.';
    if (f.endTime <= f.startTime) return 'Giờ kết thúc phải sau giờ bắt đầu (không hỗ trợ buổi học qua đêm).';

    const first = parseLocalDate(f.date);
    const makeSlot = (day: Date): LiveSessionSlot => ({
      startAt: this.combine(day, f.startTime).toISOString(),
      endAt: this.combine(day, f.endTime).toISOString()
    });

    if (!f.repeat || this.editing()) return [makeSlot(first)];

    if (f.repeatDays.length === 0) return 'Chọn ít nhất một thứ trong tuần để lặp lại.';
    if (!f.repeatUntil) return 'Chọn ngày kết thúc lặp lại.';
    const until = parseLocalDate(f.repeatUntil);
    if (until < first) return 'Ngày kết thúc lặp phải sau ngày bắt đầu.';

    const slots: LiveSessionSlot[] = [];
    for (let d = first; d <= until; d = addDays(d, 1)) {
      if (f.repeatDays.includes(d.getDay())) {
        slots.push(makeSlot(d));
        if (slots.length > MAX_SLOTS) return `Tối đa ${MAX_SLOTS} buổi mỗi lần tạo, hãy rút ngắn khoảng lặp.`;
      }
    }
    return slots.length ? slots : 'Không có ngày nào khớp với các thứ đã chọn.';
  }

  /** Số buổi sẽ được tạo — hiển thị xem trước trong form. */
  previewCount(): number {
    const slots = this.buildSlots();
    return typeof slots === 'string' ? 0 : slots.length;
  }

  save(): void {
    const f = this.form;
    if (!f.courseId) return this.toast.error('Vui lòng chọn khóa học.');
    if (!f.title.trim()) return this.toast.error('Vui lòng nhập tiêu đề buổi học.');
    if (!/^https?:\/\/\S+$/i.test(f.meetingUrl.trim())) return this.toast.error('Link phòng học phải bắt đầu bằng http:// hoặc https://');
    if (!f.capacity || f.capacity < 1) return this.toast.error('Số chỗ phải lớn hơn 0.');

    const slots = this.buildSlots();
    if (typeof slots === 'string') return this.toast.error(slots);
    if (slots.some(s => new Date(s.startAt).getTime() <= Date.now()) && !this.isUnchangedTime(slots[0])) {
      return this.toast.error('Không thể xếp lịch vào thời điểm đã qua.');
    }

    this.saving.set(true);
    const editing = this.editing();
    const common = {
      title: f.title.trim(),
      description: f.description.trim(),
      teacher: f.teacher.trim(),
      meetingUrl: f.meetingUrl.trim(),
      capacity: Number(f.capacity)
    };

    const request$: Observable<unknown> = editing
      ? this.liveService.update(editing.id, { ...common, ...slots[0] })
      : this.liveService.create({ ...common, courseId: f.courseId, slots });

    request$.subscribe({
      next: () => {
        this.toast.success(editing ? 'Đã cập nhật buổi học.' : `Đã tạo ${slots.length} buổi học.`);
        this.saving.set(false);
        this.formOpen.set(false);
        this.load();
      },
      error: err => {
        this.toast.error(err.error?.message ?? 'Lưu buổi học thất bại.');
        this.saving.set(false);
      }
    });
  }

  // ───────────── Hủy / xóa ─────────────

  async cancelSession(s: AdminLiveSession): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Hủy buổi học',
      message: `Hủy buổi "${s.title}" lúc ${this.formatTime(s)}? ${s.registeredCount} học viên đã đăng ký sẽ thấy buổi học ở trạng thái "Đã hủy" và không vào lớp được nữa.`,
      confirmText: 'Hủy buổi học',
      cancelText: 'Không'
    });
    if (!ok) return;

    this.runAction(s.id, this.liveService.cancel(s.id), 'Đã hủy buổi học.');
  }

  restoreSession(s: AdminLiveSession): void {
    this.runAction(s.id, this.liveService.restore(s.id), 'Đã mở lại buổi học.');
  }

  async deleteSession(s: AdminLiveSession, series = false): Promise<void> {
    const ok = await this.confirmDialog.confirm(series
      ? {
          title: 'Xóa chuỗi buổi học',
          message: `Xóa buổi "${s.title}" lúc ${this.formatTime(s)} và TẤT CẢ các buổi sau trong cùng chuỗi lặp? Danh sách đăng ký của các buổi này cũng bị xóa. Không thể khôi phục.`,
          confirmText: 'Xóa cả chuỗi'
        }
      : {
          title: 'Xóa buổi học',
          message: `Xóa buổi "${s.title}" lúc ${this.formatTime(s)}? ${s.registeredCount} lượt đăng ký cũng bị xóa. Không thể khôi phục.`
        });
    if (!ok) return;

    this.busyId.set(s.id);
    this.liveService.delete(s.id, series).subscribe({
      next: res => {
        this.toast.success(res.message);
        this.busyId.set(null);
        this.load();
      },
      error: err => {
        this.toast.error(err.error?.message ?? 'Xóa thất bại.');
        this.busyId.set(null);
      }
    });
  }

  // ───────────── Học viên đăng ký ─────────────

  openAttendees(s: AdminLiveSession): void {
    this.attendeesOf.set(s);
    this.attendees.set([]);
    this.attendeesLoading.set(true);
    this.liveService.attendees(s.id).subscribe({
      next: list => {
        this.attendees.set(list);
        this.attendeesLoading.set(false);
      },
      error: err => {
        this.toast.error(err.error?.message ?? 'Không thể tải danh sách học viên.');
        this.attendeesLoading.set(false);
      }
    });
  }

  closeAttendees(): void {
    this.attendeesOf.set(null);
  }

  // ───────────── Helpers ─────────────

  private runAction(id: string, request$: Observable<unknown>, successMessage: string): void {
    this.busyId.set(id);
    request$.subscribe({
      next: () => {
        this.toast.success(successMessage);
        this.busyId.set(null);
        this.load();
      },
      error: err => {
        this.toast.error(err.error?.message ?? 'Thao tác thất bại.');
        this.busyId.set(null);
      }
    });
  }

  /** Khi sửa buổi đã qua mà không đổi giờ thì vẫn cho lưu (backend cũng cho phép). */
  private isUnchangedTime(slot: LiveSessionSlot): boolean {
    const e = this.editing();
    return !!e
      && new Date(e.startAt).getTime() === new Date(slot.startAt).getTime()
      && new Date(e.endAt).getTime() === new Date(slot.endAt).getTime();
  }

  private emptyForm(date?: Date): SessionForm {
    const base = date ?? new Date();
    const courseId = this.courseFilter();
    return {
      courseId,
      title: '',
      description: '',
      teacher: '',
      meetingUrl: '',
      capacity: 20,
      date: toLocalDateValue(base),
      startTime: '19:00',
      endTime: '20:30',
      repeat: false,
      repeatDays: [base.getDay()],
      repeatUntil: toLocalDateValue(addDays(base, 7 * 8 - 1))
    };
  }

  private combine(day: Date, time: string): Date {
    const [h, min] = time.split(':').map(Number);
    const d = new Date(day);
    d.setHours(h, min, 0, 0);
    return d;
  }

  private toTime(date: Date): string {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  private formatTime(s: AdminLiveSession): string {
    const d = new Date(s.startAt);
    return `${this.toTime(d)} ${d.toLocaleDateString('vi-VN')}`;
  }
}
