import { ChatMessage } from '../../../models';

/** Hai tin cùng người gửi cách nhau quá khoảng này thì tách nhóm mới. */
const GROUP_GAP_MS = 5 * 60 * 1000;
const DAY_MS = 86_400_000;

/** Một dòng trong khung tin nhắn: vạch ngăn ngày hoặc một tin nhắn. */
export type ChatRow =
  | { kind: 'date'; key: string; label: string }
  | {
      kind: 'msg';
      key: string;
      msg: ChatMessage;
      mine: boolean;
      bot: boolean;
      /** Tin đầu nhóm → hiện tên người gửi. */
      first: boolean;
      /** Tin cuối nhóm → hiện ảnh đại diện + giờ. */
      last: boolean;
    };

/** Thời điểm gửi (ms); timestamp lỗi → 0. */
export function messageTime(message: ChatMessage): number {
  const time = new Date(message.timestamp).getTime();
  return Number.isFinite(time) ? time : 0;
}

export function sortMessages(messages: ChatMessage[]): ChatMessage[] {
  return [...messages].sort((a, b) => messageTime(a) - messageTime(b));
}

/** Gom tin theo ngày (chèn vạch ngăn) và theo người gửi liên tiếp. */
export function buildChatRows(messages: ChatMessage[], isMine: (msg: ChatMessage) => boolean): ChatRow[] {
  const rows: ChatRow[] = [];
  let lastDay = '';

  messages.forEach((msg, i) => {
    const time = messageTime(msg);
    const day = dayKey(time);
    if (day !== lastDay) {
      rows.push({ kind: 'date', key: `d-${day}`, label: dayLabel(time) });
      lastDay = day;
    }

    const prev = messages[i - 1];
    const next = messages[i + 1];
    rows.push({
      kind: 'msg',
      key: msg.id || `m-${i}`,
      msg,
      mine: !msg.isFromBot && isMine(msg),
      bot: msg.isFromBot,
      first: !prev || !sameGroup(prev, msg),
      last: !next || !sameGroup(msg, next)
    });
  });
  return rows;
}

/** Chữ viết tắt cho ảnh đại diện: "Nguyễn Văn An" → "NA". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Màu nền ảnh đại diện cố định theo seed (thường là userId). */
export function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return `hsl(${Math.abs(hash) % 360} 60% 45%)`;
}

/** "Vừa xong", "5 phút", "14:20", "Hôm qua", "Th 3", "12/05". */
export function relativeTime(value: number | string | undefined): string {
  if (value === undefined || value === '') return '';
  const time = typeof value === 'number' ? value : new Date(value).getTime();
  if (!Number.isFinite(time)) return '';

  const now = Date.now();
  const diff = now - time;
  if (diff < 60_000) return 'Vừa xong';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} phút`;

  const date = new Date(time);
  const today = startOfDay(now);
  if (time >= today) return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (time >= today - DAY_MS) return 'Hôm qua';
  if (time >= today - 6 * DAY_MS) {
    return ['CN', 'Th 2', 'Th 3', 'Th 4', 'Th 5', 'Th 6', 'Th 7'][date.getDay()];
  }
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

function sameGroup(a: ChatMessage, b: ChatMessage): boolean {
  const senderA = a.isFromBot ? 'bot' : a.senderId;
  const senderB = b.isFromBot ? 'bot' : b.senderId;
  if (senderA !== senderB) return false;
  const ta = messageTime(a);
  const tb = messageTime(b);
  return dayKey(ta) === dayKey(tb) && Math.abs(tb - ta) <= GROUP_GAP_MS;
}

function startOfDay(time: number): number {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayKey(time: number): string {
  const d = new Date(time);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(time: number): string {
  const today = startOfDay(Date.now());
  if (time >= today) return 'Hôm nay';
  if (time >= today - DAY_MS) return 'Hôm qua';
  const d = new Date(time);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
