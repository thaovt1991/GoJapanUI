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
  /**
   * true → bắt người dùng gõ lại mã ngẫu nhiên 6 ký tự (chữ hoa, chữ thường, số)
   * mới bật được nút đồng ý. Dùng cho xóa quan trọng: khóa học, tài khoản học viên...
   */
  requireTypedCode?: boolean;
}

interface ConfirmDialogState extends Required<Omit<ConfirmDialogOptions, 'requireTypedCode'>> {
  /** Mã người dùng phải gõ lại; null nếu không yêu cầu. */
  typedCode: string | null;
  resolve: (confirmed: boolean) => void;
}

// Bỏ các ký tự dễ nhầm: 0/O/o, 1/l/I.
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const DIGITS = '23456789';
const CODE_LENGTH = 6;

function randomIndex(max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

function pick(chars: string): string {
  return chars[randomIndex(chars.length)];
}

/** Sinh mã 6 ký tự, luôn có ít nhất 1 chữ hoa, 1 chữ thường và 1 số. */
export function generateConfirmCode(): string {
  const all = UPPER + LOWER + DIGITS;
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS)];
  while (chars.length < CODE_LENGTH) chars.push(pick(all));
  // Xáo trộn Fisher–Yates để vị trí các nhóm ký tự không cố định.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Popup xác nhận dùng chung (thay cho window.confirm).
 * Dùng: `if (!(await this.confirmDialog.confirm({...}))) return;`
 * Xóa quan trọng: thêm `requireTypedCode: true` để bắt nhập mã xác nhận.
 * Component hiển thị: <app-confirm-dialog> gắn một lần ở AppComponent.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly state = signal<ConfirmDialogState | null>(null);

  confirm(options: ConfirmDialogOptions): Promise<boolean> {
    // Nếu đang mở popup khác thì coi như popup cũ bị hủy.
    this.state()?.resolve(false);

    const { requireTypedCode, ...rest } = options;
    return new Promise<boolean>(resolve => {
      this.state.set({
        confirmText: 'Xóa',
        cancelText: 'Hủy',
        danger: true,
        ...rest,
        typedCode: requireTypedCode ? generateConfirmCode() : null,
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
