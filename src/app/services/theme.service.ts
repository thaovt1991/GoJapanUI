import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';

export const DEFAULT_BACKGROUND = '#f8fafc';

export interface BackgroundPreset {
  label: string;
  color: string;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { label: 'Mặc định', color: DEFAULT_BACKGROUND },
  { label: 'Trắng', color: '#ffffff' },
  { label: 'Xám nhạt', color: '#e2e8f0' },
  { label: 'Xanh dương nhạt', color: '#e0f2fe' },
  { label: 'Xanh mint', color: '#dcfce7' },
  { label: 'Hồng anh đào', color: '#fce7f3' },
  { label: 'Be', color: '#fef3c7' },
  { label: 'Tím nhạt', color: '#ede9fe' }
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly auth = inject(AuthService);
  private readonly backgroundSignal = signal<string>(DEFAULT_BACKGROUND);

  readonly background = this.backgroundSignal.asReadonly();
  readonly isDefault = computed(() => this.backgroundSignal().toLowerCase() === DEFAULT_BACKGROUND);
  /** Nền tối (độ sáng thấp) có thể làm chữ nằm trực tiếp trên nền khó đọc. */
  readonly isDarkBackground = computed(() => this.luminance(this.backgroundSignal()) < 0.45);

  constructor() {
    // Mỗi khi đổi tài khoản (đăng nhập / đăng xuất) thì nạp lại màu nền của tài khoản đó.
    effect(() => {
      const key = this.storageKey(this.auth.userId());
      this.backgroundSignal.set(this.readColor(key));
    });

    effect(() => {
      const root = document.documentElement;
      root.style.setProperty('--app-bg', this.backgroundSignal());
      // Nền tối → bật bộ màu chữ sáng cho phần chữ nằm trực tiếp trên nền (xem styles.css).
      if (this.isDarkBackground()) {
        root.setAttribute('data-bg-tone', 'dark');
      } else {
        root.removeAttribute('data-bg-tone');
      }
    });
  }

  setBackground(color: string): void {
    if (!HEX_COLOR.test(color)) return;
    const normalized = color.toLowerCase();
    this.backgroundSignal.set(normalized);
    this.persist(normalized);
  }

  reset(): void {
    this.setBackground(DEFAULT_BACKGROUND);
  }

  private storageKey(userId: string | null): string {
    return `gojapan_background_${userId ?? 'guest'}`;
  }

  private readColor(key: string): string {
    try {
      const saved = localStorage.getItem(key);
      return saved && HEX_COLOR.test(saved) ? saved : DEFAULT_BACKGROUND;
    } catch {
      return DEFAULT_BACKGROUND;
    }
  }

  private persist(color: string): void {
    const key = this.storageKey(this.auth.userId());
    try {
      if (color === DEFAULT_BACKGROUND) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, color);
      }
    } catch {
      // localStorage không khả dụng (chế độ ẩn danh...) — vẫn áp màu trong phiên hiện tại.
    }
  }

  private luminance(hex: string): number {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }
}
