import { hashString } from "./helpers";
import {
  NEBULA_COUNT,
  NEBULA_EXTEND_FACTOR,
  NEBULA_MAX_OPACITY,
  NEBULA_MIN_OPACITY,
  NEBULA_MAX_SIZE,
  NEBULA_MIN_SIZE,
  NEBULA_THICKNESS_RATIO,
  NEBULA_PATCHINESS,
  NEBULA_DENSITY_START,
  NEBULA_DENSITY_NOISE_FREQS,
  NEBULA_DENSITY_NOISE_WEIGHTS,
  NEBULA_DENSITY_BASE_STRENGTH,
  NEBULA_DENSITY_OUTER_BOOST,
  SECONDARY_NEBULA_COUNT,
  SECONDARY_NEBULA_PATCHINESS,
  SECONDARY_NEBULA_EXTEND_FACTOR,
  SECONDARY_NEBULA_THICKNESS_RATIO,
  SECONDARY_NEBULA_MIN_SIZE,
  SECONDARY_NEBULA_MAX_SIZE,
  SECONDARY_NEBULA_MIN_OPACITY,
  SECONDARY_NEBULA_MAX_OPACITY,
  SECONDARY_NEBULA_COLORS,
  NEBULA_COLORS,
  ARMS,
  SPIRAL,
  ELLIPTICAL_FACTOR,
  CORE_X_DIST,
  OUTER_CORE_X_DIST,
  ARM_X_DIST,
  ARM_Y_DIST,
  ARM_X_MEAN,
  ARM_Y_MEAN,
  GALAXY_THICKNESS,
} from "../config/renderConfig";

// Deterministic Mulberry32 PRNG for reproducible 1-trillion-galaxy generation
export function createSeededRng(seedInput) {
  let a = typeof seedInput === "number" ? seedInput >>> 0 : hashString(String(seedInput)) >>> 0;
  if (a === 0) a = 0x9e3779b9;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Curated astrophysical color palettes inspired by real Hubble & JWST deep-space imagery
const GALAXY_PALETTES = [
  {
    name: "Andromeda Gold & Sapphire",
    coreInner: 0xfff5de,
    coreOuter: 0xffa852,
    bulgeStars: [0xfff4d9, 0xffd18a, 0xffa454, 0xffe4b5],
    armStars: [0x78c4ff, 0xa8dbff, 0xd8ecff, 0x5ca4ff, 0xfff2dc],
    h2Colors: [0xff4a96, 0xff6ec7, 0xe8387e],
    nebulaPrimary: [0x4c7eff, 0x6f5bff, 0x3b9eff, 0x9254ff],
    nebulaSecondary: [0xff549d, 0xff9248, 0xb84dff],
    dustColor: 0x0b060e,
    jetColor: 0x5cc8ff,
  },
  {
    name: "Whirlpool Ruby & Cobalt",
    coreInner: 0xfff3dc,
    coreOuter: 0xff9944,
    bulgeStars: [0xfff2d6, 0xffc67a, 0xff8f47, 0xffe0b2],
    armStars: [0x6bb8ff, 0x99d6ff, 0xcce8ff, 0x5592ff, 0xfff0d8],
    h2Colors: [0xff2e78, 0xff5ca8, 0xff708d],
    nebulaPrimary: [0x3b6eff, 0x5e4dff, 0x2e8eff, 0x7b48ff],
    nebulaSecondary: [0xff367a, 0xff7350, 0xd9388a],
    dustColor: 0x0d060a,
    jetColor: 0x70b8ff,
  },
  {
    name: "Sombrero Amber & Cyan",
    coreInner: 0xfff7e3,
    coreOuter: 0xf5a242,
    bulgeStars: [0xfff6e0, 0xffd584, 0xf29f46, 0xffe7ba],
    armStars: [0x72e6ff, 0xa3f0ff, 0xd6f6ff, 0x52bfff, 0xffe8c2],
    h2Colors: [0xff6b9d, 0xff9e54, 0x54f0ff],
    nebulaPrimary: [0x2ea6d9, 0x4585e6, 0x22c4c4, 0x6278ff],
    nebulaSecondary: [0xf7a440, 0xff6e7a, 0x44d9e6],
    dustColor: 0x0c0705,
    jetColor: 0x66e8ff,
  },
  {
    name: "Carina Violet & Gold",
    coreInner: 0xfff2e0,
    coreOuter: 0xff8b62,
    bulgeStars: [0xfff0db, 0xffc491, 0xff8e66, 0xffe2c6],
    armStars: [0x99b8ff, 0xc4b0ff, 0x80d4ff, 0xe8d8ff, 0xfff0d6],
    h2Colors: [0xff47b5, 0xd64dff, 0xff6e96],
    nebulaPrimary: [0x7c4dff, 0xa64dff, 0x4f78ff, 0x54a8ff],
    nebulaSecondary: [0xff52a8, 0xff9c54, 0xd45cff],
    dustColor: 0x0b0510,
    jetColor: 0xb080ff,
  },
  {
    name: "Cartwheel Emerald & Rose",
    coreInner: 0xfff6e0,
    coreOuter: 0xffb155,
    bulgeStars: [0xfff4d6, 0xffd288, 0xffa852, 0xffe7bf],
    armStars: [0x66ffe0, 0x78d6ff, 0xb8f4ff, 0x54b8ff, 0xfff0d4],
    h2Colors: [0xff4f9e, 0xff6ec4, 0x4dffcc],
    nebulaPrimary: [0x24b8b8, 0x3b8cff, 0x36d4a0, 0x5973ff],
    nebulaSecondary: [0xff54a4, 0x4dffda, 0xff9452],
    dustColor: 0x060b0e,
    jetColor: 0x54ffd4,
  },
  {
    name: "Centaurus Crimson & Ivory",
    coreInner: 0xfff4e2,
    coreOuter: 0xff7b4d,
    bulgeStars: [0xfff2dc, 0xffbe82, 0xff8254, 0xffdfc2],
    armStars: [0x82c0ff, 0xb4d8ff, 0xffc6a8, 0x6ea4ff, 0xfff2e0],
    h2Colors: [0xff3b5c, 0xff6289, 0xff8c4a],
    nebulaPrimary: [0x4c68e6, 0x8c42d9, 0xd9446c, 0x4288e6],
    nebulaSecondary: [0xff4d6a, 0xff8c42, 0xb842ff],
    dustColor: 0x100507,
    jetColor: 0xff7898,
  },
];

// 5 distinct Hubble-sequence 3D galaxy morphologies
const ARCHETYPES = [
  {
    id: "grandDesign",
    label: "Grand-Design Spiral",
    hubbleCode: "Sc",
    bulgeRadius: 2050,
    bulgeHeight: 1180,
    bulgeRatioZ: 0.86,
    barLength: 0,
    barStrength: 0,
    diskRadius: 9600,
    thinDiskHeight: 240,
    thickDiskHeight: 740,
    outerFlare: 340,
    armCountRange: [2, 4],
    armTwistRange: [3.2, 4.4],
    armSpread: 0.34,
    dustIntensity: 1.0,
    h2Intensity: 1.0,
    hasJets: false,
    ringFocus: 0.0,
    bulgeIntensity: 1.42,
  },
  {
    id: "barredSpiral",
    label: "Barred Spiral",
    hubbleCode: "SBb",
    bulgeRadius: 1850,
    bulgeHeight: 1020,
    bulgeRatioZ: 0.62,
    barLength: 3400,
    barStrength: 0.88,
    diskRadius: 9800,
    thinDiskHeight: 230,
    thickDiskHeight: 700,
    outerFlare: 320,
    armCountRange: [2, 2],
    armTwistRange: [2.8, 3.8],
    armSpread: 0.32,
    dustIntensity: 1.05,
    h2Intensity: 0.95,
    hasJets: false,
    ringFocus: 0.0,
    bulgeIntensity: 1.48,
  },
  {
    id: "sombrero",
    label: "Sombrero Lenticular",
    hubbleCode: "Sa",
    bulgeRadius: 3100,
    bulgeHeight: 2150,
    bulgeRatioZ: 0.94,
    barLength: 0,
    barStrength: 0,
    diskRadius: 9400,
    thinDiskHeight: 190,
    thickDiskHeight: 920,
    outerFlare: 180,
    armCountRange: [2, 3],
    armTwistRange: [4.6, 5.8],
    armSpread: 0.44,
    dustIntensity: 1.38,
    h2Intensity: 0.75,
    hasJets: false,
    ringFocus: 0.55,
    bulgeIntensity: 1.72,
  },
  {
    id: "quasar",
    label: "Active Quasar Spiral",
    hubbleCode: "AGN",
    bulgeRadius: 1950,
    bulgeHeight: 1180,
    bulgeRatioZ: 0.9,
    barLength: 0,
    barStrength: 0,
    diskRadius: 9200,
    thinDiskHeight: 250,
    thickDiskHeight: 760,
    outerFlare: 360,
    armCountRange: [2, 4],
    armTwistRange: [3.1, 4.3],
    armSpread: 0.36,
    dustIntensity: 0.95,
    h2Intensity: 1.15,
    hasJets: true,
    ringFocus: 0.0,
    bulgeIntensity: 1.65,
  },
  {
    id: "ringStarburst",
    label: "Starburst Ring",
    hubbleCode: "Ring",
    bulgeRadius: 1750,
    bulgeHeight: 1120,
    bulgeRatioZ: 0.92,
    barLength: 0,
    barStrength: 0,
    diskRadius: 9500,
    thinDiskHeight: 260,
    thickDiskHeight: 680,
    outerFlare: 260,
    armCountRange: [4, 6],
    armTwistRange: [1.5, 2.4],
    armSpread: 0.52,
    dustIntensity: 0.85,
    h2Intensity: 1.35,
    hasJets: false,
    ringFocus: 0.88,
    bulgeIntensity: 1.38,
  },
];

export function generateGalaxyConfig(galaxyIndex = 0) {
  const idx = Number.isFinite(Number(galaxyIndex)) ? Math.abs(Math.floor(Number(galaxyIndex))) : 0;
  const rng = createSeededRng(`bituniverse_galaxy_v3_${idx}`);

  // Guarantee galaxies 0..4 showcase all 5 distinct 3D morphologies immediately when clicking Next!
  let archetype;
  let palette;
  if (idx === 0) {
    archetype = ARCHETYPES[0]; // Flagship Grand-Design Spiral (Sc)
    palette = GALAXY_PALETTES[0]; // Andromeda Gold & Sapphire
  } else if (idx <= 4) {
    archetype = ARCHETYPES[idx];
    palette = GALAXY_PALETTES[idx % GALAXY_PALETTES.length];
  } else {
    const archRoll = rng();
    const archIdx =
      archRoll < 0.34 ? 0 :
      archRoll < 0.58 ? 1 :
      archRoll < 0.74 ? 2 :
      archRoll < 0.88 ? 3 : 4;
    archetype = ARCHETYPES[archIdx];
    palette = GALAXY_PALETTES[Math.floor(rng() * GALAXY_PALETTES.length)];
  }

  const [minArms, maxArms] = archetype.armCountRange;
  const arms = idx === 0
    ? 2
    : minArms + Math.floor(rng() * (maxArms - minArms + 1));

  const [minTwist, maxTwist] = archetype.armTwistRange;
  const armTwist = idx === 0 ? 3.85 : minTwist + rng() * (maxTwist - minTwist);
  const scaleVar = idx === 0 ? 1.0 : 0.88 + rng() * 0.24;
  const bulgeHeightScale = idx === 0 ? 1.05 : 0.85 + rng() * 0.32;
  const warpAmplitude = idx === 0 ? 440 : 180 + rng() * 520;
  const warpPhase = rng() * Math.PI * 2;
  const globularCount = idx === 0 ? 24 : 16 + Math.floor(rng() * 14);
  const blackHoleScale = archetype.hasJets ? 1.35 : 0.9 + rng() * 0.3;
  const jetLength = archetype.hasJets ? 7200 + rng() * 2400 : 0;

  return {
    galaxyIndex: idx,
    archetypeId: archetype.id,
    archetypeLabel: archetype.label,
    hubbleCode: archetype.hubbleCode,
    paletteName: palette.name,
    palette,

    // 3D volumetric morphology
    arms,
    armTwist,
    armSpread: archetype.armSpread * (0.9 + rng() * 0.22),
    bulgeRadius: archetype.bulgeRadius * scaleVar,
    bulgeHeight: archetype.bulgeHeight * scaleVar * bulgeHeightScale,
    bulgeRatioZ: archetype.bulgeRatioZ,
    bulgeIntensity: archetype.bulgeIntensity,
    barLength: archetype.barLength * scaleVar,
    barStrength: archetype.barStrength,
    diskRadius: archetype.diskRadius * scaleVar,
    thinDiskHeight: archetype.thinDiskHeight * (0.9 + rng() * 0.25),
    thickDiskHeight: archetype.thickDiskHeight * (0.9 + rng() * 0.25),
    outerFlare: archetype.outerFlare,
    warpAmplitude,
    warpPhase,
    dustIntensity: archetype.dustIntensity,
    h2Intensity: archetype.h2Intensity,
    ringFocus: archetype.ringFocus,
    globularCount,
    hasJets: archetype.hasJets,
    jetLength,
    blackHoleScale,
    spinDirection: idx % 2 === 0 ? 1 : -1,

    // Legacy compatibility fields (preserved for any external callers/tests)
    ARMS: arms,
    SPIRAL: armTwist,
    ELLIPTICAL_FACTOR,
    CORE_X_DIST,
    OUTER_CORE_X_DIST,
    ARM_X_DIST,
    ARM_Y_DIST,
    ARM_X_MEAN,
    ARM_Y_MEAN,
    GALAXY_THICKNESS,
    NEBULA_COUNT,
    NEBULA_EXTEND_FACTOR,
    NEBULA_MAX_OPACITY,
    NEBULA_MIN_OPACITY,
    NEBULA_MAX_SIZE,
    NEBULA_MIN_SIZE,
    NEBULA_THICKNESS_RATIO,
    NEBULA_PATCHINESS,
    NEBULA_DENSITY_START,
    NEBULA_DENSITY_NOISE_FREQS,
    NEBULA_DENSITY_NOISE_WEIGHTS,
    NEBULA_DENSITY_BASE_STRENGTH,
    NEBULA_DENSITY_OUTER_BOOST,
    SECONDARY_NEBULA_COUNT,
    SECONDARY_NEBULA_PATCHINESS,
    SECONDARY_NEBULA_EXTEND_FACTOR,
    SECONDARY_NEBULA_THICKNESS_RATIO,
    SECONDARY_NEBULA_MIN_SIZE,
    SECONDARY_NEBULA_MAX_SIZE,
    SECONDARY_NEBULA_MIN_OPACITY,
    SECONDARY_NEBULA_MAX_OPACITY,
    NEBULA_COLORS: palette.nebulaPrimary || NEBULA_COLORS,
    SECONDARY_NEBULA_COLORS: palette.nebulaSecondary || SECONDARY_NEBULA_COLORS,
  };
}
