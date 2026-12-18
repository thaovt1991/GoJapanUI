import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { PRACTICE_KIND_LABELS, PracticeKind } from '../../../models';
import { PracticeSubmissionsPanelComponent } from './practice-submissions-panel/practice-submissions-panel.component';

const KINDS = Object.keys(PRACTICE_KIND_LABELS) as PracticeKind[];

/**
 * Admin: bài tập học viên đã nộp (luyện nghe, đọc hiểu, ngữ pháp, bài tập Kanji) của một khóa học — xem bài làm, chấm điểm, nhận xét.
 * Route: admin/practice-submissions/:courseId?kind=listening
 */
@Component({
  selector: 'app-practice-submissions',
  standalone: true,
  imports: [RouterLink, PracticeSubmissionsPanelComponent],
  templateUrl: './practice-submissions.component.html'
})
export class PracticeSubmissionsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);

  courseId = '';
  initialKind: PracticeKind | '' = '';
  readonly courseTitle = signal('');

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) {
      this.toast.error('Mã khóa học không hợp lệ.');
      void this.router.navigate(['/courses']);
      return;
    }

    const kind = this.route.snapshot.queryParamMap.get('kind');
    if (kind && (KINDS as string[]).includes(kind)) this.initialKind = kind as PracticeKind;

    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (c) => this.courseTitle.set(c.title),
      error: () => undefined
    });
  }
}
