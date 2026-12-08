import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { CourseFileService } from '../../services/course-file.service';
import { SharedFileInfo } from '../../models';
import { isOfficeFile, officeViewerUrl } from '../../utils/office-viewer';
import { fileTypeLabel } from '../../utils/file-type';

@Component({
  selector: 'app-shared-file-view',
  standalone: true,
  templateUrl: './shared-file-view.component.html',
  styleUrls: ['./shared-file-view.component.css']
})
export class SharedFileViewComponent implements OnInit, OnDestroy {
  private readonly courseFileService = inject(CourseFileService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);

  file = signal<SharedFileInfo | null>(null);
  loading = signal(true);
  error = signal('');
  viewUrl = signal<SafeResourceUrl | null>(null);
  /** Link Office Online Viewer cho file Word/Excel/PowerPoint. */
  officeViewUrl = signal<SafeResourceUrl | null>(null);
  shareToken = '';

  ngOnInit(): void {
    this.shareToken = this.route.snapshot.paramMap.get('token') ?? '';
    if (!this.shareToken) {
      this.error.set('Link không hợp lệ.');
      this.loading.set(false);
      return;
    }

    this.courseFileService.getSharedFile(this.shareToken).subscribe({
      next: (data) => {
        this.file.set(data);
        const url = this.courseFileService.getSharedViewUrl(this.shareToken);
        this.viewUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
        if (isOfficeFile(data.fileName) && data.fileUrl) {
          this.officeViewUrl.set(
            this.sanitizer.bypassSecurityTrustResourceUrl(officeViewerUrl(data.fileUrl, data.fileName))
          );
        }
        this.loading.set(false);
      },
      error: () => {
        this.error.set('File không tồn tại hoặc đã bị thu hồi chia sẻ.');
        this.loading.set(false);
      }
    });
  }

  ngOnDestroy(): void {}

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  fileType(fileName: string): string {
    return fileTypeLabel(fileName);
  }

  isPdf(f: SharedFileInfo): boolean {
    return f.fileName.toLowerCase().endsWith('.pdf') || f.contentType === 'application/pdf';
  }

  isImage(f: SharedFileInfo): boolean {
    return f.resourceType === 'image' || f.contentType.startsWith('image/');
  }

  isVideo(f: SharedFileInfo): boolean {
    return f.resourceType === 'video' || f.contentType.startsWith('video/');
  }
}
