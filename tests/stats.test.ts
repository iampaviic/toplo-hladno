import { describe, expect, it } from "vitest";
import { averageGuesses, backfillHistory, liveStreak, recentDays, recordDay, recordWin } from "../src/game/stats";
import { emptyStats } from "../src/game/storage";

describe("stats", () => {
  it("starts a streak on the first win", () => {
    const s = recordWin(emptyStats(), "2026-12-11", 5);
    expect(s).toMatchObject({ gamesWon: 1, currentStreak: 1, maxStreak: 1, lastWin: "2026-12-11", usedGuesses: [5] });
  });

  it("continues on consecutive days and breaks after a gap", () => {
    let s = recordWin(emptyStats(), "2026-12-11", 5);
    s = recordWin(s, "2026-12-12", 3);
    s = recordWin(s, "2026-12-13", 4);
    expect(s.currentStreak).toBe(3);
    s = recordWin(s, "2026-12-15", 2);
    expect(s.currentStreak).toBe(1);
    expect(s.maxStreak).toBe(3);
    expect(averageGuesses(s)).toBe(3.5);
  });

  it("counts a day only once", () => {
    const s = recordWin(emptyStats(), "2026-12-11", 5);
    expect(recordWin(s, "2026-12-11", 9)).toBe(s);
  });

  it("shows a broken streak as 0 (fixes Globle's stale streak)", () => {
    const s = recordWin(recordWin(emptyStats(), "2026-12-11", 5), "2026-12-12", 3);
    expect(liveStreak(s, "2026-12-12")).toBe(2);
    expect(liveStreak(s, "2026-12-13")).toBe(2);
    expect(liveStreak(s, "2026-12-14")).toBe(0);
  });
});

describe("history", () => {
  it("records a solved day once", () => {
    let h = recordDay({}, "grad", "2026-12-11", ["split", "ploce"]);
    h = recordDay(h, "grad", "2026-12-11", ["zadar"]);
    h = recordDay(h, "zupanija", "2026-12-11", ["HR-19"]);
    expect(h["2026-12-11"]).toEqual({ grad: { count: 2, guesses: ["split", "ploce"] }, zupanija: { count: 1, guesses: ["HR-19"] } });
  });

  it("rebuilds the current streak from old stats", () => {
    let s = recordWin(emptyStats(), "2026-12-05", 9);
    s = recordWin(s, "2026-12-09", 4);
    s = recordWin(s, "2026-12-10", 6);
    s = recordWin(s, "2026-12-11", 3);
    const h = backfillHistory({}, "grad", s);
    expect(Object.keys(h).sort()).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(h["2026-12-10"].grad).toEqual({ count: 6, guesses: null });
    expect(backfillHistory(h, "grad", s)).toBe(h);
  });

  it("lists the last 14 days, oldest first", () => {
    const h = recordDay({}, "grad", "2026-12-10", ["a", "b", "c"]);
    const days = recentDays(h, "grad", "2026-12-11");
    expect(days).toHaveLength(14);
    expect(days[0].day).toBe("2026-11-28");
    expect(days[12]).toEqual({ day: "2026-12-10", count: 3 });
    expect(days[13]).toEqual({ day: "2026-12-11", count: null });
  });
});
