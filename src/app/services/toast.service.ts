import { Injectable, signal } from '@angular/core';
import { ToastMessage, ToastType } from '../models';

@Injectable({ providedIn: 'root' })
export class ToastService {
  private counter = 0;
  readonly toasts = signal<ToastMessage[]>([]);

  show(message: string, type: ToastType = 'info'): void {
    this.add({ message, type });
  }

  success(message: string): void {
    this.show(message, 'success');
  }

  error(message: string): void {
    this.show(message, 'error');
  }

  /** Toast có nút hành động (vd: "Xem ngay"). */
  showWithAction(
    message: string,
    actionLabel: string,
    action: () => void,
    type: ToastType = 'info'
  ): void {
    this.add({ message, type, actionLabel, action });
  }

  dismiss(id: number): void {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }

  private add(partial: Omit<ToastMessage, 'id'>): void {
    const id = ++this.counter;
    this.toasts.update(list => [...list, { id, ...partial }]);
    if (!partial.actionLabel) {
      setTimeout(() => this.dismiss(id), 5000);
    }
  }
}
