import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthResponse, JwtPayload } from '../models';

const TOKEN_KEY = 'gojapan_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;
  private readonly tokenSignal = signal<string | null>(this.readToken());

  readonly token = this.tokenSignal.asReadonly();
  readonly isLoggedIn = computed(() => !!this.tokenSignal());
  readonly payload = computed(() => this.decodeToken(this.tokenSignal()));
  readonly userId = computed(() => this.payload()?.UserId ?? null);
  readonly username = computed(() => this.payload()?.Username ?? null);
  readonly role = computed(() => this.payload()?.Role ?? null);
  readonly isAdmin = computed(() => this.role() === 'Admin');
  readonly isStudent = computed(() => this.role() === 'Student');

  register(username: string, password: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/register`, {
      username,
      password
    });
  }

  login(username: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/login`, {
      username,
      password
    }).pipe(tap(res => this.setToken(res.token)));
  }

  setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
    this.tokenSignal.set(token);
  }

  clearToken(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.tokenSignal.set(null);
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
