import { dailyAnswer } from "./answer";
import { addDays } from "./dates";
import { MODES, type ModeKey } from "./modes";
import type { History } from "./storage";

/** Dalmatian counties: Zadarska, Šibensko-kninska, Splitsko-dalmatinska, Dubrovačko-neretvanska. */
export const DALMATIA = ["HR-13", "HR-15", "HR-17", "HR-19"];
/** Slavonian counties: Virovitičko-podravska, Požeško-slavonska, Brodsko-posavska, Osječko-baranjska, Vukovarsko-srijemska. */
export const SLAVONIA = ["HR-10", "HR-11", "HR-12", "HR-14", "HR-16"];
/** The twelve gradovi that lie on islands. */
export const ISLAND_CITIES = ["cres", "krk", "rab", "pag", "novalja", "mali-losinj", "hvar", "stari-grad", "korcula", "vis", "komiza", "supetar"];

/** The answer of a solved day: the winning guess, or the daily answer for days rebuilt from old stats. */
export function answerOn(history: History, mode: ModeKey, day: string): string | undefined {
  const rec = history[day]?.[mode];
  if (!rec) return undefined;
  return rec.guesses?.at(-1) ?? dailyAnswer(MODES[mode].items, MODES[mode].seed, day).id;
}

/** Every answer solved in a mode, with the first day it was solved (oldest first). */
export function collected(history: History, mode: ModeKey): Map<string, string> {
  const out = new Map<string, string>();
  for (const day of Object.keys(history).sort()) {
    const id = answerOn(history, mode, day);
    if (id && !out.has(id)) out.set(id, day);
  }
  return out;
}

export type HonourKey = "iz-prve" | "tjedan" | "otocanin" | "dalmacija" | "slavonija" | "mjesec";

export interface Honour {
  key: HonourKey;
  name: string;
  /** What earns it, in a few words. */
  desc: string;
  /** The day it was earned; undefined while locked. */
  day?: string;
  /** How far along a locked honour is: [have, need]. */
  progress?: [number, number];
}

/** Day on which a run of consecutive solved days (either mode) first reached `n`, and the best run so far. */
function streakHonour(days: string[], n: number): { day?: string; best: number } {
  let run = 0;
  let best = 0;
  let prev = "";
  let day: string | undefined;
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    if (!day && run >= n) day = d;
    prev = d;
  }
  return { day, best };
}

/** Day on which the last county of a group was stamped. */
function groupHonour(stamps: Map<string, string>, group: string[]): { day?: string; have: number } {
  const days = group.map((iso) => stamps.get(iso)).filter((d): d is string => !!d);
  return { day: days.length === group.length ? days.sort().at(-1) : undefined, have: days.length };
}

/** The six honours, derived from the history alone (daily games only; practice never counts). */
export function honours(history: History): Honour[] {
  const days = Object.keys(history)
    .filter((d) => history[d].grad || history[d].zupanija)
    .sort();
  const stamps = collected(history, "zupanija");
  const cities = collected(history, "grad");
  const week = streakHonour(days, 7);
  const month = streakHonour(days, 30);
  const dalm = groupHonour(stamps, DALMATIA);
  const slav = groupHonour(stamps, SLAVONIA);
  const first = days.find((d) => history[d].grad?.count === 1);
  const island = [...cities].filter(([id]) => ISLAND_CITIES.includes(id)).map(([, d]) => d)[0];

  return [
    { key: "iz-prve", name: "Iz prve", desc: "grad dana u prvom pokušaju", day: first },
    { key: "tjedan", name: "Tjedan na karti", desc: "7 dana zaredom", day: week.day, progress: [Math.min(week.best, 7), 7] },
    { key: "otocanin", name: "Otočanin", desc: "pogodi otočni grad", day: island },
    { key: "dalmacija", name: "Cijela Dalmacija", desc: "sve 4 dalmatinske županije", day: dalm.day, progress: [dalm.have, 4] },
    { key: "slavonija", name: "Slavonski krug", desc: "svih 5 slavonskih županija", day: slav.day, progress: [slav.have, 5] },
    { key: "mjesec", name: "Mjesec na karti", desc: "30 dana zaredom", day: month.day, progress: [Math.min(month.best, 30), 30] },
  ];
}

/** Honours present in `after` but not yet earned in `before`. */
export function newHonours(before: History, after: History): Honour[] {
  const had = new Set(
    honours(before)
      .filter((h) => h.day)
      .map((h) => h.key),
  );
  return honours(after).filter((h) => h.day && !had.has(h.key));
}
