import { interpolateBuPu, interpolateGreys, interpolateOrRd } from "d3-scale-chromatic";

export interface Theme {
  night: boolean;
  highContrast: boolean;
}

export const CORRECT_COLOUR = "#1f9d55";

/**
 * Globle's colouring: a square-root sequential scale from MAX (palest) to 0 km (darkest).
 * The palest end is lifted a little so a far guess still differs from unguessed land.
 */
export function heat(km: number, maxKm: number): number {
  const ratio = Math.min(Math.max(km, 0), maxKm) / maxKm;
  return 1 - Math.sqrt(ratio);
}

export function fillFor(km: number, maxKm: number, theme: Theme): string {
  const interp = theme.highContrast ? interpolateGreys : theme.night ? interpolateBuPu : interpolateOrRd;
  return interp(0.18 + 0.82 * heat(km, maxKm));
}

/** Share-text squares, same thresholds as Globle (fractions of the max distance). */
export function emojiFor(km: number, maxKm: number, correct = false): string {
  if (correct) return "🟩";
  const scale = km / maxKm;
  if (scale < 0.1) return "🟥";
  if (scale < 0.25) return "🟧";
  if (scale < 0.5) return "🟨";
  return "⬜";
}
