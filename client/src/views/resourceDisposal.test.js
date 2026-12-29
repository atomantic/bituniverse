// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CrystalLattice } from "./MoleculeView";
import { QuantumNucleus } from "./QuarkView";
import { SiblingKeyField } from "./KeyView";
import { LivingStar } from "./SolarSystemView";

const state = vi.hoisted(() => ({ hoverIdx: null }));

vi.mock("@react-three/fiber", async (importOriginal) => ({
  ...(await importOriginal()),
  useFrame: () => {},
}));

vi.mock("../components/3d/ScenePrimitives", async (importOriginal) => ({
  ...(await importOriginal()),
  Html: () => null,
}));

vi.mock("../utils/sceneInteraction", async (importOriginal) => ({
  ...(await importOriginal()),
  useHoverPick: () => state.hoverIdx,
}));

// Three objects live on DOM elements in happy-dom. Give the instanced mesh the
// minimal Three.js surface the layout effects touch, so the real code runs.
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

// Every resource the views dispose, in order. Stubbing dispose keeps the
// objects usable and lets each test see exactly what a render or unmount freed.
let disposed = [];
let container;
let root;

function render(element) {
  act(() => root.render(element));
}

// Unmounts and leaves an empty root so afterEach can unmount again harmlessly.
function unmount() {
  act(() => root.unmount());
  root = createRoot(container);
}

const typesOf = (objects) => objects.map((o) => o.type).sort();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.hoverIdx = null;
  disposed = [];
  vi.spyOn(THREE.BufferGeometry.prototype, "dispose").mockImplementation(function () {
    disposed.push(this);
  });
  vi.spyOn(THREE.Material.prototype, "dispose").mockImplementation(function () {
    disposed.push(this);
  });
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

// Stepping to a sibling must free only the per-seed resources. Retained ones
// (useMemo with [] or a colour-only dependency) stay alive until unmount.
describe("sibling stepping disposes only replaced resources", () => {
  it("MoleculeView CrystalLattice keeps the node geometry and material", () => {
    render(createElement(CrystalLattice, { seedVal: "seed-a", interactive: false }));
    expect(disposed).toEqual([]);

    render(createElement(CrystalLattice, { seedVal: "seed-b", interactive: false }));
    expect(typesOf(disposed)).toEqual(["BufferGeometry"]);

    const stepped = disposed.length;
    unmount();
    expect(typesOf(disposed.slice(stepped))).toEqual(
      ["BufferGeometry", "MeshPhysicalMaterial", "OctahedronGeometry"]
    );
  });

  it("QuarkView QuantumNucleus keeps the quark geometry and material", () => {
    render(createElement(QuantumNucleus, { seedVal: "seed-a", interactive: false }));
    expect(disposed).toEqual([]);

    render(createElement(QuantumNucleus, { seedVal: "seed-b", interactive: false }));
    expect(typesOf(disposed)).toEqual(["BufferGeometry"]);

    const stepped = disposed.length;
    unmount();
    // The ShaderMaterial is the QuantumFieldShell child's own cleanup, not nucleus state.
    expect(typesOf(disposed.slice(stepped))).toEqual(
      ["BufferGeometry", "IcosahedronGeometry", "MeshStandardMaterial", "ShaderMaterial"]
    );
  });

  it("KeyView SiblingKeyField keeps the key geometry and material when seeded anew", () => {
    const meshRef = { current: null };
    const props = { activeStringId: null, meshRef, interactive: false };
    render(createElement(SiblingKeyField, { ...props, seedVal: "seed-a" }));
    expect(disposed).toEqual([]);

    render(createElement(SiblingKeyField, { ...props, seedVal: "seed-b" }));
    expect(typesOf(disposed)).toEqual(["BufferGeometry"]);

    const stepped = disposed.length;
    unmount();
    expect(typesOf(disposed.slice(stepped))).toEqual(
      ["BufferGeometry", "MeshStandardMaterial", "OctahedronGeometry"]
    );
  });

  it("SolarSystemView LivingStar keeps the coronas when stepping to a same-class star", () => {
    const star = { starColor: "#ffd166", isHovered: false, onHover() {}, onUnhover() {} };
    render(createElement(LivingStar, { ...star, seed: "star-a" }));
    expect(disposed).toEqual([]);

    render(createElement(LivingStar, { ...star, seed: "star-b" }));
    const replacedCoronas = disposed.filter((o) => o.uniforms && "intensity" in o.uniforms);
    expect(replacedCoronas).toEqual([]);
    // Only the photosphere material and the five prominence tubes are per-seed.
    expect(typesOf(disposed)).toEqual(["ShaderMaterial", ...Array(5).fill("TubeGeometry")]);

    const stepped = disposed.length;
    unmount();
    const onUnmount = disposed.slice(stepped);
    expect(onUnmount.filter((o) => o.uniforms && "intensity" in o.uniforms)).toHaveLength(2);
    expect(onUnmount.filter((o) => o.type === "ShaderMaterial")).toHaveLength(3);
    expect(onUnmount.filter((o) => o.type === "TubeGeometry")).toHaveLength(5);
  });
});
