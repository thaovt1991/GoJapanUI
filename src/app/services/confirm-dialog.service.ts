import { Injectable, signal } from '@angular/core';

export interface ConfirmDialogOptions {
  /** Tiêu đề popup, vd: "Xóa file". */
  title: string;
  /** Nội dung: nêu rõ thứ bị xóa và hậu quả. */
  message: string;
  /** Nhãn nút đồng ý. Mặc định: "Xóa". */
  confirmText?: string;
  /** Nhãn nút hủy. Mặc định: "Hủy". */
  cancelText?: string;
  /** true (mặc định) → nút đồng ý màu đỏ, dùng cho thao tác xóa. */
  danger?: boolean;
}

interface ConfirmDialogState extends Required<ConfirmDialogOptions> {
  resolve: (confirmed: boolean) => void;
}

/**
 * Popup xác nhận dùng chung (thay cho window.confirm).
 * Dùng: `if (!(await this.confirmDialog.confirm({...}))) return;`
 * Component hiển thị: <app-confirm-dialog> gắn một lần ở AppComponent.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly state = signal<ConfirmDialogState | null>(null);

  confirm(options: ConfirmDialogOptions): Promise<boolean> {
    // Nếu đang mở popup khác thì coi như popup cũ bị hủy.
    this.state()?.resolve(false);

    return new Promise<boolean>(resolve => {
      this.state.set({
        confirmText: 'Xóa',
        cancelText: 'Hủy',
        danger: true,
        ...options,
        resolve
      });
    });
  }

  close(confirmed: boolean): void {
    const current = this.state();
    if (!current) return;
    this.state.set(null);
    current.resolve(confirmed);
  }
}
