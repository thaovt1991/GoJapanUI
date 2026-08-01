import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminUserService } from '../../../services/admin-user.service';
import { CourseService } from '../../../services/course.service';
import { QuizService } from '../../../services/quiz.service';
import { RegistrationService } from '../../../services/registration.service';
import { ChatService } from '../../../services/chat.service';
import { ToastService } from '../../../services/toast.service';
import {
  Course,
  CourseRegistrationItem,
  QuizAttemptHistoryItem,
  QuizTypeLabels,
  StudentDetail,
  StudentSummary
} from '../../../models';

/** Tab chính trên trang quản lý học viên */
type ManagementTab = 'students' | 'approvals';

/** Loại modal đang mở trên UI */
type ModalType = 'detail' | 'edit' | 'assign' | null;

@Component({
  selector: 'app-student-management',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, DatePipe, CurrencyPipe, RouterLink],
  templateUrl: './student-management.component.html',
  styleUrls: ['./student-management.component.css']
})
export class StudentManagementComponent implements OnInit {
  private readonly adminUserService = inject(AdminUserService);
  private readonly courseService = inject(CourseService);
  private readonly quizService = inject(QuizService);
  private readonly registrationService = inject(RegistrationService);
  private readonly chat = inject(ChatService);
  private readonly toast = inject(ToastService);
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
  quizHistory = signal<QuizAttemptHistoryItem[]>([]);
  quizHistoryLoading = signal(false);

  readonly quizTypeLabels = QuizTypeLabels;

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
    if (tab === 'approvals') {
      this.activeTab.set('approvals');
    }

    this.loadStudents();
    this.loadCourses();
    this.loadPendingRegistrations();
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
      queryParams: { tab: tab === 'approvals' ? 'approvals' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
    if (tab === 'approvals') {
      this.loadPendingRegistrations();
    }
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

  /** Mở modal xem chi tiết học viên */
  openDetailModal(studentId: string): void {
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
    this.modalLoading.set(false);
    this.saveLoading.set(false);
    this.assignLoading.set(false);
    this.editForm.reset();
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
  toggleStatus(studentId: string, action: 'lock' | 'unlock' | 'verify'): void {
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
