import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../services/quiz.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { QuizResult, QuizTypeLabels } from '../../models';
import { isAudioFileUrl, isEmbedVideoUrl, isVideoFileUrl, listeningGroupLabels, toEmbedVideoUrl } from '../../utils/media-url';

import { ImageGalleryComponent } from '../shared/image-gallery/image-gallery.component';

@Component({
  selector: 'app-quiz-result',
  standalone: true,
  imports: [RouterLink, DatePipe, ImageGalleryComponent],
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
  /** Nhãn đoạn nghe theo vị trí câu; null = câu dùng chung audio với câu trên */
  readonly listeningLabels = computed(() => listeningGroupLabels(this.result()?.answers ?? []));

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
    return isEmbedVideoUrl(url);
  }

  safeVideoUrl(url: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(toEmbedVideoUrl(url));
  }

  isAudioFile(url: string): boolean {
    return isAudioFileUrl(url);
  }

  isVideoFile(url: string): boolean {
    return isVideoFileUrl(url);
  }
}
