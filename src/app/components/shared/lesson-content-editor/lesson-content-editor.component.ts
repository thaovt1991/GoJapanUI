import {
  Component, ElementRef, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, ViewChild, ViewEncapsulation,
  inject, signal
} from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { AbstractControl, FormControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { Subscription, filter, lastValueFrom, map } from 'rxjs';
import type QuillType from 'quill';
import { CourseFileService } from '../../../services/course-file.service';
import { ToastService } from '../../../services/toast.service';
import { LessonContentImage } from '../../../models';
import { lessonContentToHtml, sanitizeLessonHtml } from '../../../utils/lesson-content';

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10 MB — khớp giới hạn backend
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp'];
const MIN_IMAGE_WIDTH = 40;

const TOOLBAR = [
  [{ header: [2, 3, false] }],
  ['bold', 'italic', 'underline', 'strike'],
  [{ color: [] }, { background: [] }],
  [{ list: 'ordered' }, { list: 'bullet' }, { indent: '-1' }, { indent: '+1' }],
  [{ align: [] }],
  ['link', 'image', 'video'],
  ['clean']
];

/** Tooltip tiếng Việt cho nút trên thanh công cụ (selector → nội dung). */
const TOOLBAR_TITLES: [string, string][] = [
  ['.ql-header', 'Kiểu tiêu đề'],
  ['.ql-bold', 'In đậm (Ctrl+B)'],
  ['.ql-italic', 'In nghiêng (Ctrl+I)'],
  ['.ql-underline', 'Gạch chân (Ctrl+U)'],
  ['.ql-strike', 'Gạch ngang'],
  ['.ql-color', 'Màu chữ'],
  ['.ql-background', 'Màu nền chữ'],
  ['.ql-list[value="ordered"]', 'Danh sách số'],
  ['.ql-list[value="bullet"]', 'Danh sách gạch đầu dòng'],
  ['.ql-indent[value="-1"]', 'Giảm thụt lề'],
  ['.ql-indent[value="+1"]', 'Tăng thụt lề'],
  ['.ql-align', 'Căn lề'],
  ['.ql-link', 'Chèn link'],
  ['.ql-image', 'Chèn ảnh (hoặc dán Ctrl+V / kéo thả)'],
  ['.ql-video', 'Chèn video YouTube / Vimeo'],
  ['.ql-clean', 'Xóa định dạng']
];

type ImageAlign = 'left' | 'center' | 'right';

/**
 * Trình soạn thảo nội dung bài học (Quill 2): thanh định dạng, dán / kéo thả / chèn ảnh
 * (upload lên server rồi chèn link), bấm vào ảnh để đổi kích thước và căn lề.
 * Giá trị control là HTML; ô trống → chuỗi rỗng để Validators.required hoạt động.
 */
@Component({
  selector: 'app-lesson-content-editor',
  standalone: true,
  templateUrl: './lesson-content-editor.component.html',
  styleUrl: './lesson-content-editor.component.css',
  encapsulation: ViewEncapsulation.None
})
export class LessonContentEditorComponent implements OnInit, OnChanges, OnDestroy {
  private readonly courseFileService = inject(CourseFileService);
  private readonly toast = inject(ToastService);

  @Input({ required: true }) control!: FormControl<string>;
  @Input() disabled = false;
  /** Nhãn phía trên trình soạn thảo (rỗng = không hiện nhãn) */
  @Input() label = 'Nội dung bài học';
  @Input() placeholder = 'Nhập nội dung bài học... Dán ảnh bằng Ctrl+V hoặc kéo thả ảnh vào đây.';

  @ViewChild('wrapper', { static: true }) private wrapperRef!: ElementRef<HTMLDivElement>;
  @ViewChild('editor', { static: true }) private editorRef!: ElementRef<HTMLDivElement>;
  @ViewChild('fileInput', { static: true }) private fileInputRef!: ElementRef<HTMLInputElement>;

  readonly ready = signal(false);
  readonly uploadingCount = signal(0);
  /** Ảnh đang chọn để chỉnh + vị trí khung chỉnh (tính theo wrapper). */
  readonly selectedImage = signal<{ top: number; left: number; width: number; height: number; naturalWidth: number } | null>(null);

  private quill: QuillType | null = null;
  private QuillCtor: typeof QuillType | null = null;
  private selectedImg: HTMLImageElement | null = null;
  /** HTML control đang giữ do editor phát ra — để phân biệt thay đổi từ bên ngoài (patchValue). */
  private lastEmitted: string | null = null;
  private valueSub?: Subscription;
  private destroyed = false;
  private readonly cleanups: (() => void)[] = [];

  /** Chưa cho lưu khi còn ảnh đang tải lên. */
  private readonly uploadingValidator: ValidatorFn = (_: AbstractControl): ValidationErrors | null =>
    this.uploadingCount() > 0 ? { imageUploading: true } : null;

  async ngOnInit(): Promise<void> {
    this.control.addValidators(this.uploadingValidator);

    // Tải Quill khi cần (không đưa vào bundle chính)
    const { default: Quill } = await import('quill');
    if (this.destroyed) return;
    this.QuillCtor = Quill;
    this.createEditor(Quill);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['disabled'] && this.quill) {
      this.quill.enable(!this.disabled);
      if (this.disabled) this.deselectImage();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.control?.removeValidators(this.uploadingValidator);
    this.valueSub?.unsubscribe();
    this.cleanups.forEach(fn => fn());
  }

  // ───────────────────────────── Khởi tạo ─────────────────────────────

  private createEditor(Quill: typeof QuillType): void {
    const Delta = Quill.import('delta') as typeof import('quill').Delta;

    const quill = new Quill(this.editorRef.nativeElement, {
      theme: 'snow',
      placeholder: this.placeholder,
      modules: {
        toolbar: {
          container: TOOLBAR,
          handlers: { image: () => this.fileInputRef.nativeElement.click() }
        },
        uploader: {
          mimetypes: IMAGE_TYPES,
          handler: (range: { index: number }, files: File[]) => this.uploadAndInsert(files, range.index)
        },
        clipboard: {
          // Ảnh base64 trong HTML dán vào (vd copy từ Word) → bỏ, tránh nội dung nặng
          matchers: [['IMG', (node: Node, delta: InstanceType<typeof Delta>) => {
            const src = (node as HTMLImageElement).getAttribute('src') ?? '';
            if (/^https:\/\//i.test(src)) return delta;
            this.toast.error('Có ảnh không dán được. Hãy copy riêng từng ảnh rồi dán (Ctrl+V).');
            return new Delta();
          }]]
        }
      }
    });
    this.quill = quill;

    // Tooltip tiếng Việt
    const toolbar = this.wrapperRef.nativeElement.querySelector('.ql-toolbar');
    for (const [selector, title] of TOOLBAR_TITLES) {
      toolbar?.querySelectorAll(selector).forEach(el => el.setAttribute('title', title));
    }

    this.setEditorHtml(this.control.value);
    quill.enable(!this.disabled);

    quill.on('text-change', () => {
      this.emitValue();
      this.repositionImageBox();
    });

    // Thay đổi từ bên ngoài (patchValue / reset)
    this.valueSub = this.control.valueChanges.subscribe(value => {
      if (value !== this.lastEmitted) this.setEditorHtml(value);
    });

    // Chọn ảnh để chỉnh kích thước
    const root = quill.root;
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'IMG' && !this.disabled) this.selectImage(target as HTMLImageElement);
      else this.deselectImage();
    };
    const onScroll = () => this.repositionImageBox();
    const onDocPointerDown = (e: PointerEvent) => {
      if (!this.wrapperRef.nativeElement.contains(e.target as Node)) this.deselectImage();
    };
    root.addEventListener('click', onClick);
    root.addEventListener('scroll', onScroll);
    window.addEventListener('resize', onScroll);
    document.addEventListener('pointerdown', onDocPointerDown);
    this.cleanups.push(
      () => root.removeEventListener('click', onClick),
      () => root.removeEventListener('scroll', onScroll),
      () => window.removeEventListener('resize', onScroll),
      () => document.removeEventListener('pointerdown', onDocPointerDown)
    );

    this.ready.set(true);
  }

  private setEditorHtml(value: string | null | undefined): void {
    if (!this.quill) return;
    const html = sanitizeLessonHtml(lessonContentToHtml(value));
    const delta = this.quill.clipboard.convert({ html });
    this.quill.setContents(delta, 'silent');
    this.deselectImage();
    this.lastEmitted = value ?? '';
    // Nội dung kiểu cũ → lưu lại dạng HTML khi Admin bấm lưu
    if (value && html && !this.isEmpty()) this.emitValue(false);
  }

  private isEmpty(): boolean {
    if (!this.quill) return true;
    return this.quill.getText().trim().length === 0 && !this.quill.root.querySelector('img, iframe');
  }

  private emitValue(markDirty = true): void {
    if (!this.quill) return;
    const html = this.isEmpty() ? '' : this.quill.root.innerHTML;
    if (html === this.control.value) return;
    this.lastEmitted = html;
    this.control.setValue(html);
    if (markDirty) {
      this.control.markAsDirty();
      this.control.markAsTouched();
    }
  }

  // ───────────────────────────── Ảnh: upload + chèn ─────────────────────────────

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length || !this.quill) return;
    const index = this.quill.getSelection(true)?.index ?? this.quill.getLength() - 1;
    this.uploadAndInsert(files, index);
  }

  private uploadAndInsert(files: File[], index: number): void {
    if (this.disabled) return;
    // Chèn tuần tự theo thứ tự chọn: mỗi ảnh lấy vị trí ngay sau ảnh trước
    let chain = Promise.resolve(index);
    for (const file of files) {
      if (!IMAGE_TYPES.includes(file.type)) {
        this.toast.error(`"${file.name || 'Tệp'}" không phải ảnh hỗ trợ (jpg, png, gif, webp, bmp).`);
        continue;
      }
      if (file.size > MAX_IMAGE_SIZE) {
        this.toast.error(`Ảnh "${file.name || 'dán từ clipboard'}" vượt quá 10 MB.`);
        continue;
      }
      this.setUploading(+1);
      const upload = this.upload(file);
      chain = chain.then(async at => {
        try {
          const image = await upload;
          return this.insertImage(image, at);
        } catch (err: unknown) {
          const message = (err as { error?: { message?: string } })?.error?.message;
          this.toast.error(message || `Tải ảnh "${file.name || 'dán từ clipboard'}" lên thất bại, vui lòng thử lại.`);
          return at;
        } finally {
          this.setUploading(-1);
        }
      });
    }
  }

  private async upload(file: File): Promise<LessonContentImage> {
    const image = await lastValueFrom(
      this.courseFileService.uploadContentImage(file).pipe(
        filter(e => e.type === HttpEventType.Response),
        map(e => (e as { body: LessonContentImage | null }).body)
      )
    );
    if (!image?.url) throw new Error('empty');
    return image;
  }

  /** Chèn ảnh tại vị trí; trả về vị trí ngay sau ảnh. */
  private insertImage(image: LessonContentImage, index: number): number {
    const quill = this.quill;
    if (!quill || this.destroyed) return index;
    const at = Math.min(index, quill.getLength() - 1);
    quill.insertEmbed(at, 'image', image.url, 'user');
    const alt = image.fileName.replace(/\.[^.]+$/, '');
    if (alt && !/^(image|pasted)$/i.test(alt)) quill.formatText(at, 1, { alt }, 'user');
    quill.setSelection(at + 1, 0, 'silent');
    return at + 1;
  }

  private setUploading(delta: number): void {
    this.uploadingCount.update(n => n + delta);
    this.control.updateValueAndValidity();
  }

  // ───────────────────────────── Ảnh: chỉnh kích thước / căn lề ─────────────────────────────

  private selectImage(img: HTMLImageElement): void {
    this.selectedImg = img;
    this.repositionImageBox();
  }

  deselectImage(): void {
    this.selectedImg = null;
    this.selectedImage.set(null);
  }

  private repositionImageBox(): void {
    const img = this.selectedImg;
    if (!img) return;
    if (!img.isConnected) {
      this.deselectImage();
      return;
    }
    const wrapperRect = this.wrapperRef.nativeElement.getBoundingClientRect();
    const rect = img.getBoundingClientRect();
    // Ảnh bị cuộn khuất khỏi vùng soạn thảo → ẩn khung chỉnh (vẫn giữ ảnh đang chọn)
    const rootRect = this.quill?.root.getBoundingClientRect();
    if (rootRect && (rect.bottom < rootRect.top || rect.top > rootRect.bottom)) {
      this.selectedImage.set(null);
      return;
    }
    this.selectedImage.set({
      top: rect.top - wrapperRect.top,
      left: rect.left - wrapperRect.left,
      width: rect.width,
      height: rect.height,
      naturalWidth: img.naturalWidth
    });
  }

  /** Bề rộng vùng nội dung của editor (trừ padding). */
  private contentWidth(): number {
    const root = this.quill?.root;
    if (!root) return 600;
    const style = getComputedStyle(root);
    return root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  }

  /** Vị trí (index) của ảnh đang chọn trong tài liệu Quill. */
  private selectedIndex(): number | null {
    if (!this.quill || !this.QuillCtor || !this.selectedImg) return null;
    const blot = this.QuillCtor.find(this.selectedImg);
    if (!blot || blot instanceof this.QuillCtor) return null;
    return this.quill.getIndex(blot as Parameters<QuillType['getIndex']>[0]);
  }

  /** percent = null → kích thước gốc. */
  setImageWidthPercent(percent: number | null): void {
    if (percent === null) {
      this.applyImageWidth(null);
      return;
    }
    this.applyImageWidth(Math.round((this.contentWidth() * percent) / 100));
  }

  private applyImageWidth(width: number | null): void {
    const index = this.selectedIndex();
    if (index === null || !this.quill) return;
    const value = width === null ? false : String(Math.max(MIN_IMAGE_WIDTH, Math.round(width)));
    this.quill.formatText(index, 1, { width: value, height: false }, 'user');
    requestAnimationFrame(() => this.repositionImageBox());
  }

  setImageAlign(align: ImageAlign): void {
    const index = this.selectedIndex();
    if (index === null || !this.quill) return;
    this.quill.formatLine(index, 1, 'align', align === 'left' ? false : align, 'user');
    requestAnimationFrame(() => this.repositionImageBox());
  }

  imageAlign(): ImageAlign {
    const p = this.selectedImg?.closest('p, h2, h3, li');
    if (p?.classList.contains('ql-align-center')) return 'center';
    if (p?.classList.contains('ql-align-right')) return 'right';
    return 'left';
  }

  /** Kéo góc dưới phải để đổi kích thước (giữ tỉ lệ). */
  startResize(event: PointerEvent): void {
    const img = this.selectedImg;
    if (!img) return;
    event.preventDefault();
    event.stopPropagation();

    const handle = event.target as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = img.getBoundingClientRect().width;
    const maxWidth = this.contentWidth();

    const onMove = (e: PointerEvent) => {
      const width = Math.min(maxWidth, Math.max(MIN_IMAGE_WIDTH, startWidth + (e.clientX - startX)));
      img.style.width = `${Math.round(width)}px`; // xem trước khi kéo
      this.repositionImageBox();
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      const width = img.getBoundingClientRect().width;
      img.style.removeProperty('width');
      if (!img.getAttribute('style')) img.removeAttribute('style');
      this.applyImageWidth(width);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  }

  imageWidthLabel(): string {
    const box = this.selectedImage();
    return box ? `${Math.round(box.width)} px` : '';
  }
}
