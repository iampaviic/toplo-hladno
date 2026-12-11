import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Polygon } from "geojson";
import { geoMercator, geoPath, type GeoPath, type GeoProjection } from "d3-geo";
import { select, type Selection } from "d3-selection";
import "d3-transition";
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import topoData from "../data/map.topo.json";
import { cityById, countyByIso } from "../game/data";
import type { ModeKey } from "../game/modes";
import { reducedMotion } from "./dom";

type LauProps = { id: string; name: string; county: string; city: string | null };
type CountyProps = { county: string };
type NbProps = { id: string; name: string };
type Area<P> = Feature<Polygon | MultiPolygon, P>;

const topo = topoData as unknown as Topology<{
  lau: GeometryCollection<LauProps>;
  counties: GeometryCollection<CountyProps>;
  neighbours: GeometryCollection<NbProps>;
}>;

const W = 1000;
const H = 1000;
const MAX_ZOOM = 14;

/** Fixed labels for orientation (lon, lat). */
const REGION_LABELS: { text: string; at: [number, number]; sea?: boolean }[] = [
  { text: "Slovenija", at: [14.75, 46.05] },
  { text: "Austrija", at: [15.2, 46.95] },
  { text: "Mađarska", at: [18.3, 46.25] },
  { text: "Srbija", at: [19.85, 45.15] },
  { text: "Bosna i Hercegovina", at: [17.6, 44.3] },
  { text: "Crna Gora", at: [19.15, 42.8] },
  { text: "Italija", at: [13.25, 42.75] },
  { text: "Jadransko more", at: [14.55, 43.35], sea: true },
];

export interface MapLabel {
  id: string;
  text: string;
  colour: string;
  answer?: boolean;
}

export class GameMap {
  private svg: Selection<SVGSVGElement, unknown, null, undefined>;
  private gZoom: Selection<SVGGElement, unknown, null, undefined>;
  private gOverlay: Selection<SVGGElement, unknown, null, undefined>;
  private lauPaths: Selection<SVGPathElement, Area<LauProps>, SVGGElement, unknown>;
  private countyPaths: Selection<SVGPathElement, Area<CountyProps>, SVGGElement, unknown>;
  private projection: GeoProjection;
  private path: GeoPath;
  private zoomer: ZoomBehavior<SVGSVGElement, unknown>;
  private t: ZoomTransform = zoomIdentity;
  private mode: ModeKey = "grad";
  private labels: MapLabel[] = [];
  /** viewBox units per CSS pixel, so overlay text keeps a constant on-screen size. */
  private unit = 1;
  private view: [number, number, number, number] = [0, 0, W, H];
  private lauByCity = new Map<string, Area<LauProps>>();
  private countyFeature = new Map<string, Area<CountyProps>>();
  private countyAnchor = new Map<string, [number, number]>();

  constructor(
    private el: HTMLElement,
    private tooltip: HTMLElement,
  ) {
    const lau = feature(topo, topo.objects.lau) as FeatureCollection<Polygon | MultiPolygon, LauProps>;
    const counties = feature(topo, topo.objects.counties) as FeatureCollection<Polygon | MultiPolygon, CountyProps>;
    const neighbours = feature(topo, topo.objects.neighbours) as FeatureCollection<Polygon | MultiPolygon, NbProps>;

    this.projection = geoMercator().fitExtent(
      [
        [30, 30],
        [W - 30, H - 30],
      ],
      lau,
    );
    this.path = geoPath(this.projection);

    for (const f of lau.features) if (f.properties.city) this.lauByCity.set(f.properties.city, f);
    for (const f of counties.features) {
      this.countyFeature.set(f.properties.county, f);
      this.countyAnchor.set(f.properties.county, this.largestPartCentroid(f));
    }

    this.svg = select(el)
      .append("svg")
      .attr("viewBox", `0 0 ${W} ${H}`)
      .attr("preserveAspectRatio", "xMidYMid meet")
      .attr("role", "img")
      .attr("aria-label", "Karta Hrvatske s obojenim pokušajima");

    this.gZoom = this.svg.append("g").attr("class", "zoom-layer");
    this.gZoom
      .append("g")
      .attr("class", "neighbours")
      .selectAll("path")
      .data(neighbours.features)
      .join("path")
      .attr("class", "nb")
      .attr("d", (d) => this.path(d));

    this.lauPaths = this.gZoom
      .append("g")
      .attr("class", "lau-layer")
      .selectAll<SVGPathElement, Area<LauProps>>("path")
      .data(lau.features)
      .join("path")
      .attr("class", (d) => `area lau ${d.properties.city ? "grad" : "opcina"}`)
      .attr("d", (d) => this.path(d));

    this.countyPaths = this.gZoom
      .append("g")
      .attr("class", "county-layer")
      .selectAll<SVGPathElement, Area<CountyProps>>("path")
      .data(counties.features)
      .join("path")
      .attr("class", "area county")
      .attr("d", (d) => this.path(d));

    const borders = mesh(topo, topo.objects.counties, (a, b) => a !== b) as MultiLineString;
    this.gZoom.append("path").attr("class", "county-borders").attr("d", this.path(borders));
    const outline = mesh(topo, topo.objects.lau, (a, b) => a === b) as MultiLineString;
    this.gZoom.append("path").attr("class", "outline").attr("d", this.path(outline));

    this.gOverlay = this.svg.append("g").attr("class", "overlay");

    this.zoomer = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_ZOOM])
      .translateExtent([
        [-150, -150],
        [W + 150, H + 150],
      ])
      // At full view let a one-finger swipe scroll the page instead of panning the map.
      .filter((e: Event) => {
        if (e.type === "touchstart" && (e as TouchEvent).touches.length < 2 && this.t.k <= 1.01) return false;
        return (!(e as MouseEvent).ctrlKey || e.type === "wheel") && !(e as MouseEvent).button;
      })
      .on("zoom", (e: { transform: ZoomTransform }) => {
        this.t = e.transform;
        this.gZoom.attr("transform", e.transform.toString());
        this.el.style.touchAction = this.t.k > 1.01 ? "none" : "pan-x pan-y";
        this.drawOverlay();
      });
    this.svg.call(this.zoomer).on("dblclick.zoom", null);
    this.el.style.touchAction = "pan-x pan-y";

    this.bindTooltip();
    new ResizeObserver(() => this.measure()).observe(el);
    this.measure();
  }

  setMode(mode: ModeKey): void {
    this.mode = mode;
    this.svg.attr("class", `mode-${mode}`);
  }

  /** Colour the guessed areas: id → fill. Everything else goes back to neutral. */
  paint(fills: Map<string, string>, labels: MapLabel[]): void {
    const apply = (node: SVGPathElement, key: string | null) => {
      const f = key ? fills.get(key) : undefined;
      node.style.fill = f ?? "";
      node.classList.toggle("guessed", !!f);
    };
    if (this.mode === "grad") this.lauPaths.each((d, i, nodes) => apply(nodes[i], d.properties.city));
    else this.countyPaths.each((d, i, nodes) => apply(nodes[i], d.properties.county));
    this.labels = labels;
    this.drawOverlay();
  }

  flash(id: string): void {
    if (reducedMotion()) return;
    const sel = this.mode === "grad" ? this.lauPaths.filter((d) => d.properties.city === id) : this.countyPaths.filter((d) => d.properties.county === id);
    sel.classed("flash", false);
    void (sel.node() as SVGPathElement | null)?.getBBox();
    sel.classed("flash", true);
    window.setTimeout(() => sel.classed("flash", false), 1300);
  }

  zoomTo(id: string, maxK = 7): void {
    const f = this.mode === "grad" ? this.lauByCity.get(id) : this.countyFeature.get(id);
    if (!f) return;
    const [[x0, y0], [x1, y1]] = this.path.bounds(f);
    const k = Math.min(maxK, MAX_ZOOM, 0.45 / Math.max((x1 - x0) / W, (y1 - y0) / H));
    const kk = Math.max(1, k);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const target = zoomIdentity.translate(W / 2, H / 2).scale(kk).translate(-cx, -cy);
    this.svg
      .transition()
      .duration(reducedMotion() ? 0 : 750)
      .call(this.zoomer.transform, target);
  }

  zoomBy(factor: number): void {
    this.svg.transition().duration(reducedMotion() ? 0 : 250).call(this.zoomer.scaleBy, factor);
  }

  reset(animate = true): void {
    this.svg
      .transition()
      .duration(animate && !reducedMotion() ? 500 : 0)
      .call(this.zoomer.transform, zoomIdentity);
  }

  // ---------------------------------------------------------------- internals

  private measure(): void {
    const r = this.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.unit = 1 / Math.min(r.width / W, r.height / H);
    // With preserveAspectRatio "meet" + overflow visible, the container shows more than the viewBox.
    const vw = r.width * this.unit;
    const vh = r.height * this.unit;
    this.view = [(W - vw) / 2, (H - vh) / 2, (W + vw) / 2, (H + vh) / 2];
    this.drawOverlay();
  }

  private largestPartCentroid(f: Area<unknown>): [number, number] {
    const parts: Polygon[] =
      f.geometry.type === "Polygon"
        ? [f.geometry]
        : f.geometry.coordinates.map((c) => ({ type: "Polygon", coordinates: c }) as Polygon);
    let best = parts[0];
    let bestArea = -1;
    for (const p of parts) {
      const a = this.path.area(p);
      if (a > bestArea) {
        bestArea = a;
        best = p;
      }
    }
    return this.path.centroid(best) as [number, number];
  }

  private anchor(id: string): [number, number] | null {
    if (this.mode === "grad") {
      const c = cityById.get(id);
      return c ? (this.projection([c.lon, c.lat]) as [number, number]) : null;
    }
    return this.countyAnchor.get(id) ?? null;
  }

  private drawOverlay(): void {
    const u = this.unit;
    const t = this.t;
    const g = this.gOverlay;
    g.attr("font-size", 12.5 * u).style("--halo", `${3 * u}px`);

    // Region names: fade them out when zoomed in.
    g.selectAll<SVGTextElement, (typeof REGION_LABELS)[number]>("text.region")
      .data(REGION_LABELS)
      .join("text")
      .attr("class", (d) => (d.sea ? "region sea" : "region"))
      .attr("text-anchor", "middle")
      .attr("opacity", (d) => {
        if (t.k > 3) return 0;
        const [x, y] = t.apply(this.projection(d.at)!);
        const half = d.text.length * 4.6 * u;
        const [x0, y0, x1, y1] = this.view;
        return x - half < x0 + 6 * u || x + half > x1 - 6 * u || y < y0 + 14 * u || y > y1 - 6 * u ? 0 : 1;
      })
      .attr("x", (d) => t.applyX(this.projection(d.at)![0]))
      .attr("y", (d) => t.applyY(this.projection(d.at)![1]))
      .text((d) => d.text);

    const placed = this.labels
      .map((l) => ({ ...l, xy: this.anchor(l.id) }))
      .filter((l): l is MapLabel & { xy: [number, number] } => !!l.xy)
      .map((l) => ({ ...l, x: t.applyX(l.xy[0]), y: t.applyY(l.xy[1]) }));

    const marks = g
      .selectAll<SVGGElement, (typeof placed)[number]>("g.mark")
      .data(placed, (d) => d.id)
      .join((enter) => {
        const m = enter.append("g").attr("class", "mark");
        m.append("circle");
        m.append("text");
        return m;
      })
      .attr("class", (d) => `mark${d.answer ? " answer" : ""}`)
      .attr("transform", (d) => `translate(${d.x},${d.y})`);

    marks
      .select("circle")
      .attr("r", (d) => (this.mode === "grad" ? (d.answer ? 6 : 4.2) * u : 0))
      .attr("fill", (d) => d.colour)
      .attr("stroke-width", 1.5 * u);
    marks
      .select("text")
      .attr("text-anchor", "middle")
      .attr("y", this.mode === "grad" ? -8 * u : 4 * u)
      .text((d) => d.text);
  }

  private bindTooltip(): void {
    const show = (e: PointerEvent, text: string) => {
      const r = this.el.getBoundingClientRect();
      this.tooltip.textContent = text;
      this.tooltip.hidden = false;
      this.tooltip.style.left = `${e.clientX - r.left}px`;
      this.tooltip.style.top = `${e.clientY - r.top}px`;
    };
    this.svg.on("pointermove", (e: PointerEvent) => {
      const target = e.target as SVGPathElement;
      if (e.pointerType === "touch" || !target.classList?.contains("guessed")) {
        this.tooltip.hidden = true;
        return;
      }
      const d = select<SVGPathElement, Area<LauProps | CountyProps>>(target).datum();
      const p = d.properties as Partial<LauProps & CountyProps>;
      const text = p.city ? cityById.get(p.city)?.name : p.county ? countyByIso.get(p.county)?.name : undefined;
      if (text) show(e, text);
    });
    this.svg.on("pointerleave", () => (this.tooltip.hidden = true));
  }
}
