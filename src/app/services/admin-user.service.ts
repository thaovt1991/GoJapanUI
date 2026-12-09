import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import {
  AssignCourseRequest,
  DeletedStudentListQuery,
  DeletedStudentSummary,
  PagedResult,
  StudentDetail,
  StudentListQuery,
  StudentSummary,
  ToggleStudentStatusRequest,
  UpdateStudentRequest
} from '../models';

@Injectable({ providedIn: 'root' })
export class AdminUserService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/admin/students`;
  /** Nhóm API xóa / khôi phục tài khoản. */
  private readonly usersUrl = `${environment.apiUrl}/admin/users`;

  /** GET /api/admin/students — danh sách học viên có phân trang và lọc. */
  getStudents(query: StudentListQuery = {}): Observable<PagedResult<StudentSummary>> {
    let params = new HttpParams()
      .set('pageNumber', String(query.pageNumber ?? 1))
      .set('pageSize', String(query.pageSize ?? 10));

    if (query.searchTerm?.trim()) {
      params = params.set('searchTerm', query.searchTerm.trim());
    }
    if (query.isVerified !== null && query.isVerified !== undefined) {
      params = params.set('isVerified', String(query.isVerified));
    }
    if (query.isOnline !== null && query.isOnline !== undefined) {
      params = params.set('isOnline', String(query.isOnline));
    }

    return this.http.get<PagedResult<StudentSummary>>(this.baseUrl, { params });
  }

  /** GET /api/admin/students/{id} — chi tiết học viên kèm khóa học đã đăng ký. */
  getStudentDetail(id: string): Observable<StudentDetail> {
    return this.http.get<StudentDetail>(`${this.baseUrl}/${id}`);
  }

  /** PUT /api/admin/students/{id} — cập nhật thông tin cơ bản. */
  updateStudent(id: string, request: UpdateStudentRequest): Observable<{ message: string }> {
    return this.http.put<{ message: string }>(`${this.baseUrl}/${id}`, request);
  }

  /** PATCH /api/admin/students/{id}/toggle-status — khóa / mở khóa / kích hoạt. */
  toggleStatus(id: string, request: ToggleStudentStatusRequest): Observable<{ message: string }> {
    return this.http.patch<{ message: string }>(`${this.baseUrl}/${id}/toggle-status`, request);
  }

  /** PATCH /api/admin/students/{id}/reset-password — đặt lại mật khẩu (mã hóa RSA trước khi gửi). */
  resetPassword(id: string, newPassword: string): Observable<{ message: string }> {
    return this.auth.encryptWithPublicKey(newPassword).pipe(
      switchMap(encrypted =>
        this.http.patch<{ message: string }>(`${this.baseUrl}/${id}/reset-password`, { newPassword: encrypted })
      )
    );
  }

  /** POST /api/admin/students/{id}/assign-course — gán khóa học cho học viên. */
  assignCourse(id: string, request: AssignCourseRequest): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/${id}/assign-course`, request);
  }

  /** DELETE /api/admin/users/{id} — xóa mềm: chuyển vào danh sách đã xóa (giữ 30 ngày). */
  deleteStudent(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.usersUrl}/${id}`);
  }

  /** GET /api/admin/users/deleted — danh sách tài khoản đã xóa mềm, có phân trang. */
  getDeletedStudents(query: DeletedStudentListQuery = {}): Observable<PagedResult<DeletedStudentSummary>> {
    let params = new HttpParams()
      .set('pageNumber', String(query.pageNumber ?? 1))
      .set('pageSize', String(query.pageSize ?? 10));
    if (query.searchTerm?.trim()) {
      params = params.set('searchTerm', query.searchTerm.trim());
    }
    return this.http.get<PagedResult<DeletedStudentSummary>>(`${this.usersUrl}/deleted`, { params });
  }

  /** PATCH /api/admin/users/{id}/restore — khôi phục tài khoản đã xóa mềm. */
  restoreStudent(id: string): Observable<{ message: string }> {
    return this.http.patch<{ message: string }>(`${this.usersUrl}/${id}/restore`, {});
  }

  /** DELETE /api/admin/users/{id}/permanent — xóa vĩnh viễn tài khoản. */
  permanentDeleteStudent(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.usersUrl}/${id}/permanent`);
  }
}
