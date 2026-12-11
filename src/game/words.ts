/** Croatian plural: 1, 21, 31 … take `one`; 2–4, 22–24 … take `few`; the rest take `many`. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const dd = n % 100;
  if (d === 1 && dd !== 11) return one;
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return few;
  return many;
}

export const pokusaja = (n: number) => `${n} ${plural(n, "pokušaj", "pokušaja", "pokušaja")}`;
export const bodova = (n: number) => `${n.toLocaleString("hr-HR")} ${plural(n, "bod", "boda", "bodova")}`;
export const tragova = (n: number) => `${n} ${plural(n, "trag", "traga", "tragova")}`;
