import { AfterViewChecked, Component, computed, ElementRef, HostListener, inject, OnDestroy, OnInit, signal, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { ChatService } from '../../services/chat.service';
import { ToastService } from '../../services/toast.service';
import { ChatMessage } from '../../models';
import { Subscription } from 'rxjs';
import { DatePipe } from '@angular/common';
import { buildChatRows, ChatRow, sortMessages } from '../shared/chat-ui/chat-ui.utils';

/** Trạng thái kết nối khung chat học viên. */
type ConnectionState = 'connecting' | 'connected' | 'error';

@Component({
  selector: 'app-chat-box',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './chat-box.component.html',
  styleUrls: ['../shared/chat-ui/chat-ui.css', './chat-box.component.css']
})
export class ChatBoxComponent implements OnInit, OnDestroy, AfterViewChecked {
  readonly auth = inject(AuthService);
  readonly chat = inject(ChatService);
  private readonly toast = inject(ToastService);
  @ViewChild('messageList') private messageList?: ElementRef<HTMLDivElement>;
  @ViewChild('composer') private composer?: ElementRef<HTMLTextAreaElement>;

  isOpen = signal(false);
  /** Khung chat phóng to (chỉ có tác dụng từ màn hình sm trở lên); nhớ lựa chọn qua localStorage. */
  expanded = signal(this.readExpandedPref());
  loading = signal(false);
  connectionState = signal<ConnectionState>('connecting');
  readonly connected = computed(() => this.connectionState() === 'connected');
  messages = signal<ChatMessage[]>([]);
  /** Chỉ hiện badge khi khung chat đóng VÀ có tin mới thật sự chưa đọc. */
  readonly showUnreadBadge = computed(() => !this.isOpen() && this.chat.hasUnread());
  /** Số hiển thị trên badge: 1–9, quá 9 thì "9+". */
  readonly unreadLabel = computed(() => {
    const count = this.chat.unreadCount();
    return count > 9 ? '9+' : String(count);
  });

  /** Tin nhắn đã gom nhóm theo ngày và theo người gửi liên tiếp. */
  readonly chatRows = computed<ChatRow[]>(() =>
    buildChatRows(this.messages(), msg => msg.senderId === this.auth.userId())
  );

  readonly statusText = computed(() => {
    switch (this.connectionState()) {
      case 'connecting': return 'Đang kết nối...';
      case 'error': return 'Mất kết nối';
      default: return 'Admin & Bot sẵn sàng hỗ trợ';
    }
  });

  draft = '';
  adminId = '';
  private sub?: Subscription;
  private openSub?: Subscription;
  private shouldScrollToBottom = false;

  ngOnInit(): void {
    // Đồng bộ trạng thái khi component mount (tránh chatOpen lệch sau điều hướng)
    this.chat.setChatOpen(this.isOpen());

    this.sub = this.chat.messages$.subscribe(msg => this.appendMessage(msg));
    this.openSub = this.chat.openChatRequest$.subscribe(() => {
      if (!this.isOpen()) void this.openChat();
    });
  }

  ngAfterViewChecked(): void {
    if (!this.shouldScrollToBottom) return;
    this.shouldScrollToBottom = false;
    this.scrollToBottomNow();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.openSub?.unsubscribe();
    this.chat.setChatOpen(false);
    this.setBodyLocked(false);
  }

  /** Esc → đóng khung chat. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) this.closeChat();
  }

  async openChat(): Promise<void> {
    this.isOpen.set(true);
    this.chat.setChatOpen(true);
    this.setBodyLocked(true);
    this.loading.set(true);
    this.connectionState.set('connecting');
    this.scheduleScrollToBottom();

    try {
      const { adminId } = await new Promise<{ adminId: string }>((resolve, reject) => {
        this.chat.getAdminId().subscribe({ next: resolve, error: reject });
      });
      this.adminId = adminId;

      await this.chat.connect();
      this.connectionState.set('connected');

      const userId = this.auth.userId()!;
      this.chat.getHistory(userId, adminId).subscribe({
        next: history => {
          this.messages.set(sortMessages(history));
          this.chat.markHistoryAsRead(history);
          this.loading.set(false);
          this.scheduleScrollToBottom();
          if (!this.isMobileViewport()) this.focusComposer();
        },
        error: () => this.loading.set(false)
      });
    } catch {
      this.loading.set(false);
      this.connectionState.set('error');
    }
  }

  toggleExpanded(): void {
    const next = !this.expanded();
    this.expanded.set(next);
    try {
      localStorage.setItem(ChatBoxComponent.EXPANDED_KEY, next ? '1' : '0');
    } catch { /* localStorage không khả dụng: bỏ qua */ }
    this.shouldScrollToBottom = true;
  }

  private static readonly EXPANDED_KEY = 'gojapan.chatBox.expanded';

  private readExpandedPref(): boolean {
    try {
      return localStorage.getItem(ChatBoxComponent.EXPANDED_KEY) === '1';
    } catch {
      return false;
    }
  }

  closeChat(): void {
    this.isOpen.set(false);
    this.chat.setChatOpen(false);
    this.setBodyLocked(false);
  }

  async send(): Promise<void> {
    const content = this.draft.trim();
    if (!content || !this.adminId || !this.connected()) return;

    this.draft = '';
    this.resizeComposer();
    try {
      await this.chat.sendMessage(this.adminId, content);
    } catch {
      this.draft = content;
      this.toast.error('Gửi tin nhắn thất bại, vui lòng thử lại.');
      requestAnimationFrame(() => this.resizeComposer());
    }
  }

  /** Enter → gửi, Shift+Enter → xuống dòng (bỏ qua khi đang gõ bộ gõ IME). */
  onComposerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void this.send();
  }

  /** Ô nhập tự cao theo nội dung (tối đa ~5 dòng). */
  resizeComposer(): void {
    const el = this.composer?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  senderLabel(msg: ChatMessage): string {
    if (msg.isFromBot) return '🤖 Bot hệ thống';
    if (msg.senderId === this.auth.userId()) return 'Bạn';
    return 'Admin';
  }

  private appendMessage(msg: ChatMessage): void {
    const userId = this.auth.userId();
    if (!userId) return;

    const isRelevant =
      (msg.senderId === userId && msg.receiverId === this.adminId) ||
      (msg.senderId === this.adminId && msg.receiverId === userId) ||
      (msg.isFromBot && msg.receiverId === userId);

    if (!isRelevant) return;

    if (this.isOpen()) {
      this.chat.markMessageRead(msg);
    }

    this.messages.update(list => {
      if (list.some(m => m.id === msg.id)) return list;
      return sortMessages([...list, msg]);
    });
    this.scheduleScrollToBottom();
  }

  private focusComposer(): void {
    requestAnimationFrame(() => this.composer?.nativeElement.focus());
  }

  private isMobileViewport(): boolean {
    return window.matchMedia('(max-width: 639px)').matches;
  }

  /** Mobile: khung chat toàn màn hình → khóa cuộn trang phía sau. */
  private setBodyLocked(locked: boolean): void {
    document.body.classList.toggle('chat-box-open', locked && this.isMobileViewport());
  }

  private scheduleScrollToBottom(): void {
    this.shouldScrollToBottom = true;
    requestAnimationFrame(() => this.scrollToBottomNow());
  }

  private scrollToBottomNow(): void {
    const el = this.messageList?.nativeElement;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }
}
