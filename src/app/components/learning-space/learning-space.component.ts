import { Component, inject, OnInit, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CourseService } from '../../services/course.service';
import { Lesson } from '../../models';

@Component({
  selector: 'app-learning-space',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div class="mb-4">
        <a routerLink="/dashboard" class="text-sm text-primary-600 hover:underline">← Quay lại Dashboard</a>
      </div>

      @if (forbidden()) {
        <div class="card py-16 text-center">
          <div class="text-5xl">🔒</div>
          <h2 class="mt-4 text-xl font-bold text-red-600">Bạn không có quyền truy cập khóa học này</h2>
          <p class="mt-2 text-slate-500">Vui lòng đăng ký khóa học trước khi vào học.</p>
          <a routerLink="/courses" class="btn-primary mt-6 inline-flex">Xem khóa học</a>
        </div>
      } @else if (loading()) {
        <div class="flex justify-center py-20">
          <div class="h-10 w-10 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600"></div>
        </div>
      } @else {
        <div class="flex min-h-[calc(100vh-180px)] flex-col gap-4 lg:flex-row">
          <!-- Sidebar -->
          <aside class="card w-full shrink-0 lg:w-72 lg:overflow-y-auto lg:max-h-[calc(100vh-180px)]">
            <h2 class="mb-4 text-lg font-bold text-slate-900">Danh sách bài học</h2>
            <nav class="space-y-1">
              @for (lesson of lessons(); track lesson.lessonId; let i = $index) {
                <button
                  type="button"
                  class="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition"
                  [class]="selectedIndex() === i ? 'bg-primary-50 text-primary-700 font-semibold' : 'text-slate-600 hover:bg-slate-50'"
                  (click)="selectLesson(i)">
                  <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs"
                    [class]="selectedIndex() === i ? 'bg-primary-600 text-white' : 'bg-slate-200 text-slate-600'">
                    {{ lesson.order }}
                  </span>
                  <span>{{ lesson.title }}</span>
                </button>
              }
            </nav>
          </aside>

          <!-- Content -->
          <main class="card flex-1">
            @if (selectedLesson(); as lesson) {
              <div class="mb-2 text-sm font-medium text-primary-600">Bài {{ lesson.order }}</div>
              <h1 class="text-2xl font-bold text-slate-900">{{ lesson.title }}</h1>
              <div class="prose prose-slate mt-6 max-w-none">
                @if (isVideoUrl(lesson.content)) {
                  <div class="aspect-video overflow-hidden rounded-xl bg-black">
                    <iframe [src]="safeVideoUrl(lesson.content)" class="h-full w-full" allowfullscreen></iframe>
                  </div>
                } @else {
                  <div class="whitespace-pre-wrap rounded-xl bg-slate-50 p-6 text-slate-700 leading-relaxed">
                    {{ lesson.content }}
                  </div>
                }
              </div>
            } @else {
              <p class="text-slate-500">Chọn một bài học để bắt đầu.</p>
            }
          </main>
        </div>
      }
    </div>
  `
})
export class LearningSpaceComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly courseService = inject(CourseService);
  private readonly sanitizer = inject(DomSanitizer);

  lessons = signal<Lesson[]>([]);
  selectedIndex = signal(0);
  loading = signal(true);
  forbidden = signal(false);

  selectedLesson = () => this.lessons()[this.selectedIndex()] ?? null;

  ngOnInit(): void {
    const courseId = this.route.snapshot.paramMap.get('courseId');
    if (!courseId) return;

    this.courseService.getLessons(courseId).subscribe({
      next: (data) => {
        this.lessons.set(data.sort((a, b) => a.order - b.order));
        this.loading.set(false);
      },
      error: (err) => {
        if (err.status === 403) {
          this.forbidden.set(true);
        }
        this.loading.set(false);
      }
    });
  }

  selectLesson(index: number): void {
    this.selectedIndex.set(index);
  }

  isVideoUrl(content: string): boolean {
    return /youtube\.com|youtu\.be|vimeo\.com/i.test(content);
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
}
