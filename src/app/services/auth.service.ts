import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, switchMap, tap, throwError, shareReplay, catchError, map } from 'rxjs';
import JSEncrypt from 'jsencrypt';
import { environment } from '../../environments/environment';
import { AuthResponse, JwtPayload, RegisterPayload, RegisterResponse, VerifyOtpPayload } from '../models';

const TOKEN_KEY = 'gojapan_token';
/** Lời nhắn chờ hiển thị ở trang đăng nhập sau khi bị đăng xuất tự động (lưu qua lần tải lại trang). */
const SESSION_NOTICE_KEY = 'gojapan_session_notice';
const SESSION_EXPIRED_MESSAGE =
  'Phiên đăng nhập đã hết hạn hoặc tài khoản không còn hoạt động. Vui lòng đăng nhập lại.';

interface PublicKeyResponse {
  publicKey?: string;
  PublicKey?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;
  private readonly tokenSignal = signal<string | null>(this.readToken());
  private readonly rsaReadySignal = signal(false);
  private publicKeyCache$: Observable<string> | null = null;

  readonly token = this.tokenSignal.asReadonly();
  readonly rsaReady = this.rsaReadySignal.asReadonly();
  readonly isLoggedIn = computed(() => !!this.tokenSignal());
  readonly payload = computed(() => this.decodeToken(this.tokenSignal()));
  readonly userId = computed(() => this.payload()?.UserId ?? null);
  readonly username = computed(() => this.payload()?.Username ?? null);
  readonly role = computed(() => this.payload()?.Role ?? null);
  readonly isAdmin = computed(() => this.role() === 'Admin');
  readonly isStudent = computed(() => this.role() === 'Student');

  /** Gọi khi vào trang Login/Register để tải Public Key sớm (hiển thị trong Network tab). */
  preloadPublicKey(): Observable<string> {
    return this.getPublicKeyCached();
  }

  getPublicKey(): Observable<{ publicKey: string }> {
    return this.http.get<PublicKeyResponse>(`${this.baseUrl}/auth/public-key`).pipe(
      map(res => ({ publicKey: this.extractPublicKey(res) }))
    );
  }

  register(payload: RegisterPayload): Observable<RegisterResponse> {
    return this.getPublicKeyCached().pipe(
      switchMap(publicKey => this.postRegister(payload, publicKey))
    );
  }

  /** Gọi API xác thực OTP sau khi đăng ký thành công. */
  verifyOtp(payload: VerifyOtpPayload): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/verify-otp`, payload);
  }

  login(username: string, password: string): Observable<AuthResponse> {
    return this.getPublicKeyCached().pipe(
      switchMap(publicKey => this.postLogin(username, password, publicKey))
    );
  }

  /** Đổi mật khẩu cho user đang đăng nhập (cả 2 mật khẩu được mã hóa RSA). */
  changePassword(currentPassword: string, newPassword: string): Observable<{ message: string }> {
    return this.getPublicKeyCached().pipe(
      switchMap(publicKey => {
        const encryptedCurrent = this.encryptPassword(currentPassword, publicKey);
        const encryptedNew = this.encryptPassword(newPassword, publicKey);
        if (!encryptedCurrent || !encryptedNew) {
          return throwError(() => new Error('Mã hóa mật khẩu RSA thất bại.'));
        }
        return this.http.post<{ message: string }>(`${this.baseUrl}/auth/change-password`, {
          currentPassword: encryptedCurrent,
          newPassword: encryptedNew
        });
      })
    );
  }

  /** Mã hóa một chuỗi mật khẩu bằng RSA Public Key của Backend (dùng chung cho các service khác). */
  encryptWithPublicKey(password: string): Observable<string> {
    return this.getPublicKeyCached().pipe(
      switchMap(publicKey => {
        const encrypted = this.encryptPassword(password, publicKey);
        return encrypted ? [encrypted] : throwError(() => new Error('Mã hóa mật khẩu RSA thất bại.'));
      })
    );
  }

  setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
    this.tokenSignal.set(token);
  }

  clearToken(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.tokenSignal.set(null);
  }

  /** Đang xử lý đăng xuất do 401 — chặn chạy lặp khi nhiều request cùng lỗi. */
  private sessionExpiredHandling = false;

  /**
   * Gọi khi request có token bị Backend trả 401 (token hết hạn, tài khoản bị khóa / xóa).
   * Xóa token và tải lại trang /login (giống nút Đăng xuất) để ngắt sạch SignalR và state cũ.
   */
  handleSessionExpired(): void {
    if (this.sessionExpiredHandling) return;

    const path = window.location.pathname;
    const onAuthPage = path === '/login' || path === '/register';

    this.clearToken();
    if (onAuthPage) return;

    this.sessionExpiredHandling = true;
    sessionStorage.setItem(SESSION_NOTICE_KEY, SESSION_EXPIRED_MESSAGE);
    const returnUrl = path + window.location.search;
    window.location.href = `/login?returnUrl=${encodeURIComponent(returnUrl)}`;
  }

  /** Lấy (và xóa) lời nhắn đăng xuất tự động — trang đăng nhập gọi khi mở. */
  consumeSessionNotice(): string | null {
    const notice = sessionStorage.getItem(SESSION_NOTICE_KEY);
    if (notice) sessionStorage.removeItem(SESSION_NOTICE_KEY);
    return notice;
  }

  private getPublicKeyCached(): Observable<string> {
    if (!this.publicKeyCache$) {
      this.publicKeyCache$ = this.http.get<PublicKeyResponse>(`${this.baseUrl}/auth/public-key`).pipe(
        map(res => this.extractPublicKey(res)),
        tap(() => this.rsaReadySignal.set(true)),
        catchError(err => {
          this.rsaReadySignal.set(false);
          this.publicKeyCache$ = null;
          return throwError(() => err);
        }),
        shareReplay(1)
      );
    }
    return this.publicKeyCache$;
  }

  private extractPublicKey(res: PublicKeyResponse): string {
    const key = res.publicKey ?? res.PublicKey;
    if (!key) {
      throw new Error('Backend không trả về Public Key.');
    }
    return key;
  }

  private postRegister(payload: RegisterPayload, publicKey: string): Observable<RegisterResponse> {
    const encryptedPassword = this.encryptPassword(payload.password, publicKey);
    if (!encryptedPassword) {
      return throwError(() => new Error('Mã hóa mật khẩu RSA thất bại.'));
    }
    return this.http.post<RegisterResponse>(`${this.baseUrl}/auth/register`, {
      username: payload.username,
      password: encryptedPassword,
      fullName: payload.fullName,
      dateOfBirth: payload.dateOfBirth,
      gender: payload.gender,
      verificationMethod: payload.verificationMethod,
      email: payload.verificationMethod === 'Email' ? payload.email : null,
      phoneNumber: payload.verificationMethod === 'Phone' ? payload.phoneNumber : null
    });
  }

  private postLogin(username: string, password: string, publicKey: string): Observable<AuthResponse> {
    const encryptedPassword = this.encryptPassword(password, publicKey);
    if (!encryptedPassword) {
      return throwError(() => new Error('Mã hóa mật khẩu RSA thất bại.'));
    }
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/login`, {
      username,
      password: encryptedPassword
    }).pipe(tap(res => this.setToken(res.token)));
  }

  private encryptPassword(password: string, publicKeyPem: string): string | false {
    const encrypt = new JSEncrypt();
    encrypt.setPublicKey(publicKeyPem.trim());
    return encrypt.encrypt(password);
  }

  private readToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  private decodeToken(token: string | null): JwtPayload | null {
    if (!token) return null;

    try {
      const payloadPart = token.split('.')[1];
      const decoded = atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/'));
      return JSON.parse(decoded) as JwtPayload;
    } catch {
      return null;
    }
  }
}
