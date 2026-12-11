import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { geoCentroid } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import citiesJson from "../data/cities.json";
import countiesJson from "../data/counties.json";
import countyDistJson from "../data/county-distances.json";
import topoData from "../data/map.topo.json";
import metaJson from "../data/meta.json";

export interface City {
  id: string;
  name: string;
  county: string;
  lau: string;
  lat: number;
  lon: number;
  pop: number | null;
  aliases: string[];
}

export interface County {
  iso: string;
  name: string;
  short: string;
  seat: string;
  aliases: string[];
  areaKm2: number;
  cities: number;
}

export const cities: City[] = citiesJson as City[];
export const counties: County[] = countiesJson as County[];
export const meta = metaJson as { cityMaxKm: number; countyMaxKm: number; generated: string };

export const cityById = new Map(cities.map((c) => [c.id, c]));
export const countyByIso = new Map(counties.map((c) => [c.iso, c]));

const countyIndex = new Map(countyDistJson.order.map((iso, i) => [iso, i]));

/** Border-to-border distance in km between two županije (0 = they share a border). */
export function countyDistanceKm(a: string, b: string): number {
  const i = countyIndex.get(a);
  const j = countyIndex.get(b);
  if (i === undefined || j === undefined) throw new Error(`Unknown county ${a} / ${b}`);
  return countyDistJson.km[i][j];
}

const topo = topoData as unknown as Topology<{ counties: GeometryCollection<{ county: string }> }>;
const countyShapes = feature(topo, topo.objects.counties) as FeatureCollection<Polygon | MultiPolygon, { county: string }>;

/** The centre of each županija's area, for the direction arrow. */
export const countyCentre = new Map<string, { lat: number; lon: number }>(
  countyShapes.features.map((f) => {
    const [lon, lat] = geoCentroid(f);
    return [f.properties.county, { lat, lon }];
  }),
);
