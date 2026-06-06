import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CourseService } from '../../services/course.service';
import { CourseFileService } from '../../services/course-file.service';
import { UserService } from '../../services/user.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { Lesson, StudentCourseFile } from '../../models';

type LearningTab = 'lessons' | 'files';

@Component({
  selector: 'app-learning-space',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './learning-space.component.html',
  styleUrls: ['./learning-space.component.css']
})
export class LearningSpaceComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly courseService = inject(CourseService);
  private readonly courseFileService = inject(CourseFileService);
  private readonly userService = inject(UserService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

  lessons = signal<Lesson[]>([]);
  sharedFiles = signal<StudentCourseFile[]>([]);
  selectedIndex = signal(0);
  loading = signal(true);
  filesLoading = signal(false);
  forbidden = signal(false);
  activeTab = signal<LearningTab>('lessons');

  viewFile = signal<StudentCourseFile | null>(null);
  viewBlobUrl = signal<string | null>(null);
  viewLoading = signal(false);

  private courseId = '';

  selectedLesson = () => this.lessons()[this.selectedIndex()] ?? null;

  ngOnInit(): void {
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) return;

    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'files') this.activeTab.set('files');

    this.trackCurrentCourse(this.courseId);

    this.courseService.getLessons(this.courseId).subscribe({
      next: (data) => {
        this.lessons.set(data.sort((a, b) => a.order - b.order));
        this.loading.set(false);
        if (this.auth.isStudent()) this.loadSharedFiles();
      },
      error: (err) => {
        if (err.status === 403) this.forbidden.set(true);
        this.loading.set(false);
      }
    });
  }

  ngOnDestroy(): void {
    this.revokeBlobUrl();
  }

  switchTab(tab: LearningTab): void {
    this.activeTab.set(tab);
    if (tab === 'files' && this.sharedFiles().length === 0 && this.auth.isStudent()) {
      this.loadSharedFiles();
    }
  }

  private loadSharedFiles(): void {
    this.filesLoading.set(true);
    this.courseFileService.getStudentSharedFiles(this.courseId).subscribe({
      next: (files) => {
        this.sharedFiles.set(files);
        this.filesLoading.set(false);
      },
      error: (err) => {
        if (err.status === 403) {
          this.toast.error('Bạn chưa đăng ký khóa học này.');
        } else {
          this.toast.error('Không thể tải tài liệu chia sẻ.');
        }
        this.filesLoading.set(false);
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

  openView(file: StudentCourseFile): void {
    this.viewFile.set(file);
    this.revokeBlobUrl();
    this.viewLoading.set(true);

    this.courseFileService.viewStudentSharedFileBlob(this.courseId, file.id).subscribe({
      next: (blob) => {
        this.viewBlobUrl.set(URL.createObjectURL(blob));
        this.viewLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể mở file.');
        this.viewLoading.set(false);
        this.closeView();
      }
    });
  }

  downloadFile(file: StudentCourseFile): void {
    this.courseFileService.downloadStudentSharedFile(this.courseId, file.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.fileName;
        a.click();
        URL.revokeObjectURL(url);
        this.toast.success('Đang tải file...');
      },
      error: () => this.toast.error('Không thể tải file.')
    });
  }

  closeView(): void {
    this.revokeBlobUrl();
    this.viewFile.set(null);
    this.viewLoading.set(false);
  }

  private revokeBlobUrl(): void {
    const url = this.viewBlobUrl();
    if (url) URL.revokeObjectURL(url);
    this.viewBlobUrl.set(null);
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  fileIcon(type: string): string {
    if (type === 'image') return '🖼️';
    if (type === 'video') return '🎬';
    return '📄';
  }

  isPdf(file: StudentCourseFile): boolean {
    return file.fileName.toLowerCase().endsWith('.pdf') || file.contentType === 'application/pdf';
  }

  isImage(file: StudentCourseFile): boolean {
    return file.resourceType === 'image' || file.contentType.startsWith('image/');
  }

  isVideo(file: StudentCourseFile): boolean {
    return file.resourceType === 'video' || file.contentType.startsWith('video/');
  }
}
