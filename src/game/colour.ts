import { hcl } from "d3-color";
import { interpolateHcl } from "d3-interpolate";
import { scaleLinear } from "d3-scale";
import { interpolateGreys } from "d3-scale-chromatic";

export interface Theme {
  highContrast: boolean;
}

/** The answer: a verdigris wash with a darker outline, like a coloured-in atlas plate. */
export const SOLVED_WASH = "#7fbf95";
export const SOLVED_LINE = "#2b7a52";

/** Watercolour heat ramp, pale ochre (far) to madder red (near), interpolated in HCL. */
const RAMP = scaleLinear<string>()
  .domain([0, 0.45, 0.75, 1])
  .range(["#ead499", "#f09b48", "#de602f", "#ae2e2a"])
  .interpolate(interpolateHcl);

/**
 * Globle's colouring: a square-root sequential scale from MAX (palest) to 0 km (darkest).
 * Returns 0 (far) to 1 (on top of it).
 */
export function heat(km: number, maxKm: number): number {
  const ratio = Math.min(Math.max(km, 0), maxKm) / maxKm;
  return 1 - Math.sqrt(ratio);
}

function fillAt(t: number, theme: Theme): string {
  return theme.highContrast ? interpolateGreys(0.14 + 0.78 * t) : RAMP(0.06 + 0.94 * t);
}

export function fillFor(km: number, maxKm: number, theme: Theme): string {
  return fillAt(heat(km, maxKm), theme);
}

/** Outline for a wash: the same hue, a step darker. */
export function lineFor(fill: string): string {
  return hcl(fill).darker(0.9).formatHex();
}

export type HeatBand = "hladno" | "mlako" | "toplo" | "vruće";
export const BANDS: HeatBand[] = ["hladno", "mlako", "toplo", "vruće"];

/** Same thresholds as Globle's share squares (fractions of the max distance). */
export function heatBand(km: number, maxKm: number): HeatBand {
  const r = km / maxKm;
  if (r < 0.1) return "vruće";
  if (r < 0.25) return "toplo";
  if (r < 0.5) return "mlako";
  return "hladno";
}

/** A representative colour for a band, for legends and examples. */
const BAND_RATIO: Record<HeatBand, number> = { hladno: 0.75, mlako: 0.375, toplo: 0.175, vruće: 0.05 };
export function bandFill(band: HeatBand, theme: Theme): string {
  return fillAt(1 - Math.sqrt(BAND_RATIO[band]), theme);
}

/** Share-text squares, same thresholds as Globle. */
export function emojiFor(km: number, maxKm: number, correct = false): string {
  if (correct) return "🟩";
  return { vruće: "🟥", toplo: "🟧", mlako: "🟨", hladno: "⬜" }[heatBand(km, maxKm)];
}
