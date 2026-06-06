import { Component, inject, OnInit, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CourseService } from '../../services/course.service';
import { UserService } from '../../services/user.service';
import { AuthService } from '../../services/auth.service';
import { Lesson } from '../../models';

@Component({
  selector: 'app-learning-space',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './learning-space.component.html',
  styleUrls: ['./learning-space.component.css']
})
export class LearningSpaceComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly courseService = inject(CourseService);
  private readonly userService = inject(UserService);
  private readonly auth = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);

  lessons = signal<Lesson[]>([]);
  selectedIndex = signal(0);
  loading = signal(true);
  forbidden = signal(false);
  private courseId = '';

  selectedLesson = () => this.lessons()[this.selectedIndex()] ?? null;

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) return;

    this.trackCurrentCourse(this.courseId);

    this.courseService.getLessons(this.courseId).subscribe({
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
    this.trackCurrentCourse(this.courseId);
  }

  private trackCurrentCourse(courseId: string): void {
    if (!this.auth.isLoggedIn() || !courseId) return;
    this.userService.updateCurrentCourse(courseId).subscribe();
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
