import { Component, inject, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

type PasswordField = 'current' | 'new' | 'confirm';

@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './change-password.component.html',
  styleUrls: ['./change-password.component.css']
})
export class ChangePasswordComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly auth = inject(AuthService);

  loading = false;
  rsaLoading = false;
  rsaError = '';

  /** Trạng thái ẩn/hiện của từng ô mật khẩu */
  visible: Record<PasswordField, boolean> = { current: false, new: false, confirm: false };

  form = this.fb.nonNullable.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', Validators.required]
    },
    {
      validators: (group) => {
        const current = group.get('currentPassword')?.value;
        const next = group.get('newPassword')?.value;
        const confirm = group.get('confirmPassword')?.value;
        const errors: Record<string, boolean> = {};
        if (next !== confirm) errors['mismatch'] = true;
        if (current && next && current === next) errors['sameAsCurrent'] = true;
        return Object.keys(errors).length ? errors : null;
      }
    }
  );

  ngOnInit(): void {
    // Tải RSA Public Key sớm để mã hóa mật khẩu trước khi gửi
    this.rsaLoading = true;
    this.auth.preloadPublicKey().subscribe({
      next: () => (this.rsaLoading = false),
      error: () => {
        this.rsaLoading = false;
        this.rsaError = 'Không tải được Public Key. Hãy khởi động lại Backend.';
      }
    });
  }

  toggleVisible(field: PasswordField): void {
    this.visible[field] = !this.visible[field];
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    const { currentPassword, newPassword } = this.form.getRawValue();

    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: (res) => {
        this.toast.success(res.message ?? 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.');
        // Đăng xuất để user đăng nhập lại bằng mật khẩu mới
        this.auth.clearToken();
        this.router.navigate(['/login']);
      },
      error: (err) => {
        const msg = err.error?.message ?? err.message ?? 'Đổi mật khẩu thất bại.';
        this.toast.error(msg);
        this.loading = false;
      }
    });
  }
}
