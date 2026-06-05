import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <header class="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <nav class="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <a routerLink="/" class="flex items-center gap-2 text-xl font-bold text-primary-700">
          <span class="text-2xl">🇯🇵</span>
          <span>GoJapan</span>
        </a>

        <div class="flex items-center gap-3">
          <a routerLink="/courses" routerLinkActive="text-primary-600" class="text-sm font-medium text-slate-600 hover:text-primary-600">
            Khóa học
          </a>

          @if (auth.isLoggedIn()) {
            @if (auth.isStudent()) {
              <a routerLink="/dashboard" routerLinkActive="text-primary-600" class="text-sm font-medium text-slate-600 hover:text-primary-600">
                Dashboard
              </a>
            }
            @if (auth.isAdmin()) {
              <a routerLink="/admin/create-course" routerLinkActive="text-primary-600" class="text-sm font-medium text-slate-600 hover:text-primary-600">
                Tạo khóa học
              </a>
            }
            <span class="hidden text-sm text-slate-500 sm:inline">
              Xin chào, <strong>{{ auth.username() }}</strong>
              <span class="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs">{{ auth.role() }}</span>
            </span>
            <button type="button" class="btn-secondary !py-2 !px-3" (click)="logout()">Đăng xuất</button>
          } @else {
            <a routerLink="/login" class="btn-secondary !py-2 !px-3">Đăng nhập</a>
            <a routerLink="/register" class="btn-primary !py-2 !px-3">Đăng ký</a>
          }
        </div>
      </nav>
    </header>
  `
})
export class NavbarComponent {
  constructor(public auth: AuthService) {}

  logout(): void {
    this.auth.clearToken();
    window.location.href = '/login';
  }
}
