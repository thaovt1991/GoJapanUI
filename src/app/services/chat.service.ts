import { Injectable, computed, inject, OnDestroy, signal } from '@angular/core';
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

/** Nhịp kết nối lại giống mặc định của SignalR; hết mảng thì dừng. */
const RECONNECT_DELAYS_MS = [0, 2000, 10000, 30000];

@Injectable({ providedIn: 'root' })
export class ChatService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = environment.apiUrl;
  private readonly hubUrl = environment.hubUrl;

  private connection: signalR.HubConnection | null = null;
  private handlersRegistered = false;
  /** Khung chat học viên đang mở — đồng bộ với ChatBoxComponent.isOpen. */
  private chatOpen = false;
  /** Thời điểm (ms) tin nhắn đến cuối cùng đã xem — tránh badge đỏ sai. */
  private lastReadAtMs = 0;
  /** Số tin nhắn đến chưa đọc khi khung chat học viên đang đóng. */
  private readonly unreadCountSignal = signal(0);
  /** Id các tin đã đếm — tránh đếm trùng khi SignalR gửi lại cùng một tin. */
  private readonly countedUnreadIds = new Set<string>();
  readonly unreadCount = this.unreadCountSignal.asReadonly();
  /** Có tin nhắn mới chưa đọc (chỉ hiện trên nút chat khi khung đóng). */
  readonly hasUnread = computed(() => this.unreadCountSignal() > 0);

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

  /** Đóng tab / rời trang → ngắt Hub ngay để server chuyển user sang Offline tức thì. */
  private readonly onPageHide = (): void => {
    void this.connection?.stop();
  };

  /** Trang được khôi phục từ bfcache (bấm Back) → kết nối lại nếu vẫn đăng nhập. */
  private readonly onPageShow = (event: PageTransitionEvent): void => {
    if (event.persisted && this.auth.isLoggedIn()) {
      void this.connect().catch(() => undefined);
    }
  };

  constructor() {
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('pageshow', this.onPageShow);
  }

  ngOnDestroy(): void {
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('pageshow', this.onPageShow);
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

  /** Sau khi tải lịch sử chat — coi mọi tin trong history là đã đọc. */
  markHistoryAsRead(messages: ChatMessage[]): void {
    const userId = this.auth.userId();
    if (!userId) return;

    let latest = this.lastReadAtMs;
    for (const msg of messages) {
      if (this.isIncomingForStudent(msg, userId)) {
        latest = Math.max(latest, this.messageTimeMs(msg));
      }
    }
    this.lastReadAtMs = Math.max(latest, Date.now());
    this.resetUnread();
  }

  /** Tin đến khi khung chat đang mở — cập nhật mốc đã đọc. */
  markMessageRead(message: ChatMessage): void {
    const userId = this.auth.userId();
    if (!userId || !this.isIncomingForStudent(message, userId)) return;

    this.lastReadAtMs = Math.max(this.lastReadAtMs, this.messageTimeMs(message));
    this.resetUnread();
  }

  private resetUnread(): void {
    this.unreadCountSignal.set(0);
    this.countedUnreadIds.clear();
  }

  clearUnread(): void {
    this.lastReadAtMs = Date.now();
    this.resetUnread();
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
      .withAutomaticReconnect({
        // Giữ nhịp mặc định (0s, 2s, 10s, 30s) nhưng dừng ngay nếu bị 401 → đăng xuất.
        nextRetryDelayInMilliseconds: (ctx) => {
          if (ChatService.isUnauthorized(ctx.retryReason)) {
            this.auth.handleSessionExpired();
            return null;
          }
          return RECONNECT_DELAYS_MS[ctx.previousRetryCount] ?? null;
        }
      })
      .build();

    this.registerHandlers();
    try {
      await this.connection.start();
    } catch (err) {
      // Negotiate bị 401: token hết hạn hoặc tài khoản bị khóa / xóa
      if (ChatService.isUnauthorized(err)) this.auth.handleSessionExpired();
      throw err;
    }
  }

  /** Lỗi SignalR do 401 (HttpError khi negotiate, hoặc thông báo có chứa 401 / Unauthorized). */
  private static isUnauthorized(err: unknown): boolean {
    if (err instanceof signalR.HttpError) return err.statusCode === 401;
    const message = err instanceof Error ? err.message : String(err ?? '');
    return /\b401\b|unauthorized/i.test(message);
  }

  /** Kết nối Hub ngay khi đăng nhập (gọi từ notification listener). */
  async ensureConnected(): Promise<void> {
    await this.connect();
  }

  private registerHandlers(): void {
    if (!this.connection || this.handlersRegistered) return;
    this.handlersRegistered = true;

    this.connection.on('ReceiveMessage', (raw: unknown) => {
      const message = this.normalizeMessage(raw);
      this.messageSubject.next(message);
      this.handleIncomingForStudent(message);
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

    // ── Admin vừa khóa / xóa tài khoản này → đăng xuất ngay ──
    this.connection.on('ForceLogout', () => {
      this.auth.handleSessionExpired();
    });
  }

  async disconnect(): Promise<void> {
    if (this.connection) {
      await this.connection.stop();
      this.connection = null;
      this.handlersRegistered = false;
    }
    this.chatOpen = false;
    this.lastReadAtMs = 0;
    this.resetUnread();
  }

  /** Chuẩn hóa payload SignalR (camelCase / PascalCase). */
  private normalizeMessage(raw: unknown): ChatMessage {
    const m = raw as Record<string, unknown>;
    return {
      id: String(m['id'] ?? m['Id'] ?? ''),
      senderId: String(m['senderId'] ?? m['SenderId'] ?? ''),
      receiverId: String(m['receiverId'] ?? m['ReceiverId'] ?? ''),
      content: String(m['content'] ?? m['Content'] ?? ''),
      timestamp: String(m['timestamp'] ?? m['Timestamp'] ?? ''),
      isFromBot: Boolean(m['isFromBot'] ?? m['IsFromBot'] ?? false)
    };
  }

  private messageTimeMs(message: ChatMessage): number {
    const ms = new Date(message.timestamp).getTime();
    return Number.isFinite(ms) ? ms : Date.now();
  }

  /** Tin từ Admin/Bot gửi tới học viên (không tính tin do chính học viên gửi). */
  private isIncomingForStudent(message: ChatMessage, userId: string): boolean {
    if (!userId || message.senderId === userId) return false;
    return message.receiverId === userId;
  }

  private handleIncomingForStudent(message: ChatMessage): void {
    if (this.auth.role() !== 'Student') return;

    const userId = this.auth.userId();
    if (!userId || !this.isIncomingForStudent(message, userId)) return;

    const msgTime = this.messageTimeMs(message);

    if (this.chatOpen) {
      this.lastReadAtMs = Math.max(this.lastReadAtMs, msgTime);
      this.resetUnread();
      return;
    }

    if (msgTime > this.lastReadAtMs) {
      const key = message.id || `${message.senderId}|${message.timestamp}|${message.content}`;
      if (this.countedUnreadIds.has(key)) return;
      this.countedUnreadIds.add(key);
      this.unreadCountSignal.update(n => n + 1);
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
