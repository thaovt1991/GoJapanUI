import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../../services/quiz.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { QuizAttemptHistoryItem, QuizSummaryAdmin, QuizTypeLabels } from '../../../models';
import { PracticeSubmissionsPanelComponent } from '../practice-submissions/practice-submissions-panel/practice-submissions-panel.component';

/** Tab của trang: lượt làm bài kiểm tra / bài tập đã nộp */
export type HistoryTab = 'quizzes' | 'practice';

/**
 * Admin: lịch sử làm bài của một khóa học — tab Bài kiểm tra (lượt thi) và tab Bài tập (xem bài nộp, chấm điểm, nhận xét).
 * Route: admin/course-quizzes/:courseId/history?tab=practice
 */
@Component({
  selector: 'app-course-quiz-history',
  standalone: true,
  imports: [RouterLink, DatePipe, FormsModule, PracticeSubmissionsPanelComponent],
  templateUrl: './course-quiz-history.component.html',
  styleUrls: ['./course-quiz-history.component.css']
})
export class CourseQuizHistoryComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly quizService = inject(QuizService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);

  courseId = '';
  courseTitle = '';
  readonly tab = signal<HistoryTab>('quizzes');
  loading = signal(true);
  searching = signal(false);
  quizzes = signal<QuizSummaryAdmin[]>([]);
  attempts = signal<QuizAttemptHistoryItem[]>([]);

  dateFrom = '';
  dateTo = '';
  quizId = '';
  studentSearch = '';

  readonly typeLabels = QuizTypeLabels;

  /** Nhóm theo học viên để dễ duyệt. */
  readonly groupedByStudent = computed(() => {
    const map = new Map<string, {
      userId: string;
      userFullName: string;
      username: string;
      attempts: QuizAttemptHistoryItem[];
    }>();

    for (const a of this.attempts()) {
      let group = map.get(a.userId);
      if (!group) {
        group = {
          userId: a.userId,
          userFullName: a.userFullName || '—',
          username: a.username || '',
          attempts: []
        };
        map.set(a.userId, group);
      }
      group.attempts.push(a);
    }

    return [...map.values()].sort((a, b) =>
      a.userFullName.localeCompare(b.userFullName, 'vi'));
  });

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      void this.router.navigate(['/courses']);
      return;
    }

    if (this.route.snapshot.queryParamMap.get('tab') === 'practice') this.tab.set('practice');

    // Mặc định: 30 ngày gần nhất
    const today = new Date();
    const from = new Date(today);
    from.setDate(from.getDate() - 30);
    this.dateTo = this.toInputDate(today);
    this.dateFrom = this.toInputDate(from);

    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (c) => (this.courseTitle = c.title),
      error: () => undefined
    });

    this.quizService.listAdmin(this.courseId).subscribe({
      next: (list) => this.quizzes.set(list),
      error: () => undefined
    });

    this.search();
  }

  search(): void {
    this.searching.set(true);
    this.loading.set(this.attempts().length === 0);

    this.quizService.listCourseAttempts(this.courseId, {
      dateFrom: this.dateFrom || undefined,
      dateTo: this.dateTo || undefined,
      quizId: this.quizId || undefined,
      studentSearch: this.studentSearch.trim() || undefined
    }).subscribe({
      next: (items) => {
        this.attempts.set(items);
        this.searching.set(false);
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Không thể tải lịch sử.');
        this.searching.set(false);
        this.loading.set(false);
      }
    });
  }

  /** Đổi tab, ghi lên URL để tải lại trang / gửi link vẫn mở đúng tab */
  switchTab(tab: HistoryTab): void {
    if (this.tab() === tab) return;
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'practice' ? 'practice' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  clearFilters(): void {
    this.dateFrom = '';
    this.dateTo = '';
    this.quizId = '';
    this.studentSearch = '';
    this.search();
  }

  typeLabel(type: string): string {
    return (this.typeLabels as Record<string, string>)[type] ?? type;
  }

  private toInputDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
