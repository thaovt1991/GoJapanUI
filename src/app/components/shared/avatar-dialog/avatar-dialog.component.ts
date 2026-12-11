import { Component, DestroyRef, EventEmitter, HostListener, Input, Output, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { UserService } from '../../../services/user.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';

/** Định dạng ảnh được chọn làm ảnh đại diện. */
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
/** Dung lượng tối đa của file gốc (ảnh được cắt + thu nhỏ trước khi upload nên file gửi đi nhỏ hơn nhiều). */
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
/** Kích thước khung cắt trên màn hình (px). */
const VIEW_SIZE = 256;
/** Kích thước ảnh xuất ra để upload (px). */
const OUTPUT_SIZE = 512;
const MAX_ZOOM = 4;

/**
 * Popup đổi ảnh đại diện của người dùng đang đăng nhập:
 * chọn / kéo thả ảnh → kéo để căn + thu phóng trong khung vuông (xem trước dạng tròn)
 * → cắt 512×512 JPEG bằng canvas → upload. Có nút gỡ ảnh (hỏi xác nhận).
 * Dùng: @if (open) { <app-avatar-dialog [displayName]="name" (closed)="open = false" /> }
 */
@Component({
  selector: 'app-avatar-dialog',
  standalone: true,
  templateUrl: './avatar-dialog.component.html',
  styleUrls: ['./avatar-dialog.component.css']
})
export class AvatarDialogComponent {
  private readonly userService = inject(UserService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);

  /** Tên hiển thị — lấy chữ cái đầu khi chưa có ảnh. */
  @Input() displayName = '';
  @Output() closed = new EventEmitter<void>();

  readonly viewSize = VIEW_SIZE;
  readonly maxZoom = MAX_ZOOM;
  readonly currentUrl = this.userService.myAvatarUrl;

  /** Ảnh vừa chọn (chưa lưu). null = đang xem ảnh hiện tại. */
  readonly source = signal<HTMLImageElement | null>(null);
  private sourceObjectUrl: string | null = null;
  readonly zoom = signal(1);
  readonly offsetX = signal(0);
  readonly offsetY = signal(0);
  readonly dragOver = signal(false);
  readonly dragging = signal(false);
  readonly uploading = signal(false);
  readonly progress = signal(0);
  readonly removing = signal(false);
  readonly error = signal<string | null>(null);

  readonly busy = computed(() => this.uploading() || this.removing());

  readonly initial = computed(() => {
    const name = this.displayName.trim();
    return name ? name.charAt(0).toUpperCase() : '?';
  });

  /** Tỉ lệ để ảnh vừa phủ kín khung (zoom = 1). */
  private readonly baseScale = computed(() => {
    const img = this.source();
    return img ? Math.max(VIEW_SIZE / img.naturalWidth, VIEW_SIZE / img.naturalHeight) : 1;
  });

  /** Vị trí / kích thước ảnh trong khung cắt (px). */
  readonly imageBox = computed(() => {
    const img = this.source();
    if (!img) return null;
    const scale = this.baseScale() * this.zoom();
    const width = img.naturalWidth * scale;
    const height = img.naturalHeight * scale;
    return {
      width,
      height,
      left: (VIEW_SIZE - width) / 2 + this.offsetX(),
      top: (VIEW_SIZE - height) / 2 + this.offsetY()
    };
  });

  private dragStart: { x: number; y: number; offsetX: number; offsetY: number } | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.revokeSource());
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    // Popup xác nhận đang mở thì để nó tự xử lý Esc
    if (this.confirmDialog.state()) return;
    this.close();
  }

  close(): void {
    if (this.busy()) return;
    this.closed.emit();
  }

  // ── Chọn ảnh ──

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // cho phép chọn lại cùng một file
    if (file) void this.loadFile(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.busy()) this.dragOver.set(true);
  }

  onDragLeave(): void {
    this.dragOver.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    if (this.busy()) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.loadFile(file);
  }

  private async loadFile(file: File): Promise<void> {
    this.error.set(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      this.error.set('Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF.');
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      this.error.set('Ảnh vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.');
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject();
        img.src = url;
      });
    } catch {
      URL.revokeObjectURL(url);
      this.error.set('Không đọc được file ảnh.');
      return;
    }

    this.revokeSource();
    this.sourceObjectUrl = url;
    this.zoom.set(1);
    this.offsetX.set(0);
    this.offsetY.set(0);
    this.source.set(img);
  }

  /** Bỏ ảnh vừa chọn, quay về ảnh hiện tại. */
  cancelSelection(): void {
    if (this.busy()) return;
    this.revokeSource();
    this.source.set(null);
    this.error.set(null);
  }

  private revokeSource(): void {
    if (this.sourceObjectUrl) {
      URL.revokeObjectURL(this.sourceObjectUrl);
      this.sourceObjectUrl = null;
    }
  }

  // ── Căn chỉnh ảnh ──

  onZoomInput(event: Event): void {
    this.setZoom(Number((event.target as HTMLInputElement).value));
  }

  onWheel(event: WheelEvent): void {
    if (!this.source() || this.busy()) return;
    event.preventDefault();
    this.setZoom(this.zoom() * (event.deltaY < 0 ? 1.08 : 1 / 1.08));
  }

  setZoom(value: number): void {
    const next = Math.min(MAX_ZOOM, Math.max(1, value));
    // Giữ tâm khung cắt khi thu phóng
    const ratio = next / this.zoom();
    this.zoom.set(next);
    this.setOffset(this.offsetX() * ratio, this.offsetY() * ratio);
  }

  onPointerDown(event: PointerEvent): void {
    if (!this.source() || this.busy()) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.dragStart = { x: event.clientX, y: event.clientY, offsetX: this.offsetX(), offsetY: this.offsetY() };
    this.dragging.set(true);
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragStart) return;
    this.setOffset(
      this.dragStart.offsetX + event.clientX - this.dragStart.x,
      this.dragStart.offsetY + event.clientY - this.dragStart.y
    );
  }

  onPointerUp(): void {
    this.dragStart = null;
    this.dragging.set(false);
  }

  /** Phím mũi tên di chuyển ảnh, +/- thu phóng (khi khung cắt đang focus). */
  onCropKeydown(event: KeyboardEvent): void {
    if (!this.source() || this.busy()) return;
    const step = event.shiftKey ? 20 : 5;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]
    };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      this.setOffset(this.offsetX() + dx, this.offsetY() + dy);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.setZoom(this.zoom() + 0.1);
    } else if (event.key === '-') {
      event.preventDefault();
      this.setZoom(this.zoom() - 0.1);
    }
  }

  /** Giới hạn độ lệch để ảnh luôn phủ kín khung cắt. */
  private setOffset(x: number, y: number): void {
    const img = this.source();
    if (!img) return;
    const scale = this.baseScale() * this.zoom();
    const maxX = Math.max(0, (img.naturalWidth * scale - VIEW_SIZE) / 2);
    const maxY = Math.max(0, (img.naturalHeight * scale - VIEW_SIZE) / 2);
    this.offsetX.set(Math.min(maxX, Math.max(-maxX, x)));
    this.offsetY.set(Math.min(maxY, Math.max(-maxY, y)));
  }

  // ── Lưu / gỡ ──

  async save(): Promise<void> {
    const img = this.source();
    const box = this.imageBox();
    if (!img || !box || this.busy()) return;

    this.error.set(null);
    let blob: Blob;
    try {
      blob = await this.renderCrop(img, box);
    } catch {
      this.error.set('Trình duyệt không xử lý được ảnh này.');
      return;
    }

    this.uploading.set(true);
    this.progress.set(0);
    this.userService.uploadAvatar(blob)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: event => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            this.progress.set(Math.round((event.loaded / event.total) * 100));
          } else if (event.type === HttpEventType.Response && event.body) {
            this.userService.setMyAvatarUrl(event.body.avatarUrl);
            this.uploading.set(false);
            this.toast.success('Đã cập nhật ảnh đại diện.');
            this.closed.emit();
          }
        },
        error: (err: HttpErrorResponse) => {
          this.uploading.set(false);
          this.error.set(err.error?.message ?? 'Không thể tải ảnh lên. Vui lòng thử lại.');
        }
      });
  }

  async removeAvatar(): Promise<void> {
    if (!this.currentUrl() || this.busy()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Gỡ ảnh đại diện',
      message: 'Gỡ ảnh đại diện hiện tại? Ảnh sẽ bị xóa và tài khoản hiển thị lại chữ cái đầu tên.',
      confirmText: 'Gỡ ảnh'
    });
    if (!ok) return;

    this.removing.set(true);
    this.error.set(null);
    this.userService.removeAvatar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.removing.set(false);
          this.toast.success('Đã gỡ ảnh đại diện.');
        },
        error: (err: HttpErrorResponse) => {
          this.removing.set(false);
          this.error.set(err.error?.message ?? 'Không thể gỡ ảnh. Vui lòng thử lại.');
        }
      });
  }

  /** Cắt vùng đang hiển thị trong khung thành ảnh vuông OUTPUT_SIZE (JPEG, nền trắng cho ảnh trong suốt). */
  private renderCrop(
    img: HTMLImageElement,
    box: { width: number; height: number; left: number; top: number }
  ): Promise<Blob> {
    const scale = box.width / img.naturalWidth;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.reject(new Error('no-canvas'));

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      -box.left / scale, -box.top / scale, VIEW_SIZE / scale, VIEW_SIZE / scale,
      0, 0, OUTPUT_SIZE, OUTPUT_SIZE
    );

    return new Promise((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.9)
    );
  }
}
