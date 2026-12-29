import * as THREE from "three";
import { buildTerrainSlabGeometry, createPaletteSampler } from "./TerrainPrimitives";

const palette = ["#172759", "#456a8f", "#46814e", "#a98d6a", "#f8e9cc"];

function expectColor(actual, expected) {
  expect(actual.r).toBeCloseTo(expected.r, 12);
  expect(actual.g).toBeCloseTo(expected.g, 12);
  expect(actual.b).toBeCloseTo(expected.b, 12);
}

describe("createPaletteSampler", () => {
  it("interpolates evenly spaced colors and clamps the endpoints", () => {
    const sample = createPaletteSampler(palette);
    expectColor(sample(-0.5), new THREE.Color(palette[0]));
    expectColor(sample(0.625), new THREE.Color(palette[2]).lerp(new THREE.Color(palette[3]), 0.5));
    expectColor(sample(1.5), new THREE.Color(palette[4]));
  });

  it("honors uneven stops and reuses the provided output color", () => {
    const sample = createPaletteSampler(palette, [0, 0.25, 0.5, 0.78, 1]);
    const outColor = new THREE.Color();
    expect(sample(0.64, outColor)).toBe(outColor);
    expectColor(outColor, new THREE.Color(palette[2]).lerp(new THREE.Color(palette[3]), 0.5));
    expect(sample(0.78, outColor)).toBe(outColor);
    expectColor(outColor, new THREE.Color(palette[3]));
    expectColor(sample(0.89, outColor), new THREE.Color(palette[3]).lerp(new THREE.Color(palette[4]), 0.5));

    const scratch = sample(0);
    expect(sample(1)).toBe(scratch);
    expectColor(scratch, new THREE.Color(palette[4]));
  });
});

describe("buildTerrainSlabGeometry", () => {
  it("displaces vertices and computes normals and clamped vertex colors", () => {
    const scratchColors = new Set();
    const geometry = buildTerrainSlabGeometry({
      width: 2,
      depth: 4,
      segX: 1,
      segZ: 1,
      heightAt: (x) => x,
      colorAt: (x, y, z, outColor) => {
        scratchColors.add(outColor);
        return outColor.setRGB(y, 0.5, z);
      },
    });

    try {
      const { position, normal, color } = geometry.attributes;
      expect(Array.from(position.array)).toEqual([-1, -1, -2, 1, 1, -2, -1, -1, 2, 1, 1, 2]);
      for (let i = 0; i < normal.count; i++) {
        expect(normal.getX(i)).toBeCloseTo(-Math.SQRT1_2);
        expect(normal.getY(i)).toBeCloseTo(Math.SQRT1_2);
        expect(normal.getZ(i)).toBeCloseTo(0);
      }
      expect(Array.from(color.array)).toEqual([0, 0.5, 0, 1, 0.5, 0, 0, 0.5, 1, 1, 0.5, 1]);
      expect(scratchColors.size).toBe(1);
    } finally {
      geometry.dispose();
    }
  });
});
