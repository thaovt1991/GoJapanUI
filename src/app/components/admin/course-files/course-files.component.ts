import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import { CourseFileService } from '../../../services/course-file.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { Course, CourseFileItem } from '../../../models';

@Component({
  selector: 'app-course-files',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './course-files.component.html',
  styleUrls: ['./course-files.component.css']
})
export class CourseFilesComponent implements OnInit, OnDestroy {
  private readonly courseFileService = inject(CourseFileService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);

  courses = signal<Course[]>([]);
  selectedCourseId = signal('');
  files = signal<CourseFileItem[]>([]);
  loading = signal(false);
  uploading = signal(false);
  viewFile = signal<CourseFileItem | null>(null);
  viewBlobUrl = signal<string | null>(null);
  viewLoading = signal(false);

  ngOnDestroy(): void {
    this.revokeBlobUrl();
  }

  ngOnInit(): void {
    const paramCourseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    this.loadCourses(paramCourseId);
  }

  private loadCourses(initialCourseId: string): void {
    this.courseService.getCourses().subscribe({
      next: (courses) => {
        this.courses.set(courses);
        if (initialCourseId) {
          this.selectedCourseId.set(initialCourseId);
          this.loadFiles();
        } else if (courses.length > 0) {
          this.selectedCourseId.set(courses[0].courseId);
          this.loadFiles();
        }
      },
      error: () => this.toast.error('Không thể tải danh sách khóa học.')
    });
  }

  onCourseChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.selectedCourseId.set(select.value);
    this.loadFiles();
  }

  loadFiles(): void {
    const courseId = this.selectedCourseId();
    if (!courseId) return;

    this.loading.set(true);
    this.courseFileService.getFiles(courseId).subscribe({
      next: (files) => {
        this.files.set(files);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách file.');
        this.loading.set(false);
      }
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const courseId = this.selectedCourseId();
    if (!courseId) return;

    this.uploading.set(true);
    this.courseFileService.uploadFile(courseId, file).subscribe({
      next: () => {
        this.toast.success('Upload file thành công!');
        this.uploading.set(false);
        input.value = '';
        this.loadFiles();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Upload thất bại.');
        this.uploading.set(false);
        input.value = '';
      }
    });
  }

  openView(file: CourseFileItem): void {
    this.viewFile.set(file);
    this.revokeBlobUrl();
    this.viewLoading.set(true);

    this.courseFileService.viewFileBlob(this.selectedCourseId(), file.id).subscribe({
      next: (blob) => {
        this.viewBlobUrl.set(URL.createObjectURL(blob));
        this.viewLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải file để xem.');
        this.viewLoading.set(false);
        this.closeView();
      }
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

  isPdf(file: CourseFileItem): boolean {
    return file.fileName.toLowerCase().endsWith('.pdf')
      || file.contentType === 'application/pdf';
  }

  isImage(file: CourseFileItem): boolean {
    return file.resourceType === 'image'
      || file.contentType.startsWith('image/');
  }

  isVideo(file: CourseFileItem): boolean {
    return file.resourceType === 'video'
      || file.contentType.startsWith('video/');
  }

  toggleShare(file: CourseFileItem): void {
    const courseId = this.selectedCourseId();
    const enable = !file.isShared;

    this.courseFileService.toggleShare(courseId, file.id, enable).subscribe({
      next: (updated) => {
        this.toast.success(enable ? 'Đã bật chia sẻ file.' : 'Đã tắt chia sẻ file.');
        this.files.update(list => list.map(f => f.id === updated.id ? updated : f));
        if (this.viewFile()?.id === updated.id) {
          this.viewFile.set(updated);
        }
      },
      error: (err) => this.toast.error(err.error?.message ?? 'Thao tác chia sẻ thất bại.')
    });
  }

  copyShareLink(file: CourseFileItem): void {
    if (!file.shareUrl) {
      this.toast.error('File chưa được bật chia sẻ.');
      return;
    }
    navigator.clipboard.writeText(file.shareUrl).then(() => {
      this.toast.success('Đã copy link chia sẻ!');
    }).catch(() => this.toast.error('Không thể copy link.'));
  }

  deleteFile(file: CourseFileItem): void {
    if (!confirm(`Xóa file "${file.fileName}"?`)) return;

    this.courseFileService.deleteFile(this.selectedCourseId(), file.id).subscribe({
      next: () => {
        this.toast.success('Đã xóa file.');
        if (this.viewFile()?.id === file.id) this.closeView();
        this.loadFiles();
      },
      error: (err) => this.toast.error(err.error?.message ?? 'Xóa file thất bại.')
    });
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
}
