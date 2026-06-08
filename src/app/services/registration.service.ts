import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CourseRegistrationItem,
  PagedRegistrations,
  StudentRegistrationSummary
} from '../models';

@Injectable({ providedIn: 'root' })
export class RegistrationService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /** POST /api/registrations/join/{courseId} */
  joinCourse(courseId: string): Observable<{ message: string; registration: CourseRegistrationItem }> {
    return this.http.post<{ message: string; registration: CourseRegistrationItem }>(
      `${this.baseUrl}/registrations/join/${courseId}`,
      {}
    );
  }

  /** GET /api/registrations/my */
  getMyRegistrations(): Observable<StudentRegistrationSummary[]> {
    return this.http.get<StudentRegistrationSummary[]>(`${this.baseUrl}/registrations/my`);
  }

  /** GET /api/admin/registrations/pending */
  getPending(pageNumber = 1, pageSize = 10): Observable<PagedRegistrations> {
    return this.http.get<PagedRegistrations>(`${this.baseUrl}/admin/registrations/pending`, {
      params: { pageNumber, pageSize }
    });
  }

  approve(id: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/admin/registrations/approve/${id}`, {});
  }

  reject(id: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/admin/registrations/reject/${id}`, {});
  }
}
