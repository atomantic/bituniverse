import { describe, it, expect } from "vitest";
import { TOTAL_KEYS, KEYS_PER_GALAXY } from "./constants";
import {
  HIERARCHY_LEVELS,
  KEYS_PER_QUARK,
  keyToLocation,
  resolveLocation,
  stepLocation,
} from "./keyspaceHierarchy";
import { hashPhrase } from "../components/KeyLookup";
import { TOUR_TARGET } from "../components/GuidedTour";

const decode = (n) => keyToLocation(n.toString(16));

describe("Navigation through the full 256-bit space", () => {
  it("keeps every prefix in range, including the partial child of each level", () => {
    const examples = [0n, 1n, TOTAL_KEYS - 1n, TOTAL_KEYS / 2n];
    for (const { keysPerUnit } of HIERARCHY_LEVELS) {
      examples.push(keysPerUnit - 1n, keysPerUnit, keysPerUnit + 1n);
    }
    for (const n of examples) {
      const target = decode(n);
      let parentEnd = TOTAL_KEYS;
      for (const { id } of HIERARCHY_LEVELS) {
        const { start, count, path } = resolveLocation(id, target);
        expect(start).toBeLessThanOrEqual(n);
        expect(start + count).toBeGreaterThan(n);
        expect(start + count).toBeLessThanOrEqual(parentEnd);
        expect(target.path.startsWith(path)).toBe(true);
        parentEnd = start + count;
      }
      expect(resolveLocation("quark", target).start).toBe(n);
    }
  });

  it("steps to the next actual value across sample, quark, galaxy and universe boundaries", () => {
    for (const next of [500n, 59921n, KEYS_PER_QUARK, KEYS_PER_GALAXY, TOTAL_KEYS]) {
      const current = decode(next - 1n);
      const following = decode(next % TOTAL_KEYS);
      expect(stepLocation("quark", current, 1)).toBe(following.path);
      expect(stepLocation("quark", following, -1)).toBe(current.path);
    }
  });

  it("wraps negative and oversized inputs without losing integer precision", () => {
    expect(resolveLocation("galaxy", { galaxyId: "-1" }).path).toBe("/galaxy/1000000000000");
    // Floor division leaves a small 1001st bucket in an ordinary galaxy.
    const huge = 10n ** 70n;
    expect(resolveLocation("solarSystem", { starId: String(huge) }).ids.starId).toBe(String(huge % 1001n));
    expect(resolveLocation("planet", { galaxyId: "junk", planetId: "not-an-int" }).start).toBe(0n);
  });

  it("matches the SHA-256 test vector for public text and the shared tour route", async () => {
    const hex = await hashPhrase("abc");
    expect(hex).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(resolveLocation("quark", keyToLocation(hex)).start.toString(16)).toBe(hex);
  });

  it("moves the guided destination half a trillion galaxies when the high bit changes", () => {
    const { start } = resolveLocation("quark", TOUR_TARGET);
    expect(decode(start ^ (1n << 255n)).galaxyId).toBe(500000000000);
  });
});
