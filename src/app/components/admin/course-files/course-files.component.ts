import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CourseFileService } from '../../../services/course-file.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { Course, CourseFileItem } from '../../../models';
import { isOfficeFile, officeViewerUrl } from '../../../utils/office-viewer';
import { fileTypeLabel } from '../../../utils/file-type';

@Component({
  selector: 'app-course-files',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './course-files.component.html',
  styleUrls: ['./course-files.component.css']
})
export class CourseFilesComponent implements OnInit, OnDestroy {
  private readonly courseFileService = inject(CourseFileService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);

  courses = signal<Course[]>([]);
  selectedCourseId = signal('');
  files = signal<CourseFileItem[]>([]);

  // ── Phân trang phía client: 10 file / trang ──
  readonly filePageSize = 10;
  filePage = signal(1);
  fileTotalPages = computed(() => Math.max(1, Math.ceil(this.files().length / this.filePageSize)));
  /** Trang hiện tại, tự kẹp lại khi xóa file làm số trang giảm. */
  fileCurrentPage = computed(() => Math.min(this.filePage(), this.fileTotalPages()));
  pagedFiles = computed(() => {
    const start = (this.fileCurrentPage() - 1) * this.filePageSize;
    return this.files().slice(start, start + this.filePageSize);
  });
  loading = signal(false);
  uploading = signal(false);
  viewFile = signal<CourseFileItem | null>(null);
  viewBlobUrl = signal<string | null>(null);
  /** Blob URL đã được trust cho <iframe> — Angular chặn chuỗi blob: thô trong resource URL context. */
  viewSafeUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.viewBlobUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  viewLoading = signal(false);
  /** Link Office Online Viewer cho file Word/Excel/PowerPoint đang xem. */
  officeViewUrl = signal<SafeResourceUrl | null>(null);
  /** Popup xem file đang ở chế độ toàn màn hình. */
  viewExpanded = signal(false);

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
    this.filePage.set(1);
    this.loadFiles();
  }

  goToFilePage(page: number): void {
    if (page < 1 || page > this.fileTotalPages()) return;
    this.filePage.set(page);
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
    this.officeViewUrl.set(null);

    // Word/Excel/PowerPoint: trình duyệt không tự hiển thị được → nhúng Office Online Viewer
    if (this.isOffice(file) && file.fileUrl) {
      this.officeViewUrl.set(
        this.sanitizer.bypassSecurityTrustResourceUrl(officeViewerUrl(file.fileUrl, file.fileName))
      );
      this.viewLoading.set(false);
      return;
    }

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
    this.officeViewUrl.set(null);
    this.viewExpanded.set(false);
    this.viewFile.set(null);
    this.viewLoading.set(false);
  }

  toggleExpand(): void {
    this.viewExpanded.update(v => !v);
  }

  fileType(fileName: string): string {
    return fileTypeLabel(fileName);
  }

  isOffice(file: CourseFileItem): boolean {
    return isOfficeFile(file.fileName);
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

  /**
   * Link chia sẻ theo domain đang chạy (localhost, Netlify...) thay vì FrontendUrl cấu hình cứng ở backend.
   * Dùng document.baseURI để giữ đúng <base href> nếu app deploy dưới thư mục con.
   */
  shareLink(file: CourseFileItem): string | null {
    if (!file.isShared || !file.shareToken) return null;
    return new URL(`share/file/${file.shareToken}`, document.baseURI).href;
  }

  copyShareLink(file: CourseFileItem): void {
    const link = this.shareLink(file);
    if (!link) {
      this.toast.error('File chưa được bật chia sẻ.');
      return;
    }
    navigator.clipboard.writeText(link).then(() => {
      this.toast.success('Đã copy link chia sẻ!');
    }).catch(() => this.toast.error('Không thể copy link.'));
  }

  async deleteFile(file: CourseFileItem): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa file',
      message: `Xóa vĩnh viễn file "${file.fileName}"? Học viên sẽ không xem/tải được file này nữa. Không thể khôi phục.`,
      confirmText: 'Xóa vĩnh viễn',
      requireTypedCode: true
    });
    if (!ok) return;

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
