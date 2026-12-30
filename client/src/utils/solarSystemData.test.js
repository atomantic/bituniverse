import { describe, it, expect } from "vitest";
import {
  PLANET_ORBITAL_RATE,
  computePlanetFrameCamera,
  describeLocationContext,
  describePlanet,
  generateSystemPlanets,
  getStarTelemetry,
} from "./solarSystemData";
import { generateGalaxyName } from "./galaxyNames";
import { generatePlanetName, generatePlanetStats } from "./planetStats";
import { Galaxy } from "../components/3d/Galaxy";
import { getRandomPlanetType } from "../config/planetTypes";
import { getPlanetBiomeTheme } from "./sceneKit";

describe("solarSystemData", () => {
  it("generates 10 deterministic planets in ascending orbital distance with valid swatches", () => {
    const first = generateSystemPlanets("0", "42");
    const second = generateSystemPlanets("0", "42");

    expect(first).toHaveLength(10);
    expect(first.map((p) => p.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    for (let i = 0; i < first.length; i++) {
      expect(first[i].proceduralName).toBe(second[i].proceduralName);
      expect(first[i].distance).toBe(second[i].distance);
      expect(first[i].colorHex).toBe(
        `#${first[i].planetTypeConfig.colorPalette.mid.getHexString()}`
      );
      expect(first[i].accentHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(first[i].proceduralName).toBe(generatePlanetName(`042${i}`));
      expect(first[i].name).toBe(getRandomPlanetType(`042${i}`).name);
      if (i > 0) {
        expect(first[i].distance).toBeGreaterThan(first[i - 1].distance);
      }
    }
  });

  it("shares planet descriptors between the star system and planet routes", () => {
    const planets = generateSystemPlanets("0", "42");

    for (let i = 0; i < planets.length; i++) {
      expect(describePlanet("0", "42", i)).toEqual(planets[i]);
      expect(describePlanet("0", "42", String(i))).toEqual(planets[i]);
    }

    expect(describePlanet("0", "42", "7").moons).toHaveLength(0);
    expect(describePlanet("0", "42", "2").moons).toHaveLength(2);
  });

  it("derives star telemetry deterministically and handles invalid star IDs safely", () => {
    const star42 = getStarTelemetry("42");
    const star42Num = getStarTelemetry(42);
    expect(star42).toEqual(star42Num);
    expect(star42.temperature).toBeGreaterThan(0);
    expect(star42.mass).toBeGreaterThan(0);
    expect(star42.luminosity).toBeGreaterThan(0);
    expect(star42.colorHex).toMatch(/^#[0-9a-f]{6}$/i);

    const fallback = getStarTelemetry("not-a-number");
    expect(fallback).toEqual(getStarTelemetry(0));
  });

  it("frames focused planets clear of the top-left HUD and within OrbitControls bounds", () => {
    const planets = generateSystemPlanets("0", "42");
    const innerCam = computePlanetFrameCamera(planets[0], 0);
    const outerCam = computePlanetFrameCamera(planets[9], 0);

    expect(Math.hypot(...outerCam)).toBeGreaterThan(Math.hypot(...innerCam));
    expect(Math.hypot(...outerCam)).toBeLessThan(320);

    // Verify camera places the planet in the upper-right open sky:
    // positive rightDot (clear of top-left roster) and negative depthDot (past the star, clear of bottom HUD).
    for (const planet of [planets[0], planets[3], planets[9]]) {
      const elapsed = 12.5;
      const [cx, cy, cz] = computePlanetFrameCamera(planet, elapsed);
      expect(Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz)).toBe(true);

      const orbAngle = -(planet.rotationOffset + planet.orbitalSpeed * elapsed * PLANET_ORBITAL_RATE);
      const px = Math.cos(orbAngle) * planet.distance;
      const pz = Math.sin(orbAngle) * planet.distance;

      // Forward is (-cx, -cy, -cz); horizontal right = normalize(forward x (0, 1, 0)) = (cz, 0, -cx) / horizR
      const horizR = Math.hypot(cx, cz);
      const rightDot = (px * cz - pz * cx) / horizR;
      const depthDot = (px * cx + pz * cz) / horizR;
      expect(rightDot).toBeGreaterThan(0);
      expect(depthDot).toBeLessThan(0);
    }
  });

  it("describes grounded place and physical-scale context across all 12 hierarchy levels", () => {
    const params = {
      galaxyId: "0",
      starId: "42",
      planetId: "3",
      regionId: "24",
      sectorId: "10",
      areaId: "5",
      groundId: "12",
      grainId: "100",
      moleculeId: "42",
      atomId: "250",
      quarkId: "99",
      stringId: "42",
    };

    const galaxyName = generateGalaxyName("0");
    const planetName = generatePlanetName("0423");
    const planetType = getRandomPlanetType("0423");
    const biome = getPlanetBiomeTheme(planetType.id);

    const galaxyCtx = describeLocationContext(0, params);
    expect(galaxyCtx.detail).toBe("Grand-Design Spiral");
    expect(galaxyCtx.inspectorRows.Morphology).toBe(galaxyCtx.detail);
    expect(Object.keys(galaxyCtx.inspectorRows)).toEqual([
      "Morphology",
      "Palette",
      "Spiral arms",
      "Halo clusters",
    ]);

    const starCtx = describeLocationContext(1, params);
    expect(starCtx.detail).toContain(galaxyName);
    expect(starCtx.detail).toContain("10 planets");
    expect(starCtx.inspectorRows.Galaxy).toBe(galaxyName);
    expect(starCtx.inspectorRows.Worlds).toBe("10 planets");

    const planetCtx = describeLocationContext(2, params);
    expect(planetCtx.detail).toBe(`${planetType.name} · Planet 3`);
    const stats = generatePlanetStats("0423", planetType, describePlanet("0", "42", "3").distance);
    expect(planetCtx.inspectorRows).toEqual({
      Biome: planetType.name,
      Gravity: stats.gravity,
      Temperature: stats.surfaceTemp,
      Orbit: stats.orbitalPeriod,
      Rotation: stats.rotationPeriod,
      Atmosphere: stats.atmosphere.map((g) => `${g.name} ${g.percentage}%`).join(", "),
    });

    for (const depthIdx of [3, 4, 5, 6, 7]) {
      const ctx = describeLocationContext(depthIdx, params);
      expect(ctx.detail).toBe(`${planetName} · ${biome.name}`);
      expect(ctx.inspectorRows.World).toBe(planetName);
      expect(ctx.inspectorRows.Biome).toBe(biome.name);
      expect(ctx.inspectorRows["Physical scale"]).toBeTruthy();
    }

    const moleculeCtx = describeLocationContext(8, params);
    expect(moleculeCtx.detail).toContain(planetName);
    expect(moleculeCtx.detail).toContain("SiO₄ crystal lattice");
    expect(moleculeCtx.inspectorRows["Physical scale"]).toBe("~1 nm");

    const atomCtx = describeLocationContext(9, params);
    expect(atomCtx.detail).toBe("Atomic structure · ~100 pm");
    expect(atomCtx.detail).not.toContain("Macromolecular");
    expect(atomCtx.inspectorRows.Structure).toBe("Atomic orbital assembly");
    expect(atomCtx.inspectorRows.Structure).not.toContain("macromolecule");
    expect(atomCtx.inspectorRows["Physical scale"]).toBe("~100 pm");

    const quarkCtx = describeLocationContext(10, params);
    expect(quarkCtx.detail).toContain("~1 fm");
    expect(quarkCtx.inspectorRows["Physical scale"]).toBe("~1 fm");

    const keyCtx = describeLocationContext(11, params);
    expect(keyCtx.detail).toBe(`${galaxyName} · 256 bits`);
  });

  it("describes the same galaxy morphology that the 3D view renders", () => {
    // Route params are strings; the view builds its Galaxy from a Number.
    for (const galaxyId of ["1", "7"]) {
      const rendered = new Galaxy(Number(galaxyId));
      expect(describeLocationContext(0, { galaxyId }).inspectorRows).toEqual({
        Morphology: rendered.config.archetypeLabel,
        Palette: rendered.config.paletteName,
        "Spiral arms": rendered.config.arms,
        "Halo clusters": rendered.config.globularCount,
      });
      rendered.cleanup();
    }
  });
});
