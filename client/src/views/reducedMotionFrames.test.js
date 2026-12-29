// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AtmosphericWisps } from "./RegionView";
import { CrystalLattice } from "./MoleculeView";
import { QuantumNucleus } from "./QuarkView";
import { BitcoinKeySingularity } from "./KeyView";

const state = vi.hoisted(() => ({ frames: [], hoverIdx: null }));

vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal()),
  useFrame: (callback) => {
    state.frames.push(callback);
  },
}));

// The hover label is a Canvas-bound overlay; it is not part of the frame loop.
vi.mock("../components/3d/ScenePrimitives", async (importOriginal) => ({
  ...(await importOriginal()),
  Html: () => null,
}));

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

// Three objects live on DOM elements in happy-dom. Give unknown tags the
// minimal Three.js surface the views touch, so the real component code runs.
const shims = new WeakMap();
function shimOf(el) {
  let shim = shims.get(el);
  if (!shim) {
    shim = {
      position: new THREE.Vector3(),
      rotation: new THREE.Euler(),
      scale: new THREE.Vector3(1, 1, 1),
      geometry: null,
      instanceMatrix: new THREE.InstancedBufferAttribute(new Float32Array(16), 16),
      instanceColor: null,
      setMatrixAt() {},
      setColorAt() {},
    };
    shims.set(el, shim);
  }
  return shim;
}
const SHIM_KEYS = Object.keys(shimOf(document.createElement("div")));

beforeAll(() => {
  const proto = Object.getPrototypeOf(document.createElement("instancedmesh"));
  for (const key of SHIM_KEYS) {
    Object.defineProperty(proto, key, {
      configurable: true,
      get() {
        return shimOf(this)[key];
      },
      set(value) {
        shimOf(this)[key] = value;
      },
    });
  }
});

afterAll(() => {
  const proto = Object.getPrototypeOf(document.createElement("instancedmesh"));
  for (const key of SHIM_KEYS) delete proto[key];
});

const clock = { getElapsedTime: () => 3.25 };
let container;
let root;

function setReducedMotion(matches) {
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches: matches && query === "(prefers-reduced-motion: reduce)",
  }));
}

// Every useFrame registered by the latest render runs each frame. Child
// components only touch their own refs, so they do not affect the counts.
function runFrame(delta = 0.016) {
  act(() => {
    for (const callback of state.frames) callback({ clock }, delta);
  });
}

function render(element) {
  state.frames = [];
  act(() => root.render(element));
}

function meshVersion() {
  return shimOf(container.querySelector("instancedmesh")).instanceMatrix.version;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.hoverIdx = null;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("RegionView AtmosphericWisps frames", () => {
  const theme = { accent: "#ffd166", isLiquidEmissive: false };

  function mountWisps() {
    render(createElement(AtmosphericWisps, { seedVal: "seed-a", theme }));
    const pos = { getX: vi.fn(() => 0), setX: vi.fn(), needsUpdate: false };
    shimOf(container.querySelector("points")).geometry = { attributes: { position: pos } };
    return pos;
  }

  it("calls matchMedia once per frame and never uploads positions under reduced motion", () => {
    setReducedMotion(true);
    const pos = mountWisps();
    const matchMedia = vi.mocked(window.matchMedia);
    matchMedia.mockClear();

    runFrame();
    runFrame();
    runFrame();

    expect(matchMedia).toHaveBeenCalledTimes(3);
    expect(pos.setX).not.toHaveBeenCalled();
    expect(pos.needsUpdate).toBe(false);
  });

  it("still moves and uploads every particle each frame under normal motion", () => {
    setReducedMotion(false);
    const pos = mountWisps();
    runFrame();
    expect(pos.getX).toHaveBeenCalledTimes(240);
    expect(pos.setX).toHaveBeenCalledTimes(240);
    expect(pos.needsUpdate).toBe(true);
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
