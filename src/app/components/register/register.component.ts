import { Component, inject, OnDestroy, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthBackgroundComponent } from '../shared/auth-background/auth-background.component';
import { Subscription } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

/** Bước hiển thị trên UI: 'register' = form đăng ký, 'otp' = nhập mã OTP */
type RegisterStep = 'register' | 'otp';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthBackgroundComponent],
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.css']
})
export class RegisterComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  /** Bước hiện tại của luồng đăng ký */
  step: RegisterStep = 'register';

  /** Username đã đăng ký — dùng khi gọi verify-otp */
  registeredUsername = '';

  loading = false;
  otpLoading = false;
  rsaLoading = false;
  rsaError = '';
  showPassword = false;
  showConfirmPassword = false;

  /** Subscription cho valueChanges — cần unsubscribe khi destroy */
  private verificationSub?: Subscription;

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

    // ── VALIDATE ĐỘNG: thay đổi validator khi user chọn Email / Phone ──
    this.verificationSub = this.form.controls.verificationMethod.valueChanges.subscribe(method => {
      this.applyVerificationValidators(method);
    });

    // Áp dụng validator ban đầu (mặc định Email)
    this.applyVerificationValidators(this.form.controls.verificationMethod.value);
  }

  ngOnDestroy(): void {
    this.verificationSub?.unsubscribe();
  }

  /** Form đăng ký chính */
  form = this.fb.nonNullable.group(
    {
      fullName: ['', Validators.required],
      dateOfBirth: ['', Validators.required],
      gender: ['', Validators.required],
      verificationMethod: ['Email' as 'Email' | 'Phone', Validators.required],
      email: [''],
      phoneNumber: [''],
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

  /** Form nhập OTP (6 chữ số) */
  otpForm = this.fb.nonNullable.group({
    otpCode: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]]
  });

  /**
   * Áp dụng validator động cho email / phoneNumber tùy phương thức OTP.
   * - Email  → bắt buộc + đúng định dạng email
   * - Phone  → bắt buộc + regex số điện thoại VN (0 + 9-10 chữ số)
   */
  private applyVerificationValidators(method: 'Email' | 'Phone'): void {
    const emailCtrl = this.form.controls.email;
    const phoneCtrl = this.form.controls.phoneNumber;

    if (method === 'Email') {
      emailCtrl.setValidators([Validators.required, Validators.email]);
      phoneCtrl.clearValidators();
      phoneCtrl.setValue('');
    } else {
      phoneCtrl.setValidators([Validators.required, this.vietnamPhoneValidator]);
      emailCtrl.clearValidators();
      emailCtrl.setValue('');
    }

    emailCtrl.updateValueAndValidity({ emitEvent: false });
    phoneCtrl.updateValueAndValidity({ emitEvent: false });
  }

  /** Custom validator: số điện thoại Việt Nam (bắt đầu bằng 0, 10-11 số) */
  private vietnamPhoneValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value as string;
    if (!value) return null;
    return /^0\d{9,10}$/.test(value) ? null : { invalidPhone: true };
  }

  /** Getter tiện lợi để template biết đang chọn Email hay Phone */
  get isEmailVerification(): boolean {
    return this.form.controls.verificationMethod.value === 'Email';
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    const raw = this.form.getRawValue();

    this.auth.register({
      username: raw.username,
      password: raw.password,
      fullName: raw.fullName,
      dateOfBirth: raw.dateOfBirth,
      gender: raw.gender,
      verificationMethod: raw.verificationMethod,
      email: raw.verificationMethod === 'Email' ? raw.email : undefined,
      phoneNumber: raw.verificationMethod === 'Phone' ? raw.phoneNumber : undefined
    }).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        // TEMP: Tạm bỏ qua OTP — bật lại khi cần xác thực
        this.router.navigate(['/login']);
        this.loading = false;
        // Chuyển sang bước nhập OTP thay vì redirect login ngay
        // this.registeredUsername = res.username;
        // this.step = 'otp';
        // this.loading = false;
      },
      error: (err) => {
        // RxJS subscribe error: Backend trả { message: "..." } trong err.error
        const msg = err.error?.message ?? err.message ?? 'Đăng ký thất bại.';
        this.toast.error(msg);
        this.loading = false;
      }
    });
  }

  submitOtp(): void {
    if (this.otpForm.invalid) {
      this.otpForm.markAllAsTouched();
      return;
    }

    this.otpLoading = true;
    const { otpCode } = this.otpForm.getRawValue();

    this.auth.verifyOtp({ username: this.registeredUsername, otpCode }).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.router.navigate(['/login']);
      },
      error: (err) => {
        /*
         * Xử lý lỗi OTP từ Backend:
         * - "Mã OTP không đúng."        → user nhập sai
         * - "Mã OTP đã hết hạn."        → quá 5 phút, cần đăng ký lại
         * err.error.message chứa thông báo từ ApiErrorResponse
         */
        const msg = err.error?.message ?? err.message ?? 'Xác thực OTP thất bại.';
        this.toast.error(msg);
        this.otpLoading = false;
      },
      complete: () => (this.otpLoading = false)
    });
  }

  /** Quay lại form đăng ký nếu OTP hết hạn */
  backToRegister(): void {
    this.step = 'register';
    this.otpForm.reset();
  }
}
