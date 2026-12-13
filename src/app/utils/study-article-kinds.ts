import { StudyArticleKind } from '../models';

/** Chữ hiển thị theo loại bài (Đọc hiểu / Ngữ pháp) — dùng chung cho trang quản lý, popup sửa và tab học viên. */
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
    questionsHint: 'Không bắt buộc. Học viên đọc xong chọn đáp án và biết đúng / sai ngay.'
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
    questionsHint: 'Không bắt buộc. Thêm vài câu trắc nghiệm để học viên làm bài tập; chọn đáp án là biết đúng / sai ngay.'
  }
};
