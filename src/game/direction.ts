/** Compass points, clockwise from north. */
export const COMPASS = ["sjever", "sjeveroistok", "istok", "jugoistok", "jug", "jugozapad", "zapad", "sjeverozapad"] as const;

/** "prema sjeveroistoku": where to look from the guess. */
export const TOWARD = [
  "prema sjeveru",
  "prema sjeveroistoku",
  "prema istoku",
  "prema jugoistoku",
  "prema jugu",
  "prema jugozapadu",
  "prema zapadu",
  "prema sjeverozapadu",
] as const;

/** Initial great-circle bearing from point 1 to point 2, in degrees clockwise from north (0 to 360). */
export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(lat1);
  const φ2 = toRad(lat2);
  const Δλ = toRad(lon2 - lon1);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The nearest of the eight compass points: 0 = north, 1 = north-east … 7 = north-west. */
export function compass8(deg: number): number {
  return Math.round((((deg % 360) + 360) % 360) / 45) % 8;
}
