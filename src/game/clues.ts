import { cityById, countyByIso } from "./data";
import type { ModeKey } from "./modes";
import { CLUE_COSTS } from "./score";

/** A clue about the answer. "outline" clues are drawn by the UI from the answer's shape. */
export interface Clue {
  label: string;
  cost: number;
  kind: "text" | "outline";
  text: string;
}

/** Županije with a coastline. */
export const COASTAL = new Set(["HR-08", "HR-09", "HR-13", "HR-15", "HR-17", "HR-18", "HR-19"]);

/** Neighbouring countries each županija touches (checked against the map's borders). */
export const BORDERS: Record<string, string[]> = {
  "HR-01": ["SI"],
  "HR-02": ["SI"],
  "HR-03": ["BA"],
  "HR-04": ["SI", "BA"],
  "HR-05": ["SI"],
  "HR-06": ["HU"],
  "HR-07": [],
  "HR-08": ["SI"],
  "HR-09": ["BA"],
  "HR-10": ["HU"],
  "HR-11": [],
  "HR-12": ["BA"],
  "HR-13": ["BA"],
  "HR-14": ["HU", "RS"],
  "HR-15": ["BA"],
  "HR-16": ["RS", "BA"],
  "HR-17": ["BA"],
  "HR-18": ["SI"],
  "HR-19": ["BA", "ME"],
  "HR-20": ["SI", "HU"],
  "HR-21": [],
};

/** Country names in the instrumental case, with the right form of "s/sa". */
const WITH: Record<string, string> = {
  SI: "sa Slovenijom",
  HU: "s Mađarskom",
  RS: "sa Srbijom",
  BA: "s Bosnom i Hercegovinom",
  ME: "s Crnom Gorom",
};

export function bordersText(iso: string): string {
  const list = BORDERS[iso] ?? [];
  if (!list.length) return "Ne graniči ni s jednom drugom državom.";
  return `Graniči ${list.map((c) => WITH[c]).join(" i ")}.`;
}

const n = (x: number) => x.toLocaleString("hr-HR");
const POP_STEPS = [5_000, 10_000, 20_000, 50_000, 100_000];

/** "Od 5.000 do 10.000 stanovnika." */
export function populationText(pop: number): string {
  if (pop < POP_STEPS[0]) return `Manje od ${n(POP_STEPS[0])} stanovnika.`;
  for (let i = 1; i < POP_STEPS.length; i++) if (pop < POP_STEPS[i]) return `Od ${n(POP_STEPS[i - 1])} do ${n(POP_STEPS[i])} stanovnika.`;
  return `Više od ${n(POP_STEPS.at(-1)!)} stanovnika.`;
}

/** The four clues for a puzzle, weakest first. */
export function cluesFor(mode: ModeKey, answer: string): Clue[] {
  const defs: Omit<Clue, "cost">[] =
    mode === "grad"
      ? (() => {
          const c = cityById.get(answer)!;
          return [
            { label: "Stanovnika", kind: "text", text: populationText(c.pop ?? 0) },
            { label: "Županija", kind: "text", text: `${countyByIso.get(c.county)!.name}.` },
            { label: "Obris", kind: "outline", text: "Obris gradskog područja." },
            { label: "Prvo slovo", kind: "text", text: `Počinje slovom ${c.name[0]}.` },
          ];
        })()
      : (() => {
          const c = countyByIso.get(answer)!;
          return [
            { label: "More", kind: "text", text: COASTAL.has(answer) ? "Izlazi na more." : "Nema izlaz na more." },
            { label: "Granica", kind: "text", text: bordersText(answer) },
            { label: "Obris", kind: "outline", text: "Obris županije." },
            { label: "Sjedište", kind: "text", text: `${c.seat}.` },
          ];
        })();
  return defs.map((d, i) => ({ ...d, cost: CLUE_COSTS[i] }));
}
