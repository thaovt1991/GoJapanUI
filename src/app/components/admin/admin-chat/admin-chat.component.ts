import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { ChatService } from '../../../services/chat.service';
import { ChatContact, ChatMessage, UserOnlineStatus } from '../../../models';
import { Subscription } from 'rxjs';
import { DatePipe } from '@angular/common';

@Component({
  selector: 'app-admin-chat',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './admin-chat.component.html',
  styleUrls: ['./admin-chat.component.css']
})
export class AdminChatComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly chat = inject(ChatService);
  private readonly route = inject(ActivatedRoute);

  contacts = signal<ChatContact[]>([]);
  studentSearch = '';
  messages = signal<ChatMessage[]>([]);
  selectedUserId = signal<string | null>(null);
  selectedUsername = signal('');
  selectedOnline = signal(false);

  /** Danh sách học viên sau khi lọc tìm kiếm */
  readonly filteredContacts = computed(() => {
    const q = this.studentSearch.trim().toLowerCase();
    const list = this.contacts();
    if (!q) return list;
    return list.filter(c => {
      const name = (c.fullName ?? c.username ?? c.userId).toLowerCase();
      const username = (c.username ?? '').toLowerCase();
      return name.includes(q) || username.includes(q) || c.userId.toLowerCase().includes(q);
    });
  });

  draft = '';
  private sub?: Subscription;
  private statusSub?: Subscription;
  private targetSub?: Subscription;
  private querySub?: Subscription;
  private adminId = '';

  /** userId chờ chọn sau khi tải danh sách contacts (từ query param / toast). */
  private pendingUserId: string | null = null;
  private pendingUserName: string | null = null;

  ngOnInit(): void {
    this.adminId = this.auth.userId() ?? '';
    this.sub = this.chat.messages$.subscribe(msg => this.handleIncoming(msg));
    this.statusSub = this.chat.onlineStatus$.subscribe(status => this.handleOnlineStatus(status));

    this.querySub = this.route.queryParamMap.subscribe(params => {
      const userId = params.get('userId');
      if (userId) {
        this.pendingUserId = userId;
        this.pendingUserName = params.get('userName');
        this.applyPendingSelection();
      }
    });

    this.targetSub = this.chat.adminChatTarget$.subscribe(target => {
      this.pendingUserId = target.userId;
      this.pendingUserName = target.userName ?? null;
      this.applyPendingSelection();
    });

    void this.init();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.statusSub?.unsubscribe();
    this.targetSub?.unsubscribe();
    this.querySub?.unsubscribe();
    this.chat.setAdminSelectedUserId(null);
  }

  private async init(): Promise<void> {
    await this.chat.connect();
    this.loadContacts();
  }

  loadContacts(): void {
    this.chat.getContacts().subscribe({
      next: contacts => {
        this.contacts.set(contacts);
        this.applyPendingSelection();
      }
    });
  }

  /** Tự chọn học viên theo userId (từ toast "Xem ngay"). */
  private applyPendingSelection(): void {
    if (!this.pendingUserId) return;

    const userId = this.pendingUserId;
    const userName = this.pendingUserName;
    this.pendingUserId = null;
    this.pendingUserName = null;

    const contact = this.contacts().find(c => c.userId === userId);
    if (contact) {
      this.selectUser(contact);
    } else {
      this.selectStudentById(userId, userName ?? 'Học viên');
    }
  }

  selectUser(contact: ChatContact): void {
    this.openConversation(
      contact.userId,
      contact.fullName ?? contact.username ?? contact.userId,
      contact.isOnline
    );
  }

  selectStudentById(userId: string, displayName: string, isOnline = false): void {
    const contact = this.contacts().find(c => c.userId === userId);
    if (contact) {
      this.selectUser(contact);
    } else {
      this.openConversation(userId, displayName, isOnline);
    }
  }

  private openConversation(userId: string, displayName: string, isOnline: boolean): void {
    this.selectedUserId.set(userId);
    this.selectedUsername.set(displayName);
    this.selectedOnline.set(isOnline);
    this.chat.setAdminSelectedUserId(userId);
    this.messages.set([]);

    this.chat.getHistory(userId, this.adminId).subscribe({
      next: history => this.messages.set(history)
    });
  }

  async send(): Promise<void> {
    const userId = this.selectedUserId();
    const content = this.draft.trim();
    if (!userId || !content) return;

    this.draft = '';
    try {
      await this.chat.sendMessage(userId, content);
      this.loadContacts();
    } catch {
      this.draft = content;
    }
  }

  private handleOnlineStatus(status: UserOnlineStatus): void {
    this.contacts.update(list =>
      list.map(c => c.userId === status.userId ? { ...c, isOnline: status.isOnline } : c)
    );

    if (this.selectedUserId() === status.userId) {
      this.selectedOnline.set(status.isOnline);
    }
  }

  private handleIncoming(msg: ChatMessage): void {
    const selected = this.selectedUserId();
    if (!selected) {
      this.loadContacts();
      return;
    }

    const isRelevant =
      (msg.senderId === selected && msg.receiverId === this.adminId) ||
      (msg.senderId === this.adminId && msg.receiverId === selected);

    if (!isRelevant) {
      this.loadContacts();
      return;
    }

    this.messages.update(list => {
      if (list.some(m => m.id === msg.id)) return list;
      return [msg, ...list];
    });
  }

  bubbleClass(msg: ChatMessage): string {
    if (msg.isFromBot) return 'ml-0 mr-12 rounded-xl bg-amber-50 p-3 text-amber-900';
    if (msg.senderId === this.adminId) return 'ml-12 mr-0 rounded-xl bg-primary-600 p-3 text-white';
    return 'ml-0 mr-12 rounded-xl bg-white p-3 text-slate-800 shadow-sm';
  }

  senderLabel(msg: ChatMessage): string {
    if (msg.isFromBot) return '🤖 Bot';
    if (msg.senderId === this.adminId) return 'Admin (Bạn)';
    return '👤 Học viên';
  }
}
