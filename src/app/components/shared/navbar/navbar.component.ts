import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { AppNotification, NotificationCenterService } from '../../../services/notification-center.service';
import { BACKGROUND_PRESETS, ThemeService } from '../../../services/theme.service';
import { LayoutService } from '../../../services/layout.service';

type NavKey =
  | 'courses'
  | 'dashboard'
  | 'speaking'
  | 'knowledge'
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
  readonly theme = inject(ThemeService);
  readonly layout = inject(LayoutService);
  readonly backgroundPresets = BACKGROUND_PRESETS;
  /** Ẩn mục "Tạo khóa học" trên sidebar (đã có nút ở trang Khóa học). Đổi thành true để hiện lại. */
  readonly showCreateCourseMenu = false;

  readonly currentPath = signal(this.router.url.split('?')[0]);
  readonly menuOpen = signal(false);
  readonly userMenuOpen = signal(false);
  readonly notificationMenuOpen = signal(false);
  readonly notificationTab = signal<'unread' | 'read'>('unread');
  readonly themeMenuOpen = signal(false);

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
        this.themeMenuOpen.set(false);
      });
  }

  roleLabel(): string {
    const role = this.auth.role();
    if (role === 'Admin') return 'Quản trị viên';
    if (role === 'Student') return 'Học viên';
    return role ?? '';
  }

  openMenu(): void {
    this.menuOpen.set(true);
    this.userMenuOpen.set(false);
    this.notificationMenuOpen.set(false);
    this.themeMenuOpen.set(false);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  /** Esc đóng mọi menu / popover đang mở. */
  @HostListener('document:keydown.escape')
  closeAllMenus(): void {
    this.menuOpen.set(false);
    this.userMenuOpen.set(false);
    this.notificationMenuOpen.set(false);
    this.themeMenuOpen.set(false);
  }

  toggleUserMenu(): void {
    this.userMenuOpen.update(open => !open);
    this.menuOpen.set(false);
    this.notificationMenuOpen.set(false);
    this.themeMenuOpen.set(false);
  }

  closeUserMenu(): void {
    this.userMenuOpen.set(false);
  }

  toggleNotificationMenu(): void {
    this.notificationMenuOpen.update(open => !open);
    this.menuOpen.set(false);
    this.userMenuOpen.set(false);
    this.themeMenuOpen.set(false);
  }

  toggleThemeMenu(): void {
    this.themeMenuOpen.update(open => !open);
    this.menuOpen.set(false);
    this.userMenuOpen.set(false);
    this.notificationMenuOpen.set(false);
  }

  closeThemeMenu(): void {
    this.themeMenuOpen.set(false);
  }

  onCustomColor(event: Event): void {
    this.theme.setBackground((event.target as HTMLInputElement).value);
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
          || path.startsWith('/quiz')
          // Khi ẩn menu Tạo khóa học thì các trang tạo/sửa khóa học tô sáng mục Khóa học
          || (!this.showCreateCourseMenu && this.isActive('admin-create'));
      case 'dashboard':
        return path === '/dashboard';
      case 'speaking':
        return path === '/speaking';
      case 'knowledge':
        return path.startsWith('/knowledge') || path.startsWith('/admin/knowledge');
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
