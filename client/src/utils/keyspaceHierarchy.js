import { KEYS_PER_GALAXY, TOTAL_KEYS } from "./constants";

// Include the partial bucket at the end so every 256-bit value is addressable.
export const TOTAL_GALAXIES = Number((TOTAL_KEYS - 1n) / KEYS_PER_GALAXY + 1n);

// Subdivision factors at each level
export const STARS_PER_GALAXY = BigInt(1000);
export const PLANETS_PER_STAR = BigInt(10);

// 9-level deep zoom below planet: 10^7 × 8 + 10^5 = 10^61
export const REGIONS_PER_PLANET = BigInt(10000000);      // 10^7
export const SECTORS_PER_REGION = BigInt(10000000);      // 10^7
export const AREAS_PER_SECTOR = BigInt(10000000);        // 10^7
export const GROUNDS_PER_AREA = BigInt(10000000);        // 10^7
export const GRAINS_PER_GROUND = BigInt(10000000);       // 10^7
export const MOLECULES_PER_GRAIN = BigInt(10000000);     // 10^7
export const ATOMS_PER_MOLECULE = BigInt(10000000);      // 10^7
export const QUARKS_PER_ATOM = BigInt(10000000);         // 10^7

// Derived keys-per-unit
export const KEYS_PER_STAR = KEYS_PER_GALAXY / STARS_PER_GALAXY;
export const KEYS_PER_PLANET = KEYS_PER_STAR / PLANETS_PER_STAR;
export const KEYS_PER_REGION = KEYS_PER_PLANET / REGIONS_PER_PLANET;
export const KEYS_PER_SECTOR = KEYS_PER_REGION / SECTORS_PER_REGION;
export const KEYS_PER_AREA = KEYS_PER_SECTOR / AREAS_PER_SECTOR;
export const KEYS_PER_GROUND = KEYS_PER_AREA / GROUNDS_PER_AREA;
export const KEYS_PER_GRAIN = KEYS_PER_GROUND / GRAINS_PER_GROUND;
export const KEYS_PER_MOLECULE = KEYS_PER_GRAIN / MOLECULES_PER_GRAIN;
export const KEYS_PER_ATOM = KEYS_PER_MOLECULE / ATOMS_PER_MOLECULE;
export const KEYS_PER_QUARK = KEYS_PER_ATOM / QUARKS_PER_ATOM;
export const STRINGS_PER_QUARK = KEYS_PER_QUARK;
export const KEYS_PER_STRING = 1n;

// Visible items at each deep zoom level
// Used for sampling and pointer targets. Navigation spans the full range.
export const VISIBLE_REGIONS = 49;       // 7x7 lat/lon zones on planet
export const VISIBLE_SECTORS = 308;      // 22x14 hex grid on globe
export const VISIBLE_AREAS = 200;        // 20x10 hex grid tiles
export const VISIBLE_GROUNDS = 200;      // 20x10 hex grid tiles
export const VISIBLE_GRAINS = 200;       // 20x10 grain-bed patches
export const VISIBLE_MOLECULES = 2000;   // instanced mineral grains
export const VISIBLE_ATOMS = 729;        // 9^3 crystal lattice
export const VISIBLE_QUARKS = 500;       // Bohr model quarks
export const VISIBLE_STRINGS = 500;      // gluon strings = SHA-256 keys

// Canonical 12-level hierarchy metadata (single source of truth for routing,
// depth gauge, breadcrumbs, key lookup, and auto-explore)
export const HIERARCHY_LEVELS = [
  { id: "galaxy",      depth: 1,  shortLabel: "GAL", name: "Galaxy",      fullLabel: "Galaxy (~10⁶⁵ keys)",      urlSegment: "galaxy",   paramName: "galaxyId",   next: "Star System", keysPerUnit: KEYS_PER_GALAXY },
  { id: "solarSystem", depth: 2,  shortLabel: "STR", name: "Star System", fullLabel: "Star System (~10⁶² keys)", urlSegment: "star",     paramName: "starId",     next: "Planet", keysPerUnit: KEYS_PER_STAR },
  { id: "planet",      depth: 3,  shortLabel: "PLN", name: "Planet",      fullLabel: "Planet (~10⁶¹ keys)",      urlSegment: "planet",   paramName: "planetId",   next: "Region", keysPerUnit: KEYS_PER_PLANET },
  { id: "map",         depth: 4,  shortLabel: "RGN", name: "Region",      fullLabel: "Region (~10⁵⁴ keys)",      urlSegment: "region",   paramName: "regionId",   next: "Sector",      visible: VISIBLE_REGIONS,   total: REGIONS_PER_PLANET,  keysPerUnit: KEYS_PER_REGION },
  { id: "sector",      depth: 5,  shortLabel: "SEC", name: "Sector",      fullLabel: "Sector (~10⁴⁷ keys)",      urlSegment: "sector",   paramName: "sectorId",   next: "Area",        visible: VISIBLE_SECTORS,   total: SECTORS_PER_REGION,  keysPerUnit: KEYS_PER_SECTOR },
  { id: "region",      depth: 6,  shortLabel: "ARE", name: "Area",        fullLabel: "Area (~10⁴⁰ keys)",        urlSegment: "area",     paramName: "areaId",     next: "Ground",      visible: VISIBLE_AREAS,     total: AREAS_PER_SECTOR,    keysPerUnit: KEYS_PER_AREA },
  { id: "area",        depth: 7,  shortLabel: "GND", name: "Ground",      fullLabel: "Ground (~10³³ keys)",      urlSegment: "ground",   paramName: "groundId",   next: "Grain",       visible: VISIBLE_GROUNDS,   total: GROUNDS_PER_AREA,    keysPerUnit: KEYS_PER_GROUND },
  { id: "ground",      depth: 8,  shortLabel: "GRN", name: "Grain",       fullLabel: "Grain (~10²⁶ keys)",       urlSegment: "grain",    paramName: "grainId",    next: "Molecule",    visible: VISIBLE_GRAINS,    total: GRAINS_PER_GROUND,   keysPerUnit: KEYS_PER_GRAIN },
  { id: "grain",       depth: 9,  shortLabel: "MOL", name: "Molecule",    fullLabel: "Molecule (~10¹⁹ keys)",    urlSegment: "molecule", paramName: "moleculeId", next: "Atom",        visible: VISIBLE_MOLECULES, total: MOLECULES_PER_GRAIN, keysPerUnit: KEYS_PER_MOLECULE },
  { id: "molecule",    depth: 10, shortLabel: "ATM", name: "Atom",        fullLabel: "Atom (~10¹² keys)",        urlSegment: "atom",     paramName: "atomId",     next: "Quark",       visible: VISIBLE_ATOMS,     total: ATOMS_PER_MOLECULE,  keysPerUnit: KEYS_PER_ATOM },
  { id: "atom",        depth: 11, shortLabel: "QRK", name: "Quark",       fullLabel: "Quark (~10⁵ keys)",        urlSegment: "quark",    paramName: "quarkId",    next: "Bitcoin Key", visible: VISIBLE_QUARKS,    total: QUARKS_PER_ATOM,     keysPerUnit: KEYS_PER_QUARK },
  { id: "quark",       depth: 12, shortLabel: "KEY", name: "Bitcoin Key", fullLabel: "Bitcoin Key (1 key)",      urlSegment: "string",   paramName: "stringId",   next: null,          visible: VISIBLE_STRINGS,   total: STRINGS_PER_QUARK,   keysPerUnit: KEYS_PER_STRING },
];

export const HIERARCHY_BY_VIEW = Object.fromEntries(
  HIERARCHY_LEVELS.map((level) => [level.id, level])
);

// Deep zoom level definitions (9 levels below planet)
export const DEEP_ZOOM_LEVELS = HIERARCHY_LEVELS.slice(3);

function buildPathToIndex(targetIdx, params = {}, { defaultId = "0" } = {}) {
  if (targetIdx < 0) {
    return `/galaxy/${params.galaxyId ?? defaultId ?? "0"}`;
  }
  const segments = [];
  for (let i = 0; i <= targetIdx; i++) {
    const level = HIERARCHY_LEVELS[i];
    const raw = params[level.paramName];
    if (raw == null) {
      if (defaultId == null) break;
      segments.push(`/${level.urlSegment}/${defaultId}`);
    } else {
      segments.push(`/${level.urlSegment}/${raw}`);
    }
  }
  return segments.join("");
}

/**
 * Build a navigation URL path up to a target view id (e.g. "solarSystem", "map", "region", "quark").
 * Looks up strictly by view `id` so colliding view ids and URL segments never mismatch.
 */
export function buildHierarchyPath(targetView, params = {}, options) {
  const targetIdx = HIERARCHY_LEVELS.findIndex((l) => l.id === targetView);
  return buildPathToIndex(targetIdx, params, options);
}

/**
 * Build a navigation URL path up to a target URL segment (e.g. "star", "region", "string").
 * Looks up strictly by `urlSegment`.
 */
export function buildHierarchyPathBySegment(targetSegment, params = {}, options) {
  const targetIdx = HIERARCHY_LEVELS.findIndex((l) => l.urlSegment === targetSegment);
  return buildPathToIndex(targetIdx, params, options);
}

// Random galaxy id across the full keyspace via BigInt — Math.random() above
// 2^53 produces floats whose toString() is exponential ("4.2e+64"), which
// parseInt would later mangle back to a tiny id.
export function randomGalaxyId() {
  const digits = String(TOTAL_GALAXIES).length;
  let candidate;
  do {
    let s = "";
    for (let i = 0; i < digits; i++) {
      s += Math.floor(Math.random() * 10);
    }
    candidate = BigInt(s);
  } while (candidate >= BigInt(TOTAL_GALAXIES));
  return candidate.toString();
}

// Safe BigInt coercion for URL params — junk like "abc" becomes 0 instead of
// throwing a SyntaxError that white-screens the app. Digit strings keep full
// precision (ids can exceed Number.MAX_SAFE_INTEGER).
export function toBigIntSafe(value) {
  if (value == null) return 0n;
  const s = String(value).trim();
  return /^\d+$/.test(s) ? BigInt(s) : 0n;
}

export function computeKeyStart(galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId) {
  let start = toBigIntSafe(galaxyId) * KEYS_PER_GALAXY;
  start += toBigIntSafe(starId) * KEYS_PER_STAR;
  start += toBigIntSafe(planetId) * KEYS_PER_PLANET;
  if (regionId != null) start += toBigIntSafe(regionId) * KEYS_PER_REGION;
  if (sectorId != null) start += toBigIntSafe(sectorId) * KEYS_PER_SECTOR;
  if (areaId != null) start += toBigIntSafe(areaId) * KEYS_PER_AREA;
  if (groundId != null) start += toBigIntSafe(groundId) * KEYS_PER_GROUND;
  if (grainId != null) start += toBigIntSafe(grainId) * KEYS_PER_GRAIN;
  if (moleculeId != null) start += toBigIntSafe(moleculeId) * KEYS_PER_MOLECULE;
  if (atomId != null) start += toBigIntSafe(atomId) * KEYS_PER_ATOM;
  if (quarkId != null) start += toBigIntSafe(quarkId) * KEYS_PER_QUARK;
  return start;
}

export function computeHexKey(galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId, offset = 0) {
  const start = computeKeyStart(galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId);
  const key = start + toBigIntSafe(offset);
  return key.toString(16).padStart(64, "0").toUpperCase();
}

export function formatKeysCount(keysPerUnit) {
  const str = keysPerUnit.toString();
  return `~10^${str.length - 1}`;
}

// Reverse-map a 256-bit hex key to its full hierarchy location
export function keyToLocation(hexKey) {
  const cleaned = hexKey.replace(/^0x/i, "").replace(/\s/g, "");
  if (!/^[0-9a-fA-F]{1,64}$/.test(cleaned)) return null;
  let remaining = BigInt("0x" + cleaned.padStart(64, "0"));

  const galaxyId = remaining / KEYS_PER_GALAXY;
  remaining = remaining % KEYS_PER_GALAXY;
  const starId = remaining / KEYS_PER_STAR;
  remaining = remaining % KEYS_PER_STAR;
  const planetId = remaining / KEYS_PER_PLANET;
  remaining = remaining % KEYS_PER_PLANET;
  const regionId = remaining / KEYS_PER_REGION;
  remaining = remaining % KEYS_PER_REGION;
  const sectorId = remaining / KEYS_PER_SECTOR;
  remaining = remaining % KEYS_PER_SECTOR;
  const areaId = remaining / KEYS_PER_AREA;
  remaining = remaining % KEYS_PER_AREA;
  const groundId = remaining / KEYS_PER_GROUND;
  remaining = remaining % KEYS_PER_GROUND;
  const grainId = remaining / KEYS_PER_GRAIN;
  remaining = remaining % KEYS_PER_GRAIN;
  const moleculeId = remaining / KEYS_PER_MOLECULE;
  remaining = remaining % KEYS_PER_MOLECULE;
  const atomId = remaining / KEYS_PER_ATOM;
  remaining = remaining % KEYS_PER_ATOM;
  const quarkId = remaining / KEYS_PER_QUARK;
  remaining = remaining % KEYS_PER_QUARK;
  const stringId = remaining / KEYS_PER_STRING;

  return {
    galaxyId: Number(galaxyId),
    starId: Number(starId),
    planetId: Number(planetId),
    regionId: Number(regionId),
    sectorId: Number(sectorId),
    areaId: Number(areaId),
    groundId: Number(groundId),
    grainId: Number(grainId),
    moleculeId: Number(moleculeId),
    atomId: Number(atomId),
    quarkId: Number(quarkId),
    stringId: Number(stringId),
    path: `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${regionId}/sector/${sectorId}/area/${areaId}/ground/${groundId}/grain/${grainId}/molecule/${moleculeId}/atom/${atomId}/quark/${quarkId}/string/${stringId}`,
  };
}

// Follow the same quotient/remainder boundaries as keyToLocation. A parent
// may have a partial last child. Rendered particles are only samples.
export function resolveLocation(view, params) {
  let start = 0n;
  let count = TOTAL_KEYS;
  let siblings;
  const ids = {};
  for (const { id, paramName, keysPerUnit } of HIERARCHY_LEVELS) {
    siblings = (count - 1n) / keysPerUnit + 1n;
    const raw = String(params[paramName] ?? 0);
    const n = /^-?\d+$/.test(raw) ? BigInt(raw) : 0n;
    const index = ((n % siblings) + siblings) % siblings;
    ids[paramName] = String(index);
    const offset = index * keysPerUnit;
    start += offset;
    count = count - offset < keysPerUnit ? count - offset : keysPerUnit;
    if (id === view) break;
  }
  return { start, count, siblings, ids, path: buildHierarchyPath(view, ids) };
}

export function stepLocation(view, params, delta) {
  const { start, ids } = resolveLocation(view, params);
  if (view === "quark") {
    const next = (start + BigInt(delta) + TOTAL_KEYS) % TOTAL_KEYS;
    return keyToLocation(next.toString(16)).path;
  }
  const { paramName } = HIERARCHY_BY_VIEW[view];
  ids[paramName] = BigInt(ids[paramName]) + BigInt(delta);
  return resolveLocation(view, ids).path;
}

const LEVEL_UNIT_LABELS = {
  galaxy: ["galaxy", "galaxies"],
  solarSystem: ["star system", "star systems"],
  planet: ["planet", "planets"],
  map: ["region", "regions"],
  sector: ["sector", "sectors"],
  region: ["area", "areas"],
  area: ["ground", "grounds"],
  ground: ["grain", "grains"],
  grain: ["molecule", "molecules"],
  molecule: ["atom", "atoms"],
  atom: ["quark", "quarks"],
  quark: ["Bitcoin key", "Bitcoin keys"],
};

function formatBitJumpCount(units, exact) {
  const prefix = exact ? "" : "~";
  if (units >= 1e12) {
    const trillions = units / 1e12;
    const text =
      trillions >= 100
        ? Math.round(trillions).toLocaleString("en-US")
        : trillions.toFixed(1).replace(/\.0$/, "");
    return `${prefix}${text} trillion`;
  }
  if (units >= 1e9) {
    const billions = units / 1e9;
    const text =
      billions >= 100
        ? Math.round(billions).toLocaleString("en-US")
        : billions.toFixed(1).replace(/\.0$/, "");
    return `${prefix}${text} billion`;
  }
  if (units >= 1e6) {
    const millions = units / 1e6;
    const text =
      millions >= 100
        ? Math.round(millions).toLocaleString("en-US")
        : millions.toFixed(1).replace(/\.0$/, "");
    return `${prefix}${text} million`;
  }
  if (units >= 10) {
    return `${prefix}${Math.round(units).toLocaleString("en-US")}`;
  }
  const text = exact ? String(Math.round(units)) : units.toFixed(1).replace(/\.0$/, "");
  return `${prefix}${text}`;
}

/**
 * Describe the cosmic scale crossed by any non-negative BigInt keyspace distance.
 * Uses exact BigInt ratios against HIERARCHY_LEVELS[k].keysPerUnit.
 */
export function describeKeyDistance(rawDelta) {
  const delta = rawDelta < 0n ? -rawDelta : rawDelta;
  const leafLevel = HIERARCHY_LEVELS[HIERARCHY_LEVELS.length - 1];
  if (delta === 0n) {
    return {
      delta: 0n,
      level: leafLevel,
      units: 0,
      exact: true,
      jumpText: "0 Bitcoin keys",
    };
  }
  let level = leafLevel;
  for (const candidate of HIERARCHY_LEVELS) {
    if (delta >= candidate.keysPerUnit) {
      level = candidate;
      break;
    }
  }
  const exact = delta % level.keysPerUnit === 0n;
  const tenths = (delta * 10n + level.keysPerUnit / 2n) / level.keysPerUnit;
  const units = Number(tenths) / 10;
  const [singular, plural] = LEVEL_UNIT_LABELS[level.id] || [
    level.name.toLowerCase(),
    level.name.toLowerCase() + "s",
  ];
  const amount = formatBitJumpCount(units, exact);
  const unitLabel = units >= 0.95 && units < 1.05 ? singular : plural;
  return {
    delta,
    level,
    units,
    exact,
    jumpText: `${amount} ${unitLabel}`,
  };
}

/**
 * Describe the cosmic scale crossed when flipping a specific bit (0 = LSB, 255 = MSB).
 * Uses exact BigInt ratios against HIERARCHY_LEVELS[k].keysPerUnit.
 */
export function describeBitScale(bitNumber) {
  const bit = Math.max(0, Math.min(255, Math.floor(Number(bitNumber) || 0)));
  const delta = 1n << BigInt(bit);
  return {
    bit,
    ...describeKeyDistance(delta),
  };
}

/**
 * Compare two 256-bit hexadecimal locations, returning Hamming distance (flipped bits
 * out of 256), per-bit diff array (MSB-first), and exact cosmic distance across the
 * 12-level hierarchy. Returns null if either input is not a valid 1..64 hex value.
 */
export function compareHexKeys(hexA, hexB) {
  if (typeof hexA !== "string" || typeof hexB !== "string") return null;
  const cleanA = hexA.replace(/^0x/i, "").replace(/\s/g, "");
  const cleanB = hexB.replace(/^0x/i, "").replace(/\s/g, "");
  if (!/^[0-9a-fA-F]{1,64}$/.test(cleanA) || !/^[0-9a-fA-F]{1,64}$/.test(cleanB)) {
    return null;
  }
  const valA = BigInt("0x" + cleanA.padStart(64, "0"));
  const valB = BigInt("0x" + cleanB.padStart(64, "0"));
  const xor = valA ^ valB;
  const diffBits = new Array(256);
  let flippedBits = 0;
  for (let i = 0; i < 256; i++) {
    const flipped = Number((xor >> BigInt(255 - i)) & 1n);
    diffBits[i] = flipped;
    flippedBits += flipped;
  }
  const distance = valA >= valB ? valA - valB : valB - valA;
  const scale = describeKeyDistance(distance);
  return {
    flippedBits,
    flippedPercent: Math.round((flippedBits / 256) * 100),
    diffBits,
    distance,
    scale,
  };
}
