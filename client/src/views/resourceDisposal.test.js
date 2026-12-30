// @vitest-environment happy-dom
import { createElement } from "react";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStage, stubLayout } from "../utils/threeTestUtils";
import { CrystalLattice } from "./MoleculeView";
import { QuantumNucleus } from "./QuarkView";
import { SiblingKeyField } from "./KeyView";
import { LivingStar } from "./SolarSystemView";

// Every geometry and material freed since the last freed() call.
let disposed = [];
let stage;

// Renders and draws a frame: the host frees what elements own once the next frame is drawn.
function render(element) {
  stage.render(element);
  stage.frame();
}

function freed() {
  const objects = disposed;
  disposed = [];
  expect(new Set(objects).size).toBe(objects.length);
  return objects;
}

const typesOf = (objects) => objects.map((o) => o.type).sort();

beforeEach(() => {
  disposed = [];
  for (const { prototype } of [THREE.BufferGeometry, THREE.Material]) {
    const { dispose } = prototype;
    vi.spyOn(prototype, "dispose").mockImplementation(function () {
      disposed.push(this);
      dispose.call(this);
    });
  }
  stubLayout();
  stage = createStage();
});

afterEach(() => {
  stage.unmount();
  vi.restoreAllMocks();
});

// Stepping to a sibling must free only the per-seed resources. Retained ones
// (useMemo with [] or a colour-only dependency) stay alive until unmount.
describe("sibling stepping disposes only replaced resources", () => {
  it("MoleculeView CrystalLattice keeps the node geometry and materials", () => {
    render(createElement(CrystalLattice, { seedVal: "seed-a", interactive: false }));
    expect(freed()).toEqual([]);

    render(createElement(CrystalLattice, { seedVal: "seed-b", interactive: false }));
    expect(typesOf(freed())).toEqual(["BufferGeometry"]);

    render(null);
    expect(typesOf(freed())).toEqual(
      ["BufferGeometry", "LineBasicMaterial", "MeshPhysicalMaterial", "OctahedronGeometry"]
    );
  });

  it("QuarkView QuantumNucleus keeps the quark geometry and materials", () => {
    render(createElement(QuantumNucleus, { seedVal: "seed-a", interactive: false }));
    expect(freed()).toEqual([]);

    render(createElement(QuantumNucleus, { seedVal: "seed-b", interactive: false }));
    expect(typesOf(freed())).toEqual(["BufferGeometry"]);

    render(null);
    // The sphere and ShaderMaterial belong to the QuantumFieldShell child.
    expect(typesOf(freed())).toEqual([
      "BufferGeometry",
      "IcosahedronGeometry",
      "LineBasicMaterial",
      "MeshStandardMaterial",
      "ShaderMaterial",
      "SphereGeometry",
    ]);
  });

  it("KeyView SiblingKeyField keeps the key geometry and materials when seeded anew", () => {
    const meshRef = { current: null };
    const props = { activeStringId: null, meshRef, interactive: false };
    render(createElement(SiblingKeyField, { ...props, seedVal: "seed-a" }));
    expect(freed()).toEqual([]);

    render(createElement(SiblingKeyField, { ...props, seedVal: "seed-b" }));
    expect(typesOf(freed())).toEqual(["BufferGeometry"]);

    render(null);
    expect(typesOf(freed())).toEqual(
      ["BufferGeometry", "LineBasicMaterial", "MeshStandardMaterial", "OctahedronGeometry"]
    );
  });

  it("SolarSystemView LivingStar keeps the coronas when stepping to a same-class star", () => {
    const star = { starColor: "#ffd166", isHovered: false, onHover() {}, onUnhover() {} };
    const isCorona = (o) => o.uniforms && "intensity" in o.uniforms;
    render(createElement(LivingStar, { ...star, seed: "star-a" }));
    expect(freed()).toEqual([]);

    render(createElement(LivingStar, { ...star, seed: "star-b" }));
    const replaced = freed();
    expect(replaced.filter(isCorona)).toEqual([]);
    // Only the photosphere material and the five prominence tubes are per-seed.
    expect(typesOf(replaced)).toEqual(["ShaderMaterial", ...Array(5).fill("TubeGeometry")]);

    render(null);
    const onUnmount = freed();
    expect(onUnmount.filter(isCorona)).toHaveLength(2);
    expect(typesOf(onUnmount)).toEqual([
      ...Array(5).fill("MeshBasicMaterial"),
      ...Array(3).fill("ShaderMaterial"),
      ...Array(3).fill("SphereGeometry"),
      ...Array(5).fill("TubeGeometry"),
    ]);
  });
});
