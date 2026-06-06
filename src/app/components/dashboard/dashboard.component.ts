import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { CourseService } from '../../services/course.service';
import { UserService } from '../../services/user.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { CourseDetail, UserProfile } from '../../models';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, DatePipe],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit {
  private readonly courseService = inject(CourseService);
  private readonly userService = inject(UserService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  profile = signal<UserProfile | null>(null);
  courses = signal<CourseDetail[]>([]);
  loading = signal(true);

  ngOnInit(): void {
    const userId = this.auth.userId();
    if (!userId) return;

    this.userService.getProfile(userId).subscribe({
      next: data => this.profile.set(data),
      error: () => this.toast.error('Không thể tải thông tin cá nhân.')
    });

    this.courseService.getMyCourses(userId).subscribe({
      next: data => {
        this.courses.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải khóa học của bạn.');
        this.loading.set(false);
      }
    });
  }
}
