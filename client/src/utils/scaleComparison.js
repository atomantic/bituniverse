import { HIERARCHY_LEVELS, HIERARCHY_BY_VIEW } from "./keyspaceHierarchy";
import { TOTAL_KEYS } from "./constants";
import {
  AGE_OF_UNIVERSE_SECONDS,
  formatCount,
  formatPow10,
  searchStats,
} from "./bruteForce";

export const AXIS_MIN = 0;
export const AXIS_MAX = 130;
export const SCALE_TICKS = [0, 20, 40, 60, 80, 100, 120];

export const SCALE_QUANTITIES = [
  {
    id: "people-met",
    label: "People you'll meet in a lifetime",
    phrase: "the people you'll meet in a lifetime",
    log10: 4.0,
    note: "~10,000",
    flavor: "social",
  },
  {
    id: "btc-used",
    label: "Used Bitcoin addresses (ever)",
    phrase: "every Bitcoin address ever used",
    log10: 9.2,
    note: "~1.6 billion",
    flavor: "btc",
  },
  {
    id: "earth-pop",
    label: "Humans alive on Earth",
    phrase: "every human alive on Earth",
    log10: 9.9,
    note: "~8 billion",
    flavor: "world",
  },
  {
    id: "milky-stars",
    label: "Stars in the Milky Way",
    phrase: "all stars in the Milky Way",
    log10: 11.4,
    note: "~250 billion",
    flavor: "cosmic",
  },
  {
    id: "obs-galaxies",
    label: "Galaxies in the observable universe",
    phrase: "all galaxies in the observable universe",
    log10: 12.0,
    note: "~10¹²",
    flavor: "cosmic",
  },
  {
    id: "earth-sand",
    label: "Grains of sand on Earth",
    phrase: "every grain of sand on Earth",
    log10: 18.88,
    note: "~7.5 × 10¹⁸",
    flavor: "world",
  },
  {
    id: "obs-stars",
    label: "Stars in the observable universe",
    phrase: "all stars in the observable universe",
    log10: 23.4,
    note: "~2.5 × 10²³",
    flavor: "cosmic",
  },
  {
    id: "human-atoms",
    label: "Atoms in the human body",
    phrase: "the atoms in a human body",
    log10: 27.85,
    note: "~7 × 10²⁷",
    flavor: "world",
  },
  {
    id: "earth-atoms",
    label: "Atoms in the Earth",
    phrase: "the atoms in the Earth",
    log10: 50.1,
    note: "~1.3 × 10⁵⁰",
    flavor: "world",
  },
  {
    id: "sun-atoms",
    label: "Atoms in the Sun",
    phrase: "the atoms in the Sun",
    log10: 57.08,
    note: "~1.2 × 10⁵⁷",
    flavor: "cosmic",
  },
  {
    id: "milky-atoms",
    label: "Atoms in the Milky Way",
    phrase: "the atoms in the Milky Way",
    log10: 68.0,
    note: "~10⁶⁸",
    flavor: "cosmic",
  },
  {
    id: "keyspace",
    label: "SHA-256 keyspace (2²⁵⁶)",
    phrase: "the full SHA-256 keyspace",
    log10: 77.06,
    note: "~1.16 × 10⁷⁷",
    flavor: "keyspace",
  },
  {
    id: "obs-atoms",
    label: "Atoms in the observable universe",
    phrase: "the atoms in the observable universe",
    log10: 80.0,
    note: "~10⁸⁰",
    flavor: "cosmic",
  },
  {
    id: "chess-games",
    label: "Possible chess games (Shannon)",
    phrase: "all possible chess games",
    log10: 120.0,
    note: "~10¹²⁰",
    flavor: "abstract",
  },
];

export const FLAVOR_COLOR = {
  social: "rgba(180, 184, 224, 0.58)",
  world: "rgba(123, 255, 160, 0.65)",
  cosmic: "rgba(186, 152, 255, 0.78)",
  abstract: "rgba(255, 155, 61, 0.68)",
  btc: "rgba(247, 147, 26, 0.92)",
  keyspace: "rgba(77, 244, 255, 0.95)",
};

const BTC_USED = SCALE_QUANTITIES.find((q) => q.id === "btc-used");
const PHYSICAL_BENCHMARKS = SCALE_QUANTITIES.filter(
  (q) => q.flavor !== "keyspace" && q.flavor !== "abstract" && q.id !== "btc-used",
);

// Footnote thought experiment: everyone alive, a billion keys a second each,
// for the whole age of the universe. Uses the population bar above.
export const EVERYONE_SEARCH_STATS = searchStats(
  10 ** SCALE_QUANTITIES.find((q) => q.id === "earth-pop").log10 * 1e9,
  AGE_OF_UNIVERSE_SECONDS,
);

const LEVEL_UNIT_SUBJECT = {
  galaxy: "One galaxy",
  star: "One star system",
  planet: "One planet",
  region: "One region",
  sector: "One sector",
  area: "One area",
  ground: "One ground patch",
  grain: "One grain",
  molecule: "One molecule",
  atom: "One atom",
  quark: "One quark",
  string: "One Bitcoin key",
};

export function bigIntLog10(bn) {
  const s = bn.toString();
  if (s === "0") return 0;
  const digits = s.length;
  const lead = parseFloat(s.slice(0, Math.min(15, digits)));
  return Math.log10(lead) + (digits - Math.min(15, digits));
}

export function barPercent(log10) {
  return Math.max(0, Math.min(100, ((log10 - AXIS_MIN) / (AXIS_MAX - AXIS_MIN)) * 100));
}

export function formatLevelKeysLabel(keysPerUnit, log10) {
  if (keysPerUnit === 1n) return "1 key";
  if (keysPerUnit < 1000000n) {
    return `${Number(keysPerUnit).toLocaleString("en-US")} keys`;
  }
  return `~${formatCount(10 ** log10)} keys`;
}

export function formatScaleFactor(absLog10) {
  if (absLog10 >= 15) return formatPow10(absLog10);
  const value = 10 ** absLog10;
  if (value >= 100 && value < 1000) return String(Math.round(value));
  return formatCount(value);
}

export const BITUNIVERSE_LEVEL_SCALES = HIERARCHY_LEVELS.map((level, index) => {
  const log10 = bigIntLog10(level.keysPerUnit);
  const totalUnitsLog10 = bigIntLog10(TOTAL_KEYS) - log10;
  return {
    index,
    id: level.id,
    depth: level.depth,
    name: level.name,
    shortLabel: level.shortLabel,
    keysPerUnit: level.keysPerUnit,
    log10,
    pct: barPercent(log10),
    keysLabel: formatLevelKeysLabel(level.keysPerUnit, log10),
    totalUnitsLog10,
    subject: LEVEL_UNIT_SUBJECT[level.id] ?? `One ${level.name.toLowerCase()}`,
  };
});

const LEVEL_SCALE_BY_ID = Object.fromEntries(
  BITUNIVERSE_LEVEL_SCALES.map((item) => [item.id, item]),
);

export function getLevelScale(viewId) {
  if (viewId && LEVEL_SCALE_BY_ID[viewId]) return LEVEL_SCALE_BY_ID[viewId];
  return BITUNIVERSE_LEVEL_SCALES[0];
}

export function findNearestPhysicalBenchmark(log10) {
  let nearest = PHYSICAL_BENCHMARKS[0];
  let minDiff = Math.abs(log10 - nearest.log10);
  for (let i = 1; i < PHYSICAL_BENCHMARKS.length; i++) {
    const candidate = PHYSICAL_BENCHMARKS[i];
    const diff = Math.abs(log10 - candidate.log10);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = candidate;
    }
  }
  return { benchmark: nearest, logDiff: log10 - nearest.log10 };
}

/**
 * Build a human-readable, mathematically grounded comparison between a
 * BitUniverse hierarchy level, its closest real-world physical benchmark,
 * and every Bitcoin address ever used.
 */
export function describeLevelComparison(viewId) {
  const level = getLevelScale(viewId);
  const btcDiff = level.log10 - BTC_USED.log10;

  if (level.keysPerUnit === 1n) {
    const btcRatio = formatScaleFactor(-btcDiff);
    return {
      level,
      nearestId: null,
      ordersLabel: "Single coordinate (10⁰)",
      summary: `${level.subject} is a single coordinate out of 2²⁵⁶ (~${formatPow10(
        bigIntLog10(TOTAL_KEYS),
      )}) — 1 in ${btcRatio} of ${BTC_USED.phrase}.`,
    };
  }

  const { benchmark, logDiff } = findNearestPhysicalBenchmark(level.log10);
  const absDiff = Math.abs(logDiff);

  let physicalClause;
  if (absDiff < 0.25) {
    physicalClause = `${level.subject} roughly matches ${benchmark.phrase} (${benchmark.note})`;
  } else if (logDiff > 0) {
    physicalClause = `${level.subject} holds ~${formatScaleFactor(absDiff)}× more keys than ${benchmark.phrase} (${benchmark.note})`;
  } else {
    physicalClause = `${level.subject} is about 1 in ${formatScaleFactor(absDiff)} of ${benchmark.phrase} (${benchmark.note})`;
  }

  const btcClause =
    btcDiff >= 0
      ? `~${formatScaleFactor(btcDiff)}× ${BTC_USED.phrase}`
      : `1 in ${formatScaleFactor(-btcDiff)} of ${BTC_USED.phrase}`;

  return {
    level,
    nearestId: benchmark.id,
    ordersLabel: `${level.log10.toFixed(2)} orders of magnitude`,
    summary: `${physicalClause} — ${btcClause}.`,
  };
}

/**
 * Merge the 14 reference benchmarks with the inspected BitUniverse level in
 * true ascending logarithmic order so the staircase never breaks sequence.
 */
export function buildComparisonChartRows(selectedViewId, currentViewId = selectedViewId) {
  const selected = getLevelScale(selectedViewId);
  const isCurrentView = selected.id === currentViewId;
  const { nearestId } = describeLevelComparison(selected.id);
  const currentName = HIERARCHY_BY_VIEW[selected.id]?.name ?? selected.name;

  const selectedRow = {
    id: `bituniverse-${selected.id}`,
    label: isCurrentView ? `Current view (${currentName})` : `BitUniverse: ${currentName}`,
    note: selected.keysLabel,
    log10: selected.log10,
    color: "rgba(255, 224, 102, 0.94)",
    isKeyspace: false,
    isSelected: true,
    isNearest: false,
  };

  const benchmarkRows = SCALE_QUANTITIES.map((q) => ({
    id: q.id,
    label: q.label,
    note: q.note,
    log10: q.log10,
    color: FLAVOR_COLOR[q.flavor],
    isKeyspace: q.flavor === "keyspace",
    isSelected: false,
    isNearest: q.id === nearestId,
  }));

  return [...benchmarkRows, selectedRow].sort((a, b) => {
    if (a.log10 !== b.log10) return a.log10 - b.log10;
    return a.isSelected ? 1 : b.isSelected ? -1 : 0;
  });
}
