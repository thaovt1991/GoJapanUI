import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CourseFileItem, FileObjectTypes, LessonContentImage, LessonFile, SharedFileInfo, StudentCourseFile } from '../models';

@Injectable({ providedIn: 'root' })
export class CourseFileService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /** Danh sách file trong folder khóa học trên Cloudinary. */
  getFiles(courseId: string): Observable<CourseFileItem[]> {
    return this.http.get<CourseFileItem[]>(`${this.baseUrl}/admin/courses/${courseId}/files`);
  }

  /** Chi tiết một file. */
  getFile(courseId: string, fileId: string): Observable<CourseFileItem> {
    return this.http.get<CourseFileItem>(`${this.baseUrl}/admin/courses/${courseId}/files/${fileId}`);
  }

  /** Upload file vào folder courses/{courseId}. */
  uploadFile(
    courseId: string,
    file: File,
    options?: { objectId?: string; objectType?: string }
  ): Observable<CourseFileItem> {
    const formData = new FormData();
    formData.append('file', file);
    if (options?.objectId) formData.append('objectId', options.objectId);
    if (options?.objectType) formData.append('objectType', options.objectType);
    return this.http.post<CourseFileItem>(`${this.baseUrl}/admin/courses/${courseId}/files`, formData);
  }

  /** Bật/tắt chia sẻ file — trả về shareUrl khi bật. */
  toggleShare(courseId: string, fileId: string, enable: boolean): Observable<CourseFileItem> {
    return this.http.patch<CourseFileItem>(
      `${this.baseUrl}/admin/courses/${courseId}/files/${fileId}/share`,
      { enable }
    );
  }

  /** Xóa file trên Cloudinary và DB. */
  deleteFile(courseId: string, fileId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(
      `${this.baseUrl}/admin/courses/${courseId}/files/${fileId}`
    );
  }

  /** Lấy thông tin file chia sẻ công khai (không cần đăng nhập). */
  getSharedFile(shareToken: string): Observable<SharedFileInfo> {
    return this.http.get<SharedFileInfo>(`${this.baseUrl}/files/share/${shareToken}`);
  }

  /** Tải file dạng blob qua backend proxy (có JWT) — dùng cho xem trực tiếp Admin. */
  viewFileBlob(courseId: string, fileId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/admin/courses/${courseId}/files/${fileId}/view`,
      { responseType: 'blob' }
    );
  }

  /** URL xem file chia sẻ công khai (không cần JWT). */
  getSharedViewUrl(shareToken: string): string {
    return `${this.baseUrl}/files/share/${shareToken}/view`;
  }

  // ── Học viên: chỉ file được share trong khóa đã đăng ký ──

  getStudentSharedFiles(courseId: string): Observable<StudentCourseFile[]> {
    return this.http.get<StudentCourseFile[]>(`${this.baseUrl}/courses/${courseId}/shared-files`);
  }

  viewStudentSharedFileBlob(courseId: string, fileId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/courses/${courseId}/shared-files/${fileId}/view`,
      { responseType: 'blob' }
    );
  }

  downloadStudentSharedFile(courseId: string, fileId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/courses/${courseId}/shared-files/${fileId}/download`,
      { responseType: 'blob' }
    );
  }

  // ── File đính kèm bài học (Admin + học viên đã đăng ký) ──

  getLessonFiles(courseId: string, lessonId: string): Observable<LessonFile[]> {
    return this.http.get<LessonFile[]>(`${this.baseUrl}/courses/${courseId}/lessons/${lessonId}/files`);
  }

  viewLessonFileBlob(courseId: string, lessonId: string, fileId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/courses/${courseId}/lessons/${lessonId}/files/${fileId}/view`,
      { responseType: 'blob' }
    );
  }

  downloadLessonFile(courseId: string, lessonId: string, fileId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/courses/${courseId}/lessons/${lessonId}/files/${fileId}/download`,
      { responseType: 'blob' }
    );
  }

  /** Admin upload file gắn vào bài học — trả HttpEvent để hiển thị tiến độ. */
  uploadLessonFile(courseId: string, lessonId: string, file: File): Observable<HttpEvent<CourseFileItem>> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('objectId', lessonId);
    formData.append('objectType', FileObjectTypes.Lesson);
    return this.http.post<CourseFileItem>(`${this.baseUrl}/admin/courses/${courseId}/files`, formData, {
      reportProgress: true,
      observe: 'events'
    });
  }

  /** Admin upload ảnh chèn vào nội dung văn bản bài học (tối đa 10 MB) — trả HttpEvent để hiển thị tiến độ. */
  uploadContentImage(file: File): Observable<HttpEvent<LessonContentImage>> {
    const formData = new FormData();
    formData.append('file', file, file.name || 'pasted.png');
    return this.http.post<LessonContentImage>(`${this.baseUrl}/admin/courses/content-images`, formData, {
      reportProgress: true,
      observe: 'events'
    });
  }
}
