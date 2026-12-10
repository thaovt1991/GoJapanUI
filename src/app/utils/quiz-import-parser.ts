/**
 * Bộ phân tích câu hỏi từ nội dung file (Word / PDF / TXT → văn bản, Excel/CSV → bảng).
 * Không phụ thuộc Angular để dễ kiểm thử.
 */

export const MAX_OPTIONS = 4;

export interface ParsedQuestion {
  content: string;
  options: string[];
  /** Chỉ số đáp án đúng trong options (0-based) */
  correctIndex: number | null;
  /** Đáp án dạng chữ — dùng cho câu viết */
  correctText: string | null;
  isWriting: boolean;
  passage: string | null;
  audioUrl: string | null;
  points: number;
  /** Giải thích đáp án ("Giải thích: ..." / cột "Giải thích") — trang bài kiểm tra chưa dùng */
  explanation: string | null;
  /** Cảnh báo riêng cho câu này (thiếu đáp án, quá nhiều lựa chọn...) */
  warnings: string[];
  /** (nội bộ) chỉ số các lựa chọn được nhấn mạnh trong Word, theo từng kiểu */
  emphasized?: Partial<Record<Emphasis, number[]>>;
}

export interface ParsedQuizMeta {
  title?: string;
  description?: string;
  timeLimitMinutes?: number;
}

export interface QuizImportResult {
  questions: ParsedQuestion[];
  meta: ParsedQuizMeta;
  /** Cảnh báo chung cho cả file */
  warnings: string[];
}

// ───────────────────────── Chuẩn hoá ─────────────────────────

/** Bỏ ký tự vô hình, gộp khoảng trắng (kể cả khoảng trắng full-width). Giữ nguyên chữ. */
function cleanLine(line: string): string {
  return line.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Đổi chữ/số/dấu full-width (Ａ, １, ：…) về ASCII để nhận dạng.
 * Đổi 1 ký tự ↔ 1 ký tự nên độ dài không đổi → có thể cắt lại phần nội dung từ dòng gốc.
 */
function toAscii(line: string): string {
  return line.replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function normalizeLine(line: string): string {
  return toAscii(cleanLine(line));
}

/** Các kiểu nhấn mạnh trong Word dùng để đánh dấu đáp án đúng. */
export type Emphasis = 'red' | 'underline' | 'bold';

/** Thứ tự ưu tiên: màu đỏ (cố ý nhất) → gạch chân → in đậm (hay dùng để trang trí). */
const EMPHASIS_PRIORITY: Emphasis[] = ['red', 'underline', 'bold'];

const EMPHASIS_LABEL: Record<Emphasis, string> = {
  red: 'màu đỏ',
  underline: 'gạch chân',
  bold: 'in đậm'
};

/** Ký tự mở/đóng đánh dấu từng kiểu (vùng Private Use, không xuất hiện trong văn bản thường). */
export const EMPHASIS_MARKERS: Record<Emphasis, [string, string]> = {
  bold: ['', ''],
  underline: ['', ''],
  red: ['', '']
};

const MARKER_LOOKUP = new Map<string, { type: Emphasis; delta: 1 | -1 }>(
  (Object.keys(EMPHASIS_MARKERS) as Emphasis[]).flatMap(t => [
    [EMPHASIS_MARKERS[t][0], { type: t, delta: 1 as const }],
    [EMPHASIS_MARKERS[t][1], { type: t, delta: -1 as const }]
  ])
);

type EmphasisSet = Partial<Record<Emphasis, boolean>>;

interface MarkedLine {
  text: string;
  /** emph[i] = các kiểu nhấn mạnh của ký tự text[i] */
  emph: EmphasisSet[];
}

/**
 * Bỏ ký tự đánh dấu khỏi dòng, đồng thời gộp khoảng trắng / bỏ ký tự vô hình,
 * trả về văn bản sạch + mảng kiểu nhấn mạnh khớp từng ký tự.
 */
function stripMarkers(line: string): MarkedLine {
  let text = '';
  const emph: EmphasisSet[] = [];
  const depth: Record<Emphasis, number> = { bold: 0, underline: 0, red: 0 };
  const snapshot = (): EmphasisSet => {
    const e: EmphasisSet = {};
    for (const t of EMPHASIS_PRIORITY) if (depth[t] > 0) e[t] = true;
    return e;
  };
  for (const ch of line) {
    const marker = MARKER_LOOKUP.get(ch);
    if (marker) {
      depth[marker.type] = Math.max(0, depth[marker.type] + marker.delta);
      continue;
    }
    if (/[​-‍﻿]/.test(ch)) continue;
    if (/\s/.test(ch)) {
      if (text.length === 0 || text.endsWith(' ')) continue;
      text += ' ';
      emph.push({});
      continue;
    }
    // ký tự ngoài BMP (2 code unit) → đánh dấu cho cả 2
    const e = snapshot();
    text += ch;
    for (let i = 0; i < ch.length; i++) emph.push(e);
  }
  if (text.endsWith(' ')) {
    text = text.slice(0, -1);
    emph.pop();
  }
  return { text, emph };
}

/** Đoạn [start, end) có kiểu nhấn mạnh `type` không (≥ ratio ký tự không phải khoảng trắng / dấu câu). */
function isEmphasizedRange(line: MarkedLine, type: Emphasis, start: number, end: number, ratio = 0.6): boolean {
  let total = 0;
  let hit = 0;
  for (let i = Math.max(0, start); i < Math.min(end, line.text.length); i++) {
    if (/[\s.,:;()\[\]*、。．）（]/.test(line.text[i])) continue;
    total++;
    if (line.emph[i]?.[type]) hit++;
  }
  return total > 0 && hit / total >= ratio;
}

/** Lựa chọn được nhấn mạnh nếu phần nội dung, hoặc chữ cái A/B/C/D, được nhấn mạnh. */
function optionEmphasis(line: MarkedLine, prefixStart: number, textStart: number, end: number): EmphasisSet {
  const result: EmphasisSet = {};
  for (const t of EMPHASIS_PRIORITY) {
    if (isEmphasizedRange(line, t, textStart, end) || isEmphasizedRange(line, t, prefixStart, textStart, 1)) {
      result[t] = true;
    }
  }
  return result;
}

const CIRCLED = '①②③④⑤⑥';

/** "A"/"b"/"2"/"②" → 0-based index, ngược lại null. */
function answerToIndex(raw: string, optionCount: number): number | null {
  const v = normalizeLine(raw).replace(/^[\(\[]|[\)\]\.]$/g, '').trim();
  if (/^[A-Fa-f]$/.test(v)) return v.toUpperCase().charCodeAt(0) - 65;
  if (v.length === 1 && CIRCLED.includes(v)) return CIRCLED.indexOf(v);
  if (/^[1-6]$/.test(v) && optionCount > 0) return Number(v) - 1;
  return null;
}

// ───────────────────────── Regex nhận dạng dòng ─────────────────────────

const Q_PREFIX = String.raw`(?:câu\s*hỏi|câu|cau|question|q|bài|問題|問|第)`;
/** "Câu 1: ...", "Question 2. ...", "問題3 ..." */
const QUESTION_PREFIXED_RE = new RegExp(String.raw`^${Q_PREFIX}\s*(\d{1,3})\s*(?:問)?\s*[\.\):、\-]?\s*(.*)$`, 'i');
/** "1. ...", "2) ..." — bắt buộc có dấu phân cách + nội dung */
const QUESTION_NUMBERED_RE = /^(\d{1,3})\s*[\.\)、]\s*(\S.*)$/;
/** "A. ...", "(b) ...", "C: ...", có thể có * đánh dấu đúng ở đầu */
const OPTION_RE = /^(\*?)\s*\(?([A-Fa-f])\s*[\.\):]\s*(.*)$/;
const OPTION_CIRCLED_RE = /^(\*?)\s*([①②③④⑤⑥])\s*(.*)$/;
const ANSWER_RE = /^(?:đáp\s*án(?:\s*đúng)?|dap\s*an|đ\/a|answer|ans|correct(?:\s*answer)?|key|正解|答え|答)\s*[:\-]\s*(.+)$/i;
const ANSWER_KEY_HEADER_RE = /^(?:bảng\s*)?(?:đáp\s*án|dap\s*an|answer\s*key|answers|正解|解答)\s*:?\s*$/i;
const ANSWER_PAIR_RE = /(\d{1,3})\s*[\.\-:\)]?\s*([A-Fa-f①②③④⑤⑥])(?![A-Za-z])/g;
const POINTS_RE = /^(?:điểm|diem|points?|score|配点)\s*[:\-]\s*(\d+(?:[.,]\d+)?)/i;
const PASSAGE_RE = /^(?:đoạn\s*văn|doan\s*van|bài\s*đọc|passage|reading|本文|文章)\s*[:\-]\s*(.*)$/i;
const PASSAGE_END_RE = /^(?:-{3,}|hết\s*đoạn\s*văn|end\s*passage)$/i;
const EXPLAIN_RE = /^(?:giải\s*thích|giai\s*thich|lời\s*giải|explanation|explain|解説)\s*[:\-]\s*(.*)$/i;
const AUDIO_RE = /^(?:audio|link\s*nghe|nghe|video|url|音声)\s*[:\-]\s*(\S+)/i;
const TITLE_RE = /^(?:tiêu\s*đề|tên\s*bài|title)\s*[:\-]\s*(.+)$/i;
const DESC_RE = /^(?:mô\s*tả|description|hướng\s*dẫn)\s*[:\-]\s*(.+)$/i;
const TIME_RE = /^(?:thời\s*gian(?:\s*làm\s*bài)?|time(?:\s*limit)?)\s*[:\-]\s*(\d+)/i;
/** Lựa chọn đánh dấu đúng ở cuối: "... *", "... (đúng)", "... ✓" */
const CORRECT_SUFFIX_RE = /\s*(?:\*|\(\s*(?:đúng|correct|x)\s*\)|✓|✔)\s*$/i;

/** Tách "A. xxx B. yyy C. zzz" trên cùng một dòng thành nhiều lựa chọn. */
function splitInlineOptions(line: string, raw: string): { marked: boolean; letter: string; text: string; start: number; textStart: number; end: number }[] | null {
  const re = /(^|\s)(\*?)\(?([A-Fa-f])\s*[\.\)]\s+/g;
  const hits: { idx: number; len: number; marked: boolean; letter: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    hits.push({ idx: m.index + m[1].length, len: m[0].length - m[1].length, marked: m[2] === '*', letter: m[3].toUpperCase() });
  }
  if (hits.length < 2 || hits[0].idx !== 0) return null;
  // các chữ cái phải liên tiếp A, B, C...
  const base = hits[0].letter.charCodeAt(0);
  if (!hits.every((h, i) => h.letter.charCodeAt(0) === base + i)) return null;
  return hits.map((h, i) => {
    const end = i + 1 < hits.length ? hits[i + 1].idx : raw.length;
    return {
      marked: h.marked,
      letter: h.letter,
      text: raw.slice(h.idx + h.len, end).trim(),
      start: h.idx,
      textStart: h.idx + h.len,
      end
    };
  });
}

function newQuestion(content: string, passage: string | null, audio: string | null): ParsedQuestion {
  return {
    content,
    options: [],
    correctIndex: null,
    correctText: null,
    isWriting: false,
    passage,
    audioUrl: audio,
    points: 1,
    explanation: null,
    warnings: []
  };
}

function pushOption(q: ParsedQuestion, rawText: string, markedPrefix: boolean, emph: EmphasisSet = {}): void {
  let text = rawText.trim();
  let marked = markedPrefix;
  if (CORRECT_SUFFIX_RE.test(text)) {
    text = text.replace(CORRECT_SUFFIX_RE, '').trim();
    marked = true;
  }
  if (marked && q.correctIndex === null) q.correctIndex = q.options.length;
  for (const t of EMPHASIS_PRIORITY) {
    if (emph[t]) ((q.emphasized ??= {})[t] ??= []).push(q.options.length);
  }
  q.options.push(text);
}

// ───────────────────────── Phân tích văn bản (Word / PDF / TXT) ─────────────────────────

export function parseQuizText(text: string): QuizImportResult {
  const lines = text
    .split(/\r?\n/)
    .map(stripMarkers)
    .filter(l => l.text.length > 0)
    .map(marked => ({ raw: marked.text, norm: toAscii(marked.text), marked }));

  const meta: ParsedQuizMeta = {};
  const warnings: string[] = [];
  const questions: ParsedQuestion[] = [];
  const answerKey = new Map<number, string>();

  // Nếu file có đánh số câu hỏi thì chỉ nhận câu mới tại dòng có số (an toàn hơn).
  const hasNumbering = lines.some(({ norm: l }) => QUESTION_PREFIXED_RE.test(l) || (QUESTION_NUMBERED_RE.test(l) && !OPTION_RE.test(l)));

  let current: ParsedQuestion | null = null;
  let questionClosed = false; // đã gặp dòng "Đáp án" của câu hiện tại
  let passage: string | null = null;
  let collectingPassage = false;
  /** Link nghe dùng chung cho các câu phía sau (tới dòng Audio mới hoặc ---) */
  let audio: string | null = null;
  let inAnswerKey = false;
  let collectingExplain = false; // các dòng sau "Giải thích:" thuộc phần giải thích tới câu kế tiếp

  const startQuestion = (content: string) => {
    current = newQuestion(content, passage, audio);
    questionClosed = false;
    collectingExplain = false;
    collectingPassage = false;
    questions.push(current);
  };

  const collectKeyPairs = (s: string): number => {
    let count = 0;
    for (const m of s.matchAll(ANSWER_PAIR_RE)) {
      answerKey.set(Number(m[1]), m[2]);
      count++;
    }
    return count;
  };

  for (const { raw, norm: line, marked } of lines) {
    /** Lấy phần nội dung (nhóm bắt ở cuối dòng) từ dòng gốc, giữ nguyên chữ full-width. */
    const orig = (captured: string): string => raw.slice(raw.length - captured.length);

    // Bảng đáp án ở cuối file
    if (inAnswerKey) {
      if (collectKeyPairs(line) > 0) continue;
      inAnswerKey = false;
    }
    if (ANSWER_KEY_HEADER_RE.test(line)) {
      inAnswerKey = true;
      continue;
    }

    // Thông tin chung của bài
    if (!current) {
      let mm: RegExpMatchArray | null;
      if ((mm = line.match(TITLE_RE))) { meta.title = orig(mm[1]).trim(); continue; }
      if ((mm = line.match(DESC_RE))) { meta.description = orig(mm[1]).trim(); continue; }
      if ((mm = line.match(TIME_RE))) { meta.timeLimitMinutes = Number(mm[1]); continue; }
    }

    let m: RegExpMatchArray | null;

    if ((m = line.match(PASSAGE_RE))) {
      passage = orig(m[1]).trim();
      collectingPassage = true;
      continue;
    }
    if (PASSAGE_END_RE.test(line)) {
      passage = null;
      collectingPassage = false;
      audio = null;
      continue;
    }
    if ((m = line.match(AUDIO_RE))) {
      audio = m[1];
      // Dòng Audio nằm ngay sau dòng câu hỏi (chưa có lựa chọn) → áp luôn cho câu đó
      const cur = current as ParsedQuestion | null;
      if (cur && cur.options.length === 0 && !questionClosed && cur.audioUrl !== audio) cur.audioUrl = audio;
      continue;
    }

    // Câu hỏi có đánh số
    const qm = line.match(QUESTION_PREFIXED_RE) ?? (OPTION_RE.test(line) ? null : line.match(QUESTION_NUMBERED_RE));
    if (qm) {
      startQuestion(orig(qm[2]).trim());
      continue;
    }

    if (collectingPassage) {
      passage = passage ? `${passage}\n${raw}` : raw;
      continue;
    }

    const cur = current as ParsedQuestion | null;

    if (cur && (m = line.match(EXPLAIN_RE))) {
      const text = orig(m[1]).trim();
      cur.explanation = cur.explanation ? `${cur.explanation}\n${text}` : text;
      collectingExplain = true;
      continue;
    }

    if ((m = line.match(ANSWER_RE))) {
      // "Đáp án: 1-A, 2-B, 3-C" → bảng đáp án dạng một dòng
      const pairs = [...m[1].matchAll(ANSWER_PAIR_RE)];
      if (pairs.length >= 2) {
        collectKeyPairs(m[1]);
        continue;
      }
      if (cur) {
        const value = orig(m[1]).trim();
        const idx = answerToIndex(value, cur.options.length);
        if (idx !== null && cur.options.length > 0) {
          cur.correctIndex = idx;
        } else {
          const byText = cur.options.findIndex(o => toAscii(o).toLowerCase() === toAscii(value).toLowerCase());
          if (byText >= 0) cur.correctIndex = byText;
          else cur.correctText = value;
        }
        questionClosed = true;
      }
      continue;
    }

    if ((m = line.match(POINTS_RE))) {
      if (cur) cur.points = Math.max(1, Math.round(Number(m[1].replace(',', '.'))));
      continue;
    }

    // Giải thích nhiều dòng: chỉ khi file có đánh số câu (không đánh số thì dòng thường = câu hỏi mới)
    if (cur && collectingExplain && hasNumbering) {
      cur.explanation = cur.explanation ? `${cur.explanation}\n${raw}` : raw;
      continue;
    }

    // Lựa chọn
    if (cur && !questionClosed) {
      const inline = splitInlineOptions(line, raw);
      if (inline) {
        inline.forEach(o => pushOption(cur, o.text, o.marked, optionEmphasis(marked, o.start, o.textStart, o.end)));
        continue;
      }
      const om = line.match(OPTION_RE) ?? line.match(OPTION_CIRCLED_RE);
      if (om) {
        const textStart = raw.length - om[3].length;
        pushOption(cur, orig(om[3]), om[1] === '*', optionEmphasis(marked, 0, textStart, raw.length));
        continue;
      }
    }

    // Dòng thường
    if (!cur) {
      if (hasNumbering) continue; // tiêu đề / hướng dẫn trước câu 1
      startQuestion(raw);
      continue;
    }
    if (cur.options.length === 0 && !questionClosed) {
      cur.content = cur.content ? `${cur.content}\n${raw}` : raw;
      continue;
    }
    if (hasNumbering) {
      // dòng bị xuống hàng (thường gặp ở PDF) → nối vào lựa chọn cuối
      if (cur.options.length > 0 && !questionClosed) {
        cur.options[cur.options.length - 1] += ` ${raw}`;
      }
      continue;
    }
    if (cur.options.length === 1 && !questionClosed) {
      cur.options[0] += ` ${raw}`;
      continue;
    }
    // không đánh số: dòng thường sau phần lựa chọn = câu hỏi mới
    startQuestion(raw);
  }

  // Áp bảng đáp án (theo số thứ tự câu, 1-based)
  if (answerKey.size > 0) {
    questions.forEach((q, i) => {
      const key = answerKey.get(i + 1);
      if (key && q.correctIndex === null) q.correctIndex = answerToIndex(key, q.options.length);
    });
  }

  return finalize(questions, meta, warnings);
}

// ───────────────────────── Phân tích bảng (Excel / CSV) ─────────────────────────

type Cell = string | number | boolean | null | undefined;

const COL_MATCHERS: { key: string; re: RegExp }[] = [
  { key: 'optA', re: /^(?:(?:lựa\s*chọn|phương\s*án|đáp\s*án|option|choice)\s*)?a$/i },
  { key: 'optB', re: /^(?:(?:lựa\s*chọn|phương\s*án|đáp\s*án|option|choice)\s*)?b$/i },
  { key: 'optC', re: /^(?:(?:lựa\s*chọn|phương\s*án|đáp\s*án|option|choice)\s*)?c$/i },
  { key: 'optD', re: /^(?:(?:lựa\s*chọn|phương\s*án|đáp\s*án|option|choice)\s*)?d$/i },
  { key: 'answer', re: /^(?:đáp\s*án(?:\s*đúng)?|dap\s*an|answer|correct(?:\s*answer)?|key|正解)$/i },
  { key: 'content', re: /^(?:câu\s*hỏi|nội\s*dung(?:\s*câu\s*hỏi)?|question|content|問題)$/i },
  { key: 'points', re: /^(?:điểm|points?|score|配点)$/i },
  { key: 'passage', re: /^(?:đoạn\s*văn|bài\s*đọc|passage|reading|本文)$/i },
  { key: 'explanation', re: /^(?:giải\s*thích|giai\s*thich|lời\s*giải|explanation|解説)$/i },
  { key: 'audio', re: /^(?:audio|url\s*audio|link\s*nghe|nghe|video|音声)$/i },
  { key: 'order', re: /^(?:stt|thứ\s*tự|no\.?|#|order)$/i }
];

function cellText(c: Cell): string {
  if (c === null || c === undefined) return '';
  return cleanLine(String(c));
}

function detectHeader(row: Cell[]): Record<string, number> | null {
  const map: Record<string, number> = {};
  row.forEach((c, i) => {
    const t = normalizeLine(cellText(c));
    const hit = COL_MATCHERS.find(mm => mm.re.test(t));
    if (hit && map[hit.key] === undefined) map[hit.key] = i;
  });
  return map['content'] !== undefined && (map['optA'] !== undefined || map['answer'] !== undefined) ? map : null;
}

export function parseQuizRows(rows: Cell[][]): QuizImportResult {
  const nonEmpty = rows.filter(r => r.some(c => cellText(c) !== ''));
  if (nonEmpty.length === 0) return { questions: [], meta: {}, warnings: ['Sheet trống.'] };

  // Chỉ có 1 cột → coi như văn bản tự do
  const usedCols = new Set<number>();
  nonEmpty.forEach(r => r.forEach((c, i) => { if (cellText(c)) usedCols.add(i); }));
  if (usedCols.size === 1) {
    return parseQuizText(nonEmpty.map(r => r.map(cellText).join(' ')).join('\n'));
  }

  const warnings: string[] = [];
  let headerIdx = -1;
  let cols: Record<string, number> | null = null;
  for (let i = 0; i < Math.min(10, nonEmpty.length); i++) {
    cols = detectHeader(nonEmpty[i]);
    if (cols) { headerIdx = i; break; }
  }
  if (!cols) {
    // Không có dòng tiêu đề → mặc định: Câu hỏi | A | B | C | D | Đáp án | Điểm
    cols = { content: 0, optA: 1, optB: 2, optC: 3, optD: 4, answer: 5, points: 6 };
    warnings.push('Không tìm thấy dòng tiêu đề cột — đọc theo thứ tự mặc định: Câu hỏi | A | B | C | D | Đáp án | Điểm.');
  }

  const get = (r: Cell[], key: string): string => (cols![key] === undefined ? '' : cellText(r[cols![key]]));

  const questions: ParsedQuestion[] = [];
  for (const r of nonEmpty.slice(headerIdx + 1)) {
    const content = get(r, 'content');
    if (!content) continue;

    const passageCell = get(r, 'passage');
    const q = newQuestion(content, passageCell || null, get(r, 'audio') || null);
    ['optA', 'optB', 'optC', 'optD'].forEach(k => {
      const t = get(r, k);
      if (t) pushOption(q, t, false);
    });

    const ans = get(r, 'answer');
    if (ans) {
      const idx = answerToIndex(ans, q.options.length);
      if (idx !== null && q.options.length > 0) q.correctIndex = idx;
      else {
        const byText = q.options.findIndex(o => toAscii(o).toLowerCase() === toAscii(ans).toLowerCase());
        if (byText >= 0) q.correctIndex = byText;
        else q.correctText = ans;
      }
    }

    const pts = Number(toAscii(get(r, 'points')).replace(',', '.'));
    if (pts > 0) q.points = Math.round(pts);
    q.explanation = get(r, 'explanation') || null;
    questions.push(q);
  }

  return finalize(questions, {}, warnings);
}

// ───────────────────────── Hoàn thiện & kiểm tra ─────────────────────────

function finalize(questions: ParsedQuestion[], meta: ParsedQuizMeta, warnings: string[]): QuizImportResult {
  for (const q of questions) {
    q.content = q.content.trim();
    q.explanation = q.explanation?.trim() || null;
    const emphasized = q.emphasized ?? {};
    delete q.emphasized;
    q.options = q.options.map(o => o.trim()).filter(o => o.length > 0);

    if (q.options.length === 0) {
      if (q.correctText) {
        q.isWriting = true;
      } else {
        q.warnings.push('Không có lựa chọn và không có đáp án.');
      }
      continue;
    }

    if (q.correctText && q.correctIndex === null) {
      q.warnings.push(`Đáp án "${q.correctText}" không khớp lựa chọn nào — mặc định chọn A.`);
      q.correctText = null;
    }
    if (q.options.length > MAX_OPTIONS) {
      q.warnings.push(`Có ${q.options.length} lựa chọn, chỉ giữ ${MAX_OPTIONS} lựa chọn đầu.`);
      q.options = q.options.slice(0, MAX_OPTIONS);
    }
    if (q.options.length < 2) {
      q.warnings.push('Cần ít nhất 2 lựa chọn.');
    }
    // Đáp án theo định dạng trong Word (đỏ → gạch chân → in đậm) — chỉ dùng khi không có cách đánh dấu rõ ràng nào khác.
    // Kiểu nào chỉ có đúng 1 lựa chọn thì lấy; kiểu áp cho mọi lựa chọn (trang trí) thì bỏ qua.
    if (q.correctIndex === null) {
      let ambiguous: { type: Emphasis; count: number } | null = null;
      for (const t of EMPHASIS_PRIORITY) {
        const list = (emphasized[t] ?? []).filter(i => i < q.options.length);
        if (list.length === 1) {
          q.correctIndex = list[0];
          break;
        }
        if (list.length > 1 && list.length < q.options.length && !ambiguous) ambiguous = { type: t, count: list.length };
      }
      if (q.correctIndex === null && ambiguous) {
        q.warnings.push(`Có ${ambiguous.count} lựa chọn ${EMPHASIS_LABEL[ambiguous.type]} nên không xác định được đáp án — mặc định chọn A.`);
        q.correctIndex = 0;
      }
    }
    if (q.correctIndex === null) {
      q.warnings.push('Chưa xác định được đáp án đúng — mặc định chọn A.');
      q.correctIndex = 0;
    } else if (q.correctIndex >= q.options.length) {
      q.warnings.push('Đáp án đúng nằm ngoài các lựa chọn — mặc định chọn A.');
      q.correctIndex = 0;
    }
  }

  if (questions.length === 0) {
    warnings.push('Không nhận dạng được câu hỏi nào. Hãy kiểm tra lại định dạng file theo hướng dẫn.');
  }
  return { questions, meta, warnings };
}
