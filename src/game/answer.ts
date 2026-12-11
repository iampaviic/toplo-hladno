import { dayIndex } from "./dates";

/** Small deterministic PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(n: number, seed: number): number[] {
  const rand = mulberry32(seed);
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const cache = new Map<string, number[]>();

/**
 * Order of answers for one cycle. Every item appears exactly once per cycle,
 * and the first day of a cycle never repeats the last day of the previous one.
 */
function cycleOrder(n: number, seed: number, cycle: number): number[] {
  const key = `${n}:${seed}:${cycle}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const order = shuffled(n, (seed + Math.imul(cycle, 0x9e3779b1)) >>> 0);
  if (n > 2) {
    const prevLast = shuffled(n, (seed + Math.imul(cycle - 1, 0x9e3779b1)) >>> 0)[n - 1];
    if (order[0] === prevLast) [order[0], order[1]] = [order[1], order[0]];
  }
  cache.set(key, order);
  return order;
}

/** Index (into a list of n items) of the answer for the given day. */
export function dailyIndex(n: number, seed: number, day: string): number {
  const idx = dayIndex(day);
  const cycle = Math.floor(idx / n);
  const pos = ((idx % n) + n) % n;
  return cycleOrder(n, seed, cycle)[pos];
}

/** Pick a stable-ordered item for the day. Items are sorted by id so data rebuilds don't reshuffle. */
export function dailyAnswer<T extends { id: string }>(items: T[], seed: number, day: string): T {
  const sorted = [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sorted[dailyIndex(sorted.length, seed, day)];
}

export function randomAnswer<T>(items: T[], exclude?: T): T {
  const pool = exclude === undefined ? items : items.filter((i) => i !== exclude);
  return pool[Math.floor(Math.random() * pool.length)];
}
