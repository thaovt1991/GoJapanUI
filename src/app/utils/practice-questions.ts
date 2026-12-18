import { ListeningQuestion, UpsertListeningQuestionRequest } from '../models';
import { QuizImportResult } from './quiz-import-parser';

/**
 * Form câu trắc nghiệm tự luyện (đọc hiểu, ngữ pháp) — dùng với app-practice-question-editor.
 * Cùng quy tắc với BE (PracticeService.ValidateQuestions).
 */

export const MAX_PRACTICE_OPTIONS = 6;
/** Khớp BE: PracticeService.MaxQuestions */
export const MAX_PRACTICE_QUESTIONS = 100;
/** Thời gian làm bài tập tối đa (phút) — khớp BE: PracticeKinds.MaxTimeLimitMinutes */
export const MAX_PRACTICE_TIME_LIMIT = 300;

/** Kiểm tra ô "Thời gian làm bài (phút)": số nguyên 0..MAX (0 = không giới hạn) */
export function validatePracticeTimeLimit(value: unknown): string | null {
  const n = Number(value);
  if (value === null || value === '' || !Number.isInteger(n) || n < 0 || n > MAX_PRACTICE_TIME_LIMIT) {
    return `Nhập số phút từ 0 đến ${MAX_PRACTICE_TIME_LIMIT} (0 = không giới hạn).`;
  }
  return null;
}

export interface PracticeOptionForm {
  optionId: string | null;
  text: string;
}

export interface PracticeQuestionForm {
  questionId: string | null;
  content: string;
  options: PracticeOptionForm[];
  correctIndex: number;
  explanation: string;
}

export function emptyPracticeQuestion(): PracticeQuestionForm {
  return {
    questionId: null,
    content: '',
    options: [{ optionId: null, text: '' }, { optionId: null, text: '' }, { optionId: null, text: '' }],
    correctIndex: 0,
    explanation: ''
  };
}

export function practiceQuestionsToForm(questions: readonly ListeningQuestion[]): PracticeQuestionForm[] {
  return questions.map(q => ({
    questionId: q.questionId,
    content: q.content,
    options: q.options.map(o => ({ optionId: o.optionId, text: o.text })),
    correctIndex: Math.max(0, q.options.findIndex(o => o.optionId === q.correctOptionId)),
    explanation: q.explanation
  }));
}

export function practiceQuestionHasContent(q: PracticeQuestionForm): boolean {
  return !!(q.content.trim() || q.explanation.trim() || q.options.some(o => o.text.trim()));
}

/** Ghi lỗi vào `errors` theo khóa q{i}.content, q{i}.options, q{i}.correct */
export function validatePracticeQuestions(questions: readonly PracticeQuestionForm[], errors: Record<string, string>): void {
  questions.forEach((q, i) => {
    if (!q.content.trim()) errors[`q${i}.content`] = 'Chưa nhập nội dung câu hỏi.';
    const filled = q.options.filter(o => o.text.trim()).length;
    if (filled < 2) errors[`q${i}.options`] = 'Cần ít nhất 2 đáp án có nội dung.';
    else if (!q.options[q.correctIndex]?.text.trim()) errors[`q${i}.correct`] = 'Đáp án đúng đang để trống: chọn lại nút tròn ở một đáp án có nội dung.';
  });
}

/** Bỏ đáp án trống nhưng giữ đúng vị trí đáp án đúng */
export function practiceQuestionsToRequest(questions: readonly PracticeQuestionForm[]): UpsertListeningQuestionRequest[] {
  return questions.map(q => {
    const kept = q.options.map((o, i) => ({ o, i })).filter(x => x.o.text.trim());
    return {
      questionId: q.questionId,
      content: q.content.trim(),
      options: kept.map(x => ({ optionId: x.o.optionId, text: x.o.text.trim() })),
      correctOptionIndex: kept.findIndex(x => x.i === q.correctIndex),
      explanation: q.explanation.trim()
    };
  });
}

// ── Nhập câu hỏi từ file ──

/** Một câu đọc từ file, đã lọc phần không dùng — hiển thị ở popup xem trước. */
export interface PracticeImportItem {
  content: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  warnings: string[];
}

export interface PracticeImportPreview {
  fileName: string;
  items: PracticeImportItem[];
  /** Cảnh báo chung (file, số câu viết bị bỏ...) */
  warnings: string[];
}

/**
 * Chuyển kết quả đọc file (dùng chung với bài kiểm tra) sang câu trắc nghiệm tự luyện.
 * Bỏ câu viết (không có lựa chọn); đoạn văn, điểm, audio đi kèm không dùng → cảnh báo.
 */
export function toPracticeImportPreview(fileName: string, result: QuizImportResult): PracticeImportPreview {
  const warnings = [...result.warnings];
  const items: PracticeImportItem[] = [];
  let skippedWriting = 0;
  let withPassage = 0;
  let withAudio = 0;

  for (const q of result.questions) {
    if (q.isWriting || q.options.length === 0) {
      skippedWriting++;
      continue;
    }
    if (q.passage) withPassage++;
    if (q.audioUrl) withAudio++;
    const extra: string[] = [];
    if (q.points !== 1) extra.push('Bỏ qua điểm (bài tự luyện không tính điểm).');
    items.push({
      content: q.content,
      options: q.options,
      correctIndex: q.correctIndex ?? 0,
      explanation: q.explanation ?? '',
      warnings: [...q.warnings, ...extra]
    });
  }

  if (skippedWriting > 0) {
    warnings.push(`Bỏ qua ${skippedWriting} câu không có lựa chọn A/B/C/D (chỉ hỗ trợ trắc nghiệm).`);
  }
  if (withPassage > 0) {
    warnings.push(`Bỏ qua đoạn văn đi kèm ${withPassage} câu. Nếu cần, hãy dán đoạn văn vào ô nội dung bài.`);
  }
  if (withAudio > 0) {
    warnings.push(`Bỏ qua link Audio của ${withAudio} câu (dùng mục Luyện nghe cho câu nghe).`);
  }

  return { fileName, items, warnings };
}

export function importItemsToForm(items: readonly PracticeImportItem[]): PracticeQuestionForm[] {
  return items.map(x => ({
    questionId: null,
    content: x.content,
    options: x.options.map(text => ({ optionId: null, text })),
    correctIndex: x.correctIndex,
    explanation: x.explanation
  }));
}
