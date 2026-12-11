import { describe, expect, it } from "vitest";
import { emojiFor, heat } from "../src/game/colour";
import { formatKm } from "../src/game/distance";
import { MODES } from "../src/game/modes";

describe("city distance (centre to centre)", () => {
  const d = MODES.grad.distanceKm;
  it("Split–Zadar ≈ 118 km", () => {
    expect(d("split", "zadar")).toBeGreaterThan(110);
    expect(d("split", "zadar")).toBeLessThan(125);
  });
  it("is 0 only for the answer itself", () => {
    expect(d("pula", "pula")).toBe(0);
    expect(d("kastav", "rijeka")).toBeGreaterThan(0);
  });
  it("is symmetric", () => {
    expect(d("osijek", "dubrovnik")).toBeCloseTo(d("dubrovnik", "osijek"), 6);
  });
});

describe("county distance (border to border)", () => {
  const d = MODES.zupanija.distanceKm;
  it("neighbours are 0", () => {
    expect(d("HR-17", "HR-15")).toBe(0); // Splitsko-dalmatinska – Šibensko-kninska
    expect(d("HR-21", "HR-01")).toBe(0); // Grad Zagreb – Zagrebačka
    expect(d("HR-18", "HR-08")).toBe(0); // Istarska – Primorsko-goranska
  });
  it("far apart counties are far", () => {
    expect(d("HR-18", "HR-16")).toBeGreaterThan(300); // Istra – Vukovarsko-srijemska
    expect(d("HR-20", "HR-19")).toBeGreaterThan(300); // Međimurje – Dubrovačko-neretvanska
  });
  it("matrix is symmetric with zero diagonal", () => {
    const ids = MODES.zupanija.items.map((i) => i.id);
    for (const a of ids) {
      expect(d(a, a)).toBe(0);
      for (const b of ids) expect(d(a, b)).toBe(d(b, a));
    }
  });
});

describe("formatting and colours", () => {
  it("formats like Globle", () => {
    expect(formatKm(3)).toBe("< 10 km");
    expect(formatKm(117.6)).toBe("~120 km");
  });
  it("gets hotter as distance shrinks", () => {
    expect(heat(0, 480)).toBe(1);
    expect(heat(480, 480)).toBe(0);
    expect(heat(50, 480)).toBeGreaterThan(heat(200, 480));
  });
  it("uses Globle's emoji thresholds", () => {
    expect(emojiFor(0, 480, true)).toBe("🟩");
    expect(emojiFor(30, 480)).toBe("🟥");
    expect(emojiFor(100, 480)).toBe("🟧");
    expect(emojiFor(200, 480)).toBe("🟨");
    expect(emojiFor(400, 480)).toBe("⬜");
  });
});
