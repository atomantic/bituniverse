import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as THREE from "three";
import { Galaxy } from "./Galaxy";
import {
  BULGE_HIDDEN_WITHIN,
  gasDiskFragment,
  volumetricBulgeFragmentShader,
  volumetricNebulaVertexShader,
  volumetricNebulaFragmentShader,
  darkDustVertexShader,
  darkDustFragmentShader,
} from "../../shaders/GalaxyShaders";

// FNV-1a over the raw bytes of every star attribute.
function hashStars(galaxy) {
  let h = 0x811c9dc5;
  for (const name of ["position", "color", "size", "starId", "aSpikes", "aTwinkle"]) {
    const { array } = galaxy.stars.geometry.getAttribute(name);
    for (const byte of new Uint8Array(array.buffer, array.byteOffset, array.byteLength)) {
      h = Math.imul(h ^ byte, 0x01000193) >>> 0;
    }
  }
  return h.toString(16);
}

const mainBody = (shader) => shader.slice(shader.indexOf("void main()"));

describe("Galaxy rendering cost", () => {
  let galaxy;
  beforeAll(() => {
    galaxy = new Galaxy(0);
  });
  afterAll(() => galaxy.cleanup());

  it("leaves the star field untouched by nebula and dust tuning", () => {
    expect(hashStars(galaxy)).toBe("4ea62361");
  });

  it("uploads single-channel sprite textures", () => {
    for (const texture of [galaxy.textures.cloudMap, galaxy.textures.dustMap]) {
      expect(texture.format).toBe(THREE.RedFormat);
      expect(texture.unpackAlignment).toBe(1);
      expect(texture.image.data).toBeInstanceOf(Uint8Array);
      expect(texture.image.data.length).toBe(256 * 256);
    }
  });

  it("draws the gas disk, black hole and bulge only where their shaders are not faded out", () => {
    const camera = new THREE.PerspectiveCamera();
    const direction = new THREE.Vector3(0, 220, 620).normalize();
    const visibleAt = (mesh, distance) => {
      camera.position.copy(direction).multiplyScalar(distance);
      galaxy.update(0, camera);
      return mesh.visible;
    };

    expect(visibleAt(galaxy.gasDiskMesh, 1499)).toBe(false);
    expect(visibleAt(galaxy.gasDiskMesh, 1501)).toBe(true);
    expect(visibleAt(galaxy.blackHoleGroup, 6199)).toBe(true);
    expect(visibleAt(galaxy.blackHoleGroup, 6201)).toBe(false);
    expect(visibleAt(galaxy.bulgeMesh, 689)).toBe(false);
    expect(visibleAt(galaxy.bulgeMesh, 691)).toBe(true);
  });

  it("hides the bulge only where its alpha cutoff would drop every fragment", () => {
    // Brightest archetype (bulgeIntensity 1.72), densest possible ray
    const t = (BULGE_HIDDEN_WITHIN - 620) / (3200 - 620);
    const closeFade = t * t * (3 - 2 * t);
    expect(0.65 * 1.72 * 0.65 * closeFade).toBeLessThan(0.002);
  });

  it("keeps the bulge camera uniform current while the bulge is hidden", () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 0, 300);
    galaxy.update(0, camera);
    expect(galaxy.bulgeMesh.material.uniforms.uCameraLocal.value.length()).toBeCloseTo(300);
  });

  it("computes sprite rotation per vertex and clips faded sprites with a valid point size", () => {
    for (const shader of [volumetricNebulaFragmentShader, darkDustFragmentShader]) {
      expect(shader).not.toMatch(/\b(cos|sin)\(/);
    }
    for (const shader of [volumetricNebulaVertexShader, darkDustVertexShader]) {
      expect(shader).toContain("gl_Position = vec4(2.0, 2.0, 2.0, 1.0);");
      expect(shader).not.toMatch(/gl_PointSize\s*=\s*0/);
    }
  });

  it("discards faded fragments before any noise or raymarch work", () => {
    const gas = mainBody(gasDiskFragment);
    expect(gas.indexOf("discard")).toBeLessThan(gas.indexOf("fbm2("));
    const bulge = mainBody(volumetricBulgeFragmentShader);
    expect(bulge.indexOf("closeFade < 0.002) discard")).toBeGreaterThan(-1);
    expect(bulge.indexOf("closeFade < 0.002) discard")).toBeLessThan(bulge.indexOf("vnoise3("));
  });
});
