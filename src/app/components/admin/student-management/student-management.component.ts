import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminUserService } from '../../../services/admin-user.service';
import { CourseService } from '../../../services/course.service';
import { ToastService } from '../../../services/toast.service';
import { Course, StudentDetail, StudentSummary } from '../../../models';

/** Loại modal đang mở trên UI */
type ModalType = 'detail' | 'edit' | 'assign' | null;

@Component({
  selector: 'app-student-management',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, DatePipe, CurrencyPipe],
  templateUrl: './student-management.component.html',
  styleUrls: ['./student-management.component.css']
})
export class StudentManagementComponent implements OnInit {
  private readonly adminUserService = inject(AdminUserService);
  private readonly courseService = inject(CourseService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  // ── Dữ liệu bảng ──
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

  // ── Danh sách khóa học (cho modal gán khóa) ──
  allCourses = signal<Course[]>([]);
  selectedCourseId = '';

  /** Form chỉnh sửa thông tin học viên */
  editForm = this.fb.nonNullable.group({
    fullName: ['', Validators.required],
    dateOfBirth: ['', Validators.required],
    gender: ['', Validators.required],
    email: ['', Validators.email],
    phoneNumber: ['']
  });

  ngOnInit(): void {
    this.loadStudents();
    this.loadCourses();
  }

  /** Tính tổng số trang cho pagination */
  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalCount() / this.pageSize()));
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
    this.activeModal.set('detail');

    this.adminUserService.getStudentDetail(studentId).subscribe({
      next: (detail) => {
        this.selectedStudent.set(detail);
        this.modalLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải chi tiết học viên.');
        this.closeModal();
      }
    });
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
}
