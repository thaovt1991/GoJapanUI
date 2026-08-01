import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../services/quiz.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { QuizResult, QuizTypeLabels } from '../../models';

@Component({
  selector: 'app-quiz-result',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './quiz-result.component.html',
  styleUrls: ['./quiz-result.component.css']
})
export class QuizResultComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly quizService = inject(QuizService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

  courseId = '';
  quizId = '';
  attemptId = '';
  loading = signal(true);
  result = signal<QuizResult | null>(null);

  readonly typeLabels = QuizTypeLabels;

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    this.quizId = this.route.snapshot.paramMap.get('quizId') ?? '';
    this.attemptId = this.route.snapshot.paramMap.get('attemptId') ?? '';

    if (!this.courseId || !this.quizId || !this.attemptId) {
      this.toast.error('Thiếu thông tin kết quả.');
      void this.router.navigate(['/dashboard']);
      return;
    }

    this.quizService.getResult(this.courseId, this.quizId, this.attemptId).subscribe({
      next: (res) => {
        this.result.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Không thể tải kết quả.');
        void this.router.navigate(['/learning-space', this.courseId], { queryParams: { tab: 'quizzes' } });
      }
    });
  }

  typeLabel(type: string): string {
    return (this.typeLabels as Record<string, string>)[type] ?? type;
  }

  isVideoUrl(url: string): boolean {
    return /youtube\.com|youtu\.be|vimeo\.com/i.test(url);
  }

  safeVideoUrl(url: string): SafeResourceUrl {
    let embedUrl = url;
    if (url.includes('youtube.com/watch')) {
      const videoId = new URL(url).searchParams.get('v');
      embedUrl = `https://www.youtube.com/embed/${videoId}`;
    } else if (url.includes('youtu.be/')) {
      const videoId = url.split('youtu.be/')[1]?.split('?')[0];
      embedUrl = `https://www.youtube.com/embed/${videoId}`;
    }
    return this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl);
  }

  isAudioFile(url: string): boolean {
    return /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(url);
  }
}
