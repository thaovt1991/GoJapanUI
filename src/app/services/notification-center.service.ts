import { Injectable, computed, inject, signal } from '@angular/core';
import { Params } from '@angular/router';
import { AuthService } from './auth.service';

export type AppNotificationType = 'Chat' | 'Registration' | 'Registration_Update' | 'Practice_Reviewed' | 'Info';

export interface AppNotification {
  id: string;
  type: AppNotificationType;
  title: string;
  content: string;
  createdAt: string;
  read: boolean;
  route?: string;
  queryParams?: Params;
}

const MAX_NOTIFICATIONS = 50;

@Injectable({ providedIn: 'root' })
export class NotificationCenterService {
  private readonly auth = inject(AuthService);
  private readonly itemsSignal = signal<AppNotification[]>(this.readItems());

  readonly items = this.itemsSignal.asReadonly();
  readonly unreadItems = computed(() => this.itemsSignal().filter(item => !item.read));
  readonly readItemsList = computed(() => this.itemsSignal().filter(item => item.read));
  readonly unreadCount = computed(() => this.unreadItems().length);

  add(notification: Omit<AppNotification, 'id' | 'read' | 'createdAt'> & { createdAt?: string }): void {
    const item: AppNotification = {
      ...notification,
      id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      createdAt: notification.createdAt ?? new Date().toISOString(),
      read: false
    };

    this.itemsSignal.update(items => [item, ...items].slice(0, MAX_NOTIFICATIONS));
    this.persist();
  }

  markAsRead(id: string): void {
    this.itemsSignal.update(items =>
      items.map(item => item.id === id ? { ...item, read: true } : item)
    );
    this.persist();
  }

  /** Đánh dấu đã đọc mọi thông báo chưa đọc thuộc một loại (vd 'Chat' khi admin mở trang Quản trị Chat). */
  markTypeAsRead(type: AppNotificationType): void {
    if (!this.itemsSignal().some(item => item.type === type && !item.read)) return;
    this.itemsSignal.update(items =>
      items.map(item => item.type === type && !item.read ? { ...item, read: true } : item)
    );
    this.persist();
  }

  markAllAsRead(): void {
    this.itemsSignal.update(items => items.map(item => ({ ...item, read: true })));
    this.persist();
  }

  clearAll(): void {
    this.itemsSignal.set([]);
    this.persist();
  }

  timeLabel(createdAt: string): string {
    const ms = Date.now() - new Date(createdAt).getTime();
    const minutes = Math.max(0, Math.floor(ms / 60000));
    if (minutes < 1) return 'Vừa xong';
    if (minutes < 60) return `${minutes} phút trước`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} giờ trước`;
    return new Date(createdAt).toLocaleDateString('vi-VN');
  }

  private storageKey(): string {
    return `gojapan_notifications_${this.auth.userId() ?? 'guest'}`;
  }

  private readItems(): AppNotification[] {
    try {
      const raw = localStorage.getItem(this.storageKey());
      return raw ? JSON.parse(raw) as AppNotification[] : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    localStorage.setItem(this.storageKey(), JSON.stringify(this.itemsSignal()));
  }
}
