import { Component, computed, DestroyRef, effect, inject, OnDestroy, OnInit, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { forkJoin } from 'rxjs';
import { CourseService } from '../../services/course.service';
import { CourseFileService } from '../../services/course-file.service';
import { ProgressService } from '../../services/progress.service';
import { QuizService } from '../../services/quiz.service';
import { UserService } from '../../services/user.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { SpeechService } from '../../services/speech.service';
import { CourseDetail, LearningProgress, Lesson, LessonFile, LessonVocabulary, QuizAttemptHistoryItem, QuizSummaryStudent, QuizTypeLabels, StudentCourseFile } from '../../models';
import { isOfficeFile, officeViewerUrl } from '../../utils/office-viewer';
import { LessonContentViewComponent } from '../shared/lesson-content-view/lesson-content-view.component';
import { LessonTitleStyleDirective } from '../../directives/lesson-title-style.directive';
import { ListeningPracticeComponent } from './listening-practice/listening-practice.component';
import { StudyArticlePracticeComponent } from './study-article-practice/study-article-practice.component';
import { KanjiPracticeComponent } from './kanji-practice/kanji-practice.component';
import { PracticeFocusService, isPracticeKind, learningTabOfPractice } from '../../services/practice-focus.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ancestorKeys, descendantKeys, flattenLessonTree, LessonTreeNode, MAX_LESSON_DEPTH } from '../../utils/lesson-tree';

type LearningTab = 'lessons' | 'listening' | 'kanji' | 'reading' | 'grammar' | 'files' | 'quizzes';
type QuizPanel = 'list' | 'history';
/** Tab bên trong nội dung một bài học */
type LessonContentTab = 'content' | 'vocabulary';

/** File xem được trong popup: file chia sẻ của khóa, hoặc file đính kèm bài học (có lessonId). */
type ViewableFile = Pick<StudentCourseFile, 'id' | 'fileName' | 'resourceType' | 'contentType'> & {
  officeFileUrl?: string | null;
  lessonId?: string;
};

@Component({
  selector: 'app-learning-space',
  standalone: true,
  imports: [RouterLink, DatePipe, LessonContentViewComponent, ListeningPracticeComponent, KanjiPracticeComponent, StudyArticlePracticeComponent, LessonTitleStyleDirective],
  templateUrl: './learning-space.component.html',
  styleUrls: ['./learning-space.component.css']
})
export class LearningSpaceComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly courseService = inject(CourseService);
  private readonly courseFileService = inject(CourseFileService);
  private readonly progressService = inject(ProgressService);
  private readonly quizService = inject(QuizService);
  private readonly userService = inject(UserService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly practiceFocus = inject(PracticeFocusService);
  private readonly router = inject(Router);
  readonly speech = inject(SpeechService);

  isMobile = signal(false);
  mobileShowLesson = signal(false);
  lessons = signal<Lesson[]>([]);
  /** Thông tin khóa học (tiêu đề, ảnh đại diện) cho phần đầu trang */
  course = signal<CourseDetail | null>(null);
  progress = signal<LearningProgress | null>(null);
  sharedFiles = signal<StudentCourseFile[]>([]);

  // ── Phân trang phía client cho tab Tài liệu: 10 file / trang ──
  readonly filePageSize = 10;
  filePage = signal(1);
  fileTotalPages = computed(() => Math.max(1, Math.ceil(this.sharedFiles().length / this.filePageSize)));
  fileCurrentPage = computed(() => Math.min(this.filePage(), this.fileTotalPages()));
  pagedSharedFiles = computed(() => {
    const start = (this.fileCurrentPage() - 1) * this.filePageSize;
    return this.sharedFiles().slice(start, start + this.filePageSize);
  });
  quizzes = signal<QuizSummaryStudent[]>([]);
  quizzesLoading = signal(false);
  quizHistory = signal<QuizAttemptHistoryItem[]>([]);
  historyLoading = signal(false);
  quizPanel = signal<QuizPanel>('list');
  selectedIndex = signal(0);
  loading = signal(true);
  filesLoading = signal(false);
  completing = signal(false);
  forbidden = signal(false);
  activeTab = signal<LearningTab>('lessons');

  viewFile = signal<ViewableFile | null>(null);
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

  courseId = '';

  selectedLesson = () => this.lessons()[this.selectedIndex()] ?? null;

  // ── Cây bài học: lessons() là danh sách theo thứ tự đọc của cây, lessonNodes() cùng thứ tự kèm cấp / số ──
  readonly lessonNodes = signal<LessonTreeNode<Lesson>[]>([]);
  /** Các bài đang mở (hiện mục con) trong menu */
  readonly expandedKeys = signal<ReadonlySet<string>>(new Set());
  /** Cột đường dẫn hướng cho từng cấp con (cấp 2..4) */
  readonly guideLevels = Array.from({ length: MAX_LESSON_DEPTH - 1 }, (_, i) => i + 1);
  /** Khoảng thụt mỗi cấp (rem): cột mũi tên (1.5rem) + lề nút → mục con nằm thẳng dưới badge số của bài cha */
  readonly treeIndent = computed(() => (this.isMobile() ? 1.5 : 1.75));
  readonly hasNestedLessons = computed(() => this.lessonNodes().some(n => n.childCount > 0));
  /** Mọi bài có mục con đều đang mở → nút gộp hiện "Thu gọn" */
  readonly allExpanded = computed(() => {
    const expanded = this.expandedKeys();
    return this.lessonNodes().every(n => n.childCount === 0 || expanded.has(n.key));
  });

  /** Bài hiện trong menu (mọi bài cha đều đang mở), kèm `pos` = vị trí trong lessons() */
  readonly visibleLessonNodes = computed(() => {
    const expanded = this.expandedKeys();
    const visible = new Set<string>();
    const result: (LessonTreeNode<Lesson> & { pos: number })[] = [];
    this.lessonNodes().forEach((node, pos) => {
      if (node.parentKey && !(visible.has(node.parentKey) && expanded.has(node.parentKey))) return;
      visible.add(node.key);
      result.push({ ...node, pos });
    });
    return result;
  });

  readonly selectedNode = computed<LessonTreeNode<Lesson> | null>(() => this.lessonNodes()[this.selectedIndex()] ?? null);

  /** Các bài cha của bài đang xem, từ cấp 1 xuống */
  readonly selectedAncestors = computed(() => {
    const node = this.selectedNode();
    if (!node) return [];
    const nodes = this.lessonNodes();
    return ancestorKeys(nodes, node.key)
      .map(key => nodes.findIndex(n => n.key === key))
      .filter(pos => pos >= 0)
      .map(pos => ({ ...nodes[pos], pos }));
  });

  readonly prevNode = computed<LessonTreeNode<Lesson> | null>(() => this.lessonNodes()[this.selectedIndex() - 1] ?? null);
  readonly nextNode = computed<LessonTreeNode<Lesson> | null>(() => this.lessonNodes()[this.selectedIndex() + 1] ?? null);

  /** Tiến độ các mục con của từng bài cha: số mục con cháu đã hoàn thành / tổng */
  readonly branchProgress = computed(() => {
    const nodes = this.lessonNodes();
    const done = new Set(this.progress()?.completedLessonIds ?? []);
    const result = new Map<string, { done: number; total: number }>();
    for (const node of nodes) {
      if (node.childCount === 0) continue;
      const keys = descendantKeys(nodes, node.key);
      let count = 0;
      keys.forEach(k => { if (done.has(k)) count++; });
      result.set(node.key, { done: count, total: keys.size });
    }
    return result;
  });

  /** Chọn bài nào thì tự mở các bài cha của nó (và chính nó nếu có mục con) */
  private readonly expandSelectedEffect = effect(() => {
    const node = this.selectedNode();
    if (!node) return;
    const keys = ancestorKeys(this.lessonNodes(), node.key);
    if (node.childCount > 0) keys.push(node.key);
    untracked(() => {
      const current = this.expandedKeys();
      if (keys.every(k => current.has(k))) return;
      this.expandedKeys.set(new Set([...current, ...keys]));
    });
  });

  isExpanded(key: string): boolean {
    return this.expandedKeys().has(key);
  }

  toggleLessonExpand(key: string): void {
    this.expandedKeys.update(set => {
      const next = new Set(set);
      if (next.has(key)) {
        next.delete(key);
        // Thu gọn cả nhánh con để lần mở sau gọn gàng
        descendantKeys(this.lessonNodes(), key).forEach(k => next.delete(k));
      } else {
        next.add(key);
      }
      return next;
    });
  }

  /** Nút gộp ở đầu menu: còn nhánh đóng thì mở hết, đã mở hết thì thu gọn */
  toggleAllLessons(): void {
    if (this.allExpanded()) this.collapseAll();
    else this.expandAll();
  }

  expandAll(): void {
    this.expandedKeys.set(new Set(this.lessonNodes().filter(n => n.childCount > 0).map(n => n.key)));
  }

  collapseAll(): void {
    // Vẫn giữ mở nhánh chứa bài đang xem
    const node = this.selectedNode();
    this.expandedKeys.set(new Set(node ? ancestorKeys(this.lessonNodes(), node.key) : []));
  }

  /** Chuyển sang bài trước / sau theo thứ tự đọc của cây, cuộn lên đầu nội dung bài */
  goToLesson(pos: number): void {
    if (pos < 0 || pos >= this.lessons().length) return;
    this.selectLesson(pos);
    const main = document.getElementById('lesson-main');
    if (main && main.getBoundingClientRect().top < 0) {
      main.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ── File đính kèm bài học (ảnh / video / tài liệu), cache theo lessonId ──
  readonly lessonFiles = signal<Record<string, LessonFile[]>>({});
  readonly lessonFilesLoading = signal(false);
  private readonly lessonFilesRequested = new Set<string>();
  readonly currentLessonFiles = computed(() => {
    const lesson = this.selectedLesson();
    return lesson ? this.lessonFiles()[lesson.lessonId] ?? [] : [];
  });
  readonly currentLessonImages = computed(() => this.currentLessonFiles().filter(f => f.resourceType === 'image' && f.mediaUrl));
  readonly currentLessonVideos = computed(() => this.currentLessonFiles().filter(f => f.resourceType === 'video' && f.mediaUrl));
  readonly currentLessonDocs = computed(() => this.currentLessonFiles().filter(f => !f.mediaUrl));
  /** Ảnh đang phóng to (index trong currentLessonImages). */
  readonly lightboxIndex = signal<number | null>(null);
  readonly lightboxImage = computed(() => {
    const i = this.lightboxIndex();
    return i === null ? null : this.currentLessonImages()[i] ?? null;
  });

  private readonly loadLessonFilesEffect = effect(() => {
    const lesson = this.selectedLesson();
    if (lesson) untracked(() => this.loadLessonFiles(lesson.lessonId));
  });

  // ── Từ vựng của bài học: tab riêng, nghe phát âm bằng giọng đọc trình duyệt ──
  readonly lessonContentTab = signal<LessonContentTab>('content');
  readonly currentVocabularies = computed<LessonVocabulary[]>(() => this.selectedLesson()?.vocabularies ?? []);

  /** Đổi bài học → quay về tab Nội dung và dừng đọc */
  private readonly resetLessonTabEffect = effect(() => {
    this.selectedLesson();
    untracked(() => {
      this.lessonContentTab.set('content');
      this.speech.stop();
    });
  });

  speakVocabulary(v: LessonVocabulary, index: number): void {
    this.speech.speak(v.reading?.trim() || v.word, `vocab-${index}`);
  }

  readonly hideLessonSidebar = computed(() => this.isMobile() && this.mobileShowLesson());
  readonly hideLessonContent = computed(() => this.isMobile() && !this.mobileShowLesson());

  readonly typeLabels = QuizTypeLabels;

  ngOnInit(): void {
    this.bindMobileBreakpoint();
    this.courseId = this.route.snapshot.paramMap.get('courseId') ?? '';
    if (!this.courseId) return;

    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'files' || tab === 'quizzes' || tab === 'listening' || tab === 'kanji' || tab === 'reading' || tab === 'grammar') {
      this.activeTab.set(tab);
    }

    // Mở sẵn kết quả bài tập (từ thông báo "giáo viên đã nhận xét"): ?practiceKind=&exerciseId=&submissionId=
    // Theo dõi cả khi đang ở trang học mà bấm thông báo (cùng route → component không tạo lại)
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const kind = params.get('practiceKind');
      const exerciseId = params.get('exerciseId');
      const submissionId = params.get('submissionId');
      if (!isPracticeKind(kind) || !exerciseId || !submissionId) return;
      this.switchTab(learningTabOfPractice(kind));
      this.practiceFocus.open({ courseId: this.courseId, kind, exerciseId, submissionId });
      // Bỏ tham số khỏi URL: bấm lại cùng thông báo vẫn mở được (router bỏ qua điều hướng trùng URL)
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { practiceKind: null, exerciseId: null, submissionId: null, tab: learningTabOfPractice(kind) },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    });
    this.destroyRef.onDestroy(() => this.practiceFocus.clear());

    const queryLessonId = this.route.snapshot.queryParamMap.get('lessonId');

    this.trackCurrentCourse(this.courseId);

    // Tải riêng thông tin khóa học cho phần đầu trang — lỗi thì bỏ qua, không chặn việc học
    this.courseService.getCourseDetail(this.courseId).subscribe({
      next: (course) => this.course.set(course),
      error: () => this.course.set(null)
    });

    const requests: {
      lessons: ReturnType<CourseService['getLessons']>;
      progress?: ReturnType<ProgressService['getProgress']>;
    } = {
      lessons: this.courseService.getLessons(this.courseId)
    };

    if (this.auth.isStudent()) {
      requests.progress = this.progressService.getProgress(this.courseId);
    }

    forkJoin(requests).subscribe({
      next: (data) => {
        const tree = flattenLessonTree(data.lessons, {
          key: l => l.lessonId,
          parent: l => l.parentLessonId,
          order: l => l.order
        });
        const sorted = tree.map(n => n.item);
        this.lessonNodes.set(tree);
        this.lessons.set(sorted);

        if (data.progress) {
          this.progress.set(data.progress);
          const targetLessonId = queryLessonId || data.progress.currentLessonId;
          this.activateLessonById(targetLessonId, sorted);
        } else if (queryLessonId) {
          this.activateLessonById(queryLessonId, sorted);
          if (this.isMobile()) {
            this.mobileShowLesson.set(true);
          }
        }

        this.loading.set(false);
        if (this.auth.isStudent()) this.loadSharedFiles();
        if (this.activeTab() === 'quizzes') this.loadQuizzes();
      },
      error: (err) => {
        if (err.status === 403) this.forbidden.set(true);
        this.loading.set(false);
      }
    });
  }

  ngOnDestroy(): void {
    this.revokeBlobUrl();
    this.speech.stop();
  }

  private bindMobileBreakpoint(): void {
    const mq = window.matchMedia('(max-width: 1023px)');
    const update = () => this.isMobile.set(mq.matches);
    update();
    mq.addEventListener('change', update);
    this.destroyRef.onDestroy(() => mq.removeEventListener('change', update));
  }

  backToLessonList(): void {
    this.mobileShowLesson.set(false);
  }

  private activateLessonById(lessonId: string | null | undefined, lessons: Lesson[]): void {
    if (!lessonId) return;
    const index = lessons.findIndex(l => l.lessonId === lessonId);
    if (index >= 0) this.selectedIndex.set(index);
  }

  switchTab(tab: LearningTab): void {
    this.activeTab.set(tab);
    if (tab === 'files' && this.sharedFiles().length === 0 && this.auth.isStudent()) {
      this.loadSharedFiles();
    }
    if (tab === 'quizzes') {
      this.loadQuizzes();
      if (this.quizPanel() === 'history') this.loadQuizHistory();
    }
  }

  switchQuizPanel(panel: QuizPanel): void {
    this.quizPanel.set(panel);
    if (panel === 'history') this.loadQuizHistory();
  }

  private loadQuizzes(): void {
    this.quizzesLoading.set(true);
    this.quizService.listStudent(this.courseId).subscribe({
      next: (list) => {
        this.quizzes.set(list);
        this.quizzesLoading.set(false);
      },
      error: (err) => {
        if (err.status === 403) {
          this.toast.error('Bạn chưa đăng ký khóa học này.');
        } else {
          this.toast.error('Không thể tải bài kiểm tra.');
        }
        this.quizzesLoading.set(false);
      }
    });
  }

  private loadQuizHistory(): void {
    this.historyLoading.set(true);
    this.quizService.myCourseHistory(this.courseId).subscribe({
      next: (items) => {
        this.quizHistory.set(items);
        this.historyLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải lịch sử làm bài.');
        this.historyLoading.set(false);
      }
    });
  }

  typeLabel(type: string): string {
    return (this.typeLabels as Record<string, string>)[type] ?? type;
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
    if (this.isMobile()) {
      this.mobileShowLesson.set(true);
    }
    this.trackCurrentCourse(this.courseId);

    const lesson = this.lessons()[index];
    if (!lesson || !this.auth.isStudent()) return;

    this.progressService.updateCurrentLesson({
      courseId: this.courseId,
      lessonId: lesson.lessonId
    }).subscribe({
      next: (prog) => this.progress.set(prog),
      error: () => this.toast.error('Không thể lưu vị trí học.')
    });
  }

  isLessonCompleted(lessonId: string): boolean {
    return this.progress()?.completedLessonIds.includes(lessonId) ?? false;
  }

  isCurrentLesson(lessonId: string): boolean {
    return this.progress()?.currentLessonId === lessonId;
  }

  completeCurrentLesson(): void {
    const lesson = this.selectedLesson();
    if (!lesson || this.completing()) return;

    if (this.isLessonCompleted(lesson.lessonId)) {
      this.toast.success('Bài học này đã được đánh dấu hoàn thành.');
      return;
    }

    this.completing.set(true);
    this.progressService.completeLesson({
      courseId: this.courseId,
      lessonId: lesson.lessonId
    }).subscribe({
      next: (prog) => {
        this.progress.set(prog);
        this.completing.set(false);
        this.toast.success('Đã hoàn thành bài học!');
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Không thể cập nhật tiến độ.');
        this.completing.set(false);
      }
    });
  }

  private trackCurrentCourse(courseId: string): void {
    if (!this.auth.isLoggedIn() || !courseId) return;
    this.userService.updateCurrentCourse(courseId).subscribe();
  }

  private loadLessonFiles(lessonId: string): void {
    if (!this.courseId || this.lessonFilesRequested.has(lessonId)) return;
    this.lessonFilesRequested.add(lessonId);
    this.lessonFilesLoading.set(true);

    this.courseFileService.getLessonFiles(this.courseId, lessonId).subscribe({
      next: files => {
        this.lessonFiles.update(map => ({ ...map, [lessonId]: files }));
        this.lessonFilesLoading.set(false);
      },
      error: () => {
        this.lessonFilesRequested.delete(lessonId);
        this.lessonFilesLoading.set(false);
      }
    });
  }

  openLessonFile(file: LessonFile): void {
    this.openView(file);
  }

  downloadLessonFile(file: LessonFile): void {
    this.downloadFile(file);
  }

  openLightbox(index: number): void {
    this.lightboxIndex.set(index);
  }

  closeLightbox(): void {
    this.lightboxIndex.set(null);
  }

  stepLightbox(delta: number, event: Event): void {
    event.stopPropagation();
    const count = this.currentLessonImages().length;
    const i = this.lightboxIndex();
    if (i === null || count === 0) return;
    this.lightboxIndex.set((i + delta + count) % count);
  }

  openView(file: ViewableFile): void {
    this.viewFile.set(file);
    this.revokeBlobUrl();
    this.officeViewUrl.set(null);

    // Word/Excel/PowerPoint: trình duyệt không tự hiển thị được → nhúng Office Online Viewer
    if (this.isOffice(file) && file.officeFileUrl) {
      this.officeViewUrl.set(
        this.sanitizer.bypassSecurityTrustResourceUrl(officeViewerUrl(file.officeFileUrl, file.fileName))
      );
      this.viewLoading.set(false);
      return;
    }

    this.viewLoading.set(true);

    const blob$ = file.lessonId
      ? this.courseFileService.viewLessonFileBlob(this.courseId, file.lessonId, file.id)
      : this.courseFileService.viewStudentSharedFileBlob(this.courseId, file.id);

    blob$.subscribe({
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

  downloadFile(file: ViewableFile): void {
    const blob$ = file.lessonId
      ? this.courseFileService.downloadLessonFile(this.courseId, file.lessonId, file.id)
      : this.courseFileService.downloadStudentSharedFile(this.courseId, file.id);

    blob$.subscribe({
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
    this.officeViewUrl.set(null);
    this.viewExpanded.set(false);
    this.viewFile.set(null);
    this.viewLoading.set(false);
  }

  toggleExpand(): void {
    this.viewExpanded.update(v => !v);
  }

  goToFilePage(page: number): void {
    if (page < 1 || page > this.fileTotalPages()) return;
    this.filePage.set(page);
  }

  isOffice(file: ViewableFile): boolean {
    return isOfficeFile(file.fileName);
  }

  private revokeBlobUrl(): void {
    const url = this.viewBlobUrl();
    if (url) URL.revokeObjectURL(url);
    this.viewBlobUrl.set(null);
  }

  docIcon(fileName: string): string {
    const name = fileName.toLowerCase();
    if (name.endsWith('.pdf')) return '📕';
    if (/\.(docx?|txt)$/.test(name)) return '📘';
    if (/\.(xlsx?|csv)$/.test(name)) return '📗';
    if (/\.pptx?$/.test(name)) return '📙';
    if (/\.(mp3|wav|m4a|ogg)$/.test(name)) return '🎧';
    return '📄';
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

  isPdf(file: ViewableFile): boolean {
    return file.fileName.toLowerCase().endsWith('.pdf') || file.contentType === 'application/pdf';
  }

  isImage(file: ViewableFile): boolean {
    return file.resourceType === 'image' || file.contentType.startsWith('image/');
  }

  isVideo(file: ViewableFile): boolean {
    return file.resourceType === 'video' || file.contentType.startsWith('video/');
  }
}
