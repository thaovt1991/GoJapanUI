import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="flex min-h-[calc(100vh-73px)] items-center justify-center px-4 py-12">
      <div class="card w-full max-w-md">
        <div class="mb-6 text-center">
          <h1 class="text-2xl font-bold text-slate-900">Đăng ký tài khoản</h1>
          <p class="mt-2 text-sm text-slate-500">Bắt đầu hành trình học tiếng Nhật</p>
        </div>

        <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-4">
          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Username</label>
            <input type="text" formControlName="username" class="input-field" placeholder="Chọn username" />
            @if (form.controls.username.touched && form.controls.username.invalid) {
              <p class="mt-1 text-xs text-red-500">Username bắt buộc (tối thiểu 3 ký tự)</p>
            }
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Mật khẩu</label>
            <input type="password" formControlName="password" class="input-field" placeholder="Tạo mật khẩu" />
            @if (form.controls.password.touched && form.controls.password.invalid) {
              <p class="mt-1 text-xs text-red-500">Mật khẩu bắt buộc (tối thiểu 6 ký tự)</p>
            }
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Xác nhận mật khẩu</label>
            <input type="password" formControlName="confirmPassword" class="input-field" placeholder="Nhập lại mật khẩu" />
            @if (form.controls.confirmPassword.touched && form.hasError('mismatch')) {
              <p class="mt-1 text-xs text-red-500">Mật khẩu xác nhận không khớp</p>
            }
          </div>

          <button type="submit" class="btn-primary w-full" [disabled]="form.invalid || loading">
            {{ loading ? 'Đang đăng ký...' : 'Đăng ký' }}
          </button>
        </form>

        <p class="mt-6 text-center text-sm text-slate-500">
          Đã có tài khoản?
          <a routerLink="/login" class="font-semibold text-primary-600 hover:underline">Đăng nhập</a>
        </p>
      </div>
    </div>
  `
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  loading = false;

  form = this.fb.nonNullable.group(
    {
      username: ['', [Validators.required, Validators.minLength(3)]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', Validators.required]
    },
    {
      validators: (group) =>
        group.get('password')?.value === group.get('confirmPassword')?.value
          ? null
          : { mismatch: true }
    }
  );

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    const { username, password } = this.form.getRawValue();

    this.auth.register(username, password).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.router.navigate(['/login']);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Đăng ký thất bại.');
        this.loading = false;
      },
      complete: () => (this.loading = false)
    });
  }
}
