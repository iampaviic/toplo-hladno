import { describe, expect, it } from "vitest";
import { dailyAnswer, dailyIndex } from "../src/game/answer";
import { addDays, dayKey, EPOCH, formatDay, formatDayLong, formatDayShort, formatDayStamp } from "../src/game/dates";
import { MODES } from "../src/game/modes";

describe("daily answer", () => {
  it("is the same for the same day", () => {
    const m = MODES.grad;
    expect(dailyAnswer(m.items, m.seed, "2027-03-05").id).toBe(dailyAnswer(m.items, m.seed, "2027-03-05").id);
  });

  it("does not depend on input order", () => {
    const m = MODES.grad;
    const reversed = [...m.items].reverse();
    expect(dailyAnswer(reversed, m.seed, "2027-03-05").id).toBe(dailyAnswer(m.items, m.seed, "2027-03-05").id);
  });

  it.each([
    ["grad", 128],
    ["zupanija", 21],
  ] as const)("%s: every item once per cycle of %i days", (key, n) => {
    const m = MODES[key];
    expect(m.items).toHaveLength(n);
    for (let cycle = 0; cycle < 3; cycle++) {
      const seen = new Set<string>();
      for (let i = 0; i < n; i++) seen.add(dailyAnswer(m.items, m.seed, addDays(EPOCH, cycle * n + i)).id);
      expect(seen.size).toBe(n);
    }
  });

  it("never repeats on consecutive days (incl. cycle boundaries)", () => {
    for (const m of Object.values(MODES)) {
      let prev = "";
      for (let i = 0; i < m.items.length * 6; i++) {
        const id = dailyAnswer(m.items, m.seed, addDays(EPOCH, i)).id;
        expect(id).not.toBe(prev);
        prev = id;
      }
    }
  });

  it("works for days before the epoch", () => {
    const i = dailyIndex(21, 1, addDays(EPOCH, -5));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(21);
  });
});

describe("dates", () => {
  it("rolls over at midnight in Croatia, not UTC", () => {
    // 23:30 UTC on 10 Dec = 00:30 on 11 Dec in Zagreb (CET, UTC+1)
    expect(dayKey(new Date("2026-12-10T23:30:00Z"))).toBe("2026-12-11");
    expect(dayKey(new Date("2026-12-10T22:30:00Z"))).toBe("2026-12-10");
    // Summer time (CEST, UTC+2)
    expect(dayKey(new Date("2027-07-01T22:30:00Z"))).toBe("2027-07-02");
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("writes dates the Croatian way", () => {
    expect(formatDayLong("2026-12-11")).toBe("petak, 11. prosinca 2026.");
    expect(formatDayLong("2027-01-03")).toBe("nedjelja, 3. siječnja 2027.");
    expect(formatDayStamp("2026-12-11")).toBe("11 XII 2026");
    expect(formatDayShort("2026-12-11")).toBe("11. prosinca");
    expect(formatDay("2026-12-11")).toBe("11. 12. 2026.");
  });
});
