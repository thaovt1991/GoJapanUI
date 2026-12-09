import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../../services/quiz.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { QuizSummaryAdmin, QuizTypeLabels } from '../../../models';

import { FloatingCreateDirective } from '../../../directives/floating-create.directive';
@Component({
  selector: 'app-course-quizzes',
  standalone: true,
  imports: [RouterLink, DatePipe, FloatingCreateDirective],
  templateUrl: './course-quizzes.component.html',
  styleUrls: ['./course-quizzes.component.css']
})
export class CourseQuizzesComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly quizService = inject(QuizService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  courseId = '';
  courseTitle = '';
  loading = signal(true);
  quizzes = signal<QuizSummaryAdmin[]>([]);
  deletingId = signal<string | null>(null);

  readonly typeLabels = QuizTypeLabels;

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      void this.router.navigate(['/courses']);
      return;
    }

    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (c) => (this.courseTitle = c.title),
      error: () => undefined
    });

    this.loadQuizzes();
  }

  loadQuizzes(): void {
    this.loading.set(true);
    this.quizService.listAdmin(this.courseId).subscribe({
      next: (list) => {
        this.quizzes.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách bài kiểm tra.');
        this.loading.set(false);
      }
    });
  }

  async deleteQuiz(quiz: QuizSummaryAdmin): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bài kiểm tra',
      message: `Xóa bài kiểm tra "${quiz.title}"? Toàn bộ lịch sử làm bài cũng sẽ bị xóa và không thể khôi phục.`
    });
    if (!ok) return;

    this.deletingId.set(quiz.id);
    this.quizService.delete(this.courseId, quiz.id).subscribe({
      next: () => {
        this.toast.success('Đã xóa bài kiểm tra.');
        this.quizzes.update(list => list.filter(q => q.id !== quiz.id));
        this.deletingId.set(null);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Xóa thất bại.');
        this.deletingId.set(null);
      }
    });
  }

  typeLabel(type: string): string {
    return (this.typeLabels as Record<string, string>)[type] ?? type;
  }
}
