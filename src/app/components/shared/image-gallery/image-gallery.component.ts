import { Component, effect, HostListener, input, signal, untracked } from '@angular/core';

/**
 * Lưới ảnh minh họa cho học viên + xem ảnh cỡ lớn (Esc đóng, ← → chuyển ảnh, bấm nền đóng).
 * Dùng ở trang luyện nghe, làm bài kiểm tra và xem kết quả.
 */
@Component({
  selector: 'app-image-gallery',
  standalone: true,
  templateUrl: './image-gallery.component.html'
})
export class ImageGalleryComponent {
  readonly images = input<string[] | null | undefined>([]);
  /** Nhãn cho alt / aria, vd "Ảnh minh họa" */
  readonly label = input('Ảnh minh họa');
  /** Thu nhỏ: thumbnail nhỏ hơn (trang kết quả) */
  readonly compact = input(false);

  /** Vị trí ảnh đang xem cỡ lớn (null = đóng) */
  readonly viewerIndex = signal<number | null>(null);

  /** Đổi danh sách ảnh (vd đổi bài) → đóng trình xem */
  private readonly resetEffect = effect(() => {
    this.images();
    untracked(() => this.viewerIndex.set(null));
  });

  list(): string[] {
    return this.images() ?? [];
  }

  open(index: number): void {
    this.viewerIndex.set(index);
  }

  close(): void {
    this.viewerIndex.set(null);
  }

  /** Ảnh trước / sau, vòng tròn */
  step(delta: number): void {
    const count = this.list().length;
    const current = this.viewerIndex();
    if (current === null || count === 0) return;
    this.viewerIndex.set((current + delta + count) % count);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (this.viewerIndex() === null || event.defaultPrevented) return;
    if (event.key === 'Escape') this.close();
    else if (event.key === 'ArrowLeft') this.step(-1);
    else if (event.key === 'ArrowRight') this.step(1);
    else return;
    event.preventDefault();
  }
}
