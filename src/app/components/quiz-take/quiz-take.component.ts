import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { QuizService } from '../../services/quiz.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { QuizTake, SubmitQuizAnswerItem, QuizTypeLabels } from '../../models';

@Component({
  selector: 'app-quiz-take',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './quiz-take.component.html',
  styleUrls: ['./quiz-take.component.css']
})
export class QuizTakeComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly quizService = inject(QuizService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly confirmDialog = inject(ConfirmDialogService);

  courseId = '';
  quizId = '';
  loading = signal(true);
  submitting = signal(false);
  quizData = signal<QuizTake | null>(null);
  remainingSeconds = signal(0);
  answers = signal<Record<string, { selectedOptionId?: string; textAnswer?: string }>>({});

  private timerId: ReturnType<typeof setInterval> | null = null;

  readonly typeLabels = QuizTypeLabels;

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    this.quizId = this.route.snapshot.paramMap.get('quizId') ?? '';
    if (!this.courseId || !this.quizId) {
      this.toast.error('Thiếu thông tin bài kiểm tra.');
      void this.router.navigate(['/dashboard']);
      return;
    }

    this.quizService.start(this.courseId, this.quizId).subscribe({
      next: (data) => {
        this.quizData.set(data);
        this.remainingSeconds.set(data.remainingSeconds < 0 ? -1 : data.remainingSeconds);
        this.loading.set(false);
        if (data.remainingSeconds >= 0) this.startTimer();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Không thể bắt đầu bài kiểm tra.');
        void this.router.navigate(['/learning-space', this.courseId], { queryParams: { tab: 'quizzes' } });
      }
    });
  }

  ngOnDestroy(): void {
    this.clearTimer();
  }

  private startTimer(): void {
    this.clearTimer();
    this.timerId = setInterval(() => {
      const left = this.remainingSeconds();
      if (left <= 0) {
        this.clearTimer();
        this.toast.show('Hết giờ — hệ thống đang nộp bài.');
        // Đóng popup "Nộp bài?" nếu đang mở, tránh nộp hai lần.
        this.confirmDialog.close(false);
        void this.submit(true);
        return;
      }
      this.remainingSeconds.set(left - 1);
    }, 1000);
  }

  private clearTimer(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  selectOption(questionId: string, optionId: string): void {
    this.answers.update(a => ({
      ...a,
      [questionId]: { ...a[questionId], selectedOptionId: optionId }
    }));
  }

  setTextAnswer(questionId: string, text: string): void {
    this.answers.update(a => ({
      ...a,
      [questionId]: { ...a[questionId], textAnswer: text }
    }));
  }

  formatTime(totalSeconds: number): string {
    if (totalSeconds < 0) return '∞';
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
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

  typeLabel(type: string): string {
    return (this.typeLabels as Record<string, string>)[type] ?? type;
  }

  async submit(auto = false): Promise<void> {
    const data = this.quizData();
    if (!data || this.submitting()) return;

    if (!auto) {
      const unanswered = data.questions.filter(q => {
        const a = this.answers()[q.questionId];
        return !a?.selectedOptionId && !a?.textAnswer?.trim();
      }).length;
      const ok = await this.confirmDialog.confirm({
        title: 'Nộp bài kiểm tra',
        message: (unanswered > 0 ? `Bạn còn ${unanswered} câu chưa trả lời. ` : '')
          + 'Bạn sẽ xem điểm và đáp án ngay sau khi nộp, không thể sửa lại.',
        confirmText: 'Nộp bài',
        cancelText: 'Làm tiếp',
        danger: false
      });
      // Trong lúc chờ, bài có thể đã tự nộp do hết giờ.
      if (!ok || this.submitting()) return;
    }

    this.submitting.set(true);
    this.clearTimer();

    const payload: SubmitQuizAnswerItem[] = data.questions.map(q => {
      const ans = this.answers()[q.questionId];
      return {
        questionId: q.questionId,
        selectedOptionId: ans?.selectedOptionId ?? null,
        textAnswer: ans?.textAnswer ?? null
      };
    });

    this.quizService.submit(this.courseId, this.quizId, data.attemptId, { answers: payload }).subscribe({
      next: (result) => {
        this.toast.success(auto ? 'Đã nộp bài (hết giờ).' : 'Nộp bài thành công!');
        void this.router.navigate(
          ['/quiz', this.courseId, this.quizId, 'result', result.attemptId]
        );
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Nộp bài thất bại.');
        this.submitting.set(false);
        // Nếu hết giờ nhưng submit lỗi — thử xem result
        if (auto) {
          void this.router.navigate(
            ['/quiz', this.courseId, this.quizId, 'result', data.attemptId]
          );
        }
      }
    });
  }
}
