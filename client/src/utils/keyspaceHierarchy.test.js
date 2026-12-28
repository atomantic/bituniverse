import {
  DEEP_ZOOM_LEVELS,
  HIERARCHY_BY_VIEW,
  HIERARCHY_LEVELS,
  KEYS_PER_STAR,
  KEYS_PER_STRING,
  TOTAL_GALAXIES,
  buildHierarchyPath,
  buildHierarchyPathBySegment,
  computeHexKey,
  compareHexKeys,
  describeBitScale,
  describeKeyDistance,
  formatKeysCount,
  keyToLocation,
  randomGalaxyId,
} from "./keyspaceHierarchy";
import { KEYS_PER_GALAXY } from "./constants";

const F64 = "F".repeat(64);

describe("keyspaceHierarchy", () => {
  describe("round-trip: keyToLocation(computeHexKey(...))", () => {
    it("survives a galaxy-only location", () => {
      const key = computeHexKey(5);
      const loc = keyToLocation(key);
      expect(loc.galaxyId).toBe(5);
      expect(loc.starId).toBe(0);
      expect(loc.quarkId).toBe(0);
    });

    it("survives a full path down to quarkId", () => {
      const ids = {
        galaxyId: 3,
        starId: 42,
        planetId: 7,
        regionId: 123,
        sectorId: 4,
        areaId: 56,
        groundId: 78,
        grainId: 910,
        moleculeId: 11,
        atomId: 12,
        quarkId: 13,
      };
      const key = computeHexKey(
        ids.galaxyId, ids.starId, ids.planetId, ids.regionId,
        ids.sectorId, ids.areaId, ids.groundId, ids.grainId,
        ids.moleculeId, ids.atomId, ids.quarkId
      );
      // Independent vector: hand-computed from the hierarchy constants
      // (3 galaxies + 42 stars + 7 planets + deep-zoom offsets), so an
      // encoder bug cannot hide behind a matching decoder bug.
      expect(key).toBe(
        "00000000035871A4373C69343490CBB15B9D1A1AA055313507D11F6A6F086F01"
      );
      const loc = keyToLocation(key);
      for (const [param, value] of Object.entries(ids)) {
        expect(loc[param]).toBe(value);
      }
      expect(loc.stringId).toBe(0);
    });

    it("survives a nonzero offset and lands on the right string", () => {
      const OFFSET = 42;
      const key = computeHexKey(0, 0, 0, null, null, null, null, null, null, null, null, OFFSET);
      const loc = keyToLocation(key);
      expect(loc.quarkId).toBe(0);
      expect(loc.stringId).toBe(OFFSET);
    });
  });

  describe("boundary keys", () => {
    it("maps all-zero key to all-zero IDs", () => {
      const loc = keyToLocation("0".repeat(64));
      for (const field of [
        "galaxyId", "starId", "planetId", "regionId", "sectorId",
        "areaId", "groundId", "grainId", "moleculeId", "atomId", "quarkId",
        "stringId",
      ]) {
        expect(loc[field]).toBe(0);
      }
    });

    it("decodes max key into the trailing partial galaxy without overflow", () => {
      const loc = keyToLocation(F64);
      // KEYS_PER_GALAXY floors 2^256/10^12, so the leftover keys form one
      // extra partial galaxy whose ID (10^12) is outside 0..10^12-1 — a
      // known quirk of floor division, pinned here rather than hidden.
      expect(loc.galaxyId).toBe(10 ** 12);
      // Exact decode of the trailing partial-galaxy remainder (computed from
      // the current constants; guards against silent decoding regressions).
      expect(loc.quarkId).toBe(7885947);
      expect(loc.stringId).toBe(64911);
      for (const field of [
        "starId", "planetId", "regionId", "sectorId", "areaId",
        "groundId", "grainId", "moleculeId", "atomId",
      ]) {
        expect(Number.isFinite(loc[field])).toBe(true);
        expect(loc[field]).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe("invalid input", () => {
    it.each(["xyz", "", "a".repeat(65)])(
      "returns null for %j",
      (input) => {
        expect(keyToLocation(input)).toBeNull();
      }
    );

    it("throws TypeError for non-string input (current, unguarded contract)", () => {
      expect(() => keyToLocation(null)).toThrow(TypeError);
    });
  });

  describe("input cleaning", () => {
    it("strips a 0x prefix and all whitespace, and pads short keys", () => {
      // 255 keys sits inside galaxy 0; with KEYS_PER_STRING === 1 the raw
      // value surfaces as stringId.
      expect(keyToLocation("0xFF").stringId).toBe(255);
      expect(keyToLocation(" FF ").stringId).toBe(255);
      expect(keyToLocation("ff").stringId).toBe(255);
      expect(keyToLocation("ff").galaxyId).toBe(0);
    });
  });

  describe("formatting and derived constants", () => {
    it("derives keys-per-star from keys-per-galaxy", () => {
      expect(KEYS_PER_STAR).toBe(KEYS_PER_GALAXY / 1000n);
    });

    it("formats counts as order-of-magnitude prefixes", () => {
      // Current behavior: KEYS_PER_STRING floors to a single key (~10^0),
      // while the galaxy bucket spans ~10^65 keys.
      expect(formatKeysCount(KEYS_PER_STRING)).toBe("~10^0");
      expect(formatKeysCount(KEYS_PER_GALAXY)).toBe("~10^65");
    });
  });

  describe("HIERARCHY_LEVELS and buildHierarchyPath", () => {
    it("defines 12 contiguous levels and matches DEEP_ZOOM_LEVELS", () => {
      expect(HIERARCHY_LEVELS).toHaveLength(12);
      expect(HIERARCHY_LEVELS.map((l) => l.depth)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
      ]);
      expect(DEEP_ZOOM_LEVELS).toEqual(HIERARCHY_LEVELS.slice(3));
      expect(HIERARCHY_BY_VIEW.quark.depth).toBe(12);
      expect(HIERARCHY_BY_VIEW.quark.next).toBeNull();
    });

    it("builds paths strictly by view id for every hierarchy level without segment collisions", () => {
      const params = {
        galaxyId: "5", starId: "12", planetId: "3", regionId: "7",
        sectorId: "8", areaId: "9", groundId: "10", grainId: "11",
        moleculeId: "12", atomId: "13", quarkId: "14", stringId: "15",
      };
      for (const level of HIERARCHY_LEVELS) {
        const path = buildHierarchyPath(level.id, params);
        const parts = path.split("/").filter(Boolean);
        expect(parts).toHaveLength(level.depth * 2);
        expect(parts[parts.length - 2]).toBe(level.urlSegment);
        expect(parts[parts.length - 1]).toBe(params[level.paramName]);
      }
      // Explicitly verify colliding view ids resolve to their own view, not shallower urlSegments
      expect(buildHierarchyPath("region", params)).toMatch(/\/area\/9$/);
      expect(buildHierarchyPath("atom", params)).toMatch(/\/quark\/14$/);
      expect(buildHierarchyPath("quark", params)).toMatch(/\/string\/15$/);
    });

    it("builds paths strictly by URL segment with default fills", () => {
      const params = { galaxyId: "5", starId: "12", planetId: "3", regionId: "7" };
      expect(buildHierarchyPathBySegment("star", params)).toBe("/galaxy/5/star/12");
      expect(buildHierarchyPathBySegment("region", params)).toBe("/galaxy/5/star/12/planet/3/region/7");
      expect(buildHierarchyPathBySegment("string", params)).toBe(
        "/galaxy/5/star/12/planet/3/region/7/sector/0/area/0/ground/0/grain/0/molecule/0/atom/0/quark/0/string/0"
      );
    });

    it("stops at the first missing param when defaultId is null", () => {
      const params = { galaxyId: "5", starId: "12", planetId: "3", regionId: "7" };
      expect(buildHierarchyPath("sector", params, { defaultId: null })).toBe(
        "/galaxy/5/star/12/planet/3/region/7"
      );
    });

    it("generates a valid random galaxy ID within TOTAL_GALAXIES", () => {
      const id = randomGalaxyId();
      expect(/^\d+$/.test(id)).toBe(true);
      expect(BigInt(id)).toBeGreaterThanOrEqual(0n);
      expect(BigInt(id)).toBeLessThan(BigInt(TOTAL_GALAXIES));
    });
  });

  describe("describeBitScale", () => {
    it("maps bit 255 to ~500 billion galaxies and bit 0 to 1 Bitcoin key", () => {
      const msb = describeBitScale(255);
      expect(msb.bit).toBe(255);
      expect(msb.delta).toBe(1n << 255n);
      expect(msb.level.id).toBe("galaxy");
      expect(msb.jumpText).toBe("~500 billion galaxies");

      const lsb = describeBitScale(0);
      expect(lsb.bit).toBe(0);
      expect(lsb.delta).toBe(1n);
      expect(lsb.level.id).toBe("quark");
      expect(lsb.exact).toBe(true);
      expect(lsb.jumpText).toBe("1 Bitcoin key");
    });

    it("spans every single hierarchy level monotonically across bits 0..255", () => {
      const seen = new Set();
      let prevDepth = 12;
      for (let bit = 0; bit <= 255; bit++) {
        const info = describeBitScale(bit);
        expect(info.level.depth).toBeLessThanOrEqual(prevDepth);
        expect(info.delta).toBeGreaterThanOrEqual(info.level.keysPerUnit);
        if (info.level.depth > 1) {
          const coarser = HIERARCHY_LEVELS[info.level.depth - 2];
          expect(info.delta).toBeLessThan(coarser.keysPerUnit);
        }
        seen.add(info.level.id);
        prevDepth = info.level.depth;
      }
      expect(seen.size).toBe(HIERARCHY_LEVELS.length);
    });

    it("formats exact Bitcoin key bits and quark boundary accurately", () => {
      expect(describeBitScale(16).jumpText).toBe("65,536 Bitcoin keys");
      expect(describeBitScale(16).exact).toBe(true);
      expect(describeBitScale(17).level.id).toBe("atom");
      expect(describeBitScale(17).jumpText).toBe("~1.1 quarks");
      expect(describeBitScale(216).level.id).toBe("solarSystem");
      expect(describeBitScale(217).level.id).toBe("galaxy");
    });
  });

  it("counts the objects each scene draws as the visible sample", () => {
    expect(HIERARCHY_BY_VIEW.ground.visible).toBe(200);
    expect(HIERARCHY_BY_VIEW.grain.visible).toBe(2000);
    expect(HIERARCHY_BY_VIEW.molecule.visible).toBe(729);
    expect(HIERARCHY_BY_VIEW.atom.visible).toBe(500);
    expect(HIERARCHY_BY_VIEW.quark.visible).toBe(500);
  });

  describe("describeKeyDistance and compareHexKeys", () => {
    it("handles zero, single-key, negative, and full-universe distances", () => {
      expect(describeKeyDistance(0n).jumpText).toBe("0 Bitcoin keys");
      expect(describeKeyDistance(1n).jumpText).toBe("1 Bitcoin key");
      expect(describeKeyDistance(-1n).jumpText).toBe("1 Bitcoin key");
      expect(describeKeyDistance((1n << 256n) - 1n).jumpText).toBe("~1 trillion galaxies");
    });

    it("compares adjacent hex keys and full-complement keys accurately", () => {
      const stepOne = compareHexKeys("0", "1");
      expect(stepOne.flippedBits).toBe(1);
      expect(stepOne.flippedPercent).toBe(0);
      expect(stepOne.diffBits[255]).toBe(1);
      expect(stepOne.diffBits[0]).toBe(0);
      expect(stepOne.scale.jumpText).toBe("1 Bitcoin key");

      const opposite = compareHexKeys("0", F64);
      expect(opposite.flippedBits).toBe(256);
      expect(opposite.flippedPercent).toBe(100);
      expect(opposite.scale.level.id).toBe("galaxy");
      expect(opposite.scale.jumpText).toBe("~1 trillion galaxies");
    });

    it("returns null for invalid hex inputs", () => {
      expect(compareHexKeys("not-hex", "1")).toBeNull();
      expect(compareHexKeys("1", "")).toBeNull();
      expect(compareHexKeys(null, "1")).toBeNull();
    });
  });
});
