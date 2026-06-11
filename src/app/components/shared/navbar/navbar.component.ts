import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';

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

  constructor(public auth: AuthService) {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(e => {
        this.currentPath.set(e.urlAfterRedirects.split('?')[0]);
        this.menuOpen.set(false);
      });
  }

  toggleMenu(): void {
    this.menuOpen.update(open => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  isActive(key: NavKey): boolean {
    const path = this.currentPath();

    switch (key) {
      case 'courses':
        return path === '/courses'
          || path.startsWith('/course-overview')
          || path.startsWith('/learning-space');
      case 'dashboard':
        return path === '/dashboard';
      case 'admin-create':
        return path.startsWith('/admin/create-course')
          || path.startsWith('/admin/edit-course');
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
    this.auth.clearToken();
    window.location.href = '/login';
  }
}
