/**
 * Tiến độ Luyện nghe / Luyện Kanji / bài tập Đọc hiểu, Ngữ pháp lưu ở localStorage (theo người dùng + khóa học).
 * Đổi máy / xóa dữ liệu trình duyệt thì mất — chấp nhận ở giai đoạn đầu.
 */

const PREFIX = 'gojapan.practice';

type StorageKind = 'kanji-known' | 'listening-result' | 'reading-result' | 'grammar-result';

function storageKey(kind: StorageKind, userId: string | null, courseId: string): string {
  return `${PREFIX}.${kind}.${userId ?? 'guest'}.${courseId}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Hết dung lượng / chế độ ẩn danh: bỏ qua, chỉ mất tiến độ
  }
}

/** Danh sách id chữ Kanji học viên đã đánh dấu "Đã thuộc". */
export function loadKnownKanji(userId: string | null, courseId: string): Set<string> {
  return new Set(readJson<string[]>(storageKey('kanji-known', userId, courseId), []));
}

export function saveKnownKanji(userId: string | null, courseId: string, ids: Set<string>): void {
  writeJson(storageKey('kanji-known', userId, courseId), [...ids]);
}

/** Kết quả gần nhất của mỗi bài luyện nghe. */
export interface ListeningResult {
  correct: number;
  total: number;
  /** ISO time */
  at: string;
}

export function loadListeningResults(userId: string | null, courseId: string): Record<string, ListeningResult> {
  return readJson<Record<string, ListeningResult>>(storageKey('listening-result', userId, courseId), {});
}

export function saveListeningResults(userId: string | null, courseId: string, results: Record<string, ListeningResult>): void {
  writeJson(storageKey('listening-result', userId, courseId), results);
}

/** Kết quả bài tập gần nhất của mỗi bài đọc hiểu / ngữ pháp (cùng cấu trúc với luyện nghe). */
export function loadArticleResults(kind: 'reading' | 'grammar', userId: string | null, courseId: string): Record<string, ListeningResult> {
  return readJson<Record<string, ListeningResult>>(storageKey(`${kind}-result`, userId, courseId), {});
}

export function saveArticleResults(
  kind: 'reading' | 'grammar', userId: string | null, courseId: string, results: Record<string, ListeningResult>
): void {
  writeJson(storageKey(`${kind}-result`, userId, courseId), results);
}

/** Tách chuỗi cách đọc "ニチ、ジツ" / "ひ, か" thành mảng. */
export function splitReadings(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(/[、,，;；/・\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

/** Xáo trộn Fisher–Yates, trả mảng mới. */
export function shuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Các nhóm Kanji (vd "Bài 1") theo thứ tự xuất hiện, bỏ nhóm rỗng. */
export function uniqueGroups(items: readonly { group: string }[]): string[] {
  const seen = new Set<string>();
  for (const k of items) if (k.group) seen.add(k.group);
  return [...seen];
}
