import { getRandomPlanetType, generatePlanetColor } from "../config/planetTypes";
import { starTypes } from "../config/starDistributions";
import { generateGalaxyName } from "./galaxyNames";
import { generatePlanetName } from "./planetStats";
import { createSeededRandom, getPlanetBiomeTheme } from "./sceneKit";

export const PLANET_ORBITAL_RATE = 0.42;
// Placing the camera ~123° ahead of the planet puts the planet cleanly in the
// upper-right open sky (past the star and right of center), clear of both the
// top-left worlds roster and the bottom HUD readout/buttons.
const PLANET_FRAME_AZIMUTH_OFFSET = 2.15;

/**
 * Deterministic host-star spectral telemetry matching Galaxy.pickStar and SolarSystemView.
 */
export function getStarTelemetry(starId) {
  const numeric = Math.abs(parseInt(starId, 10) || 0);
  const type = numeric % starTypes.color.length;
  const color = starTypes.color[type];
  return {
    type,
    color,
    colorHex: "#" + color.toString(16).padStart(6, "0"),
    temperature: starTypes.temperature[type],
    mass: starTypes.mass[type],
    luminosity: starTypes.luminosity[type],
  };
}

/**
 * Generate the 10 deterministic planets orbiting a given (galaxyId, starId) star.
 * Preserves the exact Mulberry32 sequence used by SolarSystemView so coordinates and
 * visuals remain 100% reproducible.
 */
export function generateSystemPlanets(galaxyId, starId) {
  const planets = [];
  const baseSeed = `${galaxyId}:${starId}`;

  for (let i = 0; i < 10; i++) {
    const planetSeed = `${galaxyId}${starId}${i}`;
    const rand = createSeededRandom(`${baseSeed}:p${i}`);
    const planetType = getRandomPlanetType(planetSeed);
    const baseDistance = 18 + i * 13.5 + rand() * 5.5;
    const rotationSpeed = 0.14 + rand() * 0.25;
    const orbitalSpeed = 0.28 / Math.pow(baseDistance / 18, 0.75);
    const rotationOffset = rand() * Math.PI * 2;
    const [minSize, maxSize] = planetType.sizeRange;
    const size = (minSize + rand() * (maxSize - minSize)) * 0.42;
    const color = generatePlanetColor(planetType, planetSeed);
    const orbitTilt = (rand() - 0.5) * 0.16;
    const orbitRoll = (rand() - 0.5) * 0.12;
    const moonCount = planetType.id <= 1 ? 2 : rand() > 0.62 ? 1 : 0;
    const moons = Array.from({ length: moonCount }, (_, mIdx) => ({
      radius: size * (0.16 + rand() * 0.1),
      distance: size * (1.8 + mIdx * 0.9 + (planetType.hasRings ? 1.1 : 0)),
      speed: 0.7 + rand() * 0.8,
      offset: rand() * Math.PI * 2,
      tilt: (rand() - 0.5) * 0.4,
      color: mIdx === 0 ? "#b8c4d4" : "#d4bfa8",
    }));

    const accentHex =
      typeof planetType.atmosphereColor?.getHexString === "function"
        ? "#" + planetType.atmosphereColor.getHexString()
        : "#" + color.getHexString();

    planets.push({
      id: i,
      type: planetType.id,
      name: planetType.name,
      proceduralName: generatePlanetName(planetSeed),
      distance: baseDistance,
      orbitTilt,
      orbitRoll,
      size,
      rotationSpeed,
      orbitalSpeed,
      rotationOffset,
      color: color.getHex(),
      colorHex: "#" + color.getHexString(),
      accentHex,
      seed: planetSeed,
      hasAtmosphere: planetType.hasAtmosphere,
      atmosphereOpacity: planetType.atmosphereOpacity,
      atmosphereColor: planetType.atmosphereColor,
      hasRings: Boolean(planetType.hasRings),
      metalness: planetType.metalness,
      roughness: planetType.roughness,
      terrainExaggeration: planetType.terrainExaggeration,
      planetTypeConfig: planetType,
      moons,
    });
  }

  return planets;
}

/**
 * Compute a camera position in Star System view that frames a focused planet
 * on the right half of the frame (clear of the top-left roster menu) while
 * keeping the host star and full orbital ring comfortably visible.
 */
export function computePlanetFrameCamera(planet, elapsedSeconds = 0) {
  if (!planet) return [42, 36, 64];
  const orbitalAngle = -(planet.rotationOffset + planet.orbitalSpeed * elapsedSeconds * PLANET_ORBITAL_RATE);
  const cameraAngle = orbitalAngle + PLANET_FRAME_AZIMUTH_OFFSET;
  const radius = Math.min(265, Math.max(76, planet.distance * 1.55 + 32));
  const elevation = Math.min(130, Math.max(36, planet.distance * 0.62 + 18));
  return [
    Math.cos(cameraAngle) * radius,
    elevation,
    Math.sin(cameraAngle) * radius,
  ];
}

const SURFACE_SCALE_LABELS = {
  3: "~1,000 km",
  4: "~10 km",
  5: "~100 m",
  6: "~1 m",
  7: "~1 mm",
};

/**
 * Deterministic HUD subtitle and Location Details telemetry across all 12 levels,
 * preserving place and physical-scale continuity from Galaxy to Bitcoin Key.
 */
export function describeLocationContext(index, params = {}, { config = null, star = null } = {}) {
  const galaxyId = params.galaxyId ?? "0";
  const starId = params.starId ?? "0";
  const planetId = params.planetId ?? "0";
  const galaxyName = generateGalaxyName(galaxyId);

  if (index === 0) {
    return {
      detail: config?.archetypeLabel ?? null,
      inspectorRows: null,
    };
  }

  if (index === 1) {
    const starInfo = star && star.temperature != null ? star : getStarTelemetry(starId);
    const tempText = `${Number(starInfo.temperature).toLocaleString("en-US")} K`;
    return {
      detail: `${galaxyName} · ${tempText} · 10 planets`,
      inspectorRows: {
        Galaxy: galaxyName,
        Temperature: tempText,
        Mass: `${starInfo.mass} M☉`,
        Luminosity: `${Number(starInfo.luminosity).toLocaleString("en-US")} L☉`,
        Worlds: "10 planets",
      },
    };
  }

  const planetSeed = `${galaxyId}${starId}${planetId}`;
  const planetType = getRandomPlanetType(planetSeed);
  const planetName = generatePlanetName(planetSeed);
  const biome = getPlanetBiomeTheme(planetType.id);

  if (index === 2) {
    return {
      detail: `${planetType.name} · Planet ${planetId}`,
      inspectorRows: null,
    };
  }

  if (index >= 3 && index <= 7) {
    return {
      detail: `${planetName} · ${biome.name}`,
      inspectorRows: {
        World: planetName,
        Biome: biome.name,
        "Physical scale": SURFACE_SCALE_LABELS[index],
      },
    };
  }

  if (index === 8) {
    return {
      detail: `${planetName} · SiO₄ crystal lattice`,
      inspectorRows: {
        World: planetName,
        Structure: "SiO₄ crystal lattice",
        "Physical scale": "~1 nm",
      },
    };
  }

  if (index === 9) {
    return {
      detail: "Macromolecular assembly · ~100 pm",
      inspectorRows: {
        Structure: "3-strand macromolecule",
        "Physical scale": "~100 pm",
      },
    };
  }

  if (index === 10) {
    return {
      detail: "Hadron nucleus · ~1 fm",
      inspectorRows: {
        Structure: "QCD hadron nucleus",
        "Physical scale": "~1 fm",
      },
    };
  }

  return {
    detail: `${galaxyName} · 256 bits`,
    inspectorRows: null,
  };
}
