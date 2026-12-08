/**
 * Nhãn loại file theo đuôi thật (PDF, DOCX, PNG...) để hiển thị cho người dùng.
 * Không dùng resourceType vì đó là nhóm lưu trữ của Cloudinary (image | video | raw) — PDF/Word đều là "raw".
 */
export function fileTypeLabel(fileName: string, fallback = 'File'): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0 || dot === fileName.length - 1) return fallback;
  return fileName.slice(dot + 1).toUpperCase();
}
