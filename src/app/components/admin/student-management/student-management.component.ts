import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminUserService } from '../../../services/admin-user.service';
import { CourseService } from '../../../services/course.service';
import { QuizService } from '../../../services/quiz.service';
import { RegistrationService } from '../../../services/registration.service';
import { ChatService } from '../../../services/chat.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { CoursePriceComponent } from '../../shared/course-price/course-price.component';
import { discountPercent, hasDiscount } from '../../../utils/course-price';
import {
  Course,
  CourseRegistrationItem,
  DeletedStudentSummary,
  QuizAttemptHistoryItem,
  QuizTypeLabels,
  StudentDetail,
  StudentSummary
} from '../../../models';

/** Tab chính trên trang quản lý học viên */
type ManagementTab = 'students' | 'approvals' | 'deleted';

/** Số ngày tài khoản nằm trong danh sách đã xóa trước khi bị xóa vĩnh viễn */
const SOFT_DELETE_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Loại modal đang mở trên UI */
type ModalType = 'detail' | 'edit' | 'assign' | 'reset-password' | null;

@Component({
  selector: 'app-student-management',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, DatePipe, CurrencyPipe, RouterLink, CoursePriceComponent],
  templateUrl: './student-management.component.html',
  styleUrls: ['./student-management.component.css']
})
export class StudentManagementComponent implements OnInit {
  /** Helper giá khuyến mãi dùng trong template (dropdown gán khóa học) */
  readonly hasDiscount = hasDiscount;
  readonly discountPercent = discountPercent;

  private readonly adminUserService = inject(AdminUserService);
  private readonly courseService = inject(CourseService);
  private readonly quizService = inject(QuizService);
  private readonly registrationService = inject(RegistrationService);
  private readonly chat = inject(ChatService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  activeTab = signal<ManagementTab>('students');

  // ── Dữ liệu bảng học viên ──
  students = signal<StudentSummary[]>([]);
  loading = signal(false);
  totalCount = signal(0);
  pageNumber = signal(1);
  pageSize = signal(10);

  // ── Bộ lọc & tìm kiếm ──
  searchTerm = '';
  filterVerified: '' | 'true' | 'false' = '';
  filterOnline: '' | 'true' | 'false' = '';

  // ── Modal state ──
  activeModal = signal<ModalType>(null);
  selectedStudent = signal<StudentDetail | null>(null);
  selectedStudentId = signal('');
  modalLoading = signal(false);
  saveLoading = signal(false);
  assignLoading = signal(false);

  // ── Modal đặt lại mật khẩu ──
  resetTarget = signal<StudentSummary | null>(null);
  resetPasswordValue = '';
  resetPasswordVisible = false;
  resetLoading = signal(false);
  /** Mật khẩu vừa đặt thành công — hiển thị để Admin sao chép gửi học viên */
  resetDonePassword = signal('');
  quizHistory = signal<QuizAttemptHistoryItem[]>([]);
  quizHistoryLoading = signal(false);

  readonly quizTypeLabels = QuizTypeLabels;

  // ── Phân trang client cho các danh sách trong modal chi tiết ──
  readonly detailPageSize = 10;

  enrolledPage = signal(1);
  enrolledCourses = computed(() => this.selectedStudent()?.enrolledCourses ?? []);
  enrolledTotalPages = computed(() => Math.max(1, Math.ceil(this.enrolledCourses().length / this.detailPageSize)));
  enrolledCurrentPage = computed(() => Math.min(this.enrolledPage(), this.enrolledTotalPages()));
  pagedEnrolledCourses = computed(() => {
    const start = (this.enrolledCurrentPage() - 1) * this.detailPageSize;
    return this.enrolledCourses().slice(start, start + this.detailPageSize);
  });

  progressPage = signal(1);
  courseProgresses = computed(() => this.selectedStudent()?.courseProgresses ?? []);
  progressTotalPages = computed(() => Math.max(1, Math.ceil(this.courseProgresses().length / this.detailPageSize)));
  progressCurrentPage = computed(() => Math.min(this.progressPage(), this.progressTotalPages()));
  pagedCourseProgresses = computed(() => {
    const start = (this.progressCurrentPage() - 1) * this.detailPageSize;
    return this.courseProgresses().slice(start, start + this.detailPageSize);
  });

  quizHistoryPage = signal(1);
  quizHistoryTotalPages = computed(() => Math.max(1, Math.ceil(this.quizHistory().length / this.detailPageSize)));
  quizHistoryCurrentPage = computed(() => Math.min(this.quizHistoryPage(), this.quizHistoryTotalPages()));
  pagedQuizHistory = computed(() => {
    const start = (this.quizHistoryCurrentPage() - 1) * this.detailPageSize;
    return this.quizHistory().slice(start, start + this.detailPageSize);
  });

  // ── Danh sách khóa học (cho modal gán khóa) ──
  allCourses = signal<Course[]>([]);
  selectedCourseId = '';

  // ── Tab Duyệt đăng ký ──
  pendingItems = signal<CourseRegistrationItem[]>([]);
  pendingLoading = signal(false);
  pendingTotalCount = signal(0);
  pendingPageNumber = signal(1);
  pendingPageSize = signal(10);
  processingId = signal<string | null>(null);

  // ── Tab Đã xóa (xóa mềm, giữ 30 ngày) ──
  readonly retentionDays = SOFT_DELETE_RETENTION_DAYS;
  deletedItems = signal<DeletedStudentSummary[]>([]);
  deletedLoading = signal(false);
  deletedTotalCount = signal(0);
  deletedPageNumber = signal(1);
  deletedPageSize = signal(10);
  deletedSearchTerm = '';
  /** id học viên đang xóa / khôi phục — khóa nút để tránh bấm 2 lần */
  deletingId = signal<string | null>(null);

  /** Form chỉnh sửa thông tin học viên */
  editForm = this.fb.nonNullable.group({
    fullName: ['', Validators.required],
    dateOfBirth: ['', Validators.required],
    gender: ['', Validators.required],
    email: ['', Validators.email],
    phoneNumber: ['']
  });

  ngOnInit(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'approvals' || tab === 'deleted') {
      this.activeTab.set(tab);
    }

    this.loadStudents();
    this.loadCourses();
    this.loadPendingRegistrations();
    this.loadDeletedStudents();
  }

  /** Tính tổng số trang cho pagination danh sách đã xóa */
  get deletedTotalPages(): number {
    return Math.max(1, Math.ceil(this.deletedTotalCount() / this.deletedPageSize()));
  }

  /** Tính tổng số trang cho pagination học viên */
  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalCount() / this.pageSize()));
  }

  /** Tính tổng số trang cho pagination đơn chờ duyệt */
  get pendingTotalPages(): number {
    return Math.max(1, Math.ceil(this.pendingTotalCount() / this.pendingPageSize()));
  }

  switchTab(tab: ManagementTab): void {
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'students' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
    if (tab === 'approvals') {
      this.loadPendingRegistrations();
    } else if (tab === 'deleted') {
      this.loadDeletedStudents();
    }
  }

  // ═══════════════ Xóa mềm / Đã xóa ═══════════════

  /** Tải danh sách tài khoản đã xóa mềm */
  loadDeletedStudents(): void {
    this.deletedLoading.set(true);
    this.adminUserService.getDeletedStudents({
      pageNumber: this.deletedPageNumber(),
      pageSize: this.deletedPageSize(),
      searchTerm: this.deletedSearchTerm || undefined
    }).subscribe({
      next: (result) => {
        this.deletedItems.set(result.items);
        this.deletedTotalCount.set(result.totalCount);
        this.deletedPageNumber.set(result.pageNumber);
        this.deletedLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách tài khoản đã xóa.');
        this.deletedLoading.set(false);
      }
    });
  }

  applyDeletedFilters(): void {
    this.deletedPageNumber.set(1);
    this.loadDeletedStudents();
  }

  goToDeletedPage(page: number): void {
    if (page < 1 || page > this.deletedTotalPages) return;
    this.deletedPageNumber.set(page);
    this.loadDeletedStudents();
  }

  /** Số ngày còn lại trước khi bị xóa vĩnh viễn (làm tròn lên, tối thiểu 0) */
  daysLeft(item: DeletedStudentSummary): number {
    const end = item.permanentDeleteAt
      ? new Date(item.permanentDeleteAt).getTime()
      : new Date(item.deletedAt).getTime() + SOFT_DELETE_RETENTION_DAYS * DAY_MS;
    return Math.max(0, Math.ceil((end - Date.now()) / DAY_MS));
  }

  /** Xóa mềm: chuyển học viên vào danh sách đã xóa */
  async deleteStudent(student: { id: string; fullName: string; username: string }): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa tài khoản học viên',
      message: `Chuyển tài khoản "${student.fullName}" (${student.username}) vào danh sách đã xóa? Học viên sẽ không thể đăng nhập. Có thể khôi phục trong ${SOFT_DELETE_RETENTION_DAYS} ngày, sau đó tài khoản sẽ bị xóa vĩnh viễn.`
    });
    if (!ok) return;

    this.deletingId.set(student.id);
    this.adminUserService.deleteStudent(student.id).subscribe({
      next: (res) => {
        this.toast.success(res?.message ?? 'Đã chuyển tài khoản vào danh sách đã xóa.');
        this.deletingId.set(null);
        if (this.activeModal() && this.selectedStudentId() === student.id) this.closeModal();
        if (this.students().length === 1 && this.pageNumber() > 1) {
          this.pageNumber.update(p => p - 1);
        }
        this.loadStudents();
        this.loadDeletedStudents();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Xóa tài khoản thất bại.');
        this.deletingId.set(null);
      }
    });
  }

  /** Khôi phục tài khoản đã xóa mềm */
  async restoreStudent(item: DeletedStudentSummary): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Khôi phục tài khoản',
      message: `Khôi phục tài khoản "${item.fullName}" (${item.username})? Học viên sẽ đăng nhập và học lại được như trước.`,
      confirmText: 'Khôi phục',
      danger: false
    });
    if (!ok) return;

    this.deletingId.set(item.id);
    this.adminUserService.restoreStudent(item.id).subscribe({
      next: (res) => {
        this.toast.success(res?.message ?? 'Đã khôi phục tài khoản.');
        this.deletingId.set(null);
        this.loadDeletedStudents();
        this.loadStudents();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Khôi phục tài khoản thất bại.');
        this.deletingId.set(null);
      }
    });
  }

  /** Xóa vĩnh viễn — bắt nhập mã xác nhận */
  async permanentDeleteStudent(item: DeletedStudentSummary): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa vĩnh viễn tài khoản',
      message: `Xóa vĩnh viễn tài khoản "${item.fullName}" (${item.username})? Khóa học đã gán, tiến độ và lịch sử làm bài của học viên sẽ bị xóa và không thể khôi phục.`,
      confirmText: 'Xóa vĩnh viễn',
      requireTypedCode: true
    });
    if (!ok) return;

    this.deletingId.set(item.id);
    this.adminUserService.permanentDeleteStudent(item.id).subscribe({
      next: (res) => {
        this.toast.success(res?.message ?? 'Đã xóa vĩnh viễn tài khoản.');
        this.deletingId.set(null);
        // Xóa item cuối của trang > 1 thì lùi về trang trước
        if (this.deletedItems().length === 1 && this.deletedPageNumber() > 1) {
          this.deletedPageNumber.update(p => p - 1);
        }
        this.loadDeletedStudents();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Xóa vĩnh viễn thất bại.');
        this.deletingId.set(null);
      }
    });
  }

  /** Tải danh sách học viên từ API với bộ lọc hiện tại */
  loadStudents(): void {
    this.loading.set(true);

    this.adminUserService.getStudents({
      pageNumber: this.pageNumber(),
      pageSize: this.pageSize(),
      searchTerm: this.searchTerm || undefined,
      isVerified: this.filterVerified === '' ? null : this.filterVerified === 'true',
      isOnline: this.filterOnline === '' ? null : this.filterOnline === 'true'
    }).subscribe({
      next: (result) => {
        this.students.set(result.items);
        this.totalCount.set(result.totalCount);
        this.pageNumber.set(result.pageNumber);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách học viên.');
        this.loading.set(false);
      }
    });
  }

  /** Tải danh sách khóa học để hiển thị trong modal gán khóa */
  private loadCourses(): void {
    this.courseService.getCourses().subscribe({
      next: (courses) => this.allCourses.set(courses),
      error: () => this.toast.error('Không thể tải danh sách khóa học.')
    });
  }

  /** Áp dụng tìm kiếm / lọc — reset về trang 1 */
  applyFilters(): void {
    this.pageNumber.set(1);
    this.loadStudents();
  }

  /** Chuyển trang phân trang */
  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages) return;
    this.pageNumber.set(page);
    this.loadStudents();
  }

  /** Chuyển trang danh sách khóa học đã đăng ký (modal chi tiết) */
  goToEnrolledPage(page: number): void {
    if (page < 1 || page > this.enrolledTotalPages()) return;
    this.enrolledPage.set(page);
  }

  /** Chuyển trang tiến độ học tập (modal chi tiết) */
  goToProgressPage(page: number): void {
    if (page < 1 || page > this.progressTotalPages()) return;
    this.progressPage.set(page);
  }

  /** Chuyển trang lịch sử bài kiểm tra (modal chi tiết) */
  goToQuizHistoryPage(page: number): void {
    if (page < 1 || page > this.quizHistoryTotalPages()) return;
    this.quizHistoryPage.set(page);
  }

  /** Reset phân trang các danh sách trong modal chi tiết về trang 1 */
  private resetDetailPages(): void {
    this.enrolledPage.set(1);
    this.progressPage.set(1);
    this.quizHistoryPage.set(1);
  }

  /** Mở modal xem chi tiết học viên */
  openDetailModal(studentId: string): void {
    // Mở học viên khác thì về trang 1; reload cùng học viên (sau toggle status) thì giữ trang
    if (this.selectedStudentId() !== studentId) {
      this.resetDetailPages();
    }
    this.selectedStudentId.set(studentId);
    this.modalLoading.set(true);
    this.quizHistory.set([]);
    this.activeModal.set('detail');

    this.adminUserService.getStudentDetail(studentId).subscribe({
      next: (detail) => {
        this.selectedStudent.set(detail);
        this.modalLoading.set(false);
        this.loadQuizHistory(studentId);
      },
      error: () => {
        this.toast.error('Không thể tải chi tiết học viên.');
        this.closeModal();
      }
    });
  }

  private loadQuizHistory(studentId: string): void {
    this.quizHistoryLoading.set(true);
    this.quizService.getStudentHistory(studentId).subscribe({
      next: (items) => {
        this.quizHistory.set(items);
        this.quizHistoryLoading.set(false);
      },
      error: () => {
        this.quizHistoryLoading.set(false);
      }
    });
  }

  quizTypeLabel(type: string): string {
    return (this.quizTypeLabels as Record<string, string>)[type] ?? type;
  }

  /** Mở modal chỉnh sửa — tải chi tiết rồi điền form */
  openEditModal(studentId: string): void {
    this.selectedStudentId.set(studentId);
    this.modalLoading.set(true);
    this.activeModal.set('edit');

    this.adminUserService.getStudentDetail(studentId).subscribe({
      next: (detail) => {
        this.selectedStudent.set(detail);
        this.editForm.patchValue({
          fullName: detail.fullName,
          dateOfBirth: detail.dateOfBirth.split('T')[0],
          gender: detail.gender,
          email: detail.email,
          phoneNumber: detail.phoneNumber
        });
        this.modalLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải thông tin học viên.');
        this.closeModal();
      }
    });
  }

  /** Mở modal gán khóa học */
  openAssignModal(studentId: string): void {
    this.selectedStudentId.set(studentId);
    this.selectedCourseId = '';
    this.activeModal.set('assign');
  }

  /** Đóng mọi modal và reset state */
  closeModal(): void {
    this.activeModal.set(null);
    this.selectedStudent.set(null);
    this.selectedStudentId.set('');
    this.quizHistory.set([]);
    this.resetDetailPages();
    this.modalLoading.set(false);
    this.saveLoading.set(false);
    this.assignLoading.set(false);
    this.editForm.reset();
    this.resetTarget.set(null);
    this.resetPasswordValue = '';
    this.resetPasswordVisible = false;
    this.resetLoading.set(false);
    this.resetDonePassword.set('');
  }

  /** Mở modal đặt lại mật khẩu cho học viên */
  openResetPasswordModal(student: StudentSummary): void {
    this.closeModal();
    this.resetTarget.set(student);
    this.selectedStudentId.set(student.id);
    this.activeModal.set('reset-password');
  }

  /** Tạo mật khẩu ngẫu nhiên 8 ký tự (bỏ các ký tự dễ nhầm như 0/O, 1/l/I) */
  generateRandomPassword(): void {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const values = new Uint32Array(8);
    crypto.getRandomValues(values);
    this.resetPasswordValue = Array.from(values, v => chars[v % chars.length]).join('');
    this.resetPasswordVisible = true;
  }

  /** Đặt lại mật khẩu — hỏi xác nhận trước vì mật khẩu cũ sẽ mất hiệu lực */
  async submitResetPassword(): Promise<void> {
    const student = this.resetTarget();
    const newPassword = this.resetPasswordValue.trim();
    if (!student || newPassword.length < 6) return;

    const ok = await this.confirmDialog.confirm({
      title: 'Đặt lại mật khẩu',
      message: `Đặt lại mật khẩu cho học viên "${student.fullName}" (${student.username})? Mật khẩu cũ sẽ không dùng được nữa.`,
      confirmText: 'Đặt lại'
    });
    if (!ok) return;

    this.resetLoading.set(true);
    this.adminUserService.resetPassword(student.id, newPassword).subscribe({
      next: (res) => {
        this.toast.success(res.message ?? 'Đặt lại mật khẩu thành công.');
        this.resetDonePassword.set(newPassword);
        this.resetLoading.set(false);
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? err.message ?? 'Đặt lại mật khẩu thất bại.');
        this.resetLoading.set(false);
      }
    });
  }

  /** Sao chép mật khẩu mới vào clipboard */
  copyResetPassword(): void {
    const value = this.resetDonePassword();
    if (!value) return;
    navigator.clipboard.writeText(value).then(
      () => this.toast.success('Đã sao chép mật khẩu.'),
      () => this.toast.error('Không thể sao chép. Hãy sao chép thủ công.')
    );
  }

  /** Lưu thông tin chỉnh sửa học viên */
  saveEdit(): void {
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    this.saveLoading.set(true);
    const raw = this.editForm.getRawValue();

    this.adminUserService.updateStudent(this.selectedStudentId(), raw).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.closeModal();
        this.loadStudents();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Cập nhật thất bại.');
        this.saveLoading.set(false);
      }
    });
  }

  /** Khóa / mở khóa / kích hoạt tài khoản */
  async toggleStatus(studentId: string, action: 'lock' | 'unlock' | 'verify'): Promise<void> {
    if (action === 'lock') {
      const student = this.students().find(s => s.id === studentId);
      const name = student ? `"${student.fullName}" (${student.username})` : 'này';
      const ok = await this.confirmDialog.confirm({
        title: 'Khóa tài khoản',
        message: `Khóa tài khoản học viên ${name}? Học viên sẽ không thể đăng nhập cho đến khi được mở khóa.`,
        confirmText: 'Khóa'
      });
      if (!ok) return;
    }

    this.adminUserService.toggleStatus(studentId, { action }).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.loadStudents();
        // Nếu modal chi tiết đang mở, reload chi tiết
        if (this.activeModal() === 'detail' && this.selectedStudentId() === studentId) {
          this.openDetailModal(studentId);
        }
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Thao tác thất bại.');
      }
    });
  }

  /** Gán khóa học cho học viên */
  assignCourse(): void {
    if (!this.selectedCourseId) {
      this.toast.error('Vui lòng chọn khóa học.');
      return;
    }

    this.assignLoading.set(true);

    this.adminUserService.assignCourse(this.selectedStudentId(), {
      courseId: this.selectedCourseId
    }).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.closeModal();
        this.loadStudents();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Gán khóa học thất bại.');
        this.assignLoading.set(false);
      }
    });
  }

  /** Tải danh sách đơn đăng ký chờ duyệt */
  loadPendingRegistrations(): void {
    this.pendingLoading.set(true);
    this.registrationService.getPending(this.pendingPageNumber(), this.pendingPageSize()).subscribe({
      next: (result) => {
        this.pendingItems.set(result.items);
        this.pendingTotalCount.set(result.totalCount);
        this.pendingPageNumber.set(result.pageNumber);
        this.pendingLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách đơn chờ duyệt.');
        this.pendingLoading.set(false);
      }
    });
  }

  goToPendingPage(page: number): void {
    if (page < 1 || page > this.pendingTotalPages) return;
    this.pendingPageNumber.set(page);
    this.loadPendingRegistrations();
  }

  approveRegistration(item: CourseRegistrationItem): void {
    this.processingId.set(item.id);
    this.registrationService.approve(item.id).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.processingId.set(null);
        this.loadPendingRegistrations();
        this.loadStudents();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Phê duyệt thất bại.');
        this.processingId.set(null);
      }
    });
  }

  rejectRegistration(item: CourseRegistrationItem): void {
    this.processingId.set(item.id);
    this.registrationService.reject(item.id).subscribe({
      next: (res) => {
        this.toast.success(res.message);
        this.processingId.set(null);
        this.loadPendingRegistrations();
      },
      error: (err) => {
        this.toast.error(err.error?.message ?? 'Từ chối thất bại.');
        this.processingId.set(null);
      }
    });
  }

  /** Mở trang chat Admin với học viên được chọn */
  openChatWithStudent(studentId: string, displayName: string): void {
    this.chat.requestAdminChatWith(studentId, displayName);
    void this.router.navigate(['/admin/chat'], {
      queryParams: { userId: studentId, userName: displayName }
    });
  }
}
