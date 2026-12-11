import { describe, expect, it } from "vitest";
import { averageGuesses, liveStreak, recordWin } from "../src/game/stats";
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
