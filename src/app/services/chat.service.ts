import { Injectable, inject, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import * as signalR from '@microsoft/signalr';
import { Subject, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { ChatContact, ChatMessage, UserOnlineStatus } from '../models';

@Injectable({ providedIn: 'root' })
export class ChatService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = environment.apiUrl;
  private readonly hubUrl = environment.hubUrl;

  private connection: signalR.HubConnection | null = null;
  private readonly messageSubject = new Subject<ChatMessage>();
  private readonly onlineStatusSubject = new Subject<UserOnlineStatus>();
  readonly messages$ = this.messageSubject.asObservable();
  readonly onlineStatus$ = this.onlineStatusSubject.asObservable();

  ngOnDestroy(): void {
    void this.disconnect();
  }

  async connect(): Promise<void> {
    if (this.connection?.state === signalR.HubConnectionState.Connected) return;

    if (this.connection) {
      await this.connection.stop();
    }

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(this.hubUrl, {
        accessTokenFactory: () => this.auth.token() ?? ''
      })
      .withAutomaticReconnect()
      .build();

    this.connection.on('ReceiveMessage', (message: ChatMessage) => {
      this.messageSubject.next(message);
    });

    this.connection.on('UserOnlineStatusChanged', (status: UserOnlineStatus) => {
      this.onlineStatusSubject.next(status);
    });

    await this.connection.start();
  }

  async disconnect(): Promise<void> {
    if (this.connection) {
      await this.connection.stop();
      this.connection = null;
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
