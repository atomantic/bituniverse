import { afterEach, describe, expect, it, vi } from "vitest";
import { motionDelta, motionTime, prefersReducedMotion } from "./sceneKit";

const clock = { getElapsedTime: () => 12.5 };

function stubReducedMotion(matches) {
  vi.stubGlobal("window", {
    matchMedia: (query) => ({ matches: matches && query === "(prefers-reduced-motion: reduce)" }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("reduced-motion scene helpers", () => {
  it("freezes time and delta when reduced motion is requested", () => {
    stubReducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(motionTime(clock)).toBe(0);
    expect(motionDelta(0.016)).toBe(0);
  });

  it("passes time and delta through otherwise, including without matchMedia", () => {
    for (const setup of [() => stubReducedMotion(false), () => vi.stubGlobal("window", {})]) {
      setup();
      expect(prefersReducedMotion()).toBe(false);
      expect(motionTime(clock)).toBe(12.5);
      expect(motionDelta(0.016)).toBe(0.016);
    }
  });
});
