import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Course,
  CourseDetail,
  CreateCourseRequest,
  Lesson,
  UpdateCourseRequest
} from '../models';

@Injectable({ providedIn: 'root' })
export class CourseService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  getCourses(): Observable<Course[]> {
    return this.http.get<Course[]>(`${this.baseUrl}/courses`);
  }

  createCourse(request: CreateCourseRequest): Observable<CourseDetail> {
    return this.http.post<CourseDetail>(`${this.baseUrl}/courses`, request);
  }

  getCourseDetail(courseId: string): Observable<CourseDetail> {
    return this.http.get<CourseDetail>(`${this.baseUrl}/courses/${courseId}`);
  }

  updateCourse(courseId: string, request: UpdateCourseRequest): Observable<CourseDetail> {
    return this.http.put<CourseDetail>(`${this.baseUrl}/courses/${courseId}`, request);
  }

  deleteCourse(courseId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/courses/${courseId}`);
  }

  /** Admin ẩn/hiện khóa học khỏi danh sách công khai. */
  setCourseVisibility(courseId: string, isHidden: boolean): Observable<CourseDetail> {
    return this.http.patch<CourseDetail>(`${this.baseUrl}/courses/${courseId}/visibility`, { isHidden });
  }

  enroll(courseId: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/courses/enroll`, {
      courseId
    });
  }

  /** Khóa học đã đăng ký — dạng tóm tắt (không kèm nội dung / từ vựng bài học). */
  getMyCourses(userId: string): Observable<Course[]> {
    return this.http.get<Course[]>(`${this.baseUrl}/users/my-courses/${userId}`);
  }

  getLessons(courseId: string): Observable<Lesson[]> {
    return this.http.get<Lesson[]>(`${this.baseUrl}/courses/${courseId}/lessons`);
  }
}
