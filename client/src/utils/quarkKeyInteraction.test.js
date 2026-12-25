import { describe, it, expect } from "vitest";
import {
  BIT_ONE_ACCENT,
  BIT_ZERO_ACCENT,
  flipHexBit,
  formatBitCallout,
  formatBitFlipSummary,
  pickClosestTarget,
} from "./quarkKeyInteraction";

describe("quarkKeyInteraction helpers", () => {
  it("flips MSB and LSB bits with exact hex, galaxy, and cosmic scale metadata", () => {
    const zeroKey = "0".repeat(64);
    const msbFlip = flipHexBit(zeroKey, 0);
    expect(msbFlip).not.toBeNull();
    expect(msbFlip.bit).toBe(255);
    expect(msbFlip.from).toBe(0);
    expect(msbFlip.to).toBe(1);
    expect(msbFlip.nextHex).toBe("8" + "0".repeat(63));
    expect(msbFlip.galaxyChanged).toBe(true);
    expect(msbFlip.location.galaxyId).toBe(500000000000);
    expect(msbFlip.scale.level.id).toBe("galaxy");
    expect(msbFlip.scale.jumpText).toContain("billion galaxies");

    const lsbFlip = flipHexBit(zeroKey, 255);
    expect(lsbFlip).not.toBeNull();
    expect(lsbFlip.bit).toBe(0);
    expect(lsbFlip.from).toBe(0);
    expect(lsbFlip.to).toBe(1);
    expect(lsbFlip.nextHex).toBe("0".repeat(63) + "1");
    expect(lsbFlip.galaxyChanged).toBe(false);
    expect(lsbFlip.location.stringId).toBe(1);
    expect(lsbFlip.scale.jumpText).toBe("1 Bitcoin key");

    // Round-trip back to original
    const roundTrip = flipHexBit(msbFlip.nextHex, 0);
    expect(roundTrip.nextHex).toBe(zeroKey);
    expect(roundTrip.from).toBe(1);
    expect(roundTrip.to).toBe(0);
  });

  it("rejects out-of-range cell indices and invalid hex strings", () => {
    expect(flipHexBit("0".repeat(64), -1)).toBeNull();
    expect(flipHexBit("0".repeat(64), 256)).toBeNull();
    expect(flipHexBit("0".repeat(64), 1.5)).toBeNull();
    expect(flipHexBit("not-hex", 0)).toBeNull();
    expect(flipHexBit("", 0)).toBeNull();
    expect(flipHexBit(null, 0)).toBeNull();
  });

  it("formats scale-aware 3D callouts with Unicode superscripts and spectral accents", () => {
    const msbOne = formatBitCallout(0, 1);
    expect(msbOne.bit).toBe(255);
    expect(msbOne.title).toBe("Bit 255 · 1");
    expect(msbOne.subtitle).toContain("2²⁵⁵");
    expect(msbOne.subtitle).toContain("galaxies");
    expect(msbOne.action).toBe("Click to flip");
    expect(msbOne.accent).toBe(BIT_ONE_ACCENT);

    const lsbZero = formatBitCallout(255, 0);
    expect(lsbZero.bit).toBe(0);
    expect(lsbZero.title).toBe("Bit 0 · 0");
    expect(lsbZero.subtitle).toBe("2⁰ · 1 Bitcoin key");
    expect(lsbZero.accent).toBe(BIT_ZERO_ACCENT);
  });

  it("formats concise cosmic jump summaries for galaxy-level and local flips", () => {
    const galaxyFlip = flipHexBit("0".repeat(64), 0);
    const galaxySummary = formatBitFlipSummary(galaxyFlip);
    expect(galaxySummary.bitLabel).toBe("Bit 255");
    expect(galaxySummary.transitionLabel).toBe("0 → 1");
    expect(galaxySummary.jumpLabel).toMatch(/^Jumped .*galaxies$/);
    expect(galaxySummary.destinationLabel).toBe(galaxyFlip.galaxyName);

    const localFlip = flipHexBit("0".repeat(64), 255);
    const localSummary = formatBitFlipSummary(localFlip);
    expect(localSummary.bitLabel).toBe("Bit 0");
    expect(localSummary.transitionLabel).toBe("0 → 1");
    expect(localSummary.jumpLabel).toBe("Moved 1 Bitcoin key");
    expect(localSummary.destinationLabel).toBeNull();

    expect(formatBitFlipSummary(null)).toBeNull();
  });

  it("selects the closest valid 3D target by ray distance across multiple meshes", () => {
    const bitObj = { name: "bits" };
    const siblingObj = { name: "siblings" };
    const fakeRaycaster = {
      intersectObject(obj) {
        if (obj === bitObj) return [{ instanceId: 12, distance: 11.4 }];
        if (obj === siblingObj) return [{ instanceId: 240, distance: 26.8 }];
        return [];
      },
    };

    const frontBit = pickClosestTarget(fakeRaycaster, [
      { kind: "bit", object: bitObj },
      { kind: "sibling", object: siblingObj },
    ]);
    expect(frontBit).toMatchObject({ kind: "bit", index: 12, distance: 11.4 });

    // If a foreground sibling key sits closer to the camera than the central loop, it wins
    const closerSiblingRaycaster = {
      intersectObject(obj) {
        if (obj === bitObj) return [{ instanceId: 12, distance: 18.2 }];
        if (obj === siblingObj) return [{ instanceId: 99, distance: 8.5 }];
        return [];
      },
    };
    const frontSibling = pickClosestTarget(closerSiblingRaycaster, [
      { kind: "bit", object: bitObj },
      { kind: "sibling", object: siblingObj },
    ]);
    expect(frontSibling).toMatchObject({ kind: "sibling", index: 99, distance: 8.5 });

    // Null objects or empty hits return null safely
    const emptyRaycaster = { intersectObject: () => [] };
    expect(
      pickClosestTarget(emptyRaycaster, [
        { kind: "bit", object: null },
        { kind: "sibling", object: siblingObj },
      ])
    ).toBeNull();
  });
});
