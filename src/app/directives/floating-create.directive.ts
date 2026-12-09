import {
  AfterViewInit,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  PLATFORM_ID,
  Renderer2
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';

/** Chiều cao topbar cố định (.app-topbar, h-14) — phần bị che ở đầu màn hình. */
const TOPBAR_HEIGHT_PX = 56;

/**
 * Nút tạo nổi: khi nút tạo chính ở đầu trang bị cuộn khuất, hiện nút tròn "+" cố định ở góc dưới phải.
 * Bấm nút tròn = bấm nút gốc (dùng được cho cả (click) lẫn routerLink).
 *
 * Dùng: <button appFloatingCreate="Tạo buổi học" class="btn-primary" (click)="openCreate()">+ Tạo buổi học</button>
 * Style: .fab-create trong src/styles.css. Chi tiết: skill floating-create-button.
 */
@Directive({
  selector: '[appFloatingCreate]',
  standalone: true
})
export class FloatingCreateDirective implements AfterViewInit {
  /** Nhãn cho aria-label / tooltip của nút tròn, vd: "Tạo buổi học". */
  readonly label = input.required<string>({ alias: 'appFloatingCreate' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);

  private fab: HTMLButtonElement | null = null;

  constructor() {
    effect(() => {
      const label = this.label();
      if (!this.fab) return;
      this.renderer.setAttribute(this.fab, 'aria-label', label);
      this.renderer.setAttribute(this.fab, 'title', label);
    });
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser || typeof IntersectionObserver === 'undefined') return;

    const fab = this.createFab();
    this.fab = fab;
    this.renderer.appendChild(this.document.body, fab);

    const removeClick = this.renderer.listen(fab, 'click', () => {
      const el = this.host.nativeElement as HTMLElement & { disabled?: boolean };
      if (el.disabled) return;
      el.click();
    });

    const observer = new IntersectionObserver(
      ([entry]) => this.setVisible(!entry.isIntersecting),
      { rootMargin: `-${TOPBAR_HEIGHT_PX}px 0px 0px 0px` }
    );
    observer.observe(this.host.nativeElement);

    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      removeClick();
      fab.remove();
      this.fab = null;
    });
  }

  private createFab(): HTMLButtonElement {
    const fab = this.renderer.createElement('button') as HTMLButtonElement;
    fab.type = 'button';
    fab.className = 'fab-create';
    fab.setAttribute('aria-label', this.label());
    fab.setAttribute('title', this.label());
    fab.innerHTML =
      '<svg width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">' +
      '<path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14M5 12h14"/></svg>';
    return fab;
  }

  private setVisible(visible: boolean): void {
    const fab = this.fab;
    if (!fab) return;
    // Trang có nút chat nổi (học viên) → đẩy nút tạo lên trên để không đè nhau.
    const chatBox = this.document.querySelector('app-chat-box');
    fab.classList.toggle('fab-create-raised', !!chatBox?.firstElementChild);
    fab.classList.toggle('fab-create-visible', visible);
  }
}
