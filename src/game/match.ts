/** Lowercase, strip Croatian diacritics (đ → d), hyphens/dots → spaces. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/dž/g, "dz")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[-–.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Guessable {
  id: string;
  name: string;
  aliases: string[];
}

/** Words players may add that don't change which item they mean. */
const FILLER: RegExp[] = [/^grad (?=.)/, /\bzupanija\b/, /\bzup\b/];

function clean(s: string, fillers: RegExp[]): string {
  let n = norm(s);
  for (const f of fillers) n = n.replace(f, " ").replace(/\s+/g, " ").trim();
  return n;
}

export class Matcher<T extends Guessable> {
  private exact = new Map<string, T>();
  private entries: { key: string; item: T; primary: boolean }[] = [];

  constructor(
    private items: T[],
    private fillers: RegExp[] = FILLER,
  ) {
    for (const item of items) {
      const keys = [item.name, ...item.aliases];
      keys.forEach((k, i) => {
        // Exact forms: as written, and without filler words ("Grad Zagreb" → "zagreb").
        for (const form of new Set([norm(k), clean(k, fillers)])) {
          const prev = this.exact.get(form);
          if (prev && prev !== item) {
            // Ambiguous alias: the item whose *name* this is wins.
            if (norm(prev.name) === form) continue;
          }
          this.exact.set(form, item);
        }
        this.entries.push({ key: norm(k), item, primary: i === 0 });
      });
    }
  }

  /** Exact (diacritic/case-insensitive) match of a typed guess. */
  find(input: string): T | undefined {
    return this.exact.get(norm(input)) ?? this.exact.get(clean(input, this.fillers));
  }

  /** Autocomplete: names starting with the input first, then any word starting with it. */
  suggest(input: string, limit = 6, skip: Set<string> = new Set()): T[] {
    const q = norm(input);
    if (!q) return [];
    const scored = new Map<T, number>();
    for (const e of this.entries) {
      if (skip.has(e.item.id)) continue;
      let score = -1;
      if (e.key.startsWith(q)) score = e.primary ? 0 : 2;
      else if (e.key.split(" ").some((w) => w.startsWith(q))) score = e.primary ? 1 : 3;
      else if (q.length >= 3 && e.key.includes(q)) score = 4;
      if (score >= 0 && (scored.get(e.item) ?? 99) > score) scored.set(e.item, score);
    }
    return [...scored.entries()]
      .sort((a, b) => a[1] - b[1] || a[0].name.localeCompare(b[0].name, "hr"))
      .slice(0, limit)
      .map(([item]) => item);
  }

  /**
   * Best guess at what a mistyped name meant: a prefix/word match first ("Zagr" → Zagreb),
   * then the closest spelling within a small edit distance ("Zagrebb" → Zagreb).
   */
  didYouMean(input: string, skip: Set<string> = new Set()): T | undefined {
    const q = clean(input, this.fillers);
    if (!q) return undefined;
    const prefix = this.suggest(input, 1, skip)[0];
    if (prefix) return prefix;
    const limit = q.length <= 4 ? 1 : q.length <= 8 ? 2 : 3;
    let best: T | undefined;
    let bestD = limit + 1;
    for (const e of this.entries) {
      if (skip.has(e.item.id)) continue;
      const d = editDistance(q, clean(e.key, this.fillers), bestD);
      if (d < bestD) {
        bestD = d;
        best = e.item;
      }
    }
    return best;
  }

  get all(): T[] {
    return this.items;
  }
}

/** Levenshtein distance with an early exit once every path exceeds `cap`. */
export function editDistance(a: string, b: string, cap = Infinity): number {
  if (Math.abs(a.length - b.length) >= cap) return cap;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin >= cap) return cap;
    prev = cur;
  }
  return prev[b.length];
}
