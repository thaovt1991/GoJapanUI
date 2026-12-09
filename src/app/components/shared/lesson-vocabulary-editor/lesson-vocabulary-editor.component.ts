import { Component, Input, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LessonVocabulary } from '../../../models';
import { ConfirmDialogService } from '../../../services/confirm-dialog.service';
import { SpeechService } from '../../../services/speech.service';
import { ToastService } from '../../../services/toast.service';

export type VocabularyFormGroup = FormGroup<{
  word: FormControl<string>;
  reading: FormControl<string>;
  meaning: FormControl<string>;
}>;

export function createVocabularyGroup(v?: Partial<LessonVocabulary>): VocabularyFormGroup {
  return new FormGroup({
    word: new FormControl(v?.word ?? '', { nonNullable: true, validators: Validators.required }),
    reading: new FormControl(v?.reading ?? '', { nonNullable: true }),
    meaning: new FormControl(v?.meaning ?? '', { nonNullable: true })
  });
}

export function createVocabularyArray(items?: LessonVocabulary[] | null): FormArray<VocabularyFormGroup> {
  return new FormArray((items ?? []).map(v => createVocabularyGroup(v)));
}

/**
 * Tách danh sách dán vào: mỗi dòng "Từ | Cách đọc | Nghĩa".
 * Chấp nhận dấu | , ｜ (toàn góc) hoặc Tab (copy từ Excel). Bỏ dòng trống và dòng tiêu đề.
 */
export function parseVocabularyText(text: string): LessonVocabulary[] {
  return text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => line.split(/\t|\||｜/).map(p => p.trim()))
    .filter(parts => parts[0] && !/^(từ|từ vựng|word)$/i.test(parts[0]))
    .map(parts => ({
      word: parts[0],
      reading: parts[1] ?? '',
      // Nghĩa có thể chứa dấu | → ghép lại phần còn lại
      meaning: parts.slice(2).filter(Boolean).join(', ')
    }));
}

@Component({
  selector: 'app-lesson-vocabulary-editor',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './lesson-vocabulary-editor.component.html'
})
export class LessonVocabularyEditorComponent {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  readonly speech = inject(SpeechService);

  /** FormArray từ vựng của một bài học */
  @Input({ required: true }) items!: FormArray<VocabularyFormGroup>;
  /** Mã duy nhất để tạo id cho ô nhập (cuộn / focus) */
  @Input({ required: true }) idPrefix!: string;
  @Input() disabled = false;

  readonly expanded = signal(true);
  readonly pasteOpen = signal(false);
  readonly pasteText = signal('');

  add(): void {
    this.items.push(createVocabularyGroup());
    this.expanded.set(true);
    const index = this.items.length - 1;
    setTimeout(() => document.getElementById(`${this.idPrefix}-word-${index}`)?.focus());
  }

  async remove(index: number): Promise<void> {
    const word = this.items.at(index).controls.word.value.trim();
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa từ vựng',
      message: `Xóa từ ${word ? `"${word}"` : `số ${index + 1}`} khỏi bài học? Cách đọc và nghĩa đã nhập sẽ bị mất.`
    });
    if (!ok) return;
    this.items.removeAt(index);
  }

  async clearAll(): Promise<void> {
    if (this.items.length === 0) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Xóa tất cả từ vựng',
      message: `Xóa toàn bộ ${this.items.length} từ vựng của bài học này? Nội dung đã nhập sẽ bị mất.`,
      confirmText: 'Xóa tất cả'
    });
    if (!ok) return;
    this.items.clear();
  }

  applyPaste(): void {
    const parsed = parseVocabularyText(this.pasteText());
    if (parsed.length === 0) {
      this.toast.error('Không tìm thấy từ nào. Mỗi dòng nhập theo dạng: Từ | Cách đọc | Nghĩa');
      return;
    }
    parsed.forEach(v => this.items.push(createVocabularyGroup(v)));
    this.toast.success(`Đã thêm ${parsed.length} từ vựng.`);
    this.pasteText.set('');
    this.pasteOpen.set(false);
    this.expanded.set(true);
  }

  preview(index: number): void {
    const { word, reading } = this.items.at(index).getRawValue();
    this.speech.speak(reading.trim() || word, `${this.idPrefix}-${index}`);
  }
}
