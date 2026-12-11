import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { UpdateMyProfileRequest, UserProfile } from '../models';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = environment.apiUrl;

  private readonly myAvatarUrlSignal = signal<string | null>(null);
  /** Ảnh đại diện của người dùng đang đăng nhập (null = chưa đặt → hiển thị chữ cái đầu). */
  readonly myAvatarUrl = this.myAvatarUrlSignal.asReadonly();

  private readonly myFullNameSignal = signal<string | null>(null);
  /** Họ tên của người dùng đang đăng nhập (null = chưa tải → dùng username). */
  readonly myFullName = this.myFullNameSignal.asReadonly();

  constructor() {
    // Đăng nhập / đổi tài khoản → tải ảnh đại diện; đăng xuất → xóa.
    effect(() => {
      const userId = this.auth.userId();
      untracked(() => {
        this.myAvatarUrlSignal.set(null);
        this.myFullNameSignal.set(null);
        if (!userId) return;
        this.getProfile(userId).subscribe({
          next: profile => {
            if (this.auth.userId() !== userId) return;
            this.myAvatarUrlSignal.set(profile.avatarUrl ?? null);
            this.myFullNameSignal.set(profile.fullName?.trim() || null);
          },
          error: () => { /* Không tải được thì giữ chữ cái đầu */ }
        });
      });
    });
  }

  getProfile(userId: string): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${this.baseUrl}/users/profile/${userId}`);
  }

  /** Cập nhật hồ sơ của chính mình (họ tên, ngày sinh, giới tính) — trả hồ sơ mới. */
  updateMyProfile(request: UpdateMyProfileRequest): Observable<UserProfile> {
    return this.http.put<UserProfile>(`${this.baseUrl}/users/me`, request).pipe(
      tap(profile => this.myFullNameSignal.set(profile.fullName?.trim() || null))
    );
  }

  updateCurrentCourse(courseId: string): Observable<{ message: string }> {
    return this.http.put<{ message: string }>(`${this.baseUrl}/users/current-course`, { courseId });
  }

  /** Tải lên ảnh đại diện (đã cắt vuông) — trả HttpEvent để hiển thị tiến độ. */
  uploadAvatar(image: Blob, fileName = 'avatar.jpg'): Observable<HttpEvent<{ avatarUrl: string }>> {
    const formData = new FormData();
    formData.append('file', image, fileName);
    return this.http.post<{ avatarUrl: string }>(`${this.baseUrl}/users/me/avatar`, formData, {
      reportProgress: true,
      observe: 'events'
    });
  }

  /** Gỡ ảnh đại diện của chính mình. */
  removeAvatar(): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/users/me/avatar`).pipe(
      tap(() => this.myAvatarUrlSignal.set(null))
    );
  }

  /** Cập nhật ảnh đại diện hiển thị ngay sau khi upload thành công. */
  setMyAvatarUrl(url: string | null): void {
    this.myAvatarUrlSignal.set(url);
  }
}
