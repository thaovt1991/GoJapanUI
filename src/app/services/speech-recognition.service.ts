import { Injectable, computed, signal } from '@angular/core';

import {
  QUICK_LANGUAGE_CODES,
  SPEECH_LANGUAGES,
  SpeechRecognitionLike,
  TranscriptHistoryItem,
  getLanguageOption,
  getSpeechRecognitionConstructor,
} from '../models/speech-recognition.types';

const HISTORY_STORAGE_KEY = 'gojapan.speech-history';
const LANGUAGE_STORAGE_KEY = 'gojapan.speech-language';
const MAX_HISTORY_ITEMS = 30;

/**
 * Service nhận dạng giọng nói realtime.
 *
 * Công nghệ: Web Speech API của trình duyệt (`SpeechRecognition` /
 * `webkitSpeechRecognition`), không phải Whisper, Google Cloud Speech,
 * hay model tự train. Micro → trình duyệt gửi audio lên dịch vụ nhận dạng
 * (Chrome/Edge dùng Google) → trả transcript.
 */
@Injectable({ providedIn: 'root' })
export class SpeechRecognitionService {
  /** Instance Web Speech API đang chạy trên tab hiện tại. */
  private recognition: SpeechRecognitionLike | null = null;
  /** true khi user bấm Start: API tự `onend` thì ta start lại để nghe liên tục. */
  private shouldKeepListening = false;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;

  readonly languages = SPEECH_LANGUAGES;
  readonly quickLanguages = SPEECH_LANGUAGES.filter((item) =>
    QUICK_LANGUAGE_CODES.includes(item.code as (typeof QUICK_LANGUAGE_CODES)[number]),
  );
  /** Trình duyệt có Web Speech API hay không (Chrome/Edge: có). */
  readonly isSupported = signal(!!getSpeechRecognitionConstructor());
  readonly isListening = signal(false);
  /** BCP-47 code gửi vào `recognition.lang`, ví dụ vi-VN, ja-JP. */
  readonly language = signal(this.readLanguage());
  readonly errorMessage = signal<string | null>(null);
  /** Câu đã chốt (isFinal = true). */
  readonly finalText = signal('');
  /** Câu đang nghe, còn thay đổi từng giây (isFinal = false). */
  readonly interimText = signal('');
  readonly lastConfidence = signal<number | null>(null);
  readonly copied = signal(false);
  readonly history = signal<TranscriptHistoryItem[]>(this.readHistory());

  readonly languageOption = computed(
    () => getLanguageOption(this.language()) ?? this.languages[0],
  );
  readonly languageLabel = computed(() => this.languageOption().label);
  readonly punctuations = computed(() => this.languageOption().punctuations);
  readonly isJapanese = computed(() => this.language().startsWith('ja'));

  readonly hasTranscript = computed(
    () => this.finalText().trim().length > 0 || this.interimText().trim().length > 0,
  );

  /** Bắt đầu thu micro và gửi audio sang Web Speech API. */
  start(): void {
    if (!this.isSupported()) {
      this.errorMessage.set('Trình duyệt không hỗ trợ nhận dạng tiếng nói. Hãy dùng Chrome hoặc Edge.');
      return;
    }

    this.errorMessage.set(null);
    this.interimText.set('');
    this.shouldKeepListening = true;
    this.ensureRecognition();

    try {
      this.recognition?.start();
    } catch {
      // Chrome throws if recognition is already running.
    }
  }

  stop(): void {
    this.shouldKeepListening = false;
    this.clearRestartTimer();
    this.recognition?.stop();
    this.isListening.set(false);
  }

  toggle(): void {
    if (this.isListening()) {
      this.stop();
      return;
    }

    this.start();
  }

  setLanguage(code: string): void {
    if (this.language() === code) {
      return;
    }

    this.language.set(code);
    this.persistLanguage(code);

    if (!this.isListening()) {
      return;
    }

    this.stop();
    this.start();
  }

  appendPunctuation(mark: string): void {
    const current = this.finalText().trimEnd();
    if (!current) {
      return;
    }

    const suffix = this.languageOption().usesSpaces ? ' ' : '';
    this.finalText.set(`${current}${mark}${suffix}`);
  }

  /** Thêm dấu cách vào cuối bản ghi. */
  appendSpace(): void {
    const current = this.finalText();
    if (!current.trim() || current.endsWith(' ')) {
      return;
    }

    this.finalText.set(`${current} `);
  }

  /** Thêm dấu xuống dòng vào cuối bản ghi (bỏ dấu cách thừa ở cuối dòng trước). */
  appendNewline(): void {
    const current = this.finalText();
    if (!current.trim()) {
      return;
    }

    this.finalText.set(`${current.replace(/[ \t]+$/, '')}\n`);
  }

  clearTranscript(): void {
    this.finalText.set('');
    this.interimText.set('');
    this.lastConfidence.set(null);
    this.errorMessage.set(null);
  }

  saveToHistory(): void {
    const text = this.finalText().trim();
    if (!text) {
      return;
    }

    const item: TranscriptHistoryItem = {
      id: crypto.randomUUID(),
      text,
      language: this.language(),
      createdAt: Date.now(),
    };

    this.history.update((items) => [item, ...items].slice(0, MAX_HISTORY_ITEMS));
    this.persistHistory();
  }

  restoreHistoryItem(id: string): void {
    const item = this.history().find((entry) => entry.id === id);
    if (!item) {
      return;
    }

    this.finalText.set(item.text);
    this.interimText.set('');
    this.setLanguage(item.language);
  }

  removeHistoryItem(id: string): void {
    this.history.update((items) => items.filter((item) => item.id !== id));
    this.persistHistory();
  }

  clearHistory(): void {
    this.history.set([]);
    this.persistHistory();
  }

  async copyTranscript(): Promise<void> {
    const text = this.finalText().trim();
    if (!text) {
      return;
    }

    await navigator.clipboard.writeText(text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1800);
  }

  downloadTranscript(): void {
    const text = this.finalText().trim();
    if (!text) {
      return;
    }

    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ban-ghi-${stamp}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** Tạo / cấu hình instance `webkitSpeechRecognition` một lần, gắn event handlers. */
  private ensureRecognition(): void {
    if (this.recognition) {
      this.recognition.lang = this.language();
      return;
    }

    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      this.isSupported.set(false);
      return;
    }

    const recognition = new Ctor();
    recognition.continuous = true; // nghe liên tục, không dừng sau 1 câu
    recognition.interimResults = true; // hiện chữ đang đoán (chưa chốt)
    recognition.maxAlternatives = 1; // chỉ lấy 1 bản transcript tốt nhất
    recognition.lang = this.language(); // BCP-47: vi-VN, ja-JP, en-US, ...

    recognition.onstart = () => {
      this.isListening.set(true);
      this.errorMessage.set(null);
    };

    // Mỗi lần engine nhận được cụm từ: final = đã chốt, interim = đang đoán.
    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      let confidence: number | null = null;

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const alternative = result[0];
        if (!alternative) {
          continue;
        }

        if (result.isFinal) {
          finalChunk += alternative.transcript;
          confidence = alternative.confidence;
        } else {
          interimChunk += alternative.transcript;
        }
      }

      if (finalChunk) {
        this.finalText.update((current) => this.mergeTranscript(current, finalChunk));
        this.lastConfidence.set(confidence);
      }

      this.interimText.set(interimChunk);
    };

    recognition.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }

      this.shouldKeepListening = false;
      this.errorMessage.set(this.mapError(event.error));
    };

    // Chrome tự dừng session sau một lúc; nếu user vẫn muốn nghe thì start lại.
    recognition.onend = () => {
      this.isListening.set(false);
      this.interimText.set('');

      if (!this.shouldKeepListening) {
        return;
      }

      this.clearRestartTimer();
      this.restartTimer = setTimeout(() => {
        if (!this.shouldKeepListening) {
          return;
        }

        try {
          recognition.start();
        } catch {
          this.shouldKeepListening = false;
        }
      }, 180);
    };

    this.recognition = recognition;
  }

  private mergeTranscript(current: string, incoming: string): string {
    const option = this.languageOption();
    const next = option.usesSpaces ? incoming.trim() : incoming.replace(/\s+/g, '').trim();
    if (!next) {
      return current;
    }

    if (!current.trim()) {
      const prepared = option.usesSpaces ? this.capitalize(next) : next;
      return prepared + (option.usesSpaces && this.endsWithSentence(next) ? ' ' : '');
    }

    if (!option.usesSpaces) {
      // Không trimEnd: giữ lại dấu cách / xuống dòng người dùng đã thêm.
      return `${current}${next}`;
    }

    const separator = current.endsWith(' ') || current.endsWith('\n') ? '' : ' ';
    return `${current}${separator}${next} `;
  }

  private capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  private endsWithSentence(value: string): boolean {
    return /[.!?…。？！]$/.test(value.trim());
  }

  private mapError(code: string): string {
    switch (code) {
      case 'not-allowed':
        return 'Trình duyệt đã chặn micro. Hãy cho phép quyền microphone rồi thử lại.';
      case 'audio-capture':
        return 'Không tìm thấy micro. Kiểm tra thiết bị thu âm rồi thử lại.';
      case 'network':
        return 'Nhận dạng cần kết nối mạng (Chrome/Edge dùng dịch vụ nhận dạng trực tuyến).';
      case 'language-not-supported':
        return 'Ngôn ngữ này chưa được trình duyệt hỗ trợ.';
      case 'service-not-allowed':
        return 'Dịch vụ nhận dạng không khả dụng trên trình duyệt hiện tại.';
      default:
        return `Không nhận dạng được giọng nói (${code}).`;
    }
  }

  private readHistory(): TranscriptHistoryItem[] {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) {
        return [];
      }

      const parsed = JSON.parse(raw) as TranscriptHistoryItem[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private readLanguage(): string {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved && getLanguageOption(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors (private mode, tests without a full storage API).
    }

    return 'ja-JP';
  }

  private persistLanguage(code: string): void {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  }

  private persistHistory(): void {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(this.history()));
  }

  private clearRestartTimer(): void {
    if (!this.restartTimer) {
      return;
    }

    clearTimeout(this.restartTimer);
    this.restartTimer = null;
  }
}
