import { describe, expect, it } from "vitest";
import topo from "../src/data/map.topo.json";
import { cities, counties, countyByIso } from "../src/game/data";

type Geom = { properties: { id: string; city: string | null; county: string } };
const lau = (topo as unknown as { objects: { lau: { geometries: Geom[] } } }).objects.lau.geometries;

describe("generated data", () => {
  it("has 128 gradovi and 21 županije", () => {
    expect(cities).toHaveLength(128);
    expect(counties).toHaveLength(21);
    expect(new Set(cities.map((c) => c.id)).size).toBe(128);
  });

  it("has 556 LAU polygons, 128 of them gradovi", () => {
    expect(lau).toHaveLength(556);
    expect(lau.filter((g) => g.properties.city)).toHaveLength(128);
  });

  it("every grad has a polygon in its own county", () => {
    for (const c of cities) {
      const g = lau.find((x) => x.properties.city === c.id);
      expect(g, c.name).toBeDefined();
      expect(g!.properties.county, c.name).toBe(c.county);
      expect(countyByIso.has(c.county)).toBe(true);
    }
  });

  it("city centres are inside Croatia", () => {
    for (const c of cities) {
      expect(c.lat).toBeGreaterThan(42.3);
      expect(c.lat).toBeLessThan(46.6);
      expect(c.lon).toBeGreaterThan(13.4);
      expect(c.lon).toBeLessThan(19.5);
    }
  });
});
