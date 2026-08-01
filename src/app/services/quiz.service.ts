import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AdminCourseAttemptsQuery,
  QuizAdmin,
  QuizAttemptHistoryItem,
  QuizResult,
  QuizSummaryAdmin,
  QuizSummaryStudent,
  QuizTake,
  QuizAttemptSummary,
  SubmitQuizRequest,
  UpsertQuizRequest
} from '../models';

@Injectable({ providedIn: 'root' })
export class QuizService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  // ── Admin ──

  listAdmin(courseId: string): Observable<QuizSummaryAdmin[]> {
    return this.http.get<QuizSummaryAdmin[]>(`${this.baseUrl}/admin/courses/${courseId}/quizzes`);
  }

  getAdmin(courseId: string, quizId: string): Observable<QuizAdmin> {
    return this.http.get<QuizAdmin>(`${this.baseUrl}/admin/courses/${courseId}/quizzes/${quizId}`);
  }

  create(courseId: string, request: UpsertQuizRequest): Observable<QuizAdmin> {
    return this.http.post<QuizAdmin>(`${this.baseUrl}/admin/courses/${courseId}/quizzes`, request);
  }

  update(courseId: string, quizId: string, request: UpsertQuizRequest): Observable<QuizAdmin> {
    return this.http.put<QuizAdmin>(`${this.baseUrl}/admin/courses/${courseId}/quizzes/${quizId}`, request);
  }

  delete(courseId: string, quizId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/admin/courses/${courseId}/quizzes/${quizId}`);
  }

  /** Admin: lịch sử làm bài theo khóa (lọc ngày / bài / học viên). */
  listCourseAttempts(courseId: string, query: AdminCourseAttemptsQuery = {}): Observable<QuizAttemptHistoryItem[]> {
    let params = new HttpParams();
    if (query.dateFrom) params = params.set('dateFrom', query.dateFrom);
    if (query.dateTo) params = params.set('dateTo', query.dateTo);
    if (query.quizId) params = params.set('quizId', query.quizId);
    if (query.studentSearch) params = params.set('studentSearch', query.studentSearch);
    return this.http.get<QuizAttemptHistoryItem[]>(
      `${this.baseUrl}/admin/courses/${courseId}/quizzes/attempts`,
      { params }
    );
  }

  /** Admin: lịch sử bài kiểm tra của một học viên. */
  getStudentHistory(studentId: string): Observable<QuizAttemptHistoryItem[]> {
    return this.http.get<QuizAttemptHistoryItem[]>(`${this.baseUrl}/admin/students/${studentId}/quiz-history`);
  }

  // ── Student ──

  listStudent(courseId: string): Observable<QuizSummaryStudent[]> {
    return this.http.get<QuizSummaryStudent[]>(`${this.baseUrl}/courses/${courseId}/quizzes`);
  }

  start(courseId: string, quizId: string): Observable<QuizTake> {
    return this.http.post<QuizTake>(`${this.baseUrl}/courses/${courseId}/quizzes/${quizId}/start`, {});
  }

  submit(courseId: string, quizId: string, attemptId: string, request: SubmitQuizRequest): Observable<QuizResult> {
    return this.http.post<QuizResult>(
      `${this.baseUrl}/courses/${courseId}/quizzes/${quizId}/attempts/${attemptId}/submit`,
      request
    );
  }

  getResult(courseId: string, quizId: string, attemptId: string): Observable<QuizResult> {
    return this.http.get<QuizResult>(
      `${this.baseUrl}/courses/${courseId}/quizzes/${quizId}/attempts/${attemptId}/result`
    );
  }

  myAttempts(courseId: string, quizId: string): Observable<QuizAttemptSummary[]> {
    return this.http.get<QuizAttemptSummary[]>(
      `${this.baseUrl}/courses/${courseId}/quizzes/${quizId}/my-attempts`
    );
  }

  /** Học viên: toàn bộ lịch sử đã nộp trong khóa. */
  myCourseHistory(courseId: string): Observable<QuizAttemptHistoryItem[]> {
    return this.http.get<QuizAttemptHistoryItem[]>(`${this.baseUrl}/courses/${courseId}/quizzes/history`);
  }
}
