// @vitest-environment happy-dom
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStage, stubLayout } from "../utils/threeTestUtils";
import { AtmosphericWisps } from "./RegionView";
import { CrystalLattice } from "./MoleculeView";
import { QuantumNucleus } from "./QuarkView";
import { BitcoinKeySingularity } from "./KeyView";

const state = vi.hoisted(() => ({ hoverIdx: null }));

// The canvas 2D context is missing in happy-dom; the wisps only need a sprite.
vi.mock("../utils/sceneKit", async (importOriginal) => ({
  ...(await importOriginal()),
  getSoftParticleTexture: () => null,
}));

// Hover comes from raycasting in the real hook; here the test sets it directly.
vi.mock("../utils/sceneInteraction", async (importOriginal) => ({
  ...(await importOriginal()),
  useHoverPick: () => state.hoverIdx,
}));

let stage;

function setReducedMotion(matches) {
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches: matches && query === "(prefers-reduced-motion: reduce)",
  }));
}

const render = (element) => stage.render(element);
const runFrame = () => stage.frame();

// The one object in the scene with a type flag such as "isPoints".
function findObject(flag) {
  const found = [];
  stage.state.scene.traverse((object) => object[flag] && found.push(object));
  expect(found).toHaveLength(1);
  return found[0];
}

const meshVersion = () => findObject("isInstancedMesh").instanceMatrix.version;

beforeEach(() => {
  state.hoverIdx = null;
  stubLayout();
  stage = createStage();
});

afterEach(() => {
  stage.unmount();
  vi.restoreAllMocks();
});

describe("RegionView AtmosphericWisps frames", () => {
  const theme = { accent: "#ffd166", isLiquidEmissive: false };

  function mountWisps() {
    render(createElement(AtmosphericWisps, { seedVal: "seed-a", theme }));
    const { position } = findObject("isPoints").geometry.attributes;
    vi.spyOn(position, "setX");
    return position;
  }

  it("calls matchMedia once per frame and never uploads positions under reduced motion", () => {
    setReducedMotion(true);
    const pos = mountWisps();
    const uploads = pos.version;
    const matchMedia = vi.mocked(window.matchMedia);
    matchMedia.mockClear();

    runFrame();
    runFrame();
    runFrame();

    expect(matchMedia).toHaveBeenCalledTimes(3);
    expect(pos.setX).not.toHaveBeenCalled();
    expect(pos.version).toBe(uploads);
  });

  it("still moves and uploads every particle each frame under normal motion", () => {
    setReducedMotion(false);
    const pos = mountWisps();
    const uploads = pos.version;
    runFrame();
    expect(pos.setX).toHaveBeenCalledTimes(240);
    expect(pos.version).toBe(uploads + 1);
  });
});

// Measures the frame's own upload. A data change also bumps the version once
// in the layout effect that writes plain matrices; the frame then overwrites them.
function frameUploadDelta(action) {
  const before = meshVersion();
  action();
  return meshVersion() - before;
}

describe("MoleculeView CrystalLattice frames", () => {
  it("skips repeated reduced-motion frames and uploads once per hover or data change", () => {
    setReducedMotion(true);
    render(createElement(CrystalLattice, { seedVal: "seed-a", interactive: false }));

    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);
    expect(frameUploadDelta(runFrame)).toBe(0);

    state.hoverIdx = 5;
    render(createElement(CrystalLattice, { seedVal: "seed-a", interactive: false }));
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);

    render(createElement(CrystalLattice, { seedVal: "seed-b", interactive: false }));
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);
  });

  it("uploads every frame under normal motion", () => {
    setReducedMotion(false);
    render(createElement(CrystalLattice, { seedVal: "seed-a", interactive: false }));
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(1);
  });
});

describe("QuarkView QuantumNucleus frames", () => {
  it("skips repeated reduced-motion frames and uploads once per hover or data change", () => {
    setReducedMotion(true);
    render(createElement(QuantumNucleus, { seedVal: "seed-a", interactive: false }));

    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);
    expect(frameUploadDelta(runFrame)).toBe(0);

    state.hoverIdx = 7;
    render(createElement(QuantumNucleus, { seedVal: "seed-a", interactive: false }));
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);

    render(createElement(QuantumNucleus, { seedVal: "seed-b", interactive: false }));
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);
  });

  it("uploads every frame under normal motion", () => {
    setReducedMotion(false);
    render(createElement(QuantumNucleus, { seedVal: "seed-a", interactive: false }));
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(1);
  });
});

describe("KeyView BitcoinKeySingularity frames", () => {
  const keyA = "a".repeat(64);
  const keyB = "5".repeat(64);

  function mountKey(props) {
    render(
      createElement(BitcoinKeySingularity, {
        hexKey: keyA,
        bitMeshRef: { current: null },
        hoveredBit: null,
        inspectedBit: null,
        interactive: true,
        ...props,
      })
    );
  }

  it("skips repeated reduced-motion frames and uploads once per active or data change", () => {
    setReducedMotion(true);
    mountKey({});

    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);
    expect(frameUploadDelta(runFrame)).toBe(0);

    mountKey({ inspectedBit: 12 });
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);

    mountKey({ inspectedBit: 12, hexKey: keyB });
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(0);
  });

  it("uploads every frame under normal motion", () => {
    setReducedMotion(false);
    mountKey({});
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(1);
    expect(frameUploadDelta(runFrame)).toBe(1);
  });
});
