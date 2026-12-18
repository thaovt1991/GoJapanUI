import { Component, DestroyRef, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ChatService } from '../../../services/chat.service';
import { NotificationCenterService } from '../../../services/notification-center.service';
import { ToastService } from '../../../services/toast.service';
import { PracticeFocusService, learningTabOfPractice } from '../../../services/practice-focus.service';
import { AdminNotification, StudentNotification } from '../../../models';

/**
 * Component vô hình — lắng nghe SignalR và hiển thị toast thông báo toàn cục.
 * Tự kết nối lại Hub mỗi khi user đăng nhập / đăng xuất.
 */
@Component({
  selector: 'app-notification-listener',
  standalone: true,
  template: ''
})
export class NotificationListenerComponent {
  private readonly auth = inject(AuthService);
  private readonly chat = inject(ChatService);
  private readonly notificationCenter = inject(NotificationCenterService);
  private readonly toast = inject(ToastService);
  private readonly practiceFocus = inject(PracticeFocusService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private adminSub?: Subscription;
  private studentSub?: Subscription;

  constructor() {
    effect(() => {
      const loggedIn = this.auth.isLoggedIn();
      const role = this.auth.role();

      if (!loggedIn) {
        this.unsubscribeAll();
        void this.chat.disconnect();
        return;
      }

      void this.bindNotifications(role);
    });

    this.destroyRef.onDestroy(() => this.unsubscribeAll());
  }

  private async bindNotifications(role: string | null): Promise<void> {
    try {
      await this.chat.ensureConnected();
      this.unsubscribeAll();

      if (role === 'Admin') {
        this.adminSub = this.chat.adminNotifications$.subscribe(n => this.handleAdminNotification(n));
      }
      if (role === 'Student') {
        this.studentSub = this.chat.studentNotifications$.subscribe(n => this.handleStudentNotification(n));
      }
    } catch {
      // Hub chưa sẵn sàng — sẽ thử lại khi effect chạy lại sau login
    }
  }

  private unsubscribeAll(): void {
    this.adminSub?.unsubscribe();
    this.studentSub?.unsubscribe();
    this.adminSub = undefined;
    this.studentSub = undefined;
  }

  private handleAdminNotification(n: AdminNotification): void {
    if (n.type === 'Chat') {
      const senderId = n.senderId;
      if (!senderId) return;

      this.notificationCenter.add({
        type: 'Chat',
        title: `Tin nhắn từ ${n.senderName}`,
        content: n.content || 'Học viên vừa gửi tin nhắn mới.',
        createdAt: n.timestamp,
        route: '/admin/chat',
        queryParams: { userId: senderId, userName: n.senderName }
      });

      // Đang xem đúng học viên này thì không cần toast
      if (this.router.url.startsWith('/admin/chat') && this.chat.getAdminSelectedUserId() === senderId) {
        return;
      }

      this.toast.showWithAction(
        `Học viên ${n.senderName} vừa gửi tin nhắn mới!`,
        'Xem ngay',
        () => {
          this.chat.requestAdminChatWith(senderId, n.senderName);
          void this.router.navigate(['/admin/chat'], {
            queryParams: { userId: senderId, userName: n.senderName }
          });
        },
        'info'
      );
      return;
    }

    if (n.type === 'Registration') {
      this.notificationCenter.add({
        type: 'Registration',
        title: 'Đơn đăng ký mới',
        content: `${n.senderName} vừa gửi đơn đăng ký khóa học!`,
        createdAt: n.timestamp,
        route: '/admin/students',
        queryParams: { tab: 'approvals' }
      });

      this.toast.showWithAction(
        `${n.senderName} vừa gửi đơn đăng ký khóa học!`,
        'Duyệt ngay',
        () => this.router.navigate(['/admin/students'], { queryParams: { tab: 'approvals' } }),
        'info'
      );
    }
  }

  private handleStudentNotification(n: StudentNotification): void {
    if (n.type === 'Practice_Reviewed') {
      this.handlePracticeReviewed(n);
      return;
    }

    if (n.type === 'New_Message') {
      this.notificationCenter.add({
        type: 'Chat',
        title: 'Tin nhắn mới',
        content: n.content || 'Admin vừa gửi tin nhắn mới.',
        createdAt: n.timestamp,
        route: '/dashboard'
      });
      // Badge trên nút chat — không dùng toast (xử lý trong ChatService khi nhận ReceiveMessage)
      return;
    }

    if (n.type === 'Registration_Update') {
      this.notificationCenter.add({
        type: 'Registration_Update',
        title: n.isApproved ? 'Đăng ký đã được duyệt' : 'Đăng ký bị từ chối',
        content: n.content,
        createdAt: n.timestamp,
        route: n.isApproved && n.courseId ? `/learning-space/${n.courseId}` : '/courses'
      });

      if (n.isApproved) {
        this.toast.success(n.content);
      } else {
        this.toast.error(n.content);
      }
    }
  }

  /** Giáo viên vừa đánh giá bài tập → chuông thông báo + toast "Xem nhận xét" (mở đúng bài, hiện kết quả). */
  private handlePracticeReviewed(n: StudentNotification): void {
    const { courseId, practiceKind, exerciseId, submissionId } = n;
    const canOpen = !!(courseId && practiceKind && exerciseId && submissionId);
    const queryParams = canOpen
      ? { tab: learningTabOfPractice(practiceKind!), practiceKind, exerciseId, submissionId }
      : undefined;

    this.notificationCenter.add({
      type: 'Practice_Reviewed',
      title: n.courseName ? `Nhận xét bài tập – ${n.courseName}` : 'Giáo viên đã nhận xét bài tập',
      content: n.content,
      createdAt: n.timestamp,
      route: courseId ? `/learning-space/${courseId}` : undefined,
      queryParams
    });

    // Tab đang mở tải lại nhãn "đã nhận xét"
    this.practiceFocus.notifyReviewed();

    if (!canOpen) {
      this.toast.show(n.content);
      return;
    }
    this.toast.showWithAction(
      n.content,
      'Xem nhận xét',
      () => this.router.navigate(['/learning-space', courseId], { queryParams }),
      'info'
    );
  }
}
