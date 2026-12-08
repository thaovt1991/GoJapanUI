import { Injectable, signal } from '@angular/core';

const SIDEBAR_COLLAPSED_KEY = 'gojapan_sidebar_collapsed';

/** Trạng thái bố cục dùng chung giữa navbar và app shell (sidebar thu gọn trên desktop). */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  private readonly collapsedSignal = signal<boolean>(this.readCollapsed());

  readonly sidebarCollapsed = this.collapsedSignal.asReadonly();

  toggleSidebar(): void {
    this.collapsedSignal.update(collapsed => !collapsed);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(this.collapsedSignal()));
    } catch {
      // localStorage không khả dụng — vẫn giữ trạng thái trong phiên hiện tại.
    }
  }

  private readCollapsed(): boolean {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  }
}
