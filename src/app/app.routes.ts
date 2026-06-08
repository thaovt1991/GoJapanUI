import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './guards/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'courses', pathMatch: 'full' },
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
    path: 'learning-space/:courseId',
    canActivate: [authGuard],
    loadComponent: () => import('./components/learning-space/learning-space.component').then(m => m.LearningSpaceComponent)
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
    path: 'share/file/:token',
    loadComponent: () => import('./components/shared-file-view/shared-file-view.component').then(m => m.SharedFileViewComponent)
  },
  { path: '**', redirectTo: 'courses' }
];
