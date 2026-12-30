import { describe, it, expect } from "vitest";
import { HIERARCHY_LEVELS } from "./keyspaceHierarchy";
import {
  BITUNIVERSE_LEVEL_SCALES,
  SCALE_QUANTITIES,
  barPercent,
  buildComparisonChartRows,
  describeLevelComparison,
  getLevelScale,
} from "./scaleComparison";

describe("scaleComparison helpers", () => {
  it("computes strictly descending logarithmic scales across all 12 hierarchy levels", () => {
    expect(BITUNIVERSE_LEVEL_SCALES).toHaveLength(HIERARCHY_LEVELS.length);
    for (let i = 0; i < BITUNIVERSE_LEVEL_SCALES.length; i++) {
      const level = BITUNIVERSE_LEVEL_SCALES[i];
      expect(level.id).toBe(HIERARCHY_LEVELS[i].id);
      expect(level.depth).toBe(i + 1);
      expect(Number.isFinite(level.log10)).toBe(true);
      expect(level.pct).toBeGreaterThanOrEqual(0);
      expect(level.pct).toBeLessThanOrEqual(100);
      if (i > 0) {
        expect(level.log10).toBeLessThan(BITUNIVERSE_LEVEL_SCALES[i - 1].log10);
      }
    }
    expect(getLevelScale("string").keysLabel).toBe("1 key");
    expect(getLevelScale("string").log10).toBe(0);
    expect(getLevelScale("galaxy").keysLabel).toBe("~1.16\u00a0×\u00a010⁶⁵ keys");
    expect(getLevelScale("unknown-view")).toEqual(getLevelScale("galaxy"));
  });

  it("produces grounded, non-drifting physical analogies for every hierarchy level without raw exponents", () => {
    for (const level of BITUNIVERSE_LEVEL_SCALES) {
      const desc = describeLevelComparison(level.id);
      expect(desc.level.id).toBe(level.id);
      expect(desc.summary).not.toMatch(/e[+-]?\d/i);
      expect(desc.summary).not.toContain("^");
      expect(desc.summary).not.toContain("NaN");
      expect(desc.summary).not.toContain("Infinity");
      expect(desc.summary).toContain("every Bitcoin address ever used");
    }

    const molecule = describeLevelComparison("molecule");
    expect(molecule.nearestId).toBe("earth-sand");
    expect(molecule.summary).toContain("roughly matches every grain of sand on Earth");

    const atom = describeLevelComparison("atom");
    expect(atom.nearestId).toBe("obs-galaxies");
    expect(atom.summary).toContain("roughly matches all galaxies in the observable universe");

    const leaf = describeLevelComparison("string");
    expect(leaf.nearestId).toBeNull();
    expect(leaf.summary).toContain("single coordinate out of 2²⁵⁶");
    expect(leaf.summary).toContain("1 in 1.6 billion of every Bitcoin address ever used");

    const galaxy = describeLevelComparison("galaxy");
    expect(galaxy.nearestId).toBe("milky-atoms");
    expect(galaxy.summary).toContain("1 in 864 of the atoms in the Milky Way");
  });

  it("inserts the inspected BitUniverse level in true ascending logarithmic order and marks the nearest benchmark", () => {
    for (const level of BITUNIVERSE_LEVEL_SCALES) {
      const rows = buildComparisonChartRows(level.id, "galaxy");
      expect(rows).toHaveLength(SCALE_QUANTITIES.length + 1);

      for (let i = 1; i < rows.length; i++) {
        expect(rows[i].log10).toBeGreaterThanOrEqual(rows[i - 1].log10);
      }

      const selectedRows = rows.filter((r) => r.isSelected);
      expect(selectedRows).toHaveLength(1);
      expect(selectedRows[0].label).toBe(
        level.id === "galaxy" ? "Current view (Galaxy)" : `BitUniverse: ${level.name}`,
      );
    }

    const galaxyRows = buildComparisonChartRows("galaxy", "galaxy");
    const galaxyIdx = galaxyRows.findIndex((r) => r.isSelected);
    const sunIdx = galaxyRows.findIndex((r) => r.id === "sun-atoms");
    const milkyIdx = galaxyRows.findIndex((r) => r.id === "milky-atoms");
    expect(galaxyIdx).toBeGreaterThan(sunIdx);
    expect(galaxyIdx).toBeLessThan(milkyIdx);
    expect(galaxyRows[milkyIdx].isNearest).toBe(true);

    const keyRows = buildComparisonChartRows("string", "galaxy");
    expect(keyRows[0].isSelected).toBe(true);
    expect(keyRows[0].note).toBe("1 key");
    expect(keyRows.some((r) => r.isNearest)).toBe(false);
  });

  it("clamps barPercent safely to [0, 100]", () => {
    expect(barPercent(-10)).toBe(0);
    expect(barPercent(0)).toBe(0);
    expect(barPercent(65)).toBe(50);
    expect(barPercent(130)).toBe(100);
    expect(barPercent(200)).toBe(100);
  });
});
