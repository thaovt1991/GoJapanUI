import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PracticeService } from '../../../services/practice.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { FloatingCreateDirective } from '../../../directives/floating-create.directive';
import { KanjiExample, KanjiItem, UpsertKanjiRequest } from '../../../models';
import { uniqueGroups } from '../../../utils/practice-progress';

interface KanjiForm {
  character: string;
  onReading: string;
  kunReading: string;
  hanViet: string;
  meaning: string;
  strokeCount: number | null;
  group: string;
  order: number;
  examples: KanjiExample[];
}

/** Admin: quản lý danh sách chữ Kanji của một khóa học. */
@Component({
  selector: 'app-course-kanji',
  standalone: true,
  imports: [RouterLink, FormsModule, FloatingCreateDirective],
  templateUrl: './course-kanji.component.html'
})
export class CourseKanjiComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly practiceService = inject(PracticeService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  courseId = '';
  readonly courseTitle = signal('');
  readonly loading = signal(true);
  readonly items = signal<KanjiItem[]>([]);

  // ── Lọc ──
  readonly search = signal('');
  readonly groupFilter = signal('');
  readonly groups = computed(() => uniqueGroups(this.items()));
  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const g = this.groupFilter();
    return this.items().filter(k =>
      (!g || k.group === g) &&
      (!q || [k.character, k.hanViet, k.meaning, k.onReading, k.kunReading].some(v => v.toLowerCase().includes(q))));
  });

  // ── Chọn để xóa hàng loạt ──
  readonly selectedIds = signal<Set<string>>(new Set());
  readonly allFilteredSelected = computed(() => {
    const list = this.filtered();
    const sel = this.selectedIds();
    return list.length > 0 && list.every(k => sel.has(k.id));
  });
  readonly deleting = signal(false);

  // ── Form thêm / sửa ──
  readonly formOpen = signal(false);
  readonly editing = signal<KanjiItem | null>(null);
  readonly saving = signal(false);
  /** Sau khi lưu chữ mới thì giữ form mở để nhập tiếp */
  keepOpenAfterCreate = true;
  form: KanjiForm = emptyForm();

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
    this.practiceService.listKanjiAdmin(this.courseId).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách Kanji.');
        this.loading.set(false);
      }
    });
  }

  // ── Chọn ──

  isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  toggleSelect(id: string): void {
    this.selectedIds.update(set => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  toggleSelectAll(): void {
    const ids = this.filtered().map(k => k.id);
    this.selectedIds.update(set => {
      const next = new Set(set);
      if (this.allFilteredSelected()) ids.forEach(id => next.delete(id));
      else ids.forEach(id => next.add(id));
      return next;
    });
  }

  // ── Form ──

  openCreate(): void {
    const maxOrder = this.items().reduce((m, k) => Math.max(m, k.order), 0);
    this.form = { ...emptyForm(), group: this.groupFilter() || this.lastGroup(), order: maxOrder + 1 };
    this.editing.set(null);
    this.formOpen.set(true);
  }

  openEdit(item: KanjiItem): void {
    this.form = {
      character: item.character,
      onReading: item.onReading,
      kunReading: item.kunReading,
      hanViet: item.hanViet,
      meaning: item.meaning,
      strokeCount: item.strokeCount || null,
      group: item.group,
      order: item.order,
      examples: item.examples.map(e => ({ ...e }))
    };
    this.editing.set(item);
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.formOpen.set(false);
  }

  addExample(): void {
    this.form.examples.push({ word: '', reading: '', meaning: '' });
  }

  async removeExample(index: number): Promise<void> {
    const ex = this.form.examples[index];
    if (!ex) return;
    if (ex.word.trim() || ex.reading.trim() || ex.meaning.trim()) {
      const ok = await this.confirmDialog.confirm({
        title: 'Xóa từ ví dụ',
        message: `Xóa từ ví dụ "${ex.word || ex.reading || ex.meaning}" khỏi form? Nội dung đã nhập sẽ bị mất.`
      });
      if (!ok) return;
    }
    this.form.examples.splice(index, 1);
  }

  save(): void {
    if (this.saving()) return;
    const f = this.form;
    if (!f.character.trim()) {
      this.toast.error('Chưa nhập chữ Kanji.');
      return;
    }
    if (!f.meaning.trim()) {
      this.toast.error('Chưa nhập nghĩa tiếng Việt.');
      return;
    }

    const request: UpsertKanjiRequest = {
      character: f.character.trim(),
      onReading: f.onReading.trim(),
      kunReading: f.kunReading.trim(),
      hanViet: f.hanViet.trim(),
      meaning: f.meaning.trim(),
      strokeCount: Number(f.strokeCount) || 0,
      group: f.group.trim(),
      order: Number(f.order) || 0,
      examples: f.examples.filter(e => e.word.trim())
    };

    const editing = this.editing();
    const call = editing
      ? this.practiceService.updateKanji(this.courseId, editing.id, request)
      : this.practiceService.createKanji(this.courseId, request);

    this.saving.set(true);
    call.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.items.update(list => sortKanji(editing
          ? list.map(k => k.id === saved.id ? saved : k)
          : [...list, saved]));

        if (editing || !this.keepOpenAfterCreate) {
          this.toast.success(editing ? 'Đã cập nhật chữ Kanji.' : `Đã thêm chữ ${saved.character}.`);
          this.formOpen.set(false);
        } else {
          this.toast.success(`Đã thêm chữ ${saved.character}. Nhập tiếp chữ mới.`);
          this.form = { ...emptyForm(), group: saved.group, order: saved.order + 1 };
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? 'Lưu thất bại.');
      }
    });
  }

  // ── Xóa ──

  async deleteOne(item: KanjiItem): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa chữ Kanji',
      message: `Xóa chữ "${item.character}" (${item.hanViet || item.meaning}) khỏi khóa học? Không thể khôi phục.`
    });
    if (!ok) return;

    this.practiceService.deleteKanji(this.courseId, item.id).subscribe({
      next: () => {
        this.toast.success('Đã xóa chữ Kanji.');
        this.items.update(list => list.filter(k => k.id !== item.id));
        this.selectedIds.update(set => {
          const next = new Set(set);
          next.delete(item.id);
          return next;
        });
      },
      error: (err) => this.toast.error(err.error?.message ?? 'Xóa thất bại.')
    });
  }

  async deleteSelected(): Promise<void> {
    const ids = [...this.selectedIds()];
    if (ids.length === 0 || this.deleting()) return;

    const ok = await this.confirmDialog.confirm({
      title: 'Xóa nhiều chữ Kanji',
      message: `Xóa ${ids.length} chữ Kanji đã chọn khỏi khóa học? Không thể khôi phục.`,
      confirmText: 'Xóa tất cả',
      requireTypedCode: true
    });
    if (!ok) return;

    this.deleting.set(true);
    this.practiceService.deleteManyKanji(this.courseId, ids).subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.toast.success(res.message);
        const removed = new Set(ids);
        this.items.update(list => list.filter(k => !removed.has(k.id)));
        this.selectedIds.set(new Set());
      },
      error: (err) => {
        this.deleting.set(false);
        this.toast.error(err.error?.message ?? 'Xóa thất bại.');
      }
    });
  }

  private lastGroup(): string {
    const list = this.items();
    return list.length ? list[list.length - 1].group : '';
  }
}

function emptyForm(): KanjiForm {
  return {
    character: '',
    onReading: '',
    kunReading: '',
    hanViet: '',
    meaning: '',
    strokeCount: null,
    group: '',
    order: 1,
    examples: []
  };
}

function sortKanji(list: KanjiItem[]): KanjiItem[] {
  return [...list].sort((a, b) => a.order - b.order);
}
