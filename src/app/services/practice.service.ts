import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  KanjiItem, ListeningExercise, StudyArticle, StudyArticleKind, UpsertKanjiRequest, UpsertListeningRequest, UpsertStudyArticleRequest
} from '../models';

/** API Luyện nghe, Luyện Kanji, Đọc hiểu, Ngữ pháp theo khóa học. */
@Injectable({ providedIn: 'root' })
export class PracticeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  // ── Học viên / Admin xem trong trang học ──

  listListening(courseId: string): Observable<ListeningExercise[]> {
    return this.http.get<ListeningExercise[]>(`${this.baseUrl}/courses/${courseId}/listening`);
  }

  listKanji(courseId: string): Observable<KanjiItem[]> {
    return this.http.get<KanjiItem[]>(`${this.baseUrl}/courses/${courseId}/kanji`);
  }

  /** Bài đọc hiểu / ngữ pháp đã công bố */
  listArticles(kind: StudyArticleKind, courseId: string): Observable<StudyArticle[]> {
    return this.http.get<StudyArticle[]>(`${this.baseUrl}/courses/${courseId}/${kind}`);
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
}
