export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Like Globle: "< 10 km" when very close, otherwise rounded to the nearest 10 km. */
export function formatKm(km: number): string {
  if (km < 10) return "< 10 km";
  const r = Math.round(km / 10) * 10;
  return `~${r.toLocaleString("hr-HR")} km`;
}
