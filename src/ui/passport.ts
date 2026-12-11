import type { GeoPermissibleObjects } from "d3-geo";
import { geoMercator, geoPath } from "d3-geo";
import { DALMATIA, SLAVONIA, collected, honours, type Honour, type HonourKey } from "../game/collection";
import { SOLVED_LINE, SOLVED_WASH } from "../game/colour";
import { cities, cityById, counties } from "../game/data";
import { formatDayShort, formatDayStamp } from "../game/dates";
import type { History } from "../game/storage";
import { h } from "./dom";
import { countiesMerged, countyBorders, countyByIsoShape, land, lau, lauByCity } from "./geo";


/** Stamp ink by region: Dalmatia red, Slavonia violet, Istria/Kvarner/Lika blue, the north and centre green. */
function inkFor(iso: string): string {
  if (DALMATIA.includes(iso)) return "var(--stamp-red)";
  if (SLAVONIA.includes(iso)) return "var(--stamp-violet)";
  if (["HR-08", "HR-09", "HR-18"].includes(iso)) return "var(--stamp-blue)";
  return "var(--stamp-green)";
}

const HONOUR_INK: Record<HonourKey, string> = {
  "iz-prve": "var(--stamp-blue)",
  tjedan: "var(--stamp-red)",
  otocanin: "var(--stamp-green)",
  dalmacija: "var(--stamp-red)",
  slavonija: "var(--stamp-violet)",
  mjesec: "var(--stamp-blue)",
};

/** Every stamp sits a little crooked, always the same way. */
const tilt = (k: number) => ((k * 37) % 17) - 8;

function silhouette(geom: GeoPermissibleObjects, x0: number, y0: number, x1: number, y1: number): string {
  const p = geoMercator().fitExtent(
    [
      [x0, y0],
      [x1, y1],
    ],
    geom,
  );
  return geoPath(p)(geom) ?? "";
}

// Shapes never change: draw each once.
const countyPaths = new Map(counties.map((c) => [c.iso, silhouette(countyByIsoShape.get(c.iso)!, 16, 13, 68, 59)]));
const HONOUR_SHAPE: Partial<Record<HonourKey, string>> = {
  otocanin: silhouette(lauByCity.get("cres")!, 24, 22, 60, 60),
  dalmacija: silhouette(countiesMerged(DALMATIA), 24, 22, 60, 60),
  slavonija: silhouette(countiesMerged(SLAVONIA), 24, 22, 60, 60),
};
const HONOUR_NUM: Partial<Record<HonourKey, string>> = { "iz-prve": "1", tjedan: "7", mjesec: "30" };

export interface PassportHandlers {
  /** Open the record of a day (a stamp or an honour was clicked). */
  onDay(day: string): void;
  /** Where "Natrag na igru" leads. */
  back: string;
}

function countyStamp(iso: string, i: number, day: string | undefined, on: PassportHandlers): HTMLElement {
  const c = counties.find((x) => x.iso === iso)!;
  const shape = countyPaths.get(iso)!;
  if (!day) {
    return h(
      "li",
      { class: "stamp locked" },
      h("span", {
        class: "stamp-art",
        "aria-hidden": "true",
        html: `<svg viewBox="0 0 84 84"><rect x="4" y="4" width="76" height="76" rx="6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="3 3"/><path d="${shape}" class="ghost"/></svg>`,
      }),
      h("span", { class: "nm" }, c.short),
    );
  }
  return h(
    "li",
    { class: "stamp" },
    h(
      "button",
      { type: "button", "aria-label": `${c.short}, pečat od ${formatDayShort(day)}. Prikaži taj dan.`, onclick: () => on.onDay(day) },
      h("span", {
        class: "stamp-art",
        style: `color:${inkFor(iso)}`,
        "aria-hidden": "true",
        html: `<svg viewBox="0 0 84 84"><g filter="url(#ink)" transform="rotate(${tilt(i + 3)} 42 42)">
          <rect x="3" y="3" width="78" height="78" rx="7" fill="none" stroke="currentColor" stroke-width="2.4"/>
          <rect x="7.5" y="7.5" width="69" height="69" rx="4" fill="none" stroke="currentColor" stroke-width="0.9"/>
          <path d="${shape}" fill="currentColor" fill-opacity="0.88"/>
          <text x="42" y="72" text-anchor="middle">${formatDayStamp(day)}</text>
        </g></svg>`,
      }),
      h("span", { class: "nm" }, c.short),
    ),
  );
}

function honourSeal(hon: Honour, i: number, on: PassportHandlers): HTMLElement {
  const earned = !!hon.day;
  const num = HONOUR_NUM[hon.key];
  const sym = num
    ? `<text class="num" x="42" y="${num.length > 1 ? 52 : 54}" text-anchor="middle" font-size="${num.length > 1 ? 28 : 32}">${num}</text>`
    : `<path d="${HONOUR_SHAPE[hon.key]}" fill="currentColor" fill-opacity="${earned ? 0.88 : 0.3}"/>`;
  const rings = earned
    ? `<circle cx="42" cy="42" r="38" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="42" cy="42" r="33" fill="none" stroke="currentColor" stroke-width="0.9"/>`
    : `<circle cx="42" cy="42" r="38" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="3 3"/>`;
  const art = h("span", {
    class: "seal-art",
    style: earned ? `color:${HONOUR_INK[hon.key]}` : "",
    "aria-hidden": "true",
    html: `<svg viewBox="0 0 84 84"><g${earned ? ` filter="url(#ink)" transform="rotate(${tilt(i)} 42 42)"` : ""}>${rings}${sym}</g></svg>`,
  });
  const note = earned
    ? formatDayStamp(hon.day!)
    : hon.progress && hon.progress[0] > 0
      ? `${hon.desc} (${hon.progress[0]}/${hon.progress[1]})`
      : hon.desc;
  const body = [art, h("b", {}, hon.name), h("span", {}, note)];
  if (!earned) return h("li", { class: "honour locked" }, ...body);
  return h(
    "li",
    { class: "honour" },
    h("button", { type: "button", "aria-label": `${hon.name}: ${hon.desc}, dobiveno ${formatDayShort(hon.day!)}. Prikaži taj dan.`, onclick: () => on.onDay(hon.day!) }, ...body),
  );
}

/** "Moj atlas": Croatia with every solved grad washed green. Redrawn at the real pixel size. */
function drawAtlas(host: HTMLElement, solved: Map<string, string>): void {
  const w = host.clientWidth;
  const hgt = host.clientHeight;
  if (!w || !hgt) return;
  const proj = geoMercator().fitExtent(
    [
      [10, 10],
      [w - 10, hgt - 10],
    ],
    lau,
  );
  const path = geoPath(proj);
  const parts: string[] = [`<path class="a-land" d="${path(land)}"/>`];
  for (const id of solved.keys()) {
    const f = lauByCity.get(id);
    if (f) parts.push(`<path d="${path(f)}" fill="${SOLVED_WASH}" stroke="${SOLVED_LINE}" stroke-width="0.8"/>`);
  }
  parts.push(`<path class="a-county" d="${path(countyBorders)}"/>`);
  const placed: [number, number, number, number][] = [];
  const labels: string[] = [];
  for (const c of cities) {
    const [x, y] = proj([c.lon, c.lat])!;
    const on = solved.has(c.id);
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${on ? 2.4 : 1.1}" class="${on ? "a-dot on" : "a-dot"}"/>`);
    if (!on) continue;
    const tw = c.name.length * 6.4;
    const box: [number, number, number, number] = [x + 4, y - 7, x + 6 + tw, y + 5];
    if (box[2] > w || placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    placed.push(box);
    labels.push(`<text class="m-label" x="${(x + 5).toFixed(1)}" y="${(y + 4).toFixed(1)}">${c.name}</text>`);
  }
  const names = [...solved.keys()].map((id) => cityById.get(id)?.name).filter(Boolean);
  host.innerHTML = `<svg viewBox="0 0 ${w} ${hgt}" width="${w}" height="${hgt}" role="img" aria-label="Moj atlas: ${
    names.length ? `riješeni gradovi ${names.join(", ")}` : "još nema riješenih gradova"
  }">${parts.join("")}${labels.join("")}</svg>`;
}

/** Render the passport into `host`. Returns a function that stops its resize watcher. */
export function renderPassport(host: HTMLElement, history: History, on: PassportHandlers): () => void {
  const stamps = collected(history, "zupanija");
  const atlas = collected(history, "grad");
  const isos = counties.map((c) => c.iso).sort();
  const map = h("div", { class: "atlas-map" });

  host.replaceChildren(
    h(
      "header",
      { class: "pp-head" },
      h("h1", { class: "title", tabindex: -1 }, "Putovnica"),
      h("a", { class: "text-btn", href: on.back }, "Natrag na igru"),
    ),
    h(
      "div",
      { class: "passport" },
      h(
        "section",
        { class: "pp-page", "aria-labelledby": "pp-counties" },
        h("h2", { id: "pp-counties" }, "Županije"),
        h("p", { class: "pp-count" }, `${stamps.size} od 21 pečata`),
        h("ul", { class: "stamps" }, ...isos.map((iso, i) => countyStamp(iso, i, stamps.get(iso), on))),
        stamps.size === 0 && h("p", { class: "pp-hint" }, "Pečat županije dobiješ na dan kad pogodiš županiju dana."),
        h("span", { class: "pp-folio", "aria-hidden": "true" }, "2"),
      ),
      h(
        "section",
        { class: "pp-page", "aria-labelledby": "pp-atlas" },
        h("h2", { id: "pp-atlas" }, "Moj atlas"),
        h("p", { class: "pp-count" }, `${atlas.size} od 128 gradova`),
        map,
        h("h2", { id: "pp-honours" }, "Odličja"),
        h("ul", { class: "honours", "aria-labelledby": "pp-honours" }, ...honours(history).map((x, i) => honourSeal(x, i, on))),
        h("span", { class: "pp-folio", "aria-hidden": "true" }, "3"),
      ),
    ),
  );

  const ro = new ResizeObserver(() => drawAtlas(map, atlas));
  ro.observe(map);
  drawAtlas(map, atlas);
  return () => ro.disconnect();
}
