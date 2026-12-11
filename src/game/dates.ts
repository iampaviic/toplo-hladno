/** Everyone gets the same puzzle: the day rolls over at midnight in Croatia. */
export const TIME_ZONE = "Europe/Zagreb";

/** Day #1 of the game. */
export const EPOCH = "2026-12-01";

const MS_DAY = 86_400_000;

const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function zagrebParts(d: Date) {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: p.year, m: p.month, d: p.day, h: Number(p.hour), min: Number(p.minute), s: Number(p.second) };
}

/** Today's date in Croatia as YYYY-MM-DD. */
export function dayKey(now: Date = new Date()): string {
  const p = zagrebParts(now);
  return `${p.y}-${p.m}-${p.d}`;
}

function utcMs(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcMs(b) - utcMs(a)) / MS_DAY);
}

export function addDays(key: string, n: number): string {
  return new Date(utcMs(key) + n * MS_DAY).toISOString().slice(0, 10);
}

/** 0-based index of the day since EPOCH. */
export function dayIndex(key: string): number {
  return daysBetween(EPOCH, key);
}

/** Puzzle number shown to players (#1 on EPOCH). */
export function puzzleNumber(key: string): number {
  return dayIndex(key) + 1;
}

/** Seconds until the next puzzle (midnight in Croatia). */
export function secondsUntilNextDay(now: Date = new Date()): number {
  const p = zagrebParts(now);
  return 86_400 - (p.h * 3600 + p.min * 60 + p.s);
}

const MONTHS = ["sij", "velj", "ožu", "tra", "svi", "lip", "srp", "kol", "ruj", "lis", "stu", "pro"];

/** "11. pro" */
export function formatDayShort(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  return `${d}. ${MONTHS[m - 1]}`;
}

/** "11. pro 2026." */
export function formatDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return `${d}. ${MONTHS[m - 1]} ${y}.`;
}
