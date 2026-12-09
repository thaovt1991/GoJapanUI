import { Component, inject, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthBackgroundComponent } from '../shared/auth-background/auth-background.component';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthBackgroundComponent],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  loading = false;
  rsaLoading = false;
  rsaError = '';
  showPassword = false;

  ngOnInit(): void {
    // Bị đăng xuất tự động (401) → báo cho người dùng biết lý do
    const notice = this.auth.consumeSessionNotice();
    if (notice) this.toast.error(notice);

    this.rsaLoading = true;
    this.auth.preloadPublicKey().subscribe({
      next: () => (this.rsaLoading = false),
      error: () => {
        this.rsaLoading = false;
        this.rsaError = 'Không tải được Public Key. Hãy khởi động lại Backend.';
      }
    });
  }

  form = this.fb.nonNullable.group({
    username: ['', [Validators.required, Validators.minLength(3)]],
    password: ['', [Validators.required, Validators.minLength(6)]]
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    const { username, password } = this.form.getRawValue();

    this.auth.login(username, password).subscribe({
      next: (res) => {
        this.toast.success('Đăng nhập thành công!');
        const returnUrl = this.safeReturnUrl();
        if (returnUrl) {
          void this.router.navigateByUrl(returnUrl);
        } else {
          void this.router.navigate([res.role === 'Admin' ? '/admin/students' : '/courses']);
        }
      },
      error: (err) => {
        const msg = err.error?.message ?? err.message ?? 'Đăng nhập thất bại.';
        this.toast.error(msg);
        this.loading = false;
      },
      complete: () => (this.loading = false)
    });
  }

  /** returnUrl trên query — chỉ nhận đường dẫn nội bộ (bắt đầu bằng "/", không phải "//") để tránh open redirect. */
  private safeReturnUrl(): string | null {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    if (!url || !url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\')) return null;
    if (url.startsWith('/login') || url.startsWith('/register')) return null;
    return url;
  }
}
