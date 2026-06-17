import { AfterViewChecked, Component, computed, ElementRef, inject, OnDestroy, OnInit, signal, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { ChatService } from '../../services/chat.service';
import { ChatMessage } from '../../models';
import { Subscription } from 'rxjs';
import { DatePipe } from '@angular/common';

@Component({
  selector: 'app-chat-box',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './chat-box.component.html',
  styleUrls: ['./chat-box.component.css']
})
export class ChatBoxComponent implements OnInit, OnDestroy, AfterViewChecked {
  readonly auth = inject(AuthService);
  readonly chat = inject(ChatService);
  @ViewChild('messageList') private messageList?: ElementRef<HTMLDivElement>;

  isOpen = signal(false);
  loading = signal(false);
  connected = signal(false);
  messages = signal<ChatMessage[]>([]);
  /** Chỉ hiện chấm đỏ khi khung chat đóng VÀ có tin mới thật sự chưa đọc. */
  readonly showUnreadBadge = computed(() => !this.isOpen() && this.chat.hasUnread());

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
  }

  async openChat(): Promise<void> {
    this.isOpen.set(true);
    this.chat.setChatOpen(true);
    this.loading.set(true);
    this.scheduleScrollToBottom();

    try {
      const { adminId } = await new Promise<{ adminId: string }>((resolve, reject) => {
        this.chat.getAdminId().subscribe({ next: resolve, error: reject });
      });
      this.adminId = adminId;

      await this.chat.connect();
      this.connected.set(true);

      const userId = this.auth.userId()!;
      this.chat.getHistory(userId, adminId).subscribe({
        next: history => {
          this.messages.set(this.sortMessages(history));
          this.chat.markHistoryAsRead(history);
          this.loading.set(false);
          this.scheduleScrollToBottom();
        },
        error: () => this.loading.set(false)
      });
    } catch {
      this.loading.set(false);
      this.connected.set(false);
    }
  }

  closeChat(): void {
    this.isOpen.set(false);
    this.chat.setChatOpen(false);
  }

  async send(): Promise<void> {
    const content = this.draft.trim();
    if (!content || !this.adminId) return;

    this.draft = '';
    try {
      await this.chat.sendMessage(this.adminId, content);
    } catch {
      this.draft = content;
    }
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
      return this.sortMessages([...list, msg]);
    });
    this.scheduleScrollToBottom();
  }

  private sortMessages(messages: ChatMessage[]): ChatMessage[] {
    return [...messages].sort((a, b) => this.messageTime(a) - this.messageTime(b));
  }

  private messageTime(message: ChatMessage): number {
    const time = new Date(message.timestamp).getTime();
    return Number.isFinite(time) ? time : 0;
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

  bubbleClass(msg: ChatMessage): string {
    const userId = this.auth.userId();
    if (msg.isFromBot) return 'ml-0 mr-4 sm:mr-8 rounded-xl bg-amber-50 p-3 text-amber-900';
    if (msg.senderId === userId) return 'ml-4 sm:ml-8 mr-0 rounded-xl bg-primary-600 p-3 text-white';
    return 'ml-0 mr-4 sm:mr-8 rounded-xl bg-white p-3 text-slate-800 shadow-sm';
  }

  senderLabel(msg: ChatMessage): string {
    const userId = this.auth.userId();
    if (msg.isFromBot) return '🤖 Bot Hệ thống';
    if (msg.senderId === userId) return 'Bạn';
    return '👨‍💼 Admin';
  }
}
