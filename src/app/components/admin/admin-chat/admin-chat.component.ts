import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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

  contacts = signal<ChatContact[]>([]);
  messages = signal<ChatMessage[]>([]);
  selectedUserId = signal<string | null>(null);
  selectedUsername = signal('');
  selectedOnline = signal(false);

  draft = '';
  private sub?: Subscription;
  private statusSub?: Subscription;
  private adminId = '';

  ngOnInit(): void {
    this.adminId = this.auth.userId() ?? '';
    this.sub = this.chat.messages$.subscribe(msg => this.handleIncoming(msg));
    this.statusSub = this.chat.onlineStatus$.subscribe(status => this.handleOnlineStatus(status));
    void this.init();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.statusSub?.unsubscribe();
  }

  private async init(): Promise<void> {
    await this.chat.connect();
    this.loadContacts();
  }

  loadContacts(): void {
    this.chat.getContacts().subscribe({
      next: contacts => this.contacts.set(contacts)
    });
  }

  selectUser(contact: ChatContact): void {
    this.selectedUserId.set(contact.userId);
    this.selectedUsername.set(contact.fullName ?? contact.username ?? contact.userId);
    this.selectedOnline.set(contact.isOnline);
    this.messages.set([]);

    this.chat.getHistory(contact.userId, this.adminId).subscribe({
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
      return [...list, msg];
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
