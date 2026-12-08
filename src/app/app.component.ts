import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { NavbarComponent } from './components/shared/navbar/navbar.component';
import { ToastComponent } from './components/shared/toast/toast.component';
import { ConfirmDialogComponent } from './components/shared/confirm-dialog/confirm-dialog.component';
import { NotificationListenerComponent } from './components/shared/notification-listener/notification-listener.component';
import { ChatBoxComponent } from './components/chat-box/chat-box.component';
import { ThemeService } from './services/theme.service';
import { LayoutService } from './services/layout.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavbarComponent, ToastComponent, ConfirmDialogComponent, ChatBoxComponent, NotificationListenerComponent],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent {
  private readonly router = inject(Router);
  // Khởi tạo sớm để áp màu nền đã lưu của tài khoản ngay khi app chạy.
  private readonly theme = inject(ThemeService);
  readonly layout = inject(LayoutService);
  currentPath = signal(this.router.url.split('?')[0]);
  showChatBox = signal(false);
  showShell = computed(() => {
    const path = this.currentPath();
    return path !== '/login'
      && path !== '/register'
      && !path.startsWith('/share/');
  });

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(e => {
        const path = e.urlAfterRedirects.split('?')[0];
        this.currentPath.set(path);
        this.showChatBox.set(path === '/courses' || path === '/dashboard');
      });

    const initialPath = this.router.url.split('?')[0];
    this.currentPath.set(initialPath);
    this.showChatBox.set(initialPath === '/courses' || initialPath === '/dashboard');
  }
}
