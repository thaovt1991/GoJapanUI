export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  timestamp: string;
  isFromBot: boolean;
}

export interface ChatContact {
  userId: string;
  username?: string;
  fullName?: string;
  isOnline: boolean;
  lastMessageAt?: string;
  /** URL ảnh đại diện; không có = hiển thị chữ cái đầu. */
  avatarUrl?: string | null;
}

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  loginCount: number;
  lastLoginAt?: string;
  isOnline: boolean;
  currentCourseId?: string;
  currentCourseTitle?: string;
  /** URL ảnh đại diện; không có = hiển thị chữ cái đầu. */
  avatarUrl?: string | null;
  email?: string;
  phoneNumber?: string;
}

/** Payload người dùng tự cập nhật hồ sơ (Email / SĐT dùng nhận OTP nên không cho tự sửa). */
export interface UpdateMyProfileRequest {
  fullName: string;
  dateOfBirth: string;
  gender: string;
}

export interface UserOnlineStatus {
  userId: string;
  isOnline: boolean;
  fullName?: string;
}

export interface RegisterPayload {
  username: string;
  password: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  verificationMethod: 'Email' | 'Phone';
  email?: string;
  phoneNumber?: string;
}

export interface RegisterResponse {
  message: string;
  requiresOtpVerification: boolean;
  username: string;
}

export interface VerifyOtpPayload {
  username: string;
  otpCode: string;
}

export interface AuthResponse {
  token: string;
  userId: string;
  username: string;
  role: 'Admin' | 'Student';
}

export interface JwtPayload {
  UserId: string;
  Username: string;
  Role: 'Admin' | 'Student';
  exp: number;
}

export interface LessonSummary {
  lessonId: string;
  title: string;
  /** Thứ tự trong cùng một bài cha */
  order: number;
  /** Bài cha, null/undefined = bài cấp 1. Tối đa 4 cấp (utils/lesson-tree.ts). */
  parentLessonId?: string | null;
  /** Kiểu chữ / màu tiêu đề, null = mặc định */
  titleStyle?: LessonTitleStyle | null;
}

/** Kiểu chữ / màu tiêu đề bài học — màu chỉ nhận giá trị trong utils/lesson-title-style.ts */
export interface LessonTitleStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Mã hex trong bảng màu cho phép, null = màu mặc định */
  color?: string | null;
}

export interface LessonVocabulary {
  /** Từ (kanji / kana) */
  word: string;
  /** Cách đọc (hiragana / katakana / romaji) */
  reading: string;
  /** Nghĩa tiếng Việt */
  meaning: string;
}

export interface Lesson extends LessonSummary {
  content: string;
  vocabularies?: LessonVocabulary[];
}

export interface Course {
  courseId: string;
  id: string;
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  /** Giá gốc */
  price: number;
  /** Giá khuyến mãi, null/undefined = không giảm giá */
  salePrice?: number | null;
  isHidden: boolean;
  /** Số bài học — danh sách khóa học không trả mảng bài học, chi tiết lấy qua getCourseDetail */
  lessonCount: number;
  /** Ảnh đại diện dạng data URL base64, rỗng = chưa có ảnh */
  imageBase64?: string;
  /** Số học viên đã đăng ký — chỉ có khi Admin gọi danh sách khóa học */
  enrolledCount?: number | null;
}

export interface CourseDetail extends Omit<Course, 'lessonCount'> {
  lessons: Lesson[];
}

export interface CreateLessonRequest {
  title: string;
  content: string;
  order: number;
  vocabularies?: LessonVocabulary[];
  /** Id tạm do FE sinh để bài con tham chiếu tới bài mới */
  clientKey?: string;
  /** clientKey của bài cha, rỗng = bài cấp 1 */
  parentLessonId?: string;
  titleStyle?: LessonTitleStyle | null;
}

export interface CreateCourseRequest {
  courseId: string;
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  price: number;
  salePrice?: number | null;
  lessons: CreateLessonRequest[];
  imageBase64?: string;
}

export interface UpdateCourseRequest {
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  price: number;
  salePrice?: number | null;
  isHidden: boolean;
  lessons: UpdateLessonRequest[];
  imageBase64?: string;
}

export interface UpdateLessonRequest {
  lessonId?: string;
  title: string;
  content: string;
  order: number;
  vocabularies?: LessonVocabulary[];
  /** Id tạm cho bài mới (chưa có lessonId) */
  clientKey?: string;
  /** lessonId thật hoặc clientKey của bài cha, rỗng = bài cấp 1 */
  parentLessonId?: string;
  titleStyle?: LessonTitleStyle | null;
}

export interface ApiError {
  message: string;
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  type: ToastType;
  message: string;
  actionLabel?: string;
  action?: () => void;
}

// ── Real-time Notifications ──

export interface AdminNotification {
  type: string;
  senderName: string;
  content: string;
  timestamp: string;
  senderId?: string;
  registrationId?: string;
}

export interface StudentNotification {
  type: string;
  senderName: string;
  content: string;
  timestamp: string;
  isApproved?: boolean;
  courseId?: string;
  courseName?: string;
  /** Practice_Reviewed: bài tập được giáo viên đánh giá */
  practiceKind?: PracticeKind;
  exerciseId?: string;
  submissionId?: string;
}

// ── Course Registration Approval ──

export interface CourseRegistrationItem {
  id: string;
  userId: string;
  userFullName: string;
  courseId: string;
  courseName: string;
  /** Giá học viên thực trả tại thời điểm đăng ký */
  price: number;
  /** Giá gốc tại thời điểm đăng ký (không có với đơn cũ) */
  originalPrice?: number | null;
  status: 'Pending' | 'Approved' | 'Rejected';
  createdAt: string;
  approvedAt?: string;
}

export interface StudentRegistrationSummary {
  courseId: string;
  status: 'Pending' | 'Approved' | 'Rejected';
}

export interface PagedRegistrations {
  items: CourseRegistrationItem[];
  totalCount: number;
  pageNumber: number;
  pageSize: number;
}

// ── Admin Student Management ──

export interface StudentSummary {
  id: string;
  username: string;
  fullName: string;
  dateOfBirth: string;
  email: string;
  phoneNumber: string;
  isVerified: boolean;
  isLocked: boolean;
  isOnline: boolean;
  enrolledCourseCount: number;
  createdAt: string;
  avatarUrl?: string | null;
}

export interface EnrolledCourseSummary {
  courseId: string;
  title: string;
  lecturer: string;
  duration: string;
  price: number;
  salePrice?: number | null;
}

export interface StudentDetail {
  id: string;
  username: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  email: string;
  phoneNumber: string;
  isVerified: boolean;
  isLocked: boolean;
  isOnline: boolean;
  loginCount: number;
  lastLoginAt?: string;
  createdAt: string;
  enrolledCourses: EnrolledCourseSummary[];
  courseProgresses: StudentCourseProgress[];
  avatarUrl?: string | null;
}

/** Học viên đã xóa mềm — nằm trong danh sách "Đã xóa" 30 ngày trước khi bị xóa vĩnh viễn. */
export interface DeletedStudentSummary {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  enrolledCourseCount: number;
  /** Thời điểm xóa mềm. */
  deletedAt: string;
  /** Thời điểm backend sẽ tự xóa vĩnh viễn (deletedAt + 30 ngày). */
  permanentDeleteAt: string;
}

export interface DeletedStudentListQuery {
  pageNumber?: number;
  pageSize?: number;
  searchTerm?: string;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  pageNumber: number;
  pageSize: number;
}

export interface StudentListQuery {
  pageNumber?: number;
  pageSize?: number;
  searchTerm?: string;
  isVerified?: boolean | null;
  isOnline?: boolean | null;
}

export interface UpdateStudentRequest {
  fullName: string;
  dateOfBirth: string;
  gender: string;
  email: string;
  phoneNumber: string;
}

export interface ToggleStudentStatusRequest {
  action: 'lock' | 'unlock' | 'verify';
}

export interface AssignCourseRequest {
  courseId: string;
}

// ── Course File Management (Cloudinary) ──

export const FileObjectTypes = {
  Course: 'Course',
  Lesson: 'Lesson'
} as const;

export type FileObjectType = typeof FileObjectTypes[keyof typeof FileObjectTypes];

export interface CourseFileItem {
  id: string;
  courseId: string;
  objectId: string;
  objectType: FileObjectType | string;
  fileName: string;
  fileUrl: string;
  viewUrl: string;
  resourceType: 'image' | 'video' | 'raw' | string;
  contentType: string;
  fileSizeBytes: number;
  isShared: boolean;
  shareToken?: string;
  shareUrl?: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface SharedFileInfo {
  fileName: string;
  fileUrl: string;
  viewUrl: string;
  resourceType: string;
  contentType: string;
  fileSizeBytes: number;
  courseId: string;
}

export interface StudentCourseFile {
  id: string;
  courseId: string;
  objectId: string;
  objectType: FileObjectType | string;
  fileName: string;
  resourceType: string;
  contentType: string;
  fileSizeBytes: number;
  uploadedAt: string;
  /** URL Cloudinary công khai — backend chỉ trả cho file Word/Excel/PowerPoint. */
  officeFileUrl?: string | null;
}

/** File đính kèm bài học — Admin và học viên đã đăng ký đều xem được. */
export interface LessonFile {
  id: string;
  lessonId: string;
  fileName: string;
  resourceType: string;
  contentType: string;
  fileSizeBytes: number;
  uploadedAt: string;
  /** URL Cloudinary trực tiếp — chỉ có với ảnh/video. */
  mediaUrl?: string | null;
  /** URL Cloudinary công khai — chỉ có với file Word/Excel/PowerPoint. */
  officeFileUrl?: string | null;
}

// ── Course Progress Tracker ──

export interface LearningProgress {
  id: string;
  userId: string;
  courseId: string;
  currentLessonId: string;
  currentLessonTitle?: string;
  completedLessonIds: string[];
  progressPercentage: number;
  totalLessons: number;
  updatedAt: string;
}

export interface UpdateCurrentLessonRequest {
  courseId: string;
  lessonId: string;
}

export interface CompleteLessonRequest {
  courseId: string;
  lessonId: string;
}

export interface StudentCourseProgress {
  courseId: string;
  courseTitle: string;
  currentLessonId?: string;
  currentLessonTitle?: string;
  progressPercentage: number;
  totalLessons: number;
  completedLessons: number;
  updatedAt?: string;
}

// ── Quiz / Bài kiểm tra ──

export type QuizType = 'MultipleChoice' | 'Listening' | 'ReadingWriting';
export type QuizAttemptStatus = 'InProgress' | 'Submitted' | 'TimedOut';

export const QuizTypeLabels: Record<QuizType, string> = {
  MultipleChoice: 'Trắc nghiệm',
  Listening: 'Nghe',
  ReadingWriting: 'Đọc viết'
};

export interface QuizOption {
  optionId: string;
  text: string;
}

export interface QuizQuestionAdmin {
  questionId: string;
  content: string;
  audioUrl?: string | null;
  passage?: string | null;
  isWriting: boolean;
  options: QuizOption[];
  correctOptionId?: string | null;
  correctTextAnswer?: string | null;
  points: number;
  order: number;
  /** Ảnh minh họa của câu (câu Nghe) theo thứ tự hiển thị — câu cũ có thể thiếu trường */
  imageUrls?: string[];
}

export interface QuizSummaryAdmin {
  id: string;
  courseId: string;
  title: string;
  description: string;
  quizType: QuizType | string;
  timeLimitMinutes: number;
  passingScorePercent: number;
  order: number;
  isPublished: boolean;
  questionCount: number;
  updatedAt: string;
}

export interface QuizAdmin extends QuizSummaryAdmin {
  questions: QuizQuestionAdmin[];
  createdAt: string;
}

export interface UpsertQuizOptionRequest {
  optionId?: string;
  text: string;
}

export interface UpsertQuizQuestionRequest {
  questionId?: string;
  content: string;
  audioUrl?: string | null;
  passage?: string | null;
  isWriting: boolean;
  options: UpsertQuizOptionRequest[];
  correctOptionId?: string | null;
  correctTextAnswer?: string | null;
  points: number;
  order: number;
  /** Ảnh minh họa của câu theo thứ tự hiển thị */
  imageUrls: string[];
}

export interface UpsertQuizRequest {
  title: string;
  description: string;
  quizType: QuizType | string;
  timeLimitMinutes: number;
  passingScorePercent: number;
  order: number;
  isPublished: boolean;
  questions: UpsertQuizQuestionRequest[];
}

export interface QuizAttemptSummary {
  attemptId: string;
  status: QuizAttemptStatus | string;
  startedAt: string;
  submittedAt?: string | null;
  percentage: number;
  isPassed: boolean;
}

export interface QuizAttemptHistoryItem {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  courseId: string;
  courseTitle?: string | null;
  quizType: QuizType | string;
  userId: string;
  userFullName?: string | null;
  username?: string | null;
  status: QuizAttemptStatus | string;
  startedAt: string;
  submittedAt?: string | null;
  score: number;
  maxScore: number;
  percentage: number;
  isPassed: boolean;
}

export interface AdminCourseAttemptsQuery {
  dateFrom?: string;
  dateTo?: string;
  quizId?: string;
  studentSearch?: string;
}

export interface QuizSummaryStudent {
  id: string;
  courseId: string;
  title: string;
  description: string;
  quizType: QuizType | string;
  timeLimitMinutes: number;
  passingScorePercent: number;
  order: number;
  questionCount: number;
  latestAttempt?: QuizAttemptSummary | null;
}

export interface QuizQuestionStudent {
  questionId: string;
  content: string;
  audioUrl?: string | null;
  passage?: string | null;
  isWriting: boolean;
  options: QuizOption[];
  points: number;
  order: number;
  /** Ảnh minh họa của câu (câu Nghe) theo thứ tự hiển thị — câu cũ có thể thiếu trường */
  imageUrls?: string[];
}

export interface QuizTake {
  attemptId: string;
  quizId: string;
  courseId: string;
  title: string;
  description: string;
  quizType: QuizType | string;
  timeLimitMinutes: number;
  passingScorePercent: number;
  startedAt: string;
  expiresAt?: string | null;
  remainingSeconds: number;
  questions: QuizQuestionStudent[];
}

export interface SubmitQuizAnswerItem {
  questionId: string;
  selectedOptionId?: string | null;
  textAnswer?: string | null;
}

export interface SubmitQuizRequest {
  answers: SubmitQuizAnswerItem[];
}

export interface QuizAnswerResult {
  questionId: string;
  content: string;
  audioUrl?: string | null;
  passage?: string | null;
  isWriting: boolean;
  options: QuizOption[];
  selectedOptionId?: string | null;
  textAnswer?: string | null;
  correctOptionId?: string | null;
  correctTextAnswer?: string | null;
  isCorrect: boolean;
  pointsEarned: number;
  points: number;
  order: number;
  /** Ảnh minh họa của câu (câu Nghe) theo thứ tự hiển thị — câu cũ có thể thiếu trường */
  imageUrls?: string[];
}

export interface QuizResult {
  attemptId: string;
  quizId: string;
  courseId: string;
  title: string;
  quizType: QuizType | string;
  status: QuizAttemptStatus | string;
  startedAt: string;
  submittedAt?: string | null;
  timeLimitMinutes: number;
  score: number;
  maxScore: number;
  percentage: number;
  isPassed: boolean;
  passingScorePercent: number;
  answers: QuizAnswerResult[];
}

// ── Kiến thức về Nhật Bản ──

export type KnowledgeMediaType = 'image' | 'video' | 'youtube';

export interface KnowledgeMedia {
  type: KnowledgeMediaType;
  url: string;
  publicId?: string | null;
  fileName?: string | null;
}

export interface KnowledgePostSummary {
  id: string;
  title: string;
  summary: string;
  coverImageUrl?: string | null;
  authorName: string;
  commentCount: number;
  mediaCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgePost {
  id: string;
  title: string;
  summary: string;
  content: string;
  coverImageUrl?: string | null;
  media: KnowledgeMedia[];
  authorName: string;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgePostPage {
  items: KnowledgePostSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SaveKnowledgePostRequest {
  title: string;
  summary: string;
  content: string;
  coverImageUrl?: string | null;
  media: KnowledgeMedia[];
}

export interface KnowledgeComment {
  id: string;
  postId: string;
  userId: string;
  userName: string;
  role: string;
  content: string;
  createdAt: string;
}

// ── Lịch học live ──

/** Buổi học live phía học viên — meetingUrl chỉ có khi đã đăng ký và buổi chưa bị hủy. */
export interface StudentLiveSession {
  id: string;
  courseId: string;
  courseTitle: string;
  title: string;
  description: string;
  teacher: string;
  /** ISO UTC */
  startAt: string;
  /** ISO UTC */
  endAt: string;
  capacity: number;
  registeredCount: number;
  isCancelled: boolean;
  isRegistered: boolean;
  meetingUrl?: string | null;
}

export interface AdminLiveSession {
  id: string;
  courseId: string;
  courseTitle: string;
  title: string;
  description: string;
  teacher: string;
  startAt: string;
  endAt: string;
  meetingUrl: string;
  capacity: number;
  registeredCount: number;
  isCancelled: boolean;
  /** Mã chuỗi lịch lặp, null = buổi đơn lẻ */
  seriesId?: string | null;
}

export interface LiveSessionSlot {
  startAt: string;
  endAt: string;
}

export interface CreateLiveSessionsRequest {
  courseId: string;
  title: string;
  description?: string;
  teacher?: string;
  meetingUrl: string;
  capacity: number;
  /** FE trải lịch lặp thành danh sách khung giờ (UTC) */
  slots: LiveSessionSlot[];
}

export interface UpdateLiveSessionRequest {
  title: string;
  description?: string;
  teacher?: string;
  meetingUrl: string;
  capacity: number;
  startAt: string;
  endAt: string;
}

export interface LiveSessionAttendee {
  userId: string;
  fullName: string;
  registeredAt: string;
}

/** Ảnh upload để chèn vào nội dung văn bản bài học dạng ![ảnh](url). */
export interface LessonContentImage {
  url: string;
  publicId: string;
  fileName: string;
}

// ── Luyện nghe ──

/** Loại media của bài luyện nghe */
export type ListeningMediaType = 'audio' | 'video';

export interface ListeningOption {
  optionId: string;
  text: string;
}

export interface ListeningQuestion {
  questionId: string;
  content: string;
  options: ListeningOption[];
  correctOptionId: string;
  /** Giải thích đáp án, hiện sau khi học viên nộp bài */
  explanation: string;
}

/** Câu hỏi khi học viên làm bài tập — API không gửi đáp án đúng / giải thích. */
export interface PracticeQuestion {
  questionId: string;
  content: string;
  options: ListeningOption[];
}

export interface ListeningExercise {
  id: string;
  courseId: string;
  title: string;
  description: string;
  /** Link file audio / video (giữ tên audioUrl để tương thích dữ liệu cũ) */
  audioUrl: string;
  mediaType: ListeningMediaType;
  /** Lời thoại tiếng Nhật */
  transcript: string;
  /** Bản dịch tiếng Việt */
  translation: string;
  /** Ảnh minh họa theo thứ tự hiển thị (bài cũ có thể thiếu trường) */
  imageUrls?: string[];
  order: number;
  isPublished: boolean;
  questions: ListeningQuestion[];
  /** Thời gian làm bài tập (phút), 0 = không giới hạn */
  timeLimitMinutes: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Bài luyện nghe phía học viên: câu hỏi không kèm đáp án.
 * Bài có câu hỏi thì transcript / translation rỗng tới khi nộp bài (hasTranscript / hasTranslation cho biết bài có hay không).
 */
export interface StudentListeningExercise {
  id: string;
  courseId: string;
  title: string;
  description: string;
  audioUrl: string;
  mediaType: ListeningMediaType;
  transcript: string;
  translation: string;
  hasTranscript: boolean;
  hasTranslation: boolean;
  order: number;
  timeLimitMinutes: number;
  questions: PracticeQuestion[];
  imageUrls: string[];
  updatedAt: string;
}

export interface UpsertListeningQuestionRequest {
  questionId?: string | null;
  content: string;
  options: { optionId?: string | null; text: string }[];
  /** Vị trí đáp án đúng trong options */
  correctOptionIndex: number;
  explanation?: string;
}

export interface UpsertListeningRequest {
  title: string;
  description?: string;
  audioUrl: string;
  mediaType: ListeningMediaType;
  transcript?: string;
  translation?: string;
  /** Ảnh minh họa theo thứ tự hiển thị */
  imageUrls: string[];
  order: number;
  isPublished: boolean;
  questions: UpsertListeningQuestionRequest[];
  /** Thời gian làm bài tập (phút), 0 = không giới hạn */
  timeLimitMinutes: number;
}

// ── Luyện Kanji ──

export interface KanjiExample {
  /** Từ ví dụ, vd: 日本 */
  word: string;
  /** Cách đọc, vd: にほん */
  reading: string;
  /** Nghĩa tiếng Việt */
  meaning: string;
}

export interface KanjiItem {
  id: string;
  courseId: string;
  character: string;
  /** Âm On (katakana) */
  onReading: string;
  /** Âm Kun (hiragana) */
  kunReading: string;
  /** Âm Hán Việt */
  hanViet: string;
  meaning: string;
  /** Số nét, 0 = không ghi */
  strokeCount: number;
  /** Nhóm hiển thị, vd "Bài 1"; rỗng = chưa phân nhóm */
  group: string;
  order: number;
  examples: KanjiExample[];
  updatedAt: string;
}

export type UpsertKanjiRequest = Omit<KanjiItem, 'id' | 'courseId' | 'updatedAt'>;

// ── Đọc hiểu / Ngữ pháp / Bài tập Kanji ──

/** Cũng là đoạn route API: /api/(admin/)courses/{courseId}/{kind} */
export type StudyArticleKind = 'reading' | 'grammar' | 'kanji-exercise';

/** Bài đọc hiểu / ngữ pháp / bài tập Kanji: nội dung HTML (trình soạn thảo) + câu trắc nghiệm bài tập. */
export interface StudyArticle {
  id: string;
  courseId: string;
  title: string;
  description: string;
  /** HTML từ trình soạn thảo, hiển thị bằng app-lesson-content-view */
  content: string;
  order: number;
  isPublished: boolean;
  /** Cùng cấu trúc câu hỏi luyện nghe */
  questions: ListeningQuestion[];
  /** Thời gian làm bài tập (phút), 0 = không giới hạn */
  timeLimitMinutes: number;
  createdAt: string;
  updatedAt: string;
}

/** Bài đọc hiểu / ngữ pháp / bài tập Kanji phía học viên: câu hỏi không kèm đáp án. */
export interface StudentStudyArticle {
  id: string;
  courseId: string;
  title: string;
  description: string;
  content: string;
  order: number;
  timeLimitMinutes: number;
  questions: PracticeQuestion[];
  updatedAt: string;
}

export interface UpsertStudyArticleRequest {
  title: string;
  description?: string;
  content: string;
  order: number;
  isPublished: boolean;
  questions: UpsertListeningQuestionRequest[];
  /** Thời gian làm bài tập (phút), 0 = không giới hạn */
  timeLimitMinutes: number;
}

// ── Làm / nộp bài tập ──

/** Loại bài tập học viên nộp — cũng là đoạn route /api/courses/{courseId}/practice/{kind}/... */
export type PracticeKind = 'listening' | StudyArticleKind;

export const PRACTICE_KIND_LABELS: Record<PracticeKind, string> = {
  listening: 'Luyện nghe',
  reading: 'Đọc hiểu',
  grammar: 'Ngữ pháp',
  'kanji-exercise': 'Bài tập Kanji'
};

export interface PracticeAnswerItem {
  questionId: string;
  selectedOptionId: string;
}

/** Lượt làm bài đang mở. remainingSeconds = -1 khi không giới hạn thời gian. */
export interface PracticeStart {
  submissionId: string;
  kind: PracticeKind;
  exerciseId: string;
  startedAt: string;
  timeLimitMinutes: number;
  expiresAt: string | null;
  remainingSeconds: number;
  /** Bản nháp đã lưu (làm tiếp sau khi tải lại trang) */
  answers: PracticeAnswerItem[];
}

export interface PracticeAnswer {
  questionId: string;
  /** Rỗng = bỏ trống */
  selectedOptionId: string;
  isCorrect: boolean;
}

export interface PracticeSubmission {
  id: string;
  courseId: string;
  kind: PracticeKind;
  exerciseId: string;
  exerciseTitle: string;
  userId: string;
  studentName: string;
  studentEmail: string;
  startedAt: string;
  timeLimitMinutes: number;
  /** null = đang làm */
  submittedAt: string | null;
  /** Nộp do hết giờ */
  autoSubmitted: boolean;
  correctCount: number;
  totalQuestions: number;
  /** Điểm tự chấm thang 10 */
  autoScore: number;
  /** Điểm giáo viên chấm lại (null = giữ điểm tự chấm) */
  teacherScore: number | null;
  /** Điểm cuối: điểm giáo viên nếu có, không thì điểm tự chấm */
  finalScore: number;
  teacherComment: string;
  reviewedAt: string | null;
  reviewedByName: string | null;
  answers: PracticeAnswer[];
}

/** Chi tiết bài đã nộp: câu hỏi kèm đáp án + giải thích; lời thoại / bản dịch nếu là luyện nghe. */
export interface PracticeSubmissionDetail {
  submission: PracticeSubmission;
  /** Rỗng nếu bài đã bị xóa */
  questions: ListeningQuestion[];
  transcript: string;
  translation: string;
}

export interface AdminPracticeSubmissionsQuery {
  kind?: PracticeKind | '';
  exerciseId?: string;
  studentSearch?: string;
  status?: 'all' | 'pending' | 'reviewed';
}

export interface ReviewPracticeSubmissionRequest {
  /** null = dùng điểm tự chấm */
  teacherScore: number | null;
  teacherComment: string;
}
