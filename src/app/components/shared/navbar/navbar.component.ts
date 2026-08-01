import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { AppNotification, NotificationCenterService } from '../../../services/notification-center.service';

type NavKey =
  | 'courses'
  | 'dashboard'
  | 'admin-create'
  | 'admin-students'
  | 'admin-files'
  | 'admin-chat'
  | 'login'
  | 'register';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css']
})
export class NavbarComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly currentPath = signal(this.router.url.split('?')[0]);
  readonly menuOpen = signal(false);
  readonly userMenuOpen = signal(false);
  readonly notificationMenuOpen = signal(false);
  readonly notificationTab = signal<'unread' | 'read'>('unread');

  readonly userInitial = computed(() => {
    const name = this.auth.username();
    return name ? name.trim().charAt(0).toUpperCase() : '?';
  });

  constructor(
    public auth: AuthService,
    public notificationCenter: NotificationCenterService
  ) {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(e => {
        this.currentPath.set(e.urlAfterRedirects.split('?')[0]);
        this.menuOpen.set(false);
        this.userMenuOpen.set(false);
        this.notificationMenuOpen.set(false);
      });
  }

  roleLabel(): string {
    const role = this.auth.role();
    if (role === 'Admin') return 'Quản trị viên';
    if (role === 'Student') return 'Học viên';
    return role ?? '';
  }

  toggleMenu(): void {
    this.menuOpen.update(open => !open);
    this.userMenuOpen.set(false);
    this.notificationMenuOpen.set(false);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  toggleUserMenu(): void {
    this.userMenuOpen.update(open => !open);
    this.menuOpen.set(false);
    this.notificationMenuOpen.set(false);
  }

  closeUserMenu(): void {
    this.userMenuOpen.set(false);
  }

  toggleNotificationMenu(): void {
    this.notificationMenuOpen.update(open => !open);
    this.menuOpen.set(false);
    this.userMenuOpen.set(false);
  }

  closeNotificationMenu(): void {
    this.notificationMenuOpen.set(false);
  }

  setNotificationTab(tab: 'unread' | 'read'): void {
    this.notificationTab.set(tab);
  }

  openNotification(item: AppNotification): void {
    this.notificationCenter.markAsRead(item.id);
    this.closeNotificationMenu();
    if (item.route) {
      void this.router.navigate([item.route], { queryParams: item.queryParams });
    }
  }

  notificationIcon(type: AppNotification['type']): string {
    switch (type) {
      case 'Chat':
        return '💬';
      case 'Registration':
        return '📝';
      case 'Registration_Update':
        return '✅';
      default:
        return '🔔';
    }
  }

  isActive(key: NavKey): boolean {
    const path = this.currentPath();

    switch (key) {
      case 'courses':
        return path === '/courses'
          || path.startsWith('/course-overview')
          || path.startsWith('/learning-space')
          || path.startsWith('/quiz');
      case 'dashboard':
        return path === '/dashboard';
      case 'admin-create':
        return path.startsWith('/admin/create-course')
          || path.startsWith('/admin/edit-course')
          || path.startsWith('/admin/course-quizzes');
      case 'admin-students':
        return path.startsWith('/admin/students')
          || path.startsWith('/admin/course-approvals');
      case 'admin-files':
        return path.startsWith('/admin/course-files');
      case 'admin-chat':
        return path.startsWith('/admin/chat');
      case 'login':
        return path === '/login';
      case 'register':
        return path === '/register';
      default:
        return false;
    }
  }

  logout(): void {
    this.closeUserMenu();
    this.auth.clearToken();
    window.location.href = '/login';
  }
}
