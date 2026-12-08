import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';

import { SpeechRecognitionService } from '../../services/speech-recognition.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';

@Component({
  selector: 'app-speaking-practice',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './speaking-practice.component.html',
  styleUrls: ['./speaking-practice.component.css']
})
export class SpeakingPracticeComponent {
  protected readonly speech = inject(SpeechRecognitionService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.speech.stop());
  }

  protected confidencePercent(): string {
    const confidence = this.speech.lastConfidence();
    if (confidence === null || Number.isNaN(confidence)) {
      return '—';
    }
    return `${Math.round(confidence * 100)}%`;
  }

  protected async clearTranscript(): Promise<void> {
    if (this.speech.hasTranscript()) {
      const ok = await this.confirmDialog.confirm({
        title: 'Xóa bản ghi hiện tại',
        message: 'Xóa toàn bộ bản ghi hiện tại? Nội dung chưa lưu sẽ bị mất.'
      });
      if (!ok) return;
    }
    this.speech.clearTranscript();
  }

  protected async removeHistoryItem(id: string): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa bản ghi',
      message: 'Xóa bản ghi này khỏi lịch sử? Không thể khôi phục.'
    });
    if (!ok) return;
    this.speech.removeHistoryItem(id);
  }

  protected async clearHistory(): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa toàn bộ lịch sử',
      message: `Xóa toàn bộ ${this.speech.history().length} bản ghi trong lịch sử? Không thể khôi phục.`,
      confirmText: 'Xóa tất cả'
    });
    if (!ok) return;
    this.speech.clearHistory();
  }

  protected onLanguageChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.speech.setLanguage(select.value);
  }
}
