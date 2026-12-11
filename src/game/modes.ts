import { cities, cityById, counties, countyByIso, countyCentre, countyDistanceKm, meta } from "./data";
import { bearingDeg } from "./direction";
import { haversineKm } from "./distance";
import { Matcher, type Guessable } from "./match";

export type ModeKey = "grad" | "zupanija";

export interface ModeItem extends Guessable {
  /** Secondary line shown in lists/autocomplete. */
  detail: string;
}

export interface ModeDef {
  key: ModeKey;
  tab: string;
  /** "Pogodi tajanstveni grad" / "Pogodi tajanstvenu županiju". */
  prompt: string;
  /** Empty state under the input: how to play, in two lines. */
  emptyHint: string;
  /** "grad" / "županija" — used in "Novi … za 05:12:33". */
  nextLabel: string;
  /** "Tajanstveni grad" / "Tajanstvena županija". */
  mysteryNom: string;
  placeholder: string;
  notFound: (input: string) => string;
  items: ModeItem[];
  matcher: Matcher<ModeItem>;
  maxKm: number;
  seed: number;
  distanceKm(a: string, b: string): number;
  /** Direction from guess `a` to answer `b`, degrees clockwise from north. */
  bearing(a: string, b: string): number;
  /** Extra facts revealed when the puzzle is solved. */
  facts(id: string): string;
}

const fmtInt = (n: number) => n.toLocaleString("hr-HR");

const cityItems: ModeItem[] = cities.map((c) => ({
  id: c.id,
  name: c.name,
  aliases: c.aliases,
  detail: countyByIso.get(c.county)!.short,
}));

const countyItems: ModeItem[] = counties.map((c) => ({
  id: c.iso,
  name: c.name,
  aliases: [c.short, ...c.aliases],
  detail: `sjedište: ${c.seat}`,
}));

export const MODES: Record<ModeKey, ModeDef> = {
  grad: {
    key: "grad",
    tab: "Grad dana",
    prompt: "Pogodi tajanstveni grad",
    emptyHint: "Upiši bilo koji od 128 gradova. Pokušaj se oboji na karti: što toplija boja, to si bliže.",
    nextLabel: "Novi grad",
    mysteryNom: "Tajanstveni grad",
    placeholder: "npr. Varaždin",
    notFound: (s) => `Nema grada „${s}”.`,
    items: cityItems,
    matcher: new Matcher(cityItems),
    maxKm: meta.cityMaxKm,
    seed: 0x5eed_c17e,
    distanceKm(a, b) {
      const x = cityById.get(a)!;
      const y = cityById.get(b)!;
      return a === b ? 0 : haversineKm(x.lat, x.lon, y.lat, y.lon);
    },
    bearing(a, b) {
      const x = cityById.get(a)!;
      const y = cityById.get(b)!;
      return bearingDeg(x.lat, x.lon, y.lat, y.lon);
    },
    facts(id) {
      const c = cityById.get(id)!;
      const county = countyByIso.get(c.county)!;
      const pop = c.pop ? ` · ${fmtInt(c.pop)} stanovnika` : "";
      return `${county.name}${pop}`;
    },
  },
  zupanija: {
    key: "zupanija",
    tab: "Županija dana",
    prompt: "Pogodi tajanstvenu županiju",
    emptyHint: "Upiši bilo koju od 21 županije. Što toplija boja, to si bliže; susjedne županije su 0 km daleko.",
    nextLabel: "Nova županija",
    mysteryNom: "Tajanstvena županija",
    placeholder: "npr. Istarska",
    notFound: (s) => `Nema županije „${s}”.`,
    items: countyItems,
    matcher: new Matcher(countyItems),
    maxKm: meta.countyMaxKm,
    seed: 0x2a9a_0021,
    distanceKm: (a, b) => countyDistanceKm(a, b),
    bearing(a, b) {
      const x = countyCentre.get(a)!;
      const y = countyCentre.get(b)!;
      return bearingDeg(x.lat, x.lon, y.lat, y.lon);
    },
    facts(id) {
      const c = countyByIso.get(id)!;
      return `Sjedište: ${c.seat} · ${fmtInt(c.areaKm2)} km² · ${c.cities} ${c.cities === 1 ? "grad" : c.cities < 5 ? "grada" : "gradova"}`;
    },
  },
};
