import { ListeningMediaType } from '../models';

/** Đuôi file audio / video được phép tải lên cho bài luyện nghe (trình duyệt phát được). */
export const LISTENING_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];
export const LISTENING_VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov'];

/** Giá trị cho thuộc tính accept của <input type="file">. */
export const LISTENING_MEDIA_ACCEPT = [
  ...LISTENING_AUDIO_EXTENSIONS,
  ...LISTENING_VIDEO_EXTENSIONS,
  'audio/*',
  'video/mp4',
  'video/webm',
  'video/quicktime'
].join(',');

function extensionOf(nameOrUrl: string): string {
  // Bỏ query / hash của link rồi lấy đuôi
  const path = nameOrUrl.trim().split(/[?#]/)[0].toLowerCase();
  const dot = path.lastIndexOf('.');
  return dot >= 0 && dot > path.lastIndexOf('/') ? path.slice(dot) : '';
}

/** Đoán loại media theo tên file / link; null = không đoán được. */
export function guessListeningMediaType(nameOrUrl: string): ListeningMediaType | null {
  const ext = extensionOf(nameOrUrl);
  if (LISTENING_VIDEO_EXTENSIONS.includes(ext)) return 'video';
  if (LISTENING_AUDIO_EXTENSIONS.includes(ext)) return 'audio';
  return null;
}

/** Loại media của file chọn từ máy; null = định dạng không hỗ trợ. */
export function listeningMediaTypeOfFile(file: File): ListeningMediaType | null {
  const byName = guessListeningMediaType(file.name);
  if (byName) return byName;
  if (file.type.startsWith('audio/')) return 'audio';
  if (['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) return 'video';
  return null;
}
