/** Định dạng ảnh được phép chọn làm ảnh đại diện. */
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Dung lượng tối đa của file gốc (trước khi nén). */
export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024;

export interface ResizeImageOptions {
  /** Chiều rộng tối đa sau khi thu nhỏ (px). */
  maxWidth?: number;
  /** Chất lượng JPEG 0..1. */
  quality?: number;
}

/**
 * Đọc file ảnh, thu nhỏ bằng canvas và trả về data URL JPEG base64
 * (vd: "data:image/jpeg;base64,..."). Ném Error với thông báo tiếng Việt nếu file không hợp lệ.
 */
export async function fileToResizedBase64(file: File, options: ResizeImageOptions = {}): Promise<string> {
  const { maxWidth = 800, quality = 0.8 } = options;

  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.');
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error('Ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhỏ hơn.');
  }

  const image = await loadImage(file);
  const scale = Math.min(1, maxWidth / image.naturalWidth);
  const width = Math.round(image.naturalWidth * scale);
  const height = Math.round(image.naturalHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
  }

  // Nền trắng để ảnh PNG trong suốt không bị đen khi chuyển sang JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  return canvas.toDataURL('image/jpeg', quality);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được file ảnh.'));
    };
    img.src = url;
  });
}
