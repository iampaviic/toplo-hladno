import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Polygon } from "geojson";
import { geoArea, geoCentroid, geoDistance, geoGraticule, geoMercator, geoPath, type GeoProjection } from "d3-geo";
import { select, type Selection } from "d3-selection";
import "d3-transition";
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { feature, merge, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import topoData from "../data/map.topo.json";
import { cities, cityById } from "../game/data";
import type { ModeKey } from "../game/modes";
import { reducedMotion } from "./dom";

type LauProps = { id: string; name: string; county: string; city: string | null };
type CountyProps = { county: string };
type NbProps = { id: string; name: string };
type Area<P> = Feature<Polygon | MultiPolygon, P>;
type LonLat = [number, number];
type Box = [number, number, number, number];

const topo = topoData as unknown as Topology<{
  lau: GeometryCollection<LauProps>;
  counties: GeometryCollection<CountyProps>;
  neighbours: GeometryCollection<NbProps>;
}>;

const lau = feature(topo, topo.objects.lau) as FeatureCollection<Polygon | MultiPolygon, LauProps>;
const countiesFC = feature(topo, topo.objects.counties) as FeatureCollection<Polygon | MultiPolygon, CountyProps>;
const neighbours = feature(topo, topo.objects.neighbours) as FeatureCollection<Polygon | MultiPolygon, NbProps>;
const land = merge(topo, topo.objects.lau.geometries as unknown as Parameters<typeof merge>[1]);
const coast = mesh(topo, topo.objects.lau, (a, b) => a === b) as MultiLineString;
const countyBorders = mesh(topo, topo.objects.counties, (a, b) => a !== b) as MultiLineString;

/** Neighbour shapes are clipped to this box (scripts/build-data.ts): never let its edge show. */
const DATA_BOX = { west: 12.4, south: 41.7, east: 20.6, north: 47.2 };
const MAX_ZOOM = 16;
const NS = "http://www.w3.org/2000/svg";

/** Orientation names, set like an atlas: spaced small caps for countries, italic for the sea. */
const REGIONS: { text: string; at: LonLat; sea?: boolean; rotate?: number }[] = [
  { text: "Slovenija", at: [14.75, 46.05] },
  { text: "Austrija", at: [15.2, 46.95] },
  { text: "Mađarska", at: [18.3, 46.25] },
  { text: "Srbija", at: [19.75, 45.2] },
  { text: "Bosna i Hercegovina", at: [17.55, 44.35] },
  { text: "Crna Gora", at: [19.15, 42.75] },
  { text: "Italija", at: [13.35, 42.7] },
  { text: "Jadransko more", at: [15.0, 43.45], sea: true, rotate: -33 },
];

/** One coloured guess on the map. */
export interface MapMark {
  id: string;
  label: string;
  fill: string;
  line: string;
  answer?: boolean;
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

/** The largest part of a (multi)polygon: label anchor for counties with islands. */
function mainPart(f: Area<unknown>): Feature<Polygon> {
  const parts: Polygon[] =
    f.geometry.type === "Polygon" ? [f.geometry] : f.geometry.coordinates.map((c) => ({ type: "Polygon", coordinates: c }));
  let best = parts[0];
  for (const p of parts) if (geoArea(p) > geoArea(best)) best = p;
  return { type: "Feature", properties: {}, geometry: best };
}

/** Croatia's outline fitted into a w×h box, for the "whole map" button. */
export function countrySilhouette(w: number, h: number): string {
  const p = geoMercator().fitExtent(
    [
      [1, 1],
      [w - 1, h - 1],
    ],
    lau,
  );
  return geoPath(p)(land) ?? "";
}

export class GameMap {
  private svg: Selection<SVGSVGElement, unknown, null, undefined>;
  private sea: SVGRectElement;
  private gZoom: SVGGElement;
  private gGuesses: SVGGElement;
  private gOverlay: SVGGElement;
  private statics: { node: SVGPathElement; draw: () => string }[] = [];
  private projection: GeoProjection = geoMercator();
  private zoomer: ZoomBehavior<SVGSVGElement, unknown>;
  private t: ZoomTransform = zoomIdentity;
  private w = 0;
  private h = 0;
  private mode: ModeKey = "grad";
  private marks: MapMark[] = [];
  private lauByCity = new Map<string, Area<LauProps>>();
  private countyFeature = new Map<string, Area<CountyProps>>();
  private countyAnchor = new Map<string, LonLat>();
  private overlayQueued = false;
  /** A frame() still on its way: redone if the plate is resized mid-flight. */
  private pending?: { ids: string[]; maxK: number };

  constructor(
    private host: HTMLElement,
    private tooltip: HTMLElement,
    private scaleBar: SVGSVGElement,
  ) {
    for (const f of lau.features) if (f.properties.city) this.lauByCity.set(f.properties.city, f);
    for (const f of countiesFC.features) {
      this.countyFeature.set(f.properties.county, f);
      this.countyAnchor.set(f.properties.county, geoCentroid(mainPart(f)) as LonLat);
    }

    const svg = el("svg", { role: "img", "aria-label": "Karta Hrvatske s obojenim pokušajima" });
    host.append(svg);
    this.svg = select(svg);
    this.sea = el("rect", { class: "m-sea", x: 0, y: 0 });
    this.gZoom = el("g", { class: "m-zoom" });
    this.gGuesses = el("g", { class: "m-guesses" });
    this.gOverlay = el("g", { class: "m-overlay" });
    svg.append(this.sea, this.gZoom, this.gOverlay);

    const path = () => geoPath(this.projection);
    const add = (cls: string, draw: () => string, attrs: Record<string, string | number> = {}) => {
      const node = el("path", { class: cls, ...attrs });
      this.gZoom.append(node);
      this.statics.push({ node, draw });
    };
    const grat = (step: number) => () => path()(geoGraticule().step([step, step]).extent([[10, 40], [23, 49]])()) ?? "";
    add("m-grat", grat(1));
    add("m-grat fine half", grat(0.5));
    add("m-grat fine", grat(0.25));
    // Waterlines: concentric strokes along every shore, the classic school-atlas sea.
    const shores = () => [path()(coast), ...neighbours.features.map((f) => path()(f))].join(" ");
    for (const [width, opacity] of [
      [17, 0.2],
      [11, 0.3],
      [5.5, 0.5],
    ]) {
      add("m-water", shores, { stroke: "var(--sea-line)", "stroke-opacity": opacity, "stroke-width": width });
      add("m-water", shores, { stroke: "var(--sea)", "stroke-width": width - 1.3 });
    }
    for (const f of neighbours.features) add("m-nb", () => path()(f) ?? "");
    add("m-land", () => path()(land) ?? "");
    this.gZoom.append(this.gGuesses);
    add("m-county", () => path()(countyBorders) ?? "");
    add("m-coast", () => path()(coast) ?? "");
    // City dots: zero-length round-capped segments in one path, constant size at any zoom.
    add("m-dots", () =>
      cities
        .map((c) => {
          const [x, y] = this.projection([c.lon, c.lat])!;
          return `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
        })
        .join(""),
    );

    this.zoomer = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_ZOOM])
      // At full view a one-finger swipe scrolls the page instead of panning the map.
      .filter((e: Event) => {
        if (e.type === "touchstart" && (e as TouchEvent).touches.length < 2 && this.t.k <= 1.01) return false;
        return (!(e as MouseEvent).ctrlKey || e.type === "wheel") && !(e as MouseEvent).button;
      })
      .on("start", (e: { sourceEvent: Event | null }) => {
        svg.classList.add("moving");
        if (e.sourceEvent) this.pending = undefined;
      })
      .on("end", () => svg.classList.remove("moving"))
      .on("zoom", (e: { transform: ZoomTransform }) => {
        this.t = e.transform;
        this.gZoom.setAttribute("transform", e.transform.toString());
        svg.classList.toggle("deep", this.t.k > 2.5);
        this.host.style.touchAction = this.t.k > 1.01 ? "none" : "pan-x pan-y";
        this.queueOverlay();
      });
    this.svg.call(this.zoomer).on("dblclick.zoom", null);
    host.style.touchAction = "pan-x pan-y";

    this.bindTooltip();
    new ResizeObserver(() => this.measure()).observe(host);
    this.measure();
  }

  setMode(mode: ModeKey): void {
    this.mode = mode;
  }

  /** Wash the guessed areas onto the map. `newest` fades in; the rest stay put. */
  paint(marks: MapMark[], newest?: string): void {
    this.marks = marks;
    const path = geoPath(this.projection);
    const nodes = new Map<string, SVGPathElement>();
    for (const n of [...this.gGuesses.children] as SVGPathElement[]) nodes.set(n.dataset.id!, n);
    const keep = new Set<string>();
    for (const m of marks) {
      const f = this.featureFor(m.id);
      if (!f) continue;
      keep.add(m.id);
      let node = nodes.get(m.id);
      if (!node) {
        node = el("path", { class: "m-guess", "data-id": m.id });
        this.gGuesses.append(node);
      }
      node.setAttribute("d", path(f) ?? "");
      node.setAttribute("fill", m.fill);
      node.setAttribute("stroke", m.line);
      node.classList.toggle("new", m.id === newest);
      // The answer goes on top.
      if (m.answer) this.gGuesses.append(node);
    }
    for (const [id, n] of nodes) if (!keep.has(id)) n.remove();
    this.drawOverlay();
  }

  /** Zoom so all the given areas are in view, never closer than `maxK`. */
  frame(ids: string[], maxK = 4): void {
    this.pending = { ids, maxK };
    const path = geoPath(this.projection);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const id of ids) {
      const f = this.featureFor(id);
      if (!f) continue;
      const [[a, b], [c, d]] = path.bounds(f);
      x0 = Math.min(x0, a);
      y0 = Math.min(y0, b);
      x1 = Math.max(x1, c);
      y1 = Math.max(y1, d);
    }
    if (!Number.isFinite(x0) || !this.w) return;
    // Leave room for labels, the north arrow and the zoom buttons.
    const k = Math.max(1, Math.min(maxK, MAX_ZOOM, 0.7 / Math.max((x1 - x0) / this.w, (y1 - y0) / this.h)));
    const target = zoomIdentity
      .translate(this.w / 2, this.h / 2)
      .scale(k)
      .translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    this.svg
      .transition()
      .duration(reducedMotion() ? 0 : 750)
      .call(this.zoomer.transform, target)
      .on("end", () => (this.pending = undefined));
  }

  zoomTo(id: string, maxK = 6): void {
    this.frame([id], maxK);
  }

  zoomBy(factor: number): void {
    this.pending = undefined;
    this.svg
      .transition()
      .duration(reducedMotion() ? 0 : 250)
      .call(this.zoomer.scaleBy, factor);
  }

  reset(animate = true): void {
    this.pending = undefined;
    this.svg
      .transition()
      .duration(animate && !reducedMotion() ? 500 : 0)
      .call(this.zoomer.transform, zoomIdentity);
  }

  // ---------------------------------------------------------------- internals

  private featureFor(id: string): Area<LauProps | CountyProps> | undefined {
    return this.mode === "grad" ? this.lauByCity.get(id) : this.countyFeature.get(id);
  }

  /** Fit Croatia to the plate, then grow until the data box covers it (no bare clip edges). */
  private measure(): void {
    const w = Math.round(this.host.clientWidth);
    const h = Math.round(this.host.clientHeight);
    if (!w || !h || (w === this.w && h === this.h)) return;
    this.w = w;
    this.h = h;
    const p = this.projection;
    const pad = Math.max(24, Math.min(w, h) * 0.05);
    p.fitExtent(
      [
        [pad, pad + 6],
        [w - pad, h - pad],
      ],
      lau,
    );
    const edges = () => {
      const [ex0, ey0] = p([DATA_BOX.west, DATA_BOX.north])!;
      const [ex1, ey1] = p([DATA_BOX.east, DATA_BOX.south])!;
      return { ex0, ey0, ex1, ey1 };
    };
    let e = edges();
    const grow = Math.max(w / (e.ex1 - e.ex0), h / (e.ey1 - e.ey0));
    if (grow > 1) {
      const [tx, ty] = p.translate();
      p.scale(p.scale() * grow).translate([w / 2 + (tx - w / 2) * grow, h / 2 + (ty - h / 2) * grow]);
    }
    e = edges();
    const [tx, ty] = p.translate();
    const dx = e.ex0 > 0 ? -e.ex0 : e.ex1 < w ? w - e.ex1 : 0;
    const dy = e.ey0 > 0 ? -e.ey0 : e.ey1 < h ? h - e.ey1 : 0;
    p.translate([tx + dx, ty + dy]);
    e = edges();

    this.svg.attr("viewBox", `0 0 ${w} ${h}`);
    this.sea.setAttribute("width", String(w));
    this.sea.setAttribute("height", String(h));
    for (const s of this.statics) s.node.setAttribute("d", s.draw());
    this.zoomer
      .extent([
        [0, 0],
        [w, h],
      ])
      .translateExtent([
        [Math.min(0, e.ex0), Math.min(0, e.ey0)],
        [Math.max(w, e.ex1), Math.max(h, e.ey1)],
      ]);
    this.paint(this.marks);
    if (this.pending) this.frame(this.pending.ids, this.pending.maxK);
    else this.svg.call(this.zoomer.transform, this.t);
  }

  private queueOverlay(): void {
    if (this.overlayQueued) return;
    this.overlayQueued = true;
    requestAnimationFrame(() => {
      this.overlayQueued = false;
      this.drawOverlay();
    });
  }

  /** Screen-space layer: degree ticks, region names, guess rings and labels, scale bar. */
  private drawOverlay(): void {
    const { w, h, t } = this;
    if (!w) return;
    const p = this.projection;
    const at = (ll: LonLat): [number, number] => t.apply(p(ll)!) as [number, number];
    const out: SVGElement[] = [];
    const placed: Box[] = [];
    const hits = (b: Box) => placed.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const inside = (b: Box) => b[0] > 4 && b[2] < w - 4 && b[1] > 4 && b[3] < h - 4;

    // Guess rings (cities only: a county is its own wash) and labels, avoiding each other.
    const pts = this.marks
      .map((m) => {
        const ll = this.mode === "grad" ? cityById.get(m.id) : undefined;
        const anchor: LonLat | undefined = ll ? [ll.lon, ll.lat] : this.countyAnchor.get(m.id);
        if (!anchor) return null;
        const [x, y] = at(anchor);
        const r = this.mode === "grad" ? (m.answer ? 11 : 8) : 0;
        return { m, x, y, r };
      })
      .filter((v): v is NonNullable<typeof v> => !!v);
    for (const { m, x, y, r } of pts) {
      if (!r) continue;
      placed.push([x - r, y - r, x + r, y + r]);
      out.push(el("circle", { class: "m-ring", cx: x, cy: y, r, stroke: m.line }));
      out.push(el("circle", { class: "m-pin", cx: x, cy: y, r: m.answer ? 3.4 : 2.6 }));
    }
    // Newest last in the list, so place it first: it gets the best spot.
    for (const { m, x, y, r } of [...pts].reverse()) {
      const tw = m.label.length * (m.answer ? 8.4 : 7.2);
      const th = m.answer ? 16 : 13;
      const g = r ? r + 2 : -th / 2;
      const spots: { box: Box; x: number; y: number; anchor: string }[] = [
        { box: [x - tw / 2, y - g - th, x + tw / 2, y - g], x, y: y - g - 3, anchor: "middle" },
        { box: [x - tw / 2, y + g, x + tw / 2, y + g + th], x, y: y + g + th - 2, anchor: "middle" },
        { box: [x + r + 3, y - th / 2, x + r + 3 + tw, y + th / 2], x: x + r + 3, y: y + 4, anchor: "start" },
        { box: [x - r - 3 - tw, y - th / 2, x - r - 3, y + th / 2], x: x - r - 3, y: y + 4, anchor: "end" },
      ];
      const spot = spots.find((s) => !hits(s.box) && inside(s.box)) ?? spots[0];
      placed.push(spot.box);
      out.push(el("text", { class: `m-label${m.answer ? " answer" : ""}`, x: spot.x, y: spot.y, "text-anchor": spot.anchor }, m.label));
    }

    // Country and sea names, only at overview scale and where they don't collide.
    if (t.k < 2.6) {
      for (const r of REGIONS) {
        const [x, y] = at(r.at);
        const half = r.text.length * (r.sea ? 7 : 6.5);
        const box: Box = r.rotate ? [x - 30, y - 30, x + 30, y + 30] : [x - half, y - 12, x + half, y + 4];
        if (x - half < 14 || x + half > w - 14 || y < 26 || y > h - 14 || hits(box)) continue;
        const attrs: Record<string, string | number> = { class: r.sea ? "m-sea-name" : "m-region", x, y, "text-anchor": "middle" };
        if (r.rotate) attrs.transform = `rotate(${r.rotate} ${x} ${y})`;
        out.push(el("text", attrs, r.sea ? r.text : r.text.toUpperCase()));
      }
    }

    // Degree ticks on the neat line; finer steps as you zoom in.
    const [lonL, latT] = p.invert!(t.invert([0, 0]))!;
    const [lonR, latB] = p.invert!(t.invert([w, h]))!;
    const pxPerDeg = (w / (lonR - lonL)) * 1;
    const step = [0.25, 0.5, 1].find((s) => s * pxPerDeg >= 110) ?? 1;
    this.svg.attr("data-step", String(step));
    const deg = (v: number) => {
      const d = Math.floor(v + 1e-9);
      const min = Math.round((v - d) * 60);
      return min ? `${d}°${min}′` : `${d}°`;
    };
    for (let lon = Math.ceil(lonL / step) * step; lon <= lonR; lon += step) {
      const x = at([lon, latB])[0];
      out.push(el("line", { class: "m-tick", x1: x, x2: x, y1: 0, y2: 7 }));
      out.push(el("line", { class: "m-tick", x1: x, x2: x, y1: h - 7, y2: h }));
      if (x > 30 && x < w - 70) out.push(el("text", { class: "m-tick-label", x: x + 4, y: 17 }, deg(lon)));
    }
    for (let lat = Math.ceil(latB / step) * step; lat <= latT; lat += step) {
      const y = at([lonL, lat])[1];
      out.push(el("line", { class: "m-tick", x1: 0, x2: 7, y1: y, y2: y }));
      out.push(el("line", { class: "m-tick", x1: w - 7, x2: w, y1: y, y2: y }));
      if (y > 30 && y < h - 30) out.push(el("text", { class: "m-tick-label", x: 11, y: y - 4 }, deg(lat)));
    }

    this.gOverlay.replaceChildren(...out);
    this.drawScale();
  }

  /** Alternating bar scale for the current zoom. */
  private drawScale(): void {
    const { w, h, t } = this;
    const p = this.projection;
    const a = p.invert!(t.invert([w / 2, h / 2]))!;
    const b = p.invert!(t.invert([w / 2 + 100, h / 2]))!;
    const pxPerKm = 100 / (geoDistance(a, b) * 6371);
    const L = [5, 10, 20, 25, 50, 100, 200].find((n) => n * pxPerKm >= 64) ?? 200;
    const len = L * pxPerKm;
    const seg = len / 4;
    const out: SVGElement[] = [];
    for (let i = 0; i < 4; i++) out.push(el("rect", { x: 6 + i * seg, y: 4, width: seg, height: 5, fill: i % 2 ? "var(--paper)" : "var(--ink)" }));
    const label = (x: number, v: string) => out.push(el("text", { x, y: 22, "text-anchor": "middle" }, v));
    label(6, "0");
    label(6 + len / 2, String(L / 2).replace(".", ","));
    label(6 + len, `${L} km`);
    this.scaleBar.setAttribute("width", String(Math.ceil(len + 40)));
    this.scaleBar.setAttribute("aria-label", `Mjerilo: ${L} km`);
    this.scaleBar.replaceChildren(...out);
  }

  private bindTooltip(): void {
    const area = this.host.parentElement!;
    this.svg.on("pointermove", (e: PointerEvent) => {
      const target = e.target as SVGElement;
      const mark = target.classList?.contains("m-guess") ? this.marks.find((m) => m.id === target.dataset.id) : undefined;
      if (e.pointerType === "touch" || !mark) {
        this.tooltip.hidden = true;
        return;
      }
      const r = area.getBoundingClientRect();
      this.tooltip.textContent = mark.label;
      this.tooltip.hidden = false;
      this.tooltip.style.left = `${e.clientX - r.left}px`;
      this.tooltip.style.top = `${e.clientY - r.top}px`;
    });
    this.svg.on("pointerleave", () => (this.tooltip.hidden = true));
  }
}
