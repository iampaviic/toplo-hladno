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

  get all(): T[] {
    return this.items;
  }
}
