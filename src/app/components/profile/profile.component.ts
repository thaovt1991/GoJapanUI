import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { ToastService } from '../../services/toast.service';
import { AvatarDialogComponent } from '../shared/avatar-dialog/avatar-dialog.component';
import { UserProfile } from '../../models';

/** Trang Hồ sơ cá nhân: đổi ảnh đại diện, sửa họ tên / ngày sinh / giới tính, xem thông tin tài khoản. */
@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DatePipe, AvatarDialogComponent],
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.css']
})
export class ProfileComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);

  readonly genders = ['Nam', 'Nữ', 'Khác'];
  /** Ngày lớn nhất cho ô ngày sinh (hôm nay). */
  readonly today = new Date().toISOString().split('T')[0];

  readonly avatarUrl = this.userService.myAvatarUrl;
  readonly profile = signal<UserProfile | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly avatarDialogOpen = signal(false);

  readonly displayName = computed(() => this.profile()?.fullName || this.auth.username() || '');
  readonly initial = computed(() => {
    const name = this.displayName().trim();
    return name ? name.charAt(0).toUpperCase() : '?';
  });
  readonly roleLabel = computed(() => {
    const role = this.auth.role();
    if (role === 'Admin') return 'Quản trị viên';
    if (role === 'Student') return 'Học viên';
    return role ?? '';
  });

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(100)]],
    dateOfBirth: ['', Validators.required],
    gender: ['', Validators.required]
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const userId = this.auth.userId();
    if (!userId) return;
    this.loading.set(true);
    this.loadError.set(null);
    this.userService.getProfile(userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: profile => {
          this.applyProfile(profile);
          this.loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.loadError.set(err.error?.message ?? 'Không tải được hồ sơ. Vui lòng thử lại.');
          this.loading.set(false);
        }
      });
  }

  private applyProfile(profile: UserProfile): void {
    this.profile.set(profile);
    this.form.reset({
      fullName: profile.fullName ?? '',
      dateOfBirth: profile.dateOfBirth ? profile.dateOfBirth.split('T')[0] : '',
      gender: profile.gender ?? ''
    });
  }

  /** Bỏ các thay đổi chưa lưu, quay về dữ liệu hiện tại. */
  resetForm(): void {
    const profile = this.profile();
    if (profile) this.applyProfile(profile);
  }

  save(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    const { fullName, dateOfBirth, gender } = this.form.getRawValue();
    this.saving.set(true);
    this.userService.updateMyProfile({ fullName: fullName.trim(), dateOfBirth, gender })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: profile => {
          this.applyProfile(profile);
          this.saving.set(false);
          this.toast.success('Đã cập nhật hồ sơ cá nhân.');
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.toast.error(err.error?.message ?? 'Không thể cập nhật hồ sơ. Vui lòng thử lại.');
        }
      });
  }

  private focusFirstInvalid(): void {
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>('.profile-form .ng-invalid[formControlName]');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    });
  }
}
