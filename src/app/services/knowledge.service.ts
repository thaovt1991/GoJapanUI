import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  KnowledgeComment,
  KnowledgeMedia,
  KnowledgePost,
  KnowledgePostPage,
  SaveKnowledgePostRequest
} from '../models';

/** API "Kiến thức về Nhật Bản": bài viết (Admin đăng) + bình luận. */
@Injectable({ providedIn: 'root' })
export class KnowledgeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/knowledge`;
  private readonly adminUrl = `${environment.apiUrl}/admin/knowledge`;

  // ── Xem (công khai) ──

  getPosts(search = '', page = 1, pageSize = 12): Observable<KnowledgePostPage> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<KnowledgePostPage>(this.baseUrl, { params });
  }

  getPost(id: string): Observable<KnowledgePost> {
    return this.http.get<KnowledgePost>(`${this.baseUrl}/${id}`);
  }

  // ── Bình luận ──

  getComments(postId: string): Observable<KnowledgeComment[]> {
    return this.http.get<KnowledgeComment[]>(`${this.baseUrl}/${postId}/comments`);
  }

  addComment(postId: string, content: string): Observable<KnowledgeComment> {
    return this.http.post<KnowledgeComment>(`${this.baseUrl}/${postId}/comments`, { content });
  }

  deleteComment(postId: string, commentId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/${postId}/comments/${commentId}`);
  }

  // ── Admin ──

  createPost(request: SaveKnowledgePostRequest): Observable<KnowledgePost> {
    return this.http.post<KnowledgePost>(this.adminUrl, request);
  }

  updatePost(id: string, request: SaveKnowledgePostRequest): Observable<KnowledgePost> {
    return this.http.put<KnowledgePost>(`${this.adminUrl}/${id}`, request);
  }

  deletePost(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.adminUrl}/${id}`);
  }

  /** Upload ảnh/video — trả về HttpEvent để hiển thị tiến độ upload. */
  uploadMedia(file: File): Observable<HttpEvent<KnowledgeMedia>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<KnowledgeMedia>(`${this.adminUrl}/media`, formData, {
      reportProgress: true,
      observe: 'events'
    });
  }

  /** Xóa media đã upload nhưng chưa lưu vào bài (gỡ khỏi form). */
  deleteUploadedMedia(media: KnowledgeMedia): Observable<{ message: string }> {
    const params = new HttpParams().set('publicId', media.publicId ?? '').set('type', media.type);
    return this.http.delete<{ message: string }>(`${this.adminUrl}/media`, { params });
  }
}
