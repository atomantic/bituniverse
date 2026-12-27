import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { smoothFbm2D } from "./sceneKit";
import { buildWoodlandGroundCover } from "./woodlandGroundCover";

const cfg = { slabW: 36, slabD: 22, streamY: -0.35 };

function terracedTerrain(seed) {
  const geometry = new THREE.PlaneGeometry(cfg.slabW, cfg.slabD, 128, 84);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const distance = Math.abs(z - Math.sin(x * 0.16 + seed) * 3.8);
    const terrace = Math.floor(smoothFbm2D(x * 0.11, z * 0.11, seed, 5) * 5) / 5;
    positions.setY(index, THREE.MathUtils.smoothstep(distance, 0.8, 5.2) * (3 + terrace * 6) - 1);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

describe("woodland ground cover", () => {
  it.each([0, 1, 2, 4, 7, 11])("anchors deterministic seeded foliage to rendered triangles (seed %i)", seed => {
    const geometry = terracedTerrain(seed);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    try {
      const plants = buildWoodlandGroundCover(seed, cfg, geometry);
      expect(buildWoodlandGroundCover(seed, cfg, geometry)).toEqual(plants);
      expect(plants.grass.length).toBeGreaterThan(0);
      expect(plants.grass.length).toBeLessThanOrEqual(320);
      expect(plants.flowers.length).toBeGreaterThan(0);
      expect(plants.flowers.length).toBeLessThanOrEqual(plants.grass.length);

      for (const plant of plants.grass) {
        ray.set(new THREE.Vector3(plant.x, 20, plant.z), down);
        // Raycast against actual Three.js triangles, independently of the production
        // sampler. Cone base is intentionally embedded by 0.01 * scale.
        const hit = ray.intersectObject(mesh)[0];
        expect(hit).toBeDefined();
        expect(hit.point.y).toBeGreaterThanOrEqual(cfg.streamY + 0.35 - 1e-7);
        expect(plant.y - 0.16 * plant.scale).toBeCloseTo(hit.point.y, 6);
        expect(plant.y - 0.17 * plant.scale).toBeLessThan(hit.point.y);
      }
      for (const flower of plants.flowers) {
        const stem = plants.grass.find(plant => plant.x === flower.x && plant.z === flower.z);
        expect(stem).toBeDefined();
        expect(flower.y - stem.y).toBeCloseTo(0.15 * stem.scale, 6);
      }
    } finally {
      geometry.dispose();
      material.dispose();
    }
  });

  it("does not plant anything on submerged terrain", () => {
    const geometry = new THREE.PlaneGeometry(cfg.slabW, cfg.slabD, 128, 84);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, cfg.streamY, 0);
    try {
      expect(buildWoodlandGroundCover(42, cfg, geometry)).toEqual({ grass: [], flowers: [] });
    } finally {
      geometry.dispose();
    }
  });
});
