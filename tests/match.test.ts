import { describe, expect, it } from "vitest";
import { norm } from "../src/game/match";
import { MODES } from "../src/game/modes";

const city = (s: string) => MODES.grad.matcher.find(s)?.name;
const county = (s: string) => MODES.zupanija.matcher.find(s)?.id;

describe("norm", () => {
  it("strips diacritics and case", () => {
    expect(norm("ŠIBENIK")).toBe("sibenik");
    expect(norm("Đakovo")).toBe("dakovo");
    expect(norm("  Ivanić-Grad ")).toBe("ivanic grad");
  });
});

describe("city matching", () => {
  it("ignores case and diacritics", () => {
    for (const s of ["Šibenik", "sibenik", "SIBENIK", " šibenik "]) expect(city(s)).toBe("Šibenik");
    expect(city("cakovec")).toBe("Čakovec");
    expect(city("djakovo")).toBe("Đakovo");
    expect(city("Ivanic Grad")).toBe("Ivanić-Grad");
  });

  it("accepts aliases and a 'Grad' prefix", () => {
    expect(city("Biograd")).toBe("Biograd na Moru");
    expect(city("Zelina")).toBe("Sveti Ivan Zelina");
    expect(city("Kostajnica")).toBe("Hrvatska Kostajnica");
    expect(city("Grad Split")).toBe("Split");
    expect(city("Grad Zagreb")).toBe("Zagreb");
    expect(city("Stari Grad")).toBe("Stari Grad");
  });

  it("rejects places that are not gradovi", () => {
    expect(city("Lobor")).toBeUndefined();
    expect(city("Baška")).toBeUndefined();
    expect(city("Sarajevo")).toBeUndefined();
  });

  it("has no alias pointing to two cities", () => {
    const seen = new Map<string, string>();
    for (const item of MODES.grad.items)
      for (const k of [item.name, ...item.aliases]) {
        const n = norm(k);
        expect(seen.get(n) ?? item.id, `"${k}"`).toBe(item.id);
        seen.set(n, item.id);
      }
  });

  it("suggests by prefix", () => {
    const names = MODES.grad.matcher.suggest("vr").map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(["Vrbovec", "Vrgorac", "Vrlika"]));
    expect(MODES.grad.matcher.suggest("zad")[0].name).toBe("Zadar");
  });
});

describe("county matching", () => {
  it("accepts full names, short names and aliases", () => {
    expect(county("Splitsko-dalmatinska županija")).toBe("HR-17");
    expect(county("splitsko dalmatinska")).toBe("HR-17");
    expect(county("Istra")).toBe("HR-18");
    expect(county("istarska zupanija")).toBe("HR-18");
    expect(county("Međimurje")).toBe("HR-20");
  });

  it("tells Zagreb city and Zagreb county apart", () => {
    expect(county("Zagreb")).toBe("HR-21");
    expect(county("Grad Zagreb")).toBe("HR-21");
    expect(county("Zagrebačka")).toBe("HR-01");
    expect(county("Zagrebačka županija")).toBe("HR-01");
  });
});
