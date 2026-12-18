import { StudyArticleKind } from '../models';

/** Chữ hiển thị theo loại bài (Đọc hiểu / Ngữ pháp / Bài tập Kanji) — dùng chung cho trang quản lý, popup sửa và tab học viên. */
export interface StudyArticleKindInfo {
  /** Tên mục, vd "Đọc hiểu" */
  label: string;
  icon: string;
  /** Tên một bài (chữ thường), vd "bài đọc hiểu" */
  itemLabel: string;
  /** Route trang quản lý (Admin) */
  adminRoute: string;
  titlePlaceholder: string;
  descriptionPlaceholder: string;
  contentLabel: string;
  contentPlaceholder: string;
  /** Bắt buộc nhập nội dung (bài tập Kanji: nội dung chỉ là hướng dẫn, không bắt buộc) */
  contentRequired: boolean;
  /** Bắt buộc có ít nhất 1 câu hỏi */
  questionsRequired: boolean;
  /** Tiêu đề khối câu hỏi trong popup sửa */
  questionsTitle: string;
  /** Lời nhắc dưới khối câu hỏi khi chưa có câu nào */
  questionsHint: string;
}

export const STUDY_ARTICLE_KINDS: Record<StudyArticleKind, StudyArticleKindInfo> = {
  reading: {
    label: 'Đọc hiểu',
    icon: '📄',
    itemLabel: 'bài đọc hiểu',
    adminRoute: '/admin/course-reading',
    titlePlaceholder: 'VD: Thư gửi bạn',
    descriptionPlaceholder: 'VD: Đọc đoạn văn rồi trả lời câu hỏi bên dưới.',
    contentLabel: 'Nội dung bài đọc *',
    contentPlaceholder: 'Nhập đoạn văn cần đọc... Dán ảnh bằng Ctrl+V hoặc kéo thả ảnh vào đây.',
    contentRequired: true,
    questionsRequired: false,
    questionsTitle: 'Câu hỏi đọc hiểu',
    questionsHint: 'Không bắt buộc. Học viên làm bài, nộp bài (hoặc hết giờ) mới xem được đáp án; giáo viên đánh giá ở trang "Bài tập đã nộp".'
  },
  grammar: {
    label: 'Ngữ pháp',
    icon: '📝',
    itemLabel: 'bài ngữ pháp',
    adminRoute: '/admin/course-grammar',
    titlePlaceholder: 'VD: 〜ています',
    descriptionPlaceholder: 'VD: Diễn tả hành động đang diễn ra.',
    contentLabel: 'Nội dung ngữ pháp *',
    contentPlaceholder: 'Cấu trúc, ý nghĩa, cách dùng, ví dụ... Dán ảnh bằng Ctrl+V hoặc kéo thả ảnh vào đây.',
    contentRequired: true,
    questionsRequired: false,
    questionsTitle: 'Bài tập trắc nghiệm',
    questionsHint: 'Không bắt buộc. Học viên làm bài, nộp bài (hoặc hết giờ) mới xem được đáp án; giáo viên đánh giá ở trang "Bài tập đã nộp".'
  },
  'kanji-exercise': {
    label: 'Bài tập Kanji',
    icon: '✍️',
    itemLabel: 'bài tập Kanji',
    adminRoute: '/admin/course-kanji-exercise',
    titlePlaceholder: 'VD: Bài tập Kanji – Bài 1',
    descriptionPlaceholder: 'VD: Chọn cách đọc đúng của chữ Kanji được gạch chân.',
    contentLabel: 'Hướng dẫn / nội dung (không bắt buộc)',
    contentPlaceholder: 'Hướng dẫn làm bài, bảng chữ cần ôn... Dán ảnh bằng Ctrl+V hoặc kéo thả ảnh vào đây.',
    contentRequired: false,
    questionsRequired: true,
    questionsTitle: 'Câu hỏi bài tập Kanji',
    questionsHint: 'Cần ít nhất 1 câu. Học viên làm bài, nộp bài (hoặc hết giờ) mới xem được đáp án; giáo viên đánh giá ở trang "Bài tập đã nộp".'
  }
};

/** Đọc loại bài từ route data `kind` (mặc định reading). */
export function toStudyArticleKind(value: unknown): StudyArticleKind {
  return value === 'grammar' || value === 'kanji-exercise' ? value : 'reading';
}
