import DOMPurify from 'dompurify';

/**
 * Nội dung bài học:
 *  - Mới: HTML do trình soạn thảo Quill tạo (lesson-content-editor).
 *  - Cũ: văn bản thuần, có thể xen ảnh `![mô tả](https://...)` và dòng chỉ chứa link YouTube / Vimeo.
 * Nội dung cũ được chuyển sang HTML khi hiển thị / mở trong trình soạn thảo.
 */
export type LessonContentSegment =
  | { kind: 'text'; text: string }
  | { kind: 'image'; alt: string; url: string }
  | { kind: 'video'; url: string; embedUrl: string };

const IMAGE_TOKEN_REGEX = /!\[([^\]\n]*)\]\(([^)\s]*)\)/g;
const VIDEO_LINE_REGEX = /^\s*(https?:\/\/\S*(?:youtube\.com|youtu\.be|vimeo\.com)\S*)\s*$/i;
/** iframe chỉ được phép nhúng từ các nguồn video này. */
const ALLOWED_IFRAME_SRC = /^https:\/\/(www\.youtube\.com\/embed\/|www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)/i;

/** Đổi link YouTube / Vimeo sang link nhúng. Trả null nếu không nhận diện được. */
export function videoEmbedUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\.|^m\./, '').toLowerCase();

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/')[1];
    return id ? `https://www.youtube.com/embed/${id}` : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = parsed.searchParams.get('v');
    if (v) return `https://www.youtube.com/embed/${v}`;
    const m = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]+)/);
    return m ? `https://www.youtube.com/embed/${m[1]}` : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = parsed.pathname.match(/(\d+)/);
    return m ? `https://player.vimeo.com/video/${m[1]}` : null;
  }
  return null;
}

/** Chỉ chấp nhận ảnh có URL https (tránh javascript:, data:, http: ...). */
function isSafeImageUrl(url: string): boolean {
  return /^https:\/\/\S+$/i.test(url);
}

/** Nội dung đã là HTML (do trình soạn thảo tạo) hay văn bản thuần kiểu cũ. */
export function isHtmlContent(content: string | null | undefined): boolean {
  return /^\s*<(p|h[1-6]|ol|ul|div|iframe|blockquote|pre|span|strong|em|img|br)[\s>/]/i.test(content ?? '');
}

/** Tách nội dung văn bản thuần kiểu cũ thành các đoạn văn bản / ảnh / video theo đúng thứ tự. */
export function parseLessonContent(content: string | null | undefined): LessonContentSegment[] {
  const segments: LessonContentSegment[] = [];
  let textBuffer: string[] = [];

  const flushText = () => {
    const text = textBuffer.join('\n').replace(/^\s*\n|\n\s*$/g, '');
    if (text.trim()) segments.push({ kind: 'text', text });
    textBuffer = [];
  };

  for (const line of (content ?? '').split(/\r?\n/)) {
    const video = line.match(VIDEO_LINE_REGEX);
    const embedUrl = video ? videoEmbedUrl(video[1]) : null;
    if (video && embedUrl) {
      flushText();
      segments.push({ kind: 'video', url: video[1], embedUrl });
      continue;
    }

    let last = 0;
    let lineText = '';
    for (const m of line.matchAll(IMAGE_TOKEN_REGEX)) {
      const [token, alt, url] = m;
      if (!isSafeImageUrl(url)) continue;
      lineText += line.slice(last, m.index);
      if (lineText.trim()) textBuffer.push(lineText);
      lineText = '';
      flushText();
      segments.push({ kind: 'image', alt: alt.trim(), url });
      last = (m.index ?? 0) + token.length;
    }
    lineText += line.slice(last);
    if (last === 0 || lineText.trim()) textBuffer.push(lineText);
  }
  flushText();
  return segments;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Chuyển nội dung văn bản thuần kiểu cũ sang HTML cùng cấu trúc Quill tạo ra. */
export function legacyContentToHtml(content: string | null | undefined): string {
  return parseLessonContent(content)
    .map(s => {
      switch (s.kind) {
        case 'text':
          return s.text.split('\n').map(line => `<p>${line ? escapeHtml(line) : '<br>'}</p>`).join('');
        case 'image':
          return `<p><img src="${escapeHtml(s.url)}" alt="${escapeHtml(s.alt)}"></p>`;
        case 'video':
          return `<iframe class="ql-video" frameborder="0" allowfullscreen="true" src="${escapeHtml(s.embedUrl)}"></iframe>`;
      }
    })
    .join('');
}

/** Nội dung bất kỳ (HTML mới hoặc văn bản cũ) → HTML chưa lọc. */
export function lessonContentToHtml(content: string | null | undefined): string {
  if (!content?.trim()) return '';
  return isHtmlContent(content) ? content : legacyContentToHtml(content);
}

// ── Lọc HTML (chống XSS) — instance DOMPurify riêng để hook không ảnh hưởng nơi khác ──

let purifier: ReturnType<typeof DOMPurify> | null = null;

function getPurifier(): ReturnType<typeof DOMPurify> {
  if (purifier) return purifier;
  purifier = DOMPurify(window);
  purifier.addHook('afterSanitizeAttributes', node => {
    // iframe ngoài YouTube/Vimeo, ảnh không phải https → bỏ src (không tải gì)
    if (node.tagName === 'IFRAME' && !ALLOWED_IFRAME_SRC.test(node.getAttribute('src') ?? '')) {
      node.removeAttribute('src');
    }
    if (node.tagName === 'IMG' && !isSafeImageUrl(node.getAttribute('src') ?? '')) {
      node.removeAttribute('src');
    }
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
  return purifier;
}

/** HTML an toàn để hiển thị: chỉ giữ thẻ định dạng, ảnh https và iframe YouTube/Vimeo. */
export function sanitizeLessonHtml(html: string): string {
  return getPurifier().sanitize(html, {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['allowfullscreen', 'frameborder', 'target'],
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['srcset']
  });
}
