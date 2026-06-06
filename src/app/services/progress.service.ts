import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CompleteLessonRequest,
  LearningProgress,
  UpdateCurrentLessonRequest
} from '../models';

@Injectable({ providedIn: 'root' })
export class ProgressService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/progress`;

  /** GET /api/progress/{courseId} — Lấy hoặc khởi tạo tiến độ học tập. */
  getProgress(courseId: string): Observable<LearningProgress> {
    return this.http.get<LearningProgress>(`${this.baseUrl}/${courseId}`);
  }

  /** POST /api/progress/update-current — Bookmark bài học đang xem. */
  updateCurrentLesson(request: UpdateCurrentLessonRequest): Observable<LearningProgress> {
    return this.http.post<LearningProgress>(`${this.baseUrl}/update-current`, request);
  }

  /** POST /api/progress/complete-lesson — Đánh dấu hoàn thành bài học. */
  completeLesson(request: CompleteLessonRequest): Observable<LearningProgress> {
    return this.http.post<LearningProgress>(`${this.baseUrl}/complete-lesson`, request);
  }
}
