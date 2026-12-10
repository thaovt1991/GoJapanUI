/**
 * Cây bài học: bài học lưu thành mảng phẳng, mỗi bài trỏ tới bài cha (parent = rỗng → bài cấp 1),
 * `order` là thứ tự trong cùng một cha. Tối đa MAX_LESSON_DEPTH cấp.
 * Quy tắc sắp xếp giống backend (LessonTree.OrderByTree): cha trước, các con theo order,
 * trùng order thì giữ thứ tự gốc trong mảng.
 */
export const MAX_LESSON_DEPTH = 4;

export interface LessonTreeNode<T> {
  item: T;
  key: string;
  /** Khóa bài cha, '' = bài cấp 1 (kể cả khi bài cha không còn tồn tại) */
  parentKey: string;
  /** Cấp, bắt đầu từ 1 */
  depth: number;
  /** Số hiển thị theo vị trí trong cây, vd "1.2.3" */
  number: string;
  /** Số mục con trực tiếp */
  childCount: number;
  /** Vị trí trong mảng gốc */
  index: number;
}

export interface LessonTreeAccessors<T> {
  key: (item: T) => string;
  parent: (item: T) => string | null | undefined;
  order: (item: T) => number;
}

/** Làm phẳng cây theo thứ tự đọc (duyệt theo chiều sâu). */
export function flattenLessonTree<T>(items: readonly T[], acc: LessonTreeAccessors<T>): LessonTreeNode<T>[] {
  const keys = new Set(items.map(acc.key));
  const children = new Map<string, { item: T; index: number }[]>();
  items.forEach((item, index) => {
    const p = acc.parent(item) || '';
    const parentKey = p && keys.has(p) && p !== acc.key(item) ? p : '';
    const list = children.get(parentKey) ?? [];
    list.push({ item, index });
    children.set(parentKey, list);
  });
  children.forEach(list => list.sort((a, b) => (Number(acc.order(a.item)) || 0) - (Number(acc.order(b.item)) || 0) || a.index - b.index));

  const result: LessonTreeNode<T>[] = [];
  const visited = new Set<string>();
  const visit = (parentKey: string, depth: number, prefix: string) => {
    (children.get(parentKey) ?? []).forEach((child, i) => {
      const key = acc.key(child.item);
      if (visited.has(key)) return;
      visited.add(key);
      const number = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
      result.push({ item: child.item, key, parentKey, depth, number, childCount: children.get(key)?.length ?? 0, index: child.index });
      visit(key, depth + 1, number);
    });
  };
  visit('', 1, '');

  // Dữ liệu lỗi (vòng lặp) — vẫn hiện ở cấp 1 để không mất bài
  items.forEach((item, index) => {
    const key = acc.key(item);
    if (visited.has(key)) return;
    visited.add(key);
    result.push({ item, key, parentKey: '', depth: 1, number: '?', childCount: 0, index });
  });
  return result;
}

/** Khóa của mọi con cháu (không gồm chính nó). */
export function descendantKeys<T>(nodes: readonly LessonTreeNode<T>[], key: string): Set<string> {
  const result = new Set<string>();
  let added = true;
  while (added) {
    added = false;
    for (const n of nodes) {
      if (!result.has(n.key) && (n.parentKey === key || result.has(n.parentKey))) {
        result.add(n.key);
        added = true;
      }
    }
  }
  return result;
}

/** Khóa các bài tổ tiên, từ cấp 1 xuống bài cha trực tiếp. */
export function ancestorKeys<T>(nodes: readonly LessonTreeNode<T>[], key: string): string[] {
  const byKey = new Map(nodes.map(n => [n.key, n]));
  const result: string[] = [];
  let current = byKey.get(key);
  while (current?.parentKey && !result.includes(current.parentKey)) {
    result.unshift(current.parentKey);
    current = byKey.get(current.parentKey);
  }
  return result;
}

/** Chiều cao nhánh: bài không có con = 1, có con = 2, ... */
export function subtreeHeight<T>(nodes: readonly LessonTreeNode<T>[], key: string): number {
  const self = nodes.find(n => n.key === key);
  if (!self) return 1;
  const desc = descendantKeys(nodes, key);
  const maxDepth = nodes.filter(n => desc.has(n.key)).reduce((m, n) => Math.max(m, n.depth), self.depth);
  return maxDepth - self.depth + 1;
}

export interface LessonParentOption {
  /** '' = bài cấp 1 */
  key: string;
  label: string;
}

/**
 * Các bài có thể làm cha cho bài `key` (null = bài mới chưa có trong cây):
 * loại chính nó và con cháu, loại bài mà nếu chuyển vào sẽ làm cây vượt quá MAX_LESSON_DEPTH cấp.
 */
export function lessonParentOptions<T>(nodes: readonly LessonTreeNode<T>[], key: string | null, title: (item: T) => string): LessonParentOption[] {
  const excluded = key ? descendantKeys(nodes, key).add(key) : new Set<string>();
  const height = key ? subtreeHeight(nodes, key) : 1;
  const options: LessonParentOption[] = [{ key: '', label: 'Bài cấp 1 (không thuộc mục nào)' }];
  for (const n of nodes) {
    if (excluded.has(n.key) || n.depth + height > MAX_LESSON_DEPTH) continue;
    // Dùng khoảng trắng không ngắt để thụt lề trong <option>
    options.push({ key: n.key, label: `${'   '.repeat(n.depth - 1)}${n.number}. ${title(n.item) || '(chưa có tiêu đề)'}` });
  }
  return options;
}

/** Khóa tạm cho bài học mới chưa lưu (backend đổi sang LessonId thật khi lưu). */
export function newLessonKey(): string {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `new-${rand}`;
}

/**
 * Ghi nhớ cây và danh sách "Thuộc mục" cho template: chỉ tính lại khi khóa / cha / thứ tự / tiêu đề đổi,
 * để getter trong template trả về cùng một mảng giữa các lần kiểm tra thay đổi.
 */
export class LessonTreeMemo<T> {
  private signature: string | null = null;
  private nodes: LessonTreeNode<T>[] = [];
  private options = new Map<string, LessonParentOption[]>();

  constructor(private readonly acc: LessonTreeAccessors<T> & { title: (item: T) => string }) {}

  tree(items: readonly T[]): LessonTreeNode<T>[] {
    const sig = items.map(i => `${this.acc.key(i)}\u0001${this.acc.parent(i) ?? ''}\u0001${this.acc.order(i)}\u0001${this.acc.title(i)}`).join('\u0002');
    if (sig !== this.signature) {
      this.signature = sig;
      this.nodes = flattenLessonTree(items, this.acc);
      this.options = new Map();
    }
    return this.nodes;
  }

  /** Danh sách chọn bài cha cho bài `key` (null = bài mới). */
  parentOptions(items: readonly T[], key: string | null): LessonParentOption[] {
    const nodes = this.tree(items);
    const cacheKey = key ?? '';
    let result = this.options.get(cacheKey);
    if (!result) {
      result = lessonParentOptions(nodes, key, this.acc.title);
      this.options.set(cacheKey, result);
    }
    return result;
  }

  /** Thứ tự gợi ý cho bài mới trong mục `parentKey` (bỏ qua bài `excludeKey`). */
  nextOrder(items: readonly T[], parentKey: string, excludeKey?: string): number {
    const orders = this.tree(items)
      .filter(n => n.parentKey === parentKey && n.key !== excludeKey)
      .map(n => Number(this.acc.order(n.item)) || 0);
    return orders.length ? Math.max(...orders) + 1 : 1;
  }
}
