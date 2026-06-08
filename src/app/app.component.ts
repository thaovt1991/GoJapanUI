import { Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { NavbarComponent } from './components/shared/navbar/navbar.component';
import { ToastComponent } from './components/shared/toast/toast.component';
import { NotificationListenerComponent } from './components/shared/notification-listener/notification-listener.component';
import { ChatBoxComponent } from './components/chat-box/chat-box.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavbarComponent, ToastComponent, ChatBoxComponent, NotificationListenerComponent],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent {
  private readonly router = inject(Router);
  showChatBox = signal(false);

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(e => {
        const path = e.urlAfterRedirects.split('?')[0];
        this.showChatBox.set(path === '/courses' || path === '/dashboard');
      });

    const initialPath = this.router.url.split('?')[0];
    this.showChatBox.set(initialPath === '/courses' || initialPath === '/dashboard');
  }
}
