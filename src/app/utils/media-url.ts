/** Nhận diện link audio / video cho câu hỏi Nghe của bài kiểm tra. */

export const QUIZ_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];
export const QUIZ_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.m4v'];

/** Giá trị cho thuộc tính accept của <input type="file">. */
export const QUIZ_MEDIA_ACCEPT = [
  ...QUIZ_AUDIO_EXTENSIONS,
  ...QUIZ_VIDEO_EXTENSIONS,
  'audio/*',
  'video/mp4',
  'video/webm',
  'video/quicktime'
].join(',');

export const QUIZ_MEDIA_MAX_BYTES = 100 * 1024 * 1024;

function extensionOf(nameOrUrl: string): string {
  const path = nameOrUrl.trim().split(/[?#]/)[0].toLowerCase();
  const dot = path.lastIndexOf('.');
  return dot >= 0 && dot > path.lastIndexOf('/') ? path.slice(dot) : '';
}

/** Link nhúng YouTube / Vimeo (phát bằng iframe). */
export function isEmbedVideoUrl(url: string): boolean {
  return /youtube\.com|youtu\.be|vimeo\.com/i.test(url);
}

export function isAudioFileUrl(url: string): boolean {
  return QUIZ_AUDIO_EXTENSIONS.includes(extensionOf(url));
}

/** File video trực tiếp (mp4, webm...) — phát bằng thẻ <video>. */
export function isVideoFileUrl(url: string): boolean {
  if (isEmbedVideoUrl(url)) return false;
  if (QUIZ_VIDEO_EXTENSIONS.includes(extensionOf(url))) return true;
  // Cloudinary lưu audio cũng dưới /video/upload/ nên chỉ coi là video khi không phải đuôi audio
  return /\/video\/upload\//i.test(url) && !isAudioFileUrl(url);
}

/** Đổi link YouTube / Vimeo sang dạng nhúng được trong iframe. */
export function toEmbedVideoUrl(url: string): string {
  try {
    if (url.includes('youtube.com/watch')) {
      const id = new URL(url).searchParams.get('v');
      return `https://www.youtube.com/embed/${id}`;
    }
    if (url.includes('youtu.be/')) {
      const id = url.split('youtu.be/')[1]?.split('?')[0];
      return `https://www.youtube.com/embed/${id}`;
    }
    const vimeo = url.match(/vimeo\.com\/(\d+)/);
    if (vimeo && !url.includes('player.vimeo.com')) return `https://player.vimeo.com/video/${vimeo[1]}`;
  } catch {
    // link lỗi → trả nguyên
  }
  return url;
}

/** File chọn từ máy có phải audio / video hỗ trợ không. */
export function isSupportedMediaFile(file: File): boolean {
  const ext = extensionOf(file.name);
  if (QUIZ_AUDIO_EXTENSIONS.includes(ext) || QUIZ_VIDEO_EXTENSIONS.includes(ext)) return true;
  return file.type.startsWith('audio/') || ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type);
}

/**
 * Gom các câu liền nhau có cùng audioUrl thành một đoạn nghe.
 * Trả về mảng cùng độ dài: câu đầu đoạn có nhãn "Nghe và trả lời câu 1–3", câu khác là null (không hiện lại trình phát).
 */
export function listeningGroupLabels(questions: { audioUrl?: string | null }[]): (string | null)[] {
  const labels: (string | null)[] = questions.map(() => null);
  let i = 0;
  while (i < questions.length) {
    const url = questions[i].audioUrl?.trim();
    if (!url) { i++; continue; }
    let end = i;
    while (end + 1 < questions.length && questions[end + 1].audioUrl?.trim() === url) end++;
    labels[i] = end === i ? `Nghe và trả lời câu ${i + 1}` : `Nghe và trả lời câu ${i + 1}–${end + 1}`;
    i = end + 1;
  }
  return labels;
}
