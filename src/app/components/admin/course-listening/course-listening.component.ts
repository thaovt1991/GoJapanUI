import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PracticeService } from '../../../services/practice.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { FloatingCreateDirective } from '../../../directives/floating-create.directive';
import { ListeningExercise, UpsertListeningRequest } from '../../../models';
import { ListeningEditDialogComponent } from './listening-edit-dialog/listening-edit-dialog.component';

/** Admin: quản lý bài luyện nghe của một khóa học. */
@Component({
  selector: 'app-course-listening',
  standalone: true,
  imports: [RouterLink, DatePipe, FloatingCreateDirective, ListeningEditDialogComponent],
  templateUrl: './course-listening.component.html'
})
export class CourseListeningComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly practiceService = inject(PracticeService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  courseId = '';
  readonly courseTitle = signal('');
  readonly loading = signal(true);
  readonly items = signal<ListeningExercise[]>([]);
  readonly deletingId = signal<string | null>(null);

  readonly formOpen = signal(false);
  readonly editing = signal<ListeningExercise | null>(null);
  readonly saving = signal(false);

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      void this.router.navigate(['/courses']);
      return;
    }

    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (c) => this.courseTitle.set(c.title),
      error: () => undefined
    });

    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.practiceService.listListeningAdmin(this.courseId).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách bài luyện nghe.');
        this.loading.set(false);
      }
    });
  }

  // ── Popup tạo / sửa ──

  readonly nextOrder = computed(() => this.items().reduce((m, x) => Math.max(m, x.order), 0) + 1);

  openCreate(): void {
    this.editing.set(null);
    this.formOpen.set(true);
  }

  openEdit(item: ListeningExercise): void {
    this.editing.set(item);
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.formOpen.set(false);
  }

  save(request: UpsertListeningRequest): void {
    if (this.saving()) return;
    const editing = this.editing();
    const call = editing
      ? this.practiceService.updateListening(this.courseId, editing.id, request)
      : this.practiceService.createListening(this.courseId, request);

    this.saving.set(true);
    call.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.items.update(list => (editing
          ? list.map(x => x.id === saved.id ? saved : x)
          : [...list, saved]).sort((a, b) => a.order - b.order));
        this.toast.success(editing ? 'Đã cập nhật bài luyện nghe.' : 'Đã tạo bài luyện nghe.');
        this.formOpen.set(false);
      },
      error: (err) => {
        // Giữ popup mở để sửa tiếp
        this.saving.set(false);
        this.toast.error(err.error?.message ?? 'Lưu thất bại.');
      }
    });
  }

  async deleteItem(item: ListeningExercise): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài luyện nghe',
      message: `Xóa bài luyện nghe "${item.title}" cùng lời thoại, câu hỏi, các bài học viên đã nộp${item.imageUrls?.length ? ` và ${item.imageUrls.length} ảnh minh họa (ảnh tải lên hệ thống bị xóa vĩnh viễn)` : ''}? Không thể khôi phục. File audio / video đã tải lên vẫn còn trong Quản lý file khóa học.`
    });
    if (!ok) return;

    this.deletingId.set(item.id);
    this.practiceService.deleteListening(this.courseId, item.id).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.toast.success('Đã xóa bài luyện nghe.');
        this.items.update(list => list.filter(x => x.id !== item.id));
      },
      error: (err) => {
        this.deletingId.set(null);
        this.toast.error(err.error?.message ?? 'Xóa thất bại.');
      }
    });
  }
}
