import { EMPHASIS_MARKERS, Emphasis } from './quiz-import-parser';

/**
 * Đọc file Word (.docx) thành văn bản, mỗi đoạn một dòng.
 * Đoạn chữ in đậm / gạch chân / màu đỏ được bao bởi ký tự đánh dấu (EMPHASIS_MARKERS)
 * để bộ phân tích nhận diện đáp án đúng.
 *
 * Tự đọc XML của Word (thay vì mammoth) vì mammoth không đọc được màu chữ.
 */

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

interface RunProps {
  bold?: boolean;
  underline?: boolean;
  red?: boolean;
}

interface StyleDef {
  basedOn: string | null;
  props: RunProps;
}

export async function readDocxMarkedText(data: ArrayBuffer): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) throw new Error('File Word không hợp lệ (không tìm thấy nội dung).');
  const stylesXml = await zip.file('word/styles.xml')?.async('string');

  const parser = new DOMParser();
  const doc = parser.parseFromString(docXml, 'application/xml');
  const styles = stylesXml ? readStyles(parser.parseFromString(stylesXml, 'application/xml')) : { map: new Map<string, StyleDef>(), defaults: {} };

  const resolveStyle = (id: string | null, depth = 0): RunProps => {
    if (!id || depth > 10) return {};
    const s = styles.map.get(id);
    if (!s) return {};
    return { ...resolveStyle(s.basedOn, depth + 1), ...s.props };
  };

  const lines: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim()) lines.push(current);
    current = '';
  };

  const appendText = (text: string, props: RunProps) => {
    let open = '';
    let close = '';
    (Object.keys(EMPHASIS_MARKERS) as Emphasis[]).forEach(k => {
      if (props[k]) {
        open += EMPHASIS_MARKERS[k][0];
        close = EMPHASIS_MARKERS[k][1] + close;
      }
    });
    current += open + text + close;
  };

  const walk = (node: Element, paraProps: RunProps) => {
    for (const child of Array.from(node.children)) {
      switch (child.nodeName) {
        case 'w:p': {
          flush();
          const pStyle = wChild(wChild(child, 'pPr'), 'pStyle')?.getAttributeNS(W_NS, 'val') ?? null;
          walk(child, { ...styles.defaults, ...resolveStyle(pStyle) });
          flush();
          break;
        }
        case 'w:r': {
          const rPr = wChild(child, 'rPr');
          const rStyle = wChild(rPr, 'rStyle')?.getAttributeNS(W_NS, 'val') ?? null;
          const props: RunProps = { ...paraProps, ...resolveStyle(rStyle), ...readRunProps(rPr) };
          for (const part of Array.from(child.children)) {
            switch (part.nodeName) {
              case 'w:t': appendText(part.textContent ?? '', props); break;
              case 'w:tab': current += ' '; break;
              case 'w:br':
              case 'w:cr': flush(); break;
              case 'w:rPr': break;
              default: walk(part, paraProps); // hộp văn bản (textbox) trong run
            }
          }
          break;
        }
        // bỏ phần đã xoá khi bật Track Changes
        case 'w:del':
        case 'w:moveFrom':
        case 'w:pPr':
          break;
        // nội dung có 2 bản (mới / dự phòng) → chỉ lấy bản đầu để không bị lặp
        case 'mc:AlternateContent': {
          const choice = child.firstElementChild;
          if (choice) walk(choice, paraProps);
          break;
        }
        default:
          walk(child, paraProps);
      }
    }
  };

  const body = doc.getElementsByTagNameNS(W_NS, 'body')[0];
  if (body) walk(body, styles.defaults);
  flush();
  return lines.join('\n');
}

function wChild(el: Element | null | undefined, localName: string): Element | null {
  if (!el) return null;
  for (const c of Array.from(el.children)) {
    if (c.localName === localName && c.namespaceURI === W_NS) return c;
  }
  return null;
}

/** <w:b/>, <w:b w:val="0"/> … */
function readToggle(el: Element | null): boolean | undefined {
  if (!el) return undefined;
  const v = el.getAttributeNS(W_NS, 'val');
  return !(v === '0' || v === 'false' || v === 'off');
}

function isRedHex(hex: string | null): boolean {
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r >= 150 && g <= 110 && b <= 110 && r - Math.max(g, b) >= 90;
}

function readRunProps(rPr: Element | null): RunProps {
  if (!rPr) return {};
  const props: RunProps = {};

  const bold = readToggle(wChild(rPr, 'b'));
  if (bold !== undefined) props.bold = bold;

  const u = wChild(rPr, 'u');
  if (u) {
    const v = u.getAttributeNS(W_NS, 'val');
    props.underline = !!v && v !== 'none' && v !== '0' && v !== 'false';
  }

  // Màu đỏ: màu chữ, tô sáng (highlight) hoặc tô nền (shading)
  const color = wChild(rPr, 'color')?.getAttributeNS(W_NS, 'val') ?? null;
  const highlight = wChild(rPr, 'highlight')?.getAttributeNS(W_NS, 'val') ?? null;
  const shd = wChild(rPr, 'shd')?.getAttributeNS(W_NS, 'fill') ?? null;
  if (color || highlight || shd) {
    props.red = isRedHex(color) || highlight === 'red' || highlight === 'darkRed' || isRedHex(shd);
  }
  return props;
}

function readStyles(doc: Document): { map: Map<string, StyleDef>; defaults: RunProps } {
  const map = new Map<string, StyleDef>();
  for (const s of Array.from(doc.getElementsByTagNameNS(W_NS, 'style'))) {
    const id = s.getAttributeNS(W_NS, 'styleId');
    if (!id) continue;
    map.set(id, {
      basedOn: wChild(s, 'basedOn')?.getAttributeNS(W_NS, 'val') ?? null,
      props: readRunProps(wChild(s, 'rPr'))
    });
  }
  const defRPr = doc.getElementsByTagNameNS(W_NS, 'rPrDefault')[0];
  const defaults = readRunProps(wChild(defRPr ?? null, 'rPr'));
  return { map, defaults };
}
