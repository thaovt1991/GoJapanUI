import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AdminLiveSession,
  CreateLiveSessionsRequest,
  LiveSessionAttendee,
  StudentLiveSession,
  UpdateLiveSessionRequest
} from '../models';

@Injectable({ providedIn: 'root' })
export class LiveSessionService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  // ── Học viên ──

  /** GET /api/live-sessions?from=&to= — buổi học của các khóa đã được duyệt */
  listForStudent(from: Date, to: Date): Observable<StudentLiveSession[]> {
    return this.http.get<StudentLiveSession[]>(`${this.baseUrl}/live-sessions`, {
      params: { from: from.toISOString(), to: to.toISOString() }
    });
  }

  /** GET /api/live-sessions/my-upcoming — các buổi đã đăng ký sắp diễn ra */
  myUpcoming(limit = 5): Observable<StudentLiveSession[]> {
    return this.http.get<StudentLiveSession[]>(`${this.baseUrl}/live-sessions/my-upcoming`, {
      params: { limit }
    });
  }

  register(id: string): Observable<{ message: string; session: StudentLiveSession }> {
    return this.http.post<{ message: string; session: StudentLiveSession }>(
      `${this.baseUrl}/live-sessions/${id}/register`,
      {}
    );
  }

  unregister(id: string): Observable<{ message: string; session: StudentLiveSession }> {
    return this.http.delete<{ message: string; session: StudentLiveSession }>(
      `${this.baseUrl}/live-sessions/${id}/register`
    );
  }

  // ── Admin ──

  listAdmin(from: Date, to: Date, courseId?: string): Observable<AdminLiveSession[]> {
    const params: Record<string, string> = { from: from.toISOString(), to: to.toISOString() };
    if (courseId) params['courseId'] = courseId;
    return this.http.get<AdminLiveSession[]>(`${this.baseUrl}/admin/live-sessions`, { params });
  }

  create(request: CreateLiveSessionsRequest): Observable<AdminLiveSession[]> {
    return this.http.post<AdminLiveSession[]>(`${this.baseUrl}/admin/live-sessions`, request);
  }

  update(id: string, request: UpdateLiveSessionRequest): Observable<AdminLiveSession> {
    return this.http.put<AdminLiveSession>(`${this.baseUrl}/admin/live-sessions/${id}`, request);
  }

  cancel(id: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/admin/live-sessions/${id}/cancel`, {});
  }

  restore(id: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/admin/live-sessions/${id}/restore`, {});
  }

  /** series = true → xóa buổi này và các buổi sau trong cùng chuỗi lặp */
  delete(id: string, series = false): Observable<{ message: string; deletedCount: number }> {
    return this.http.delete<{ message: string; deletedCount: number }>(
      `${this.baseUrl}/admin/live-sessions/${id}`,
      { params: { series } }
    );
  }

  attendees(id: string): Observable<LiveSessionAttendee[]> {
    return this.http.get<LiveSessionAttendee[]>(`${this.baseUrl}/admin/live-sessions/${id}/attendees`);
  }
}
