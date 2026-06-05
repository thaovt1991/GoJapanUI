export interface AuthResponse {
  token: string;
  userId: string;
  username: string;
  role: 'Admin' | 'Student';
}

export interface JwtPayload {
  UserId: string;
  Username: string;
  Role: 'Admin' | 'Student';
  exp: number;
}

export interface LessonSummary {
  lessonId: string;
  title: string;
  order: number;
}

export interface Lesson extends LessonSummary {
  content: string;
}

export interface Course {
  id: string;
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  price: number;
  lessons: LessonSummary[];
}

export interface CourseDetail extends Omit<Course, 'lessons'> {
  lessons: Lesson[];
}

export interface CreateLessonRequest {
  title: string;
  content: string;
  order: number;
}

export interface CreateCourseRequest {
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  price: number;
  lessons: CreateLessonRequest[];
}

export interface ApiError {
  message: string;
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  type: ToastType;
  message: string;
}
