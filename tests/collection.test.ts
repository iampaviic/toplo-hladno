import { describe, expect, it } from "vitest";
import { dailyAnswer } from "../src/game/answer";
import { addDays } from "../src/game/dates";
import { DALMATIA, answerOn, collected, honours, newHonours } from "../src/game/collection";
import { MODES } from "../src/game/modes";
import { recordDay } from "../src/game/stats";
import type { History } from "../src/game/storage";

const START = "2026-12-01";
/** Solve `n` consecutive days from START in one mode, each in `count` guesses, ending on the real answer. */
function solveDays(n: number, mode: "grad" | "zupanija", count = 3, from = START, h: History = {}): History {
  let out = h;
  for (let i = 0; i < n; i++) {
    const day = addDays(from, i);
    const answer = dailyAnswer(MODES[mode].items, MODES[mode].seed, day).id;
    const misses = MODES[mode].items.filter((x) => x.id !== answer).slice(0, count - 1).map((x) => x.id);
    out = recordDay(out, mode, day, [...misses, answer]);
  }
  return out;
}

const get = (h: History, key: string) => honours(h).find((x) => x.key === key)!;

describe("collection", () => {
  it("reads the answer from the winning guess, or from the daily seed for rebuilt days", () => {
    const h: History = { "2026-12-05": { grad: { count: 4, guesses: ["zadar", "split", "sinj", "ploce"] }, zupanija: { count: 2, guesses: null } } };
    expect(answerOn(h, "grad", "2026-12-05")).toBe("ploce");
    expect(answerOn(h, "zupanija", "2026-12-05")).toBe(dailyAnswer(MODES.zupanija.items, MODES.zupanija.seed, "2026-12-05").id);
    expect(answerOn(h, "grad", "2026-12-06")).toBeUndefined();
  });

  it("keeps the first day each county was stamped", () => {
    const h = solveDays(30, "zupanija");
    const stamps = collected(h, "zupanija");
    expect(stamps.size).toBe(21);
    const firstDays = [...stamps.values()];
    expect(new Set(firstDays).size).toBe(21);
    expect(firstDays.every((d) => d < addDays(START, 21))).toBe(true);
  });

  it("earns the streak honours on the 7th and 30th day in a row", () => {
    expect(get(solveDays(6, "grad"), "tjedan")).toMatchObject({ day: undefined, progress: [6, 7] });
    expect(get(solveDays(7, "grad"), "tjedan").day).toBe(addDays(START, 6));
    const gap = solveDays(5, "grad", 3, addDays(START, 7), solveDays(6, "grad"));
    expect(get(gap, "tjedan")).toMatchObject({ day: undefined, progress: [6, 7] });
    const month = solveDays(30, "zupanija");
    expect(get(month, "mjesec").day).toBe(addDays(START, 29));
  });

  it("earns Iz prve only for a city solved in one guess", () => {
    expect(get(solveDays(3, "zupanija", 1), "iz-prve").day).toBeUndefined();
    expect(get(solveDays(3, "grad", 1), "iz-prve").day).toBe(START);
  });

  it("earns Cijela Dalmacija on the day the fourth Dalmatian county is stamped", () => {
    const h = solveDays(30, "zupanija");
    const stamps = collected(h, "zupanija");
    const last = DALMATIA.map((iso) => stamps.get(iso)!).sort().at(-1);
    expect(get(h, "dalmacija")).toMatchObject({ day: last, progress: [4, 4] });
  });

  it("reports only newly earned honours", () => {
    const before = solveDays(6, "grad");
    const after = solveDays(7, "grad");
    expect(newHonours(before, after).map((h) => h.key)).toContain("tjedan");
    expect(newHonours(after, after)).toEqual([]);
  });
});
