import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { KanjiItem, ListeningExercise, UpsertKanjiRequest, UpsertListeningRequest } from '../models';

/** API Luyện nghe + Luyện Kanji theo khóa học. */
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
}
