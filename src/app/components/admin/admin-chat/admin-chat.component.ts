import { AfterViewChecked, Component, computed, DestroyRef, ElementRef, inject, OnDestroy, OnInit, signal, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { AdminUserService } from '../../../services/admin-user.service';
import { ChatService } from '../../../services/chat.service';
import { ToastService } from '../../../services/toast.service';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { ChatContact, ChatMessage, StudentSummary, UserOnlineStatus } from '../../../models';
import { Subscription } from 'rxjs';
import { DatePipe } from '@angular/common';
import {
  avatarColor,
  buildChatRows,
  ChatRow,
  initials,
  messageTime,
  relativeTime,
  sortMessages
} from '../../shared/chat-ui/chat-ui.utils';

const HIDDEN_CONTACTS_KEY = 'gojapan_admin_chat_hidden';

/** Tin cuối cùng của một cuộc chat (chỉ biết được trong phiên đang mở trang). */
interface ContactPreview {
  text: string;
  fromAdmin: boolean;
  at: number;
}

@Component({
  selector: 'app-admin-chat',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './admin-chat.component.html',
  styleUrls: ['../../shared/chat-ui/chat-ui.css', './admin-chat.component.css']
})
export class AdminChatComponent implements OnInit, OnDestroy, AfterViewChecked {
  private readonly auth = inject(AuthService);
  private readonly chat = inject(ChatService);
  private readonly adminUsers = inject(AdminUserService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  @ViewChild('messageList') private messageList?: ElementRef<HTMLDivElement>;
  @ViewChild('composer') private composer?: ElementRef<HTMLTextAreaElement>;

  isMobile = signal(false);
  historyLoading = signal(false);
  /** Số tin chưa đọc theo userId (tính từ lúc mở trang). */
  unreadByUser = signal<Record<string, number>>({});
  /** Tin cuối theo userId (tính từ lúc mở trang / tải lịch sử). */
  previewByUser = signal<Record<string, ContactPreview>>({});

  /** Học viên đã có tin nhắn với Admin (từ API). */
  apiContacts = signal<ChatContact[]>([]);
  /** Học viên Admin chọn thủ công (chưa hoặc chưa có trong danh sách đang chat). */
  sessionContacts = signal<ChatContact[]>([]);
  /** userId ẩn khỏi sidebar (chỉ UI, không xóa tin nhắn). */
  hiddenContactIds = signal<Set<string>>(new Set());

  listSearch = signal('');
  messages = signal<ChatMessage[]>([]);
  selectedUserId = signal<string | null>(null);
  selectedUsername = signal('');
  selectedOnline = signal(false);

  showPicker = signal(false);
  pickerSearch = '';
  pickerLoading = signal(false);
  pickerStudents = signal<StudentSummary[]>([]);
  pickerPage = signal(1);
  pickerTotalCount = signal(0);
  readonly pickerPageSize = 8;

  /** Danh sách đang chat hiển thị trên sidebar. */
  readonly displayContacts = computed(() => {
    const hidden = this.hiddenContactIds();
    const merged = this.mergeContacts(this.apiContacts(), this.sessionContacts());
    const q = this.listSearch().trim().toLowerCase();
    // Đọc preview để danh sách sắp xếp lại khi có tin mới trong phiên
    this.previewByUser();

    return merged
      .filter(c => !hidden.has(c.userId))
      .filter(c => {
        if (!q) return true;
        const name = (c.fullName ?? c.username ?? c.userId).toLowerCase();
        const username = (c.username ?? '').toLowerCase();
        return name.includes(q) || username.includes(q);
      })
      .sort((a, b) => this.contactLastTime(b) - this.contactLastTime(a));
  });

  /** Contact đang mở (để lấy username, trạng thái cho thanh tiêu đề). */
  readonly selectedContact = computed(() => {
    const id = this.selectedUserId();
    if (!id) return null;
    return this.mergeContacts(this.apiContacts(), this.sessionContacts()).find(c => c.userId === id) ?? null;
  });

  /** Tin nhắn đã gom nhóm theo ngày và theo người gửi liên tiếp. */
  readonly chatRows = computed<ChatRow[]>(() =>
    buildChatRows(this.messages(), msg => msg.senderId === this.adminId)
  );

  // Hàm hiển thị dùng chung với khung chat học viên
  readonly initials = initials;
  readonly avatarColor = avatarColor;
  readonly relativeTime = relativeTime;

  readonly pickerTotalPages = computed(() =>
    Math.max(1, Math.ceil(this.pickerTotalCount() / this.pickerPageSize))
  );

  /** Mobile: đang xem khung chat (ẩn danh sách bên trái). */
  readonly showMobileChatPanel = computed(() => this.isMobile() && !!this.selectedUserId());

  draft = '';
  private sub?: Subscription;
  private statusSub?: Subscription;
  private targetSub?: Subscription;
  private querySub?: Subscription;
  private adminId = '';
  private shouldScrollToBottom = false;

  private pendingUserId: string | null = null;
  private pendingUserName: string | null = null;

  ngOnInit(): void {
    this.adminId = this.auth.userId() ?? '';
    this.hiddenContactIds.set(this.loadHiddenIds());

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
    this.bindMobileBreakpoint();
  }

  ngAfterViewChecked(): void {
    if (!this.shouldScrollToBottom) return;
    this.shouldScrollToBottom = false;
    this.scrollToBottomNow();
  }

  private bindMobileBreakpoint(): void {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => this.isMobile.set(mq.matches);
    update();
    mq.addEventListener('change', update);
    this.destroyRef.onDestroy(() => mq.removeEventListener('change', update));
  }

  backToContactList(): void {
    this.historyLoading.set(false);
    this.selectedUserId.set(null);
    this.selectedUsername.set('');
    this.selectedOnline.set(false);
    this.messages.set([]);
    this.chat.setAdminSelectedUserId(null);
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
        this.apiContacts.set(contacts);
        this.sessionContacts.update(sessions =>
          sessions.filter(s => !contacts.some(c => c.userId === s.userId))
        );
        this.applyPendingSelection();
      }
    });
  }

  openPicker(): void {
    this.showPicker.set(true);
    this.pickerSearch = '';
    this.pickerPage.set(1);
    this.loadPickerStudents();
  }

  closePicker(): void {
    this.showPicker.set(false);
  }

  searchPicker(): void {
    this.pickerPage.set(1);
    this.loadPickerStudents();
  }

  pickerGoToPage(page: number): void {
    if (page < 1 || page > this.pickerTotalPages()) return;
    this.pickerPage.set(page);
    this.loadPickerStudents();
  }

  private loadPickerStudents(): void {
    this.pickerLoading.set(true);
    this.adminUsers.getStudents({
      pageNumber: this.pickerPage(),
      pageSize: this.pickerPageSize,
      searchTerm: this.pickerSearch.trim() || undefined
    }).subscribe({
      next: result => {
        this.pickerStudents.set(result.items);
        this.pickerTotalCount.set(result.totalCount);
        this.pickerLoading.set(false);
      },
      error: () => {
        this.toast.error('Không thể tải danh sách học viên.');
        this.pickerLoading.set(false);
      }
    });
  }

  pickStudent(student: StudentSummary): void {
    this.unhideContact(student.id);
    const contact: ChatContact = {
      userId: student.id,
      username: student.username,
      fullName: student.fullName,
      isOnline: student.isOnline
    };
    this.addSessionContact(contact);
    this.closePicker();
    this.selectUser(contact);
  }

  async removeFromChatList(userId: string, event: Event): Promise<void> {
    event.stopPropagation();
    const ok = await this.confirmDialog.confirm({
      title: 'Ẩn học viên khỏi danh sách chat',
      message: 'Tin nhắn vẫn được lưu, có thể chọn lại học viên này sau.',
      confirmText: 'Ẩn'
    });
    if (!ok) return;

    this.hiddenContactIds.update(set => {
      const next = new Set(set);
      next.add(userId);
      this.saveHiddenIds(next);
      return next;
    });
    this.sessionContacts.update(list => list.filter(c => c.userId !== userId));

    if (this.selectedUserId() === userId) {
      this.selectedUserId.set(null);
      this.selectedUsername.set('');
      this.selectedOnline.set(false);
      this.messages.set([]);
      this.chat.setAdminSelectedUserId(null);
    }
  }

  private applyPendingSelection(): void {
    if (!this.pendingUserId) return;

    const userId = this.pendingUserId;
    const userName = this.pendingUserName ?? 'Học viên';
    this.pendingUserId = null;
    this.pendingUserName = null;

    this.unhideContact(userId);

    const contact = this.mergeContacts(this.apiContacts(), this.sessionContacts())
      .find(c => c.userId === userId);

    if (contact) {
      this.selectUser(contact);
    } else {
      this.addSessionContact({
        userId,
        fullName: userName,
        isOnline: false
      });
      this.selectStudentById(userId, userName);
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
    const contact = this.mergeContacts(this.apiContacts(), this.sessionContacts())
      .find(c => c.userId === userId);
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
    this.clearUnreadFor(userId);
    this.historyLoading.set(true);
    this.scheduleScrollToBottom();

    this.chat.getHistory(userId, this.adminId).subscribe({
      next: history => {
        // Bỏ qua nếu admin đã chuyển sang cuộc chat khác trong lúc chờ
        if (this.selectedUserId() !== userId) return;
        const sorted = sortMessages(history);
        this.messages.set(sorted);
        const lastMsg = sorted[sorted.length - 1];
        if (lastMsg) this.setPreview(userId, lastMsg);
        this.historyLoading.set(false);
        this.scheduleScrollToBottom();
        if (!this.isMobile()) this.focusComposer();
      },
      error: () => {
        if (this.selectedUserId() === userId) this.historyLoading.set(false);
      }
    });
  }

  async send(): Promise<void> {
    const userId = this.selectedUserId();
    const content = this.draft.trim();
    if (!userId || !content) return;

    this.draft = '';
    this.resizeComposer();
    try {
      await this.chat.sendMessage(userId, content);
      this.loadContacts();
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

  /** Ô nhập tự cao theo nội dung (tối đa ~6 dòng). */
  resizeComposer(): void {
    const el = this.composer?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  private focusComposer(): void {
    requestAnimationFrame(() => this.composer?.nativeElement.focus());
  }

  private handleOnlineStatus(status: UserOnlineStatus): void {
    const patch = (list: ChatContact[]) =>
      list.map(c => c.userId === status.userId ? { ...c, isOnline: status.isOnline } : c);

    this.apiContacts.update(patch);
    this.sessionContacts.update(patch);

    if (this.selectedUserId() === status.userId) {
      this.selectedOnline.set(status.isOnline);
    }
  }

  private handleIncoming(msg: ChatMessage): void {
    const peerId =
      msg.senderId === this.adminId ? msg.receiverId :
      msg.receiverId === this.adminId ? msg.senderId : null;

    if (peerId && peerId !== 'BOT_SYSTEM') {
      this.unhideContact(peerId);
      this.setPreview(peerId, msg);
      // Tin học viên gửi tới, không phải cuộc chat đang mở → tăng số chưa đọc
      if (msg.senderId === peerId && peerId !== this.selectedUserId()) {
        this.unreadByUser.update(map => ({ ...map, [peerId]: (map[peerId] ?? 0) + 1 }));
      }
    }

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
      return sortMessages([...list, msg]);
    });
    this.scheduleScrollToBottom();
    this.loadContacts();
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

  private mergeContacts(api: ChatContact[], sessions: ChatContact[]): ChatContact[] {
    const map = new Map<string, ChatContact>();
    for (const c of api) map.set(c.userId, c);
    for (const c of sessions) {
      if (!map.has(c.userId)) map.set(c.userId, c);
    }
    return [...map.values()];
  }

  private addSessionContact(contact: ChatContact): void {
    this.sessionContacts.update(list => {
      if (list.some(c => c.userId === contact.userId)) return list;
      return [contact, ...list];
    });
  }

  private unhideContact(userId: string): void {
    this.hiddenContactIds.update(set => {
      if (!set.has(userId)) return set;
      const next = new Set(set);
      next.delete(userId);
      this.saveHiddenIds(next);
      return next;
    });
  }

  private loadHiddenIds(): Set<string> {
    try {
      const raw = localStorage.getItem(`${HIDDEN_CONTACTS_KEY}_${this.adminId}`);
      if (!raw) return new Set();
      const ids = JSON.parse(raw) as string[];
      return new Set(ids);
    } catch {
      return new Set();
    }
  }

  private saveHiddenIds(ids: Set<string>): void {
    localStorage.setItem(
      `${HIDDEN_CONTACTS_KEY}_${this.adminId}`,
      JSON.stringify([...ids])
    );
  }

  // ── Hiển thị ──

  senderLabel(msg: ChatMessage): string {
    if (msg.isFromBot) return '🤖 Bot hệ thống';
    if (msg.senderId === this.adminId) return 'Bạn';
    return this.selectedUsername() || 'Học viên';
  }

  contactName(contact: ChatContact): string {
    return contact.fullName || contact.username || contact.userId;
  }

  unreadCount(userId: string): number {
    return this.unreadByUser()[userId] ?? 0;
  }

  preview(userId: string): ContactPreview | null {
    return this.previewByUser()[userId] ?? null;
  }

  private contactLastTime(contact: ChatContact): number {
    const api = contact.lastMessageAt ? new Date(contact.lastMessageAt).getTime() : 0;
    const local = this.previewByUser()[contact.userId]?.at ?? 0;
    return Math.max(Number.isFinite(api) ? api : 0, local);
  }

  private setPreview(userId: string, msg: ChatMessage): void {
    const at = messageTime(msg) || Date.now();
    const current = this.previewByUser()[userId];
    if (current && current.at > at) return;
    this.previewByUser.update(map => ({
      ...map,
      [userId]: { text: msg.content, fromAdmin: msg.senderId === this.adminId, at }
    }));
  }

  private clearUnreadFor(userId: string): void {
    if (!this.unreadByUser()[userId]) return;
    this.unreadByUser.update(map => {
      const next = { ...map };
      delete next[userId];
      return next;
    });
  }
}
