import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Polygon } from "geojson";
import { feature, merge, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import topoData from "../data/map.topo.json";

export type LauProps = { id: string; name: string; county: string; city: string | null };
export type CountyProps = { county: string };
export type NbProps = { id: string; name: string };
export type Area<P> = Feature<Polygon | MultiPolygon, P>;

const topo = topoData as unknown as Topology<{
  lau: GeometryCollection<LauProps>;
  counties: GeometryCollection<CountyProps>;
  neighbours: GeometryCollection<NbProps>;
}>;

type MergeInput = Parameters<typeof merge>[1];

/** The 556 gradovi and općine. */
export const lau = feature(topo, topo.objects.lau) as FeatureCollection<Polygon | MultiPolygon, LauProps>;
export const countiesFC = feature(topo, topo.objects.counties) as FeatureCollection<Polygon | MultiPolygon, CountyProps>;
export const neighbours = feature(topo, topo.objects.neighbours) as FeatureCollection<Polygon | MultiPolygon, NbProps>;
/** Croatia as one shape. */
export const land = merge(topo, topo.objects.lau.geometries as unknown as MergeInput);
export const coast = mesh(topo, topo.objects.lau, (a, b) => a === b) as MultiLineString;
export const countyBorders = mesh(topo, topo.objects.counties, (a, b) => a !== b) as MultiLineString;

/** A grad's territory by city id. */
export const lauByCity = new Map<string, Area<LauProps>>();
for (const f of lau.features) if (f.properties.city) lauByCity.set(f.properties.city, f);

/** A county's outline by ISO code. */
export const countyByIsoShape = new Map<string, Area<CountyProps>>();
for (const f of countiesFC.features) countyByIsoShape.set(f.properties.county, f);

/** Several counties merged into one outline (for regional honours). */
export function countiesMerged(isos: string[]): MultiPolygon {
  const set = new Set(isos);
  return merge(topo, topo.objects.counties.geometries.filter((g) => set.has((g.properties as CountyProps).county)) as unknown as MergeInput);
}
