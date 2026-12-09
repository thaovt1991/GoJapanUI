import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

/** Request đăng nhập trả 401 khi sai mật khẩu — không phải phiên hết hạn. */
const isLoginRequest = (url: string): boolean => /\/auth\/login(\?|$)/.test(url);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token();

  if (token) {
    req = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` }
    });
  }

  return next(req).pipe(
    catchError((err: unknown) => {
      // Request có gửi token mà bị 401 → token hết hạn hoặc tài khoản bị khóa / xóa → đăng xuất.
      if (err instanceof HttpErrorResponse && err.status === 401 && token && !isLoginRequest(req.url)) {
        auth.handleSessionExpired();
      }
      return throwError(() => err);
    })
  );
};
