import { Component, DestroyRef, HostListener, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { catchError, filter } from 'rxjs/operators';
import { forkJoin, of } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { AppNotification, NotificationCenterService } from '../../../services/notification-center.service';
import { BACKGROUND_PRESETS, ThemeService } from '../../../services/theme.service';
import { LayoutService } from '../../../services/layout.service';
import { RegistrationService } from '../../../services/registration.service';
import { LiveSessionService } from '../../../services/live-session.service';
import { SpeechService } from '../../../services/speech.service';
import { UserService } from '../../../services/user.service';
import { DAILY_WORDS } from '../../../data/daily-words';
import { AvatarDialogComponent } from '../avatar-dialog/avatar-dialog.component';
import { AdminLiveSession } from '../../../models';

type NavKey =
  | 'courses'
  | 'dashboard'
  | 'speaking'
  | 'knowledge'
  | 'live'
  | 'admin-live'
  | 'admin-create'
  | 'admin-students'
  | 'admin-files'
  | 'admin-chat'
  | 'login'
  | 'register';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [RouterLink, AvatarDialogComponent],
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css']
})
export class NavbarComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly theme = inject(ThemeService);
  readonly layout = inject(LayoutService);
  readonly speech = inject(SpeechService);
  private readonly registrationService = inject(RegistrationService);
  private readonly liveSessionService = inject(LiveSessionService);
  readonly backgroundPresets = BACKGROUND_PRESETS;
  /** Ẩn mục "Tạo khóa học" trên sidebar (đã có nút ở trang Khóa học). Đổi thành true để hiện lại. */
  readonly showCreateCourseMenu = false;

  readonly currentPath = signal(this.router.url.split('?')[0]);
  readonly menuOpen = signal(false);
  readonly userMenuOpen = signal(false);
  readonly notificationMenuOpen = signal(false);
  readonly notificationTab = signal<'unread' | 'read'>('unread');
  readonly themeMenuOpen = signal(false);
  readonly avatarDialogOpen = signal(false);
  /** Ảnh đại diện của người đang đăng nhập (null → hiển thị chữ cái đầu). */
  readonly myAvatarUrl = inject(UserService).myAvatarUrl;
  /** Tên hiển thị: họ tên (tải từ hồ sơ), chưa có thì dùng username. */
  readonly displayName = computed(() => this.myFullName() || this.auth.username() || '');
  private readonly myFullName = inject(UserService).myFullName;

  openAvatarDialog(): void {
    this.closeUserMenu();
    this.avatarDialogOpen.set(true);
  }

  readonly userInitial = computed(() => {
    const name = this.displayName();
    return name ? name.trim().charAt(0).toUpperCase() : '?';
  });

  // ── Thanh trên cùng: lời chào, ngày, từ của ngày, thông tin nhanh cho admin ──
  /** Thời điểm hiện tại, cập nhật mỗi phút để lời chào / ngày tự đổi. */
  private readonly now = signal(new Date());

  readonly greeting = computed(() => {
    const hour = this.now().getHours();
    if (hour < 11) return { ja: 'おはよう', vi: 'Chào buổi sáng' };
    if (hour < 18) return { ja: 'こんにちは', vi: 'Chào buổi chiều' };
    return { ja: 'こんばんは', vi: 'Chào buổi tối' };
  });

  readonly dateVi = computed(() => {
    const text = new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(this.now());
    return text.charAt(0).toUpperCase() + text.slice(1);
  });

  readonly dateJa = computed(() =>
    new Intl.DateTimeFormat('ja-JP', {
      year: 'numeric', month: 'long', day: 'numeric', weekday: 'short'
    }).format(this.now())
  );

  /** Mỗi ngày (theo giờ địa phương) lấy 1 từ trong danh sách, xoay vòng. */
  readonly dailyWord = computed(() => {
    const d = this.now();
    const dayIndex = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
    return DAILY_WORDS[dayIndex % DAILY_WORDS.length];
  });

  /** null = chưa tải được (ẩn chip). */
  readonly pendingRegistrations = signal<number | null>(null);
  readonly nextLiveSession = signal<AdminLiveSession | null>(null);
  readonly adminInfoLoaded = signal(false);

  readonly nextLiveLabel = computed(() => {
    const session = this.nextLiveSession();
    if (!session) return null;
    const start = new Date(session.startAt);
    const time = start.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const today = this.now();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    if (start.toDateString() === today.toDateString()) return `${time} hôm nay`;
    if (start.toDateString() === tomorrow.toDateString()) return `${time} ngày mai`;
    const day = start.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' });
    return `${time} · ${day}`;
  });

  /** Số tin nhắn Chat chưa đọc (từ chuông thông báo) — hiện badge trên icon "Quản trị Chat" */
  readonly unreadChatCount = computed(() =>
    this.notificationCenter.unreadItems().filter(item => item.type === 'Chat').length
  );

  constructor(
    public auth: AuthService,
    public notificationCenter: NotificationCenterService
  ) {
    // Đang ở trang Quản trị Chat → tự đánh dấu đã đọc các thông báo Chat (kể cả tin mới đến khi đang xem)
    effect(() => {
      if (this.currentPath().startsWith('/admin/chat') && this.unreadChatCount() > 0) {
        untracked(() => this.notificationCenter.markTypeAsRead('Chat'));
      }
    });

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
        // Đổi trang (vd vừa duyệt đơn / tạo buổi live) → làm mới thông tin nhanh
        this.loadAdminInfo();
      });

    // Navbar tạo sau lần điều hướng đầu tiên thì không nhận NavigationEnd → tự tải
    if (this.router.navigated) this.loadAdminInfo();

    const timer = setInterval(() => this.now.set(new Date()), 60_000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  speakDailyWord(): void {
    const word = this.dailyWord();
    this.speech.speak(word.reading, 'daily-word');
  }

  /** Số đơn chờ duyệt + buổi live sắp tới (trong 14 ngày). Chỉ dành cho admin. */
  private loadAdminInfo(): void {
    if (!this.auth.isAdmin()) {
      this.adminInfoLoaded.set(false);
      return;
    }
    const from = new Date();
    const to = new Date(from.getTime() + 14 * 86_400_000);
    forkJoin({
      pending: this.registrationService.getPending(1, 1).pipe(catchError(() => of(null))),
      sessions: this.liveSessionService.listAdmin(from, to).pipe(catchError(() => of(null)))
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ pending, sessions }) => {
        this.pendingRegistrations.set(pending ? pending.totalCount : null);
        const nowMs = Date.now();
        const next = (sessions ?? [])
          .filter(s => !s.isCancelled && new Date(s.endAt).getTime() > nowMs)
          .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())[0];
        this.nextLiveSession.set(next ?? null);
        this.adminInfoLoaded.set(sessions !== null);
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
      case 'Practice_Reviewed':
        return '📋';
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
      case 'live':
        return path.startsWith('/live-schedule');
      case 'admin-live':
        return path.startsWith('/admin/live-sessions');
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
