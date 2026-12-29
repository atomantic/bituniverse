import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { buildStarSpatialIndex, pickStarInSpatialIndex } from "./starSpatialIndex";
import { Galaxy } from "../components/3d/Galaxy";
import { CAMERA } from "../config/renderConfig";
import { starTypes } from "../config/starDistributions";
import { STARS_PER_GALAXY } from "./keyspaceHierarchy";

function bruteForcePick(positions, ox, oy, oz, dx, dy, dz, threshold, { near = 0, far = Infinity } = {}) {
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 0) || !(threshold > 0)) return -1;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;
  const thresholdSq = threshold * threshold;
  const count = Math.floor(positions.length / 3);
  let bestIdx = -1;
  let bestScoreSq = Infinity;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const vx = positions[i3] - ox;
    const vy = positions[i3 + 1] - oy;
    const vz = positions[i3 + 2] - oz;
    const proj = vx * ndx + vy * ndy + vz * ndz;
    if (proj < near || proj > far) continue;
    const rx = vx - proj * ndx;
    const ry = vy - proj * ndy;
    const rz = vz - proj * ndz;
    const perpSq = rx * rx + ry * ry + rz * rz;
    if (perpSq >= thresholdSq) continue;
    const denom = proj > 1 ? proj * proj : 1;
    const scoreSq = perpSq / denom;
    if (scoreSq < bestScoreSq) {
      bestScoreSq = scoreSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

describe("starSpatialIndex", () => {
  it("handles empty inputs and invalid rays safely", () => {
    const empty = buildStarSpatialIndex(new Float32Array(0));
    expect(empty.count).toBe(0);
    expect(pickStarInSpatialIndex(empty, 0, 0, 10, 0, 0, -1, 1)).toBe(-1);

    const single = buildStarSpatialIndex(new Float32Array([5, 5, 5]));
    expect(pickStarInSpatialIndex(single, 5, 5, 15, 0, 0, 0, 1)).toBe(-1);
    expect(pickStarInSpatialIndex(single, 5, 5, 15, 0, 0, -1, 0)).toBe(-1);
    expect(pickStarInSpatialIndex(single, 5, 5, 15, 0, 0, -1, 0.5)).toBe(0);
    expect(pickStarInSpatialIndex(single, NaN, 5, 15, 0, 0, -1, 0.5)).toBe(-1);
    expect(pickStarInSpatialIndex(single, 5, 5, 15, 0, 0, -1, Infinity)).toBe(-1);
    expect(pickStarInSpatialIndex(single, 5, 5, 15, 0, 0, -1, 0.5, { near: -1 })).toBe(-1);
    expect(pickStarInSpatialIndex(single, 5, 5, 15, 0, 0, -1, 0.5, { near: 2, far: 1 })).toBe(-1);
  });

  it("keeps lowest-index tie breaking across cell traversal order and accepts infinite far", () => {
    const index = buildStarSpatialIndex(new Float32Array([1, 0, 10, -1, 0, 10]));
    expect(pickStarInSpatialIndex(index, 0, 0, 0, 0, 0, 2, 2)).toBe(0);
  });

  it("matches brute-force picking across oblique, edge-on, top-down, core, and miss rays", () => {
    const count = 20000;
    const positions = new Float32Array(count * 3);
    let seed = 1337;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const r = Math.pow(rand(), 0.7) * 9500;
      const a = rand() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = (rand() - 0.5) * 1800;
      positions[i * 3 + 2] = Math.sin(a) * r;
    }

    const index = buildStarSpatialIndex(positions);
    const rays = [
      // Oblique view rays
      [0, 10500, 18500, 0, -0.5, -0.86, 280],
      [0, 10500, 18500, -0.22, -0.45, -0.86, 280],
      [0, 10500, 18500, 0.25, -0.42, -0.87, 280],
      // Pure axis-aligned top-down rays (dx = 0, dz = 0)
      [0, 23800, 0, 0, -1, 0, 320],
      [2400, 23800, -1800, 0, -1, 0, 320],
      // Pure axis-aligned edge-on rays (dy = 0)
      [0, 0, 19800, 0, 0, -1, 260],
      [3500, 120, 19800, 0, 0, -1, 260],
      // Core interior rays
      [0, 220, 620, 0.1, -0.2, -0.95, 18],
      [0, 220, 620, -0.4, 0.05, -0.9, 18],
      // Miss rays outside AABB
      [0, 10500, 18500, 0, 1, 0, 280],
      [25000, 25000, 25000, 1, 0, 0, 100],
    ];

    for (let i = 0; i < 40; i++) {
      const ox = (rand() - 0.5) * 30000;
      const oy = (rand() - 0.5) * 20000;
      const oz = (rand() - 0.5) * 30000;
      const tx = (rand() - 0.5) * 14000;
      const ty = (rand() - 0.5) * 1600;
      const tz = (rand() - 0.5) * 14000;
      rays.push([ox, oy, oz, tx - ox, ty - oy, tz - oz, 40 + rand() * 320]);
    }

    let matchedHits = 0;
    for (const [ox, oy, oz, dx, dy, dz, threshold] of rays) {
      const expected = bruteForcePick(positions, ox, oy, oz, dx, dy, dz, threshold, {
        near: 0.05,
        far: 450000,
      });
      const actual = pickStarInSpatialIndex(index, ox, oy, oz, dx, dy, dz, threshold, {
        near: 0.05,
        far: 450000,
      });
      expect(actual).toBe(expected);
      if (actual >= 0) matchedHits++;
    }
    expect(matchedHits).toBeGreaterThan(20);
  });

  it("Galaxy.pickStar builds the index lazily and returns spectral metadata matching SolarSystemView", () => {
    const galaxy = new Galaxy(0);
    expect(galaxy.starSpatialIndex).toBeNull();
    expect(galaxy.stars.geometry.getAttribute("starType")).toBeUndefined();

    // Reference samples from the original generator, spanning all stellar populations.
    const position = galaxy.stars.geometry.getAttribute("position");
    const samples = [
      [0, -1821.4088134765625, -7.703445911407471, 591.400634765625],
      [58800, 8051.19189453125, 426.886474609375, 3183.943359375],
      [184800, -4294.01708984375, -581.3301391601562, -6853.9296875],
      [229600, 3568.49462890625, -32.776126861572266, -4784.81103515625],
      [252000, 2761.040283203125, 5236.0576171875, 7995.81640625],
      [279999, 2860.9267578125, -1191.050537109375, -123.93681335449219],
    ];
    for (const [index, x, y, z] of samples) {
      expect([position.getX(index), position.getY(index), position.getZ(index)]).toEqual([x, y, z]);
    }

    const cam = new THREE.PerspectiveCamera(CAMERA.fov, 1280 / 800, 0.05, CAMERA.far);
    cam.position.set(...CAMERA.position);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    galaxy.update(0, cam);

    const dom = {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }),
      style: {},
    };

    const star = galaxy.pickStar({ clientX: 640, clientY: 400 }, cam, dom, 12);
    expect(galaxy.starSpatialIndex).not.toBeNull();
    expect(star?.index).toBe(17781);
    expect(star.starId).toBe(star.index % Number(STARS_PER_GALAXY));
    expect(star.type).toBe(star.starId % starTypes.color.length);
    expect(star.temperature).toBe(starTypes.temperature[star.type]);
    expect(star.mass).toBe(starTypes.mass[star.type]);
    expect(star.colorHex).toMatch(/^#[0-9a-f]{6}$/);
    expect(star.localPosition).toBeInstanceOf(THREE.Vector3);
    expect(star.position).toBeInstanceOf(THREE.Vector3);

    // Hovering then clicking after the galaxy rotates enters the exact hovered star
    const hovered = galaxy.handleMouseMove({ clientX: 560, clientY: 360 }, cam, dom);
    expect(hovered?.index).toBe(164430);
    galaxy.update(1.0, cam);
    let clicked = null;
    galaxy.onStarClick = (s) => {
      clicked = s;
    };
    galaxy.handleClick({ clientX: 560, clientY: 360 }, cam, dom);
    expect(clicked?.index).toBe(hovered.index);
    expect(clicked?.starId).toBe(hovered.starId);

    const ids = galaxy.stars.geometry.getAttribute("starId");
    galaxy.cleanup();
    expect(galaxy.starSpatialIndex).toBeNull();

    const nextGalaxy = new Galaxy(2);
    const nextIds = nextGalaxy.stars.geometry.getAttribute("starId");
    expect(nextIds).not.toBe(ids);
    expect(nextIds.array).toBe(ids.array);
    expect(nextIds.array[0]).toBe(0);
    expect(nextIds.array[nextIds.count - 1]).toBe(nextIds.count - 1);
    nextGalaxy.cleanup();
  });
});
