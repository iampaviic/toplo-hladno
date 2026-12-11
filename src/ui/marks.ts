import { geoMercator, geoPath } from "d3-geo";
import { COMPASS } from "../game/direction";
import type { ModeKey } from "../game/modes";
import { countyByIsoShape, lauByCity } from "./geo";

/**
 * A small compass needle, like the north arrow on the map plate, turned to one of the eight points.
 * `point`: 0 = north, 1 = north-east … 7 = north-west.
 */
export function needleHtml(point: number): string {
  return `<span class="needle" style="--rot:${point * 45}deg" title="${COMPASS[point]}" aria-hidden="true"><svg viewBox="-6 -10 12 20"><path class="n-light" d="M0 -9 L-4.4 7 L0 4 Z"/><path class="n-dark" d="M0 -9 L4.4 7 L0 4 Z"/></svg></span>`;
}

/** The answer's outline, alone on the paper, for the "Obris" clue. */
export function outlineSvg(mode: ModeKey, id: string, w = 168, hgt = 112): string {
  const shape = mode === "grad" ? lauByCity.get(id) : countyByIsoShape.get(id);
  if (!shape) return "";
  const pad = 6;
  const proj = geoMercator().fitExtent(
    [
      [pad, pad],
      [w - pad, hgt - pad],
    ],
    shape,
  );
  const d = geoPath(proj)(shape) ?? "";
  return `<svg class="outline" viewBox="0 0 ${w} ${hgt}" role="img" aria-label="Obris"><path d="${d}"/></svg>`;
}
