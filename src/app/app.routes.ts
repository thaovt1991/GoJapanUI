import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { AuthService } from './services/auth.service';
import { authGuard, roleGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    // Admin mặc định vào Quản lý học viên, còn lại vào danh sách khóa học
    redirectTo: () => (inject(AuthService).isAdmin() ? 'admin/students' : 'courses')
  },
  {
    path: 'login',
    loadComponent: () => import('./components/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: 'register',
    loadComponent: () => import('./components/register/register.component').then(m => m.RegisterComponent)
  },
  {
    path: 'courses',
    loadComponent: () => import('./components/course-list/course-list.component').then(m => m.CourseListComponent)
  },
  {
    path: 'change-password',
    // Tạm tắt đổi mật khẩu cho Admin (tránh admin đổi xong quên, chưa có cơ chế khôi phục)
    canActivate: [authGuard, roleGuard(['Student'])],
    loadComponent: () => import('./components/change-password/change-password.component').then(m => m.ChangePasswordComponent)
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./components/profile/profile.component').then(m => m.ProfileComponent)
  },
  {
    path: 'speaking',
    canActivate: [authGuard],
    loadComponent: () => import('./components/speaking-practice/speaking-practice.component').then(m => m.SpeakingPracticeComponent)
  },
  {
    path: 'course-overview/:courseId',
    canActivate: [authGuard],
    loadComponent: () => import('./components/course-overview/course-overview.component').then(m => m.CourseOverviewComponent)
  },
  {
    path: 'dashboard',
    canActivate: [authGuard, roleGuard(['Student'])],
    loadComponent: () => import('./components/dashboard/dashboard.component').then(m => m.DashboardComponent)
  },
  {
    path: 'live-schedule',
    canActivate: [authGuard, roleGuard(['Student'])],
    loadComponent: () => import('./components/live-schedule/live-schedule.component').then(m => m.LiveScheduleComponent)
  },
  {
    path: 'admin/live-sessions',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/live-sessions/live-sessions.component').then(m => m.LiveSessionsComponent)
  },
  {
    path: 'learning-space/:courseId',
    canActivate: [authGuard],
    loadComponent: () => import('./components/learning-space/learning-space.component').then(m => m.LearningSpaceComponent)
  },
  {
    path: 'knowledge',
    loadComponent: () => import('./components/knowledge/knowledge-list/knowledge-list.component').then(m => m.KnowledgeListComponent)
  },
  {
    path: 'knowledge/:id',
    loadComponent: () => import('./components/knowledge/knowledge-detail/knowledge-detail.component').then(m => m.KnowledgeDetailComponent)
  },
  {
    path: 'admin/knowledge/new',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/knowledge-editor/knowledge-editor.component').then(m => m.KnowledgeEditorComponent)
  },
  {
    path: 'admin/knowledge/:id/edit',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/knowledge-editor/knowledge-editor.component').then(m => m.KnowledgeEditorComponent)
  },
  {
    path: 'admin/create-course',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/create-course/create-course.component').then(m => m.CreateCourseComponent)
  },
  {
    path: 'admin/edit-course/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/edit-course/edit-course.component').then(m => m.EditCourseComponent)
  },
  {
    path: 'admin/chat',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/admin-chat/admin-chat.component').then(m => m.AdminChatComponent)
  },
  {
    path: 'admin/course-approvals',
    redirectTo: 'admin/students?tab=approvals',
    pathMatch: 'full'
  },
  {
    path: 'admin/students',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/student-management/student-management.component').then(m => m.StudentManagementComponent)
  },
  {
    path: 'admin/course-files',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/course-files/course-files.component').then(m => m.CourseFilesComponent)
  },
  {
    path: 'admin/course-files/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/course-files/course-files.component').then(m => m.CourseFilesComponent)
  },
  {
    path: 'admin/course-listening/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/course-listening/course-listening.component').then(m => m.CourseListeningComponent)
  },
  {
    path: 'admin/course-kanji/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/course-kanji/course-kanji.component').then(m => m.CourseKanjiComponent)
  },
  {
    path: 'admin/course-reading/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    data: { kind: 'reading' },
    loadComponent: () => import('./components/admin/course-study-articles/course-study-articles.component').then(m => m.CourseStudyArticlesComponent)
  },
  {
    path: 'admin/course-grammar/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    data: { kind: 'grammar' },
    loadComponent: () => import('./components/admin/course-study-articles/course-study-articles.component').then(m => m.CourseStudyArticlesComponent)
  },
  {
    path: 'admin/course-kanji-exercise/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    data: { kind: 'kanji-exercise' },
    loadComponent: () => import('./components/admin/course-study-articles/course-study-articles.component').then(m => m.CourseStudyArticlesComponent)
  },
  {
    path: 'admin/practice-submissions/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/practice-submissions/practice-submissions.component').then(m => m.PracticeSubmissionsComponent)
  },
  {
    path: 'admin/course-quizzes/:courseId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/course-quizzes/course-quizzes.component').then(m => m.CourseQuizzesComponent)
  },
  {
    path: 'admin/course-quizzes/:courseId/history',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/course-quiz-history/course-quiz-history.component').then(m => m.CourseQuizHistoryComponent)
  },
  {
    path: 'admin/course-quizzes/:courseId/:quizId',
    canActivate: [authGuard, roleGuard(['Admin'])],
    loadComponent: () => import('./components/admin/quiz-editor/quiz-editor.component').then(m => m.QuizEditorComponent)
  },
  {
    path: 'quiz/:courseId/:quizId',
    canActivate: [authGuard, roleGuard(['Student'])],
    loadComponent: () => import('./components/quiz-take/quiz-take.component').then(m => m.QuizTakeComponent)
  },
  {
    path: 'quiz/:courseId/:quizId/result/:attemptId',
    canActivate: [authGuard],
    loadComponent: () => import('./components/quiz-result/quiz-result.component').then(m => m.QuizResultComponent)
  },
  {
    path: 'share/file/:token',
    loadComponent: () => import('./components/shared-file-view/shared-file-view.component').then(m => m.SharedFileViewComponent)
  },
  { path: '**', redirectTo: 'courses' }
];
