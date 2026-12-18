import { Injectable, signal } from '@angular/core';
import { PracticeKind } from '../models';

/** Bài tập cần mở sẵn (từ thông báo "giáo viên đã nhận xét"): chọn đúng bài + hiện kết quả lượt nộp. */
export interface PracticeFocus {
  courseId: string;
  kind: PracticeKind;
  exerciseId: string;
  submissionId: string;
}

/**
 * Cầu nối giữa thông báo / query URL của trang học và các tab luyện tập:
 * - `focus`: bài cần mở (learning-space đặt từ query practiceKind / exerciseId / submissionId).
 * - `reviewedTick`: tăng mỗi khi nhận thông báo giáo viên vừa đánh giá → tab đang mở tải lại danh sách lượt làm.
 */
@Injectable({ providedIn: 'root' })
export class PracticeFocusService {
  readonly focus = signal<PracticeFocus | null>(null);
  readonly reviewedTick = signal(0);

  open(focus: PracticeFocus): void {
    this.focus.set({ ...focus });
  }

  clear(): void {
    this.focus.set(null);
  }

  notifyReviewed(): void {
    this.reviewedTick.update(n => n + 1);
  }
}

/** Tab của trang học chứa loại bài tập (bài tập Kanji nằm trong tab Luyện Kanji). */
export function learningTabOfPractice(kind: PracticeKind): 'listening' | 'kanji' | 'reading' | 'grammar' {
  return kind === 'kanji-exercise' ? 'kanji' : kind;
}

export function isPracticeKind(value: unknown): value is PracticeKind {
  return value === 'listening' || value === 'reading' || value === 'grammar' || value === 'kanji-exercise';
}
