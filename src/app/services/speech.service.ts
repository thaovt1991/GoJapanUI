import { Injectable, inject, signal } from '@angular/core';
import { ToastService } from './toast.service';

/**
 * Đọc tiếng Nhật bằng Web Speech API của trình duyệt (speechSynthesis, giọng ja-JP).
 * Không cần file âm thanh; chất lượng giọng phụ thuộc máy / trình duyệt của người dùng.
 */
@Injectable({ providedIn: 'root' })
export class SpeechService {
  private readonly toast = inject(ToastService);

  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  /** Khóa của mục đang được đọc (để tô sáng icon), null = không đọc gì */
  readonly speakingKey = signal<string | null>(null);

  private japaneseVoice: SpeechSynthesisVoice | null = null;
  private warnedNoVoice = false;

  constructor() {
    if (!this.supported) return;
    this.pickVoice();
    // Chrome nạp danh sách giọng bất đồng bộ
    window.speechSynthesis.addEventListener?.('voiceschanged', () => this.pickVoice());
  }

  speak(text: string, key: string = text): void {
    const content = text.trim();
    if (!content) return;

    if (!this.supported) {
      this.toast.error('Trình duyệt không hỗ trợ đọc phát âm. Hãy dùng Chrome hoặc Edge.');
      return;
    }

    const synth = window.speechSynthesis;
    synth.cancel();

    if (!this.japaneseVoice) this.pickVoice();
    if (!this.japaneseVoice && !this.warnedNoVoice) {
      this.warnedNoVoice = true;
      this.toast.show('Máy chưa có giọng đọc tiếng Nhật, phát âm có thể không chính xác.', 'info');
    }

    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.85;
    if (this.japaneseVoice) utterance.voice = this.japaneseVoice;

    utterance.onstart = () => this.speakingKey.set(key);
    const clear = () => {
      if (this.speakingKey() === key) this.speakingKey.set(null);
    };
    utterance.onend = clear;
    utterance.onerror = clear;

    synth.speak(utterance);
  }

  stop(): void {
    if (this.supported) window.speechSynthesis.cancel();
    this.speakingKey.set(null);
  }

  private pickVoice(): void {
    const voices = window.speechSynthesis.getVoices();
    const ja = voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith('ja'));
    // Ưu tiên giọng online (Google / Microsoft Natural) vì tự nhiên hơn
    this.japaneseVoice =
      ja.find(v => /google|natural|online/i.test(v.name)) ?? ja[0] ?? null;
  }
}
