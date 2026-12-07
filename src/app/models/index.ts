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
  order: number;
}

export interface Lesson extends LessonSummary {
  content: string;
}

export interface Course {
  courseId: string;
  id: string;
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  price: number;
  isHidden: boolean;
  lessons: LessonSummary[];
}

export interface CourseDetail extends Omit<Course, 'lessons'> {
  lessons: Lesson[];
}

export interface CreateLessonRequest {
  title: string;
  content: string;
  order: number;
}

export interface CreateCourseRequest {
  courseId: string;
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  price: number;
  lessons: CreateLessonRequest[];
}

export interface UpdateCourseRequest {
  title: string;
  description: string;
  lecturer: string;
  duration: string;
  price: number;
  isHidden: boolean;
  lessons: UpdateLessonRequest[];
}

export interface UpdateLessonRequest {
  lessonId?: string;
  title: string;
  content: string;
  order: number;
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
}

// ── Course Registration Approval ──

export interface CourseRegistrationItem {
  id: string;
  userId: string;
  userFullName: string;
  courseId: string;
  courseName: string;
  price: number;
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
}

export interface EnrolledCourseSummary {
  courseId: string;
  title: string;
  lecturer: string;
  duration: string;
  price: number;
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
