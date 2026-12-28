import { describe, expect, it } from "vitest";
import { generateSystemPlanets } from "./solarSystemData";
import { generatePlanetStats } from "./planetStats";

describe("planet orbital periods", () => {
  it("increases across all ten planets in a star system based on distance", () => {
    const planets = generateSystemPlanets("0", "42");
    const periods = planets.map((planet) =>
      generatePlanetStats(planet.seed, planet.planetTypeConfig, planet.distance).orbitalPeriod
    );

    expect(periods).toHaveLength(10);
    for (let i = 1; i < periods.length; i++) {
      expect(Number(periods[i].replaceAll(",", "").replace(" days", ""))).toBeGreaterThan(
        Number(periods[i - 1].replaceAll(",", "").replace(" days", ""))
      );
    }
    expect(periods[0]).not.toBe(periods[9]);
    expect(periods[9]).toMatch(/^[\d,]+ days$/);
  });
});
