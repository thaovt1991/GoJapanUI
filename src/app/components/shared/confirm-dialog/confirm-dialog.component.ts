import { Component, computed, ElementRef, effect, HostListener, inject, signal, viewChild } from '@angular/core';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  templateUrl: './confirm-dialog.component.html',
  styleUrls: ['./confirm-dialog.component.css']
})
export class ConfirmDialogComponent {
  readonly dialog = inject(ConfirmDialogService);
  private readonly cancelBtn = viewChild<ElementRef<HTMLButtonElement>>('cancelBtn');
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  /** Nội dung người dùng đang gõ vào ô mã xác nhận. */
  readonly typed = signal('');

  /** Đã đủ điều kiện bấm nút đồng ý chưa (popup thường luôn true). */
  readonly canConfirm = computed(() => {
    const code = this.dialog.state()?.typedCode;
    return !code || this.typed() === code;
  });

  constructor() {
    // Mở popup: reset ô nhập mã; focus ô mã (nếu có), nếu không thì focus nút Hủy
    // → bấm Enter nhầm cũng không xóa.
    effect(() => {
      const s = this.dialog.state();
      this.typed.set('');
      if (s) {
        queueMicrotask(() => {
          if (s.typedCode) this.codeInput()?.nativeElement.focus();
          else this.cancelBtn()?.nativeElement.focus();
        });
      }
    });
  }

  onCodeInput(event: Event): void {
    this.typed.set((event.target as HTMLInputElement).value.trim());
  }

  /** Chặn dán / kéo thả: người dùng phải tự gõ mã. */
  blockPaste(event: Event): void {
    event.preventDefault();
  }

  submit(): void {
    if (this.canConfirm()) this.dialog.close(true);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.dialog.state()) this.dialog.close(false);
  }
}
