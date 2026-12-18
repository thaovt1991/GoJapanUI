import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AdminPracticeSubmissionsQuery, KanjiItem, ListeningExercise, PracticeAnswerItem, PracticeKind, PracticeStart, PracticeSubmission,
  PracticeSubmissionDetail, ReviewPracticeSubmissionRequest, StudentListeningExercise, StudentStudyArticle, StudyArticle,
  StudyArticleKind, UpsertKanjiRequest, UpsertListeningRequest, UpsertStudyArticleRequest
} from '../models';

/** API Luyện nghe, Luyện Kanji, Đọc hiểu, Ngữ pháp, Bài tập Kanji theo khóa học + làm / nộp / đánh giá bài tập. */
@Injectable({ providedIn: 'root' })
export class PracticeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  // ── Học viên / Admin xem trong trang học ──

  /** Câu hỏi không kèm đáp án */
  listListening(courseId: string): Observable<StudentListeningExercise[]> {
    return this.http.get<StudentListeningExercise[]>(`${this.baseUrl}/courses/${courseId}/listening`);
  }

  listKanji(courseId: string): Observable<KanjiItem[]> {
    return this.http.get<KanjiItem[]>(`${this.baseUrl}/courses/${courseId}/kanji`);
  }

  /** Bài đọc hiểu / ngữ pháp / bài tập Kanji đã công bố — câu hỏi không kèm đáp án */
  listArticles(kind: StudyArticleKind, courseId: string): Observable<StudentStudyArticle[]> {
    return this.http.get<StudentStudyArticle[]>(`${this.baseUrl}/courses/${courseId}/${kind}`);
  }

  // ── Học viên: làm / nộp bài tập ──

  /** Bắt đầu làm (hoặc làm tiếp lượt đang dở còn hạn) */
  startPractice(courseId: string, kind: PracticeKind, exerciseId: string): Observable<PracticeStart> {
    return this.http.post<PracticeStart>(`${this.baseUrl}/courses/${courseId}/practice/${kind}/${exerciseId}/start`, {});
  }

  savePracticeDraft(courseId: string, submissionId: string, answers: PracticeAnswerItem[]): Observable<{ message: string }> {
    return this.http.put<{ message: string }>(
      `${this.baseUrl}/courses/${courseId}/practice/submissions/${submissionId}/draft`, { answers });
  }

  submitPractice(courseId: string, submissionId: string, answers: PracticeAnswerItem[]): Observable<PracticeSubmissionDetail> {
    return this.http.post<PracticeSubmissionDetail>(
      `${this.baseUrl}/courses/${courseId}/practice/submissions/${submissionId}/submit`, { answers });
  }

  /** Các lượt làm của tôi (mới nhất trước); lượt hết giờ bỏ dở được server tự nộp */
  myPracticeSubmissions(courseId: string, kind: PracticeKind): Observable<PracticeSubmission[]> {
    return this.http.get<PracticeSubmission[]>(`${this.baseUrl}/courses/${courseId}/practice/submissions`, { params: { kind } });
  }

  getMyPracticeSubmission(courseId: string, submissionId: string): Observable<PracticeSubmissionDetail> {
    return this.http.get<PracticeSubmissionDetail>(`${this.baseUrl}/courses/${courseId}/practice/submissions/${submissionId}`);
  }

  // ── Admin: Luyện nghe ──

  listListeningAdmin(courseId: string): Observable<ListeningExercise[]> {
    return this.http.get<ListeningExercise[]>(`${this.baseUrl}/admin/courses/${courseId}/listening`);
  }

  createListening(courseId: string, request: UpsertListeningRequest): Observable<ListeningExercise> {
    return this.http.post<ListeningExercise>(`${this.baseUrl}/admin/courses/${courseId}/listening`, request);
  }

  updateListening(courseId: string, id: string, request: UpsertListeningRequest): Observable<ListeningExercise> {
    return this.http.put<ListeningExercise>(`${this.baseUrl}/admin/courses/${courseId}/listening/${id}`, request);
  }

  deleteListening(courseId: string, id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/admin/courses/${courseId}/listening/${id}`);
  }

  // ── Admin: Kanji ──

  listKanjiAdmin(courseId: string): Observable<KanjiItem[]> {
    return this.http.get<KanjiItem[]>(`${this.baseUrl}/admin/courses/${courseId}/kanji`);
  }

  createKanji(courseId: string, request: UpsertKanjiRequest): Observable<KanjiItem> {
    return this.http.post<KanjiItem>(`${this.baseUrl}/admin/courses/${courseId}/kanji`, request);
  }

  updateKanji(courseId: string, id: string, request: UpsertKanjiRequest): Observable<KanjiItem> {
    return this.http.put<KanjiItem>(`${this.baseUrl}/admin/courses/${courseId}/kanji/${id}`, request);
  }

  deleteKanji(courseId: string, id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/admin/courses/${courseId}/kanji/${id}`);
  }

  deleteManyKanji(courseId: string, ids: string[]): Observable<{ message: string; deleted: number }> {
    return this.http.post<{ message: string; deleted: number }>(
      `${this.baseUrl}/admin/courses/${courseId}/kanji/delete-many`, { ids });
  }

  // ── Admin: Đọc hiểu / Ngữ pháp ──

  listArticlesAdmin(kind: StudyArticleKind, courseId: string): Observable<StudyArticle[]> {
    return this.http.get<StudyArticle[]>(`${this.baseUrl}/admin/courses/${courseId}/${kind}`);
  }

  createArticle(kind: StudyArticleKind, courseId: string, request: UpsertStudyArticleRequest): Observable<StudyArticle> {
    return this.http.post<StudyArticle>(`${this.baseUrl}/admin/courses/${courseId}/${kind}`, request);
  }

  updateArticle(kind: StudyArticleKind, courseId: string, id: string, request: UpsertStudyArticleRequest): Observable<StudyArticle> {
    return this.http.put<StudyArticle>(`${this.baseUrl}/admin/courses/${courseId}/${kind}/${id}`, request);
  }

  deleteArticle(kind: StudyArticleKind, courseId: string, id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/admin/courses/${courseId}/${kind}/${id}`);
  }

  // ── Admin: bài tập học viên đã nộp ──

  listPracticeSubmissionsAdmin(courseId: string, query: AdminPracticeSubmissionsQuery = {}): Observable<PracticeSubmission[]> {
    let params = new HttpParams();
    if (query.kind) params = params.set('kind', query.kind);
    if (query.exerciseId) params = params.set('exerciseId', query.exerciseId);
    if (query.studentSearch?.trim()) params = params.set('studentSearch', query.studentSearch.trim());
    if (query.status && query.status !== 'all') params = params.set('status', query.status);
    return this.http.get<PracticeSubmission[]>(`${this.baseUrl}/admin/courses/${courseId}/practice-submissions`, { params });
  }

  getPracticeSubmissionAdmin(courseId: string, submissionId: string): Observable<PracticeSubmissionDetail> {
    return this.http.get<PracticeSubmissionDetail>(`${this.baseUrl}/admin/courses/${courseId}/practice-submissions/${submissionId}`);
  }

  reviewPracticeSubmission(courseId: string, submissionId: string, request: ReviewPracticeSubmissionRequest): Observable<PracticeSubmission> {
    return this.http.put<PracticeSubmission>(
      `${this.baseUrl}/admin/courses/${courseId}/practice-submissions/${submissionId}/review`, request);
  }
}
