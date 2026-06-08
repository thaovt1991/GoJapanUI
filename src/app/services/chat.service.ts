import { Injectable, inject, OnDestroy, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import * as signalR from '@microsoft/signalr';
import { Subject, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import {
  AdminNotification,
  ChatContact,
  ChatMessage,
  StudentNotification,
  UserOnlineStatus
} from '../models';

@Injectable({ providedIn: 'root' })
export class ChatService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = environment.apiUrl;
  private readonly hubUrl = environment.hubUrl;

  private connection: signalR.HubConnection | null = null;
  private handlersRegistered = false;
  /** Khung chat học viên đang mở — dùng để tránh badge khi đã xem chat. */
  private chatOpen = false;
  private readonly unreadSignal = signal(false);
  /** Có tin nhắn mới chưa đọc (hiện trên nút chat khi khung đóng). */
  readonly hasUnread = this.unreadSignal.asReadonly();

  private readonly messageSubject = new Subject<ChatMessage>();
  private readonly onlineStatusSubject = new Subject<UserOnlineStatus>();
  private readonly adminNotificationSubject = new Subject<AdminNotification>();
  private readonly studentNotificationSubject = new Subject<StudentNotification>();
  private readonly openChatSubject = new Subject<void>();

  readonly messages$ = this.messageSubject.asObservable();
  readonly onlineStatus$ = this.onlineStatusSubject.asObservable();
  readonly adminNotifications$ = this.adminNotificationSubject.asObservable();
  readonly studentNotifications$ = this.studentNotificationSubject.asObservable();
  /** Yêu cầu mở khung chat (từ toast thông báo). */
  readonly openChatRequest$ = this.openChatSubject.asObservable();

  private readonly adminChatTargetSubject = new Subject<{ userId: string; userName?: string }>();
  /** Admin chọn/mở chat với học viên cụ thể (từ toast "Xem ngay"). */
  readonly adminChatTarget$ = this.adminChatTargetSubject.asObservable();

  /** Học viên đang được Admin chọn trong trang quản trị chat. */
  private adminSelectedUserId: string | null = null;

  ngOnDestroy(): void {
    void this.disconnect();
  }

  requestOpenChat(): void {
    this.openChatSubject.next();
  }

  setChatOpen(open: boolean): void {
    this.chatOpen = open;
    if (open) {
      this.clearUnread();
    }
  }

  isChatOpen(): boolean {
    return this.chatOpen;
  }

  markUnread(): void {
    if (!this.chatOpen) {
      this.unreadSignal.set(true);
    }
  }

  clearUnread(): void {
    this.unreadSignal.set(false);
  }

  setAdminSelectedUserId(userId: string | null): void {
    this.adminSelectedUserId = userId;
  }

  getAdminSelectedUserId(): string | null {
    return this.adminSelectedUserId;
  }

  /** Mở chat Admin với đúng học viên (toast thông báo). */
  requestAdminChatWith(userId: string, userName?: string): void {
    this.adminChatTargetSubject.next({ userId, userName });
  }

  async connect(): Promise<void> {
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      this.registerHandlers();
      return;
    }

    if (this.connection) {
      await this.connection.stop();
      this.handlersRegistered = false;
    }

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(this.hubUrl, {
        accessTokenFactory: () => this.auth.token() ?? ''
      })
      .withAutomaticReconnect()
      .build();

    this.registerHandlers();
    await this.connection.start();
  }

  /** Kết nối Hub ngay khi đăng nhập (gọi từ notification listener). */
  async ensureConnected(): Promise<void> {
    await this.connect();
  }

  private registerHandlers(): void {
    if (!this.connection || this.handlersRegistered) return;
    this.handlersRegistered = true;

    this.connection.on('ReceiveMessage', (message: ChatMessage) => {
      this.messageSubject.next(message);
      this.maybeMarkUnreadForStudent(message);
    });

    this.connection.on('UserOnlineStatusChanged', (status: UserOnlineStatus) => {
      this.onlineStatusSubject.next(status);
    });

    // ── Admin nhận thông báo chat / đơn đăng ký mới ──
    this.connection.on('ReceiveAdminNotification', (notification: AdminNotification) => {
      this.adminNotificationSubject.next(notification);
    });

    // ── Học viên nhận tin nhắn mới / cập nhật đơn đăng ký ──
    this.connection.on('ReceiveStudentNotification', (notification: StudentNotification) => {
      this.studentNotificationSubject.next(notification);
    });
  }

  async disconnect(): Promise<void> {
    if (this.connection) {
      await this.connection.stop();
      this.connection = null;
      this.handlersRegistered = false;
    }
    this.clearUnread();
  }

  /** Tin nhắn tới học viên khi khung chat đóng → hiện badge trên nút chat. */
  private maybeMarkUnreadForStudent(message: ChatMessage): void {
    if (this.auth.role() !== 'Student' || this.chatOpen) return;

    const userId = this.auth.userId();
    if (!userId) return;

    const isIncoming =
      message.receiverId === userId &&
      message.senderId !== userId;

    if (isIncoming) {
      this.markUnread();
    }
  }

  async sendMessage(receiverId: string, content: string): Promise<void> {
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      await this.connect();
    }
    await this.connection!.invoke('SendMessage', receiverId, content);
  }

  getAdminId(): Observable<{ adminId: string }> {
    return this.http.get<{ adminId: string }>(`${this.baseUrl}/chat/admin-id`);
  }

  getHistory(userId: string, adminId: string): Observable<ChatMessage[]> {
    return this.http.get<ChatMessage[]>(`${this.baseUrl}/chat/history`, {
      params: { userId, adminId }
    });
  }

  getContacts(): Observable<ChatContact[]> {
    return this.http.get<ChatContact[]>(`${this.baseUrl}/chat/contacts`);
  }
}
