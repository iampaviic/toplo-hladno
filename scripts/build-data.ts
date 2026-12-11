/**
 * Builds the game's map + data files in src/data/ from open sources.
 *
 * Sources (downloaded once into scripts/.cache):
 *  - Eurostat GISCO LAU 2021 (1:1M) — the 556 Croatian gradovi/općine.
 *    © EuroGeographics for the administrative boundaries.
 *  - Eurostat GISCO countries 2020 (1:1M) — neighbour countries backdrop.
 *  - geoBoundaries HRV ADM1 (OpenStreetMap, ODbL) — only used to assign
 *    each LAU to its županija.
 *  - Wikidata (CC0) — town-centre coordinates and population of the 128 gradovi.
 *
 * Run: npm run build-data
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mapshaper from "mapshaper";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon, Position } from "geojson";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, "scripts", ".cache");
const OUT = path.join(ROOT, "src", "data");
const SRC = path.join(ROOT, "scripts", "data");

const URLS = {
  lau: "https://gisco-services.ec.europa.eu/distribution/v2/lau/geojson/LAU_RG_01M_2021_4326.geojson",
  countries: "https://gisco-services.ec.europa.eu/distribution/v2/countries/geojson/CNTR_RG_01M_2020_4326.geojson",
  adm1: "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/HRV/ADM1/geoBoundaries-HRV-ADM1.geojson",
};

const WIKIDATA_QUERY = `
SELECT ?item ?label ?coord ?pop ?popTime WHERE {
  ?item wdt:P31 wd:Q15105893 ; wdt:P625 ?coord .
  ?item rdfs:label ?label FILTER(lang(?label)="hr")
  OPTIONAL { ?item p:P1082 ?ps . ?ps ps:P1082 ?pop . OPTIONAL { ?ps pq:P585 ?popTime } }
}`;

/** Map backdrop window (lon/lat) — a bit larger than Croatia's bounding box. */
const BBOX = [12.4, 41.7, 20.6, 47.2] as const;

const NEIGHBOUR_NAMES: Record<string, string> = {
  SI: "Slovenija",
  HU: "Mađarska",
  RS: "Srbija",
  BA: "Bosna i Hercegovina",
  ME: "Crna Gora",
  IT: "Italija",
  AT: "Austrija",
  AL: "Albanija",
  XK: "Kosovo",
  SM: "San Marino",
};

type CountySource = { iso: string; name: string; short: string; seat: string; aliases: string[] };
type CitySource = { name: string; county: string; aliases: string[]; pop?: number };

// ---------------------------------------------------------------- helpers

function fail(msg: string): never {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
}

async function cached(file: string, url: string, init?: RequestInit): Promise<string> {
  const p = path.join(CACHE, file);
  if (!fs.existsSync(p)) {
    console.log(`  ↓ ${url.slice(0, 90)}…`);
    const res = await fetch(url, init);
    if (!res.ok) fail(`Download failed (${res.status}): ${url}`);
    fs.writeFileSync(p, Buffer.from(await res.arrayBuffer()));
  }
  return p;
}

function readJson<T>(p: string): T {
  return JSON.parse(fs.readFileSync(p, "utf8")) as T;
}

/** Lowercase, strip Croatian diacritics, hyphens → spaces, collapse whitespace. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[-–.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slug(s: string): string {
  return norm(s).replace(/ /g, "-");
}

/** GISCO names Istrian bilingual units "Pula - Pola": keep the Croatian part. */
function croatianName(lauName: string): string {
  return lauName
    .split(" - ")[0]
    .replace(/^Grad /, "")
    .replace(/ Na /g, " na ")
    .trim();
}

function polygons(g: Geometry): Position[][][] {
  if (g.type === "Polygon") return [g.coordinates];
  if (g.type === "MultiPolygon") return g.coordinates;
  return [];
}

function ringContains(ring: Position[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Planar point-in-polygon (fine at Croatia's scale), holes respected. */
function contains(g: Geometry, lon: number, lat: number): boolean {
  return polygons(g).some(
    (poly) => ringContains(poly[0], lon, lat) && !poly.slice(1).some((h) => ringContains(h, lon, lat)),
  );
}

// Local equirectangular projection in km, centred on Croatia.
const LAT0 = (44.5 * Math.PI) / 180;
const KX = 111.32 * Math.cos(LAT0);
const KY = 110.574;
type XY = [number, number];
const toXY = (p: Position): XY => [p[0] * KX, p[1] * KY];

function segDist(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx - p[0];
  const y = a[1] + t * dy - p[1];
  return Math.sqrt(x * x + y * y);
}

function rings(g: Geometry): XY[][] {
  return polygons(g).flatMap((poly) => poly.map((r) => r.map(toXY)));
}

/** Min distance (km) between a point and a polygon's boundary. */
function pointToGeomKm(g: Geometry, lon: number, lat: number): number {
  const p = toXY([lon, lat]);
  let best = Infinity;
  for (const r of rings(g)) for (let i = 1; i < r.length; i++) best = Math.min(best, segDist(p, r[i - 1], r[i]));
  return best;
}

/** Min distance (km) between two polygon boundaries (vertex-to-segment both ways). */
function geomToGeomKm(a: XY[][], b: XY[][]): number {
  let best = Infinity;
  const pass = (from: XY[][], to: XY[][]) => {
    for (const ra of from)
      for (const p of ra)
        for (const rb of to)
          for (let i = 1; i < rb.length; i++) {
            const d = segDist(p, rb[i - 1], rb[i]);
            if (d < best) best = d;
          }
  };
  pass(a, b);
  pass(b, a);
  return best;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

// ---------------------------------------------------------------- main

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });

  console.log("1. Downloading sources (cached)…");
  const lauEuPath = await cached("lau-eu.geojson", URLS.lau);
  const cntrEuPath = await cached("cntr-eu.geojson", URLS.countries);
  const adm1Path = await cached("adm1.geojson", URLS.adm1);
  const wdPath = await cached(
    "wd-towns-v2.json",
    "https://query.wikidata.org/sparql?query=" + encodeURIComponent(WIKIDATA_QUERY),
    { headers: { Accept: "application/sparql-results+json", "User-Agent": "toplo-hladno-data-build/1.0" } },
  );

  const countiesSrc = readJson<CountySource[]>(path.join(SRC, "counties-source.json"));
  const citiesSrc = readJson<CitySource[]>(path.join(SRC, "cities-source.json"));
  if (countiesSrc.length !== 21) fail(`counties-source.json has ${countiesSrc.length} entries, expected 21`);
  if (citiesSrc.length !== 128) fail(`cities-source.json has ${citiesSrc.length} entries, expected 128`);
  const countyByIso = new Map(countiesSrc.map((c) => [c.iso, c]));

  // ------------------------------------------------------------ LAU
  console.log("2. Croatian LAU units…");
  const lauEu = readJson<FeatureCollection>(lauEuPath);
  const lau = lauEu.features.filter((f) => f.properties?.CNTR_CODE === "HR");
  if (lau.length !== 556) fail(`Expected 556 Croatian LAU, got ${lau.length}`);
  console.log(`   ${lau.length} LAU (gradovi + općine)`);

  // ------------------------------------------------------------ assign county
  console.log("3. Assigning each LAU to its županija…");
  const adm1 = readJson<FeatureCollection>(adm1Path);
  const ptsOut = await mapshaper.applyCommands(
    "-i lau.json -points inner -o pts.json format=geojson",
    { "lau.json": { type: "FeatureCollection", features: lau } },
  );
  const pts = JSON.parse(String(ptsOut["pts.json"])) as FeatureCollection;
  const countyOfLau = new Map<string, string>();
  for (const p of pts.features) {
    const [lon, lat] = (p.geometry as { coordinates: number[] }).coordinates;
    const id = p.properties!.GISCO_ID as string;
    let iso = adm1.features.find((c) => contains(c.geometry, lon, lat))?.properties?.shapeISO as string | undefined;
    if (!iso) {
      // Coastline mismatch between datasets: take the nearest county.
      let best = Infinity;
      for (const c of adm1.features) {
        const d = pointToGeomKm(c.geometry, lon, lat);
        if (d < best) {
          best = d;
          iso = c.properties!.shapeISO as string;
        }
      }
      if (best > 5) fail(`LAU ${p.properties!.LAU_NAME} is ${best.toFixed(1)} km from any county`);
      console.log(`   ~ ${p.properties!.LAU_NAME}: nearest county ${iso} (${best.toFixed(2)} km)`);
    }
    if (!countyByIso.has(iso!)) fail(`Unknown county ISO ${iso}`);
    countyOfLau.set(id, iso!);
  }

  // ------------------------------------------------------------ match gradovi
  console.log("4. Matching the 128 gradovi to LAU polygons…");
  const lauByCountyName = new Map<string, Feature[]>();
  for (const f of lau) {
    const key = `${countyOfLau.get(f.properties!.GISCO_ID)}|${norm(croatianName(f.properties!.LAU_NAME))}`;
    lauByCountyName.set(key, [...(lauByCountyName.get(key) ?? []), f]);
  }
  const cityLau = new Map<string, Feature>();
  for (const c of citiesSrc) {
    const hits = lauByCountyName.get(`${c.county}|${norm(c.name)}`) ?? [];
    if (hits.length !== 1) fail(`City ${c.name} (${c.county}) matched ${hits.length} LAU units`);
    cityLau.set(c.name, hits[0]);
  }

  // ------------------------------------------------------------ coordinates
  console.log("5. Town-centre coordinates from Wikidata…");
  type WdRow = { item: string; label: string; lon: number; lat: number; pop?: number; popTime?: string };
  const wd = readJson<{ results: { bindings: Record<string, { value: string }>[] } }>(wdPath);
  const rows: WdRow[] = wd.results.bindings.map((b) => {
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.coord.value)!;
    return {
      item: b.item.value.split("/").pop()!,
      label: b.label.value.replace(/^Grad /, ""),
      lon: Number(m[1]),
      lat: Number(m[2]),
      pop: b.pop ? Number(b.pop.value) : undefined,
      popTime: b.popTime?.value,
    };
  });
  const overrides = readJson<Record<string, [number, number]>>(path.join(SRC, "coord-overrides.json"));

  type CityOut = {
    id: string;
    name: string;
    county: string;
    lau: string;
    lat: number;
    lon: number;
    pop: number | null;
    aliases: string[];
  };
  const citiesOut: CityOut[] = [];
  for (const c of citiesSrc) {
    const poly = cityLau.get(c.name)!;
    const cands = rows.filter((r) => norm(r.label) === norm(c.name));
    let lon: number | undefined;
    let lat: number | undefined;
    if (overrides[c.name]) {
      [lon, lat] = overrides[c.name];
    } else {
      // Prefer a candidate inside the city's territory, else the nearest (coarse 1:1M coastline).
      const scored = cands
        .map((r) => ({ r, d: contains(poly.geometry, r.lon, r.lat) ? 0 : pointToGeomKm(poly.geometry, r.lon, r.lat) }))
        .sort((a, b) => a.d - b.d);
      if (!scored.length) fail(`No Wikidata coordinates for ${c.name} — add it to coord-overrides.json`);
      if (scored[0].d > 3) fail(`${c.name}: Wikidata point is ${scored[0].d.toFixed(1)} km outside its territory`);
      if (scored[0].d > 0) console.log(`   ~ ${c.name}: centre ${scored[0].d.toFixed(2)} km off the generalised coastline (ok)`);
      ({ lon, lat } = scored[0].r);
    }
    // Latest population figure across candidate items.
    const pops = cands
      .filter((r) => r.pop)
      .sort((a, b) => (b.popTime ?? "").localeCompare(a.popTime ?? "") || (b.pop ?? 0) - (a.pop ?? 0));
    citiesOut.push({
      id: slug(c.name),
      name: c.name,
      county: c.county,
      lau: poly.properties!.GISCO_ID,
      lat: round(lat!, 5),
      lon: round(lon!, 5),
      pop: pops[0]?.pop ?? c.pop ?? null,
      aliases: c.aliases,
    });
  }
  const ids = new Set(citiesOut.map((c) => c.id));
  if (ids.size !== 128) fail("City ids are not unique");
  citiesOut.sort((a, b) => a.name.localeCompare(b.name, "hr"));

  // ------------------------------------------------------------ map topology
  console.log("6. Building TopoJSON (LAU + županije + neighbours)…");
  const gradByLau = new Map(citiesOut.map((c) => [c.lau, c.id]));
  const lauFc: FeatureCollection = {
    type: "FeatureCollection",
    features: lau.map((f) => ({
      type: "Feature",
      geometry: f.geometry,
      properties: {
        id: f.properties!.GISCO_ID,
        name: croatianName(f.properties!.LAU_NAME),
        county: countyOfLau.get(f.properties!.GISCO_ID),
        city: gradByLau.get(f.properties!.GISCO_ID) ?? null,
      },
    })),
  };

  const cntrEu = readJson<FeatureCollection>(cntrEuPath);
  const neighbours: FeatureCollection = {
    type: "FeatureCollection",
    features: cntrEu.features
      .filter((f) => f.properties!.CNTR_ID !== "HR" && NEIGHBOUR_NAMES[f.properties!.CNTR_ID])
      .map((f) => ({
        type: "Feature",
        geometry: f.geometry,
        properties: { id: f.properties!.CNTR_ID, name: NEIGHBOUR_NAMES[f.properties!.CNTR_ID] },
      })),
  };

  const topoOut = await mapshaper.applyCommands(
    [
      `-i lau.json neighbours.json combine-files`,
      `-clip target=neighbours bbox=${BBOX.join(",")}`,
      `-dissolve county target=lau + name=counties`,
      `-simplify 60% keep-shapes target=*`,
      `-o map.topo.json format=topojson quantization=100000 target=lau,counties,neighbours`,
      `-o counties-full.json format=geojson target=counties`,
    ].join(" "),
    { "lau.json": lauFc, "neighbours.json": neighbours },
  );
  const topoStr = String(topoOut["map.topo.json"]);
  fs.writeFileSync(path.join(OUT, "map.topo.json"), topoStr);
  console.log(`   map.topo.json ${(topoStr.length / 1024).toFixed(0)} KB`);

  const counties = JSON.parse(String(topoOut["counties-full.json"])) as FeatureCollection<Polygon | MultiPolygon>;
  if (counties.features.length !== 21) fail(`Dissolve produced ${counties.features.length} counties`);

  // ------------------------------------------------------------ county distances
  console.log("7. County border-to-border distance matrix…");
  const order = countiesSrc.map((c) => c.iso);
  // Neighbours = share a vertex of the original (unsimplified) LAU boundaries.
  const vertexSets = new Map<string, Set<string>>();
  for (const f of lau) {
    const iso = countyOfLau.get(f.properties!.GISCO_ID)!;
    const set = vertexSets.get(iso) ?? new Set<string>();
    for (const poly of polygons(f.geometry)) for (const r of poly) for (const p of r) set.add(`${p[0].toFixed(6)},${p[1].toFixed(6)}`);
    vertexSets.set(iso, set);
  }
  const geomXY = new Map(counties.features.map((f) => [f.properties!.county as string, rings(f.geometry)]));
  const km: number[][] = order.map(() => order.map(() => 0));
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      const a = vertexSets.get(order[i])!;
      const b = vertexSets.get(order[j])!;
      let touching = false;
      for (const k of a) if (b.has(k)) { touching = true; break; }
      const d = touching ? 0 : round(geomToGeomKm(geomXY.get(order[i])!, geomXY.get(order[j])!), 1);
      km[i][j] = km[j][i] = d;
    }
  }
  const countyMaxKm = Math.max(...km.flat());

  // ------------------------------------------------------------ city max distance
  let cityMaxKm = 0;
  for (const a of citiesOut) for (const b of citiesOut) cityMaxKm = Math.max(cityMaxKm, haversineKm(a.lat, a.lon, b.lat, b.lon));

  // ------------------------------------------------------------ validation
  console.log("8. Validating…");
  const gradCount = lauFc.features.filter((f) => f.properties!.city).length;
  if (gradCount !== 128) fail(`Expected 128 grad polygons, got ${gradCount}`);
  for (let i = 0; i < 21; i++) if (km[i][i] !== 0 || km[i].some((d, j) => d !== km[j][i])) fail("Matrix not symmetric");
  const perCounty = new Map<string, number>();
  for (const c of citiesOut) perCounty.set(c.county, (perCounty.get(c.county) ?? 0) + 1);
  for (const iso of order) if (!perCounty.get(iso)) fail(`County ${iso} has no grad`);

  // ------------------------------------------------------------ write
  const countyArea = new Map<string, number>();
  for (const f of lau) {
    const iso = countyOfLau.get(f.properties!.GISCO_ID)!;
    countyArea.set(iso, (countyArea.get(iso) ?? 0) + Number(f.properties!.AREA_KM2));
  }
  const countiesOut = countiesSrc.map((c) => ({
    ...c,
    areaKm2: Math.round(countyArea.get(c.iso)!),
    cities: perCounty.get(c.iso)!,
  }));

  const write = (name: string, data: unknown) =>
    fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, name === "cities.json" || name === "counties.json" ? 1 : 0));
  write("cities.json", citiesOut);
  write("counties.json", countiesOut);
  write("county-distances.json", { order, km });
  write("meta.json", {
    cityMaxKm: round(cityMaxKm, 1),
    countyMaxKm: round(countyMaxKm, 1),
    generated: new Date().toISOString().slice(0, 10),
  });

  console.log(`\n✓ 556 LAU · 128 gradovi · 21 županije`);
  console.log(`  city max distance ${cityMaxKm.toFixed(0)} km, county max ${countyMaxKm.toFixed(0)} km`);
  const zero = km.flat().filter((d) => d === 0).length - 21;
  console.log(`  ${zero / 2} neighbouring county pairs`);
}

main().catch((e) => fail(String(e?.stack ?? e)));
