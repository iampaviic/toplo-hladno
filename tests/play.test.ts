import { describe, expect, it } from "vitest";
import { BORDERS, COASTAL, cluesFor, populationText } from "../src/game/clues";
import { cities, counties, countyByIso, countyCentre } from "../src/game/data";
import { COMPASS, bearingDeg, compass8 } from "../src/game/direction";
import { MODES } from "../src/game/modes";
import { CLUE_COSTS, MIN_POINTS, START_POINTS, clueReady, cluesCost, points } from "../src/game/score";
import { emojiRows, shareText } from "../src/game/share";
import { averagePoints, recordDay, recordWin } from "../src/game/stats";
import { emptyStats } from "../src/game/storage";
import { bodova, plural, pokusaja, tragova } from "../src/game/words";

const dir = (from: string, to: string, key: "grad" | "zupanija" = "grad") => COMPASS[compass8(MODES[key].bearing(from, to))];

describe("direction", () => {
  it("snaps bearings to the eight compass points", () => {
    expect(compass8(0)).toBe(0);
    expect(compass8(22)).toBe(0);
    expect(compass8(23)).toBe(1);
    expect(compass8(180)).toBe(4);
    expect(compass8(338)).toBe(0);
    expect(compass8(-45)).toBe(7);
  });

  it("points from the guess towards the answer", () => {
    expect(bearingDeg(45, 15, 46, 15)).toBeCloseTo(0, 5);
    expect(dir("zagreb", "osijek")).toBe("istok");
    expect(dir("osijek", "zagreb")).toBe("zapad");
    expect(dir("split", "dubrovnik")).toBe("jugoistok");
    expect(dir("dubrovnik", "zagreb")).toBe("sjeverozapad");
    expect(dir("rijeka", "pula")).toBe("jugozapad");
    expect(dir("zadar", "gospic")).toBe("sjever");
    expect(dir("split", "osijek")).toBe("sjeveroistok");
  });

  it("works between županije too", () => {
    expect(countyCentre.size).toBe(21);
    expect(dir("HR-18", "HR-14", "zupanija")).toBe("istok");
    expect(dir("HR-20", "HR-19", "zupanija")).toBe("jug");
  });
});

describe("points", () => {
  it("starts at 1000 and loses 50 per wrong guess", () => {
    expect(points(0, false, 0)).toBe(START_POINTS);
    expect(points(1, true, 0)).toBe(1000);
    expect(points(4, true, 0)).toBe(850);
    expect(points(3, false, 0)).toBe(850);
  });

  it("charges for clues, in order", () => {
    expect(cluesCost(0)).toBe(0);
    expect(cluesCost(2)).toBe(CLUE_COSTS[0] + CLUE_COSTS[1]);
    expect(points(4, true, 2)).toBe(850 - 250);
  });

  it("never drops below the minimum", () => {
    expect(points(40, true, 4)).toBe(MIN_POINTS);
  });

  it("opens clues only after three guesses, one at a time, at most four", () => {
    expect(clueReady(2, 0, false)).toBe(false);
    expect(clueReady(3, 0, false)).toBe(true);
    expect(clueReady(3, 4, false)).toBe(false);
    expect(clueReady(5, 1, true)).toBe(false);
  });
});

describe("clues", () => {
  it("gives four clues per puzzle with rising costs", () => {
    for (const key of ["grad", "zupanija"] as const) {
      const answer = MODES[key].items[0].id;
      const clues = cluesFor(key, answer);
      expect(clues).toHaveLength(4);
      expect(clues.map((c) => c.cost)).toEqual([...CLUE_COSTS]);
      expect(clues.filter((c) => c.kind === "outline")).toHaveLength(1);
    }
  });

  it("describes a grad", () => {
    const [pop, county, , letter] = cluesFor("grad", "ploce");
    expect(pop.text).toBe("Od 5.000 do 10.000 stanovnika.");
    expect(county.text).toBe("Dubrovačko-neretvanska županija.");
    expect(letter.text).toBe("Počinje slovom P.");
  });

  it("bands populations", () => {
    expect(populationText(4999)).toBe("Manje od 5.000 stanovnika.");
    expect(populationText(5000)).toBe("Od 5.000 do 10.000 stanovnika.");
    expect(populationText(767_131)).toBe("Više od 100.000 stanovnika.");
    expect(cities.every((c) => c.pop && c.pop > 0)).toBe(true);
  });

  it("no grad starts with a two-letter Croatian letter", () => {
    expect(cities.filter((c) => /^(Lj|Nj|Dž)/.test(c.name))).toEqual([]);
  });

  it("describes a županija", () => {
    const [sea, border, , seat] = cluesFor("zupanija", "HR-19");
    expect(sea.text).toBe("Izlazi na more.");
    expect(border.text).toBe("Graniči s Bosnom i Hercegovinom i s Crnom Gorom.");
    expect(seat.text).toBe("Dubrovnik.");
    expect(cluesFor("zupanija", "HR-21")[1].text).toBe("Ne graniči ni s jednom drugom državom.");
    expect(cluesFor("zupanija", "HR-20")[1].text).toBe("Graniči sa Slovenijom i s Mađarskom.");
  });

  it("covers every županija", () => {
    for (const c of counties) expect(BORDERS[c.iso]).toBeDefined();
    expect([...COASTAL].map((iso) => countyByIso.get(iso)!.short).sort()).toEqual(
      ["Dubrovačko-neretvanska", "Istarska", "Ličko-senjska", "Primorsko-goranska", "Splitsko-dalmatinska", "Šibensko-kninska", "Zadarska"].sort(),
    );
  });
});

describe("words", () => {
  it("uses Croatian plurals", () => {
    expect(plural(1, "a", "b", "c")).toBe("a");
    expect(plural(3, "a", "b", "c")).toBe("b");
    expect(plural(12, "a", "b", "c")).toBe("c");
    expect(plural(21, "a", "b", "c")).toBe("a");
    expect(pokusaja(1)).toBe("1 pokušaj");
    expect(pokusaja(4)).toBe("4 pokušaja");
    expect(tragova(2)).toBe("2 traga");
    expect(tragova(0)).toBe("0 tragova");
    expect(bodova(850)).toBe("850 bodova");
  });
});

describe("share and stats", () => {
  it("marks opened clues in the squares and shows the points", () => {
    const grad = MODES.grad;
    const guesses = ["osijek", "zadar", "senj", "rijeka", "pazin"];
    const rows = emojiRows(grad, guesses, "pazin", [3]);
    expect([...rows.replace(/\n/g, "")].filter((ch) => ch === "💡")).toHaveLength(1);
    expect(rows.indexOf("💡")).toBeGreaterThan(0);
    expect(rows.endsWith("🟩")).toBe(true);
    const text = shareText({ mode: grad, puzzle: 11, dateLabel: "11. 12. 2026.", guesses, answer: "pazin", streak: 3, points: 650, cluesAt: [3] });
    expect(text).toContain("🏅 650 bodova (5 pokušaja, 1 trag)");
    expect(text).toContain("🔥 Niz: 3");
  });

  it("keeps points in stats and history", () => {
    let s = recordWin(emptyStats(), "2026-12-11", 4, 850);
    s = recordWin(s, "2026-12-12", 2, 950);
    expect(s.scores).toEqual([850, 950]);
    expect(averagePoints(s)).toBe(900);
    expect(averagePoints(emptyStats())).toBe(0);
    const h = recordDay({}, "grad", "2026-12-11", ["split", "ploce"], { points: 950, clues: 0 });
    expect(h["2026-12-11"].grad).toMatchObject({ count: 2, points: 950, clues: 0 });
  });
});
