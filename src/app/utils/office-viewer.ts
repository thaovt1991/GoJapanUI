/** Đuôi file xem được qua Office Online Viewer (Word, Excel, PowerPoint). */
const OFFICE_EXTENSIONS = ['.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx'];

export function isOfficeFile(fileName: string): boolean {
  const name = fileName.toLowerCase();
  return OFFICE_EXTENSIONS.some(ext => name.endsWith(ext));
}

/**
 * Link nhúng Office Online Viewer. File phải truy cập công khai qua internet
 * (URL Cloudinary) — Microsoft tải file từ server của họ, không dùng được blob: hay localhost.
 */
export function officeViewerUrl(fileUrl: string, fileName: string): string {
  let url = fileUrl;
  const ext = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
  if (ext && !url.split('?')[0].toLowerCase().endsWith(ext)) url += ext;
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`;
}
