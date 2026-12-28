import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CAMERA_ROTATE_STEP,
  isCameraRotateCommand,
  motionDelta,
  motionTime,
  prefersReducedMotion,
  rotateCameraAroundTarget,
} from "./sceneKit";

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

describe("keyboard camera rotation", () => {
  it("recognizes only the four orbit rotation directions", () => {
    for (const dir of ["left", "right", "up", "down"]) {
      expect(isCameraRotateCommand(dir)).toBe(true);
    }
    for (const other of ["in", "out", "reset", "core", "edge", "top", "", null]) {
      expect(isCameraRotateCommand(other)).toBe(false);
    }
  });

  it("rotates camera azimuth around controls.target by 15 degrees and calls controls.update()", () => {
    const camera = new THREE.PerspectiveCamera();
    const target = new THREE.Vector3(2, 1, -3);
    camera.position.set(2, 1, 7); // radius 10 along +Z from target
    const controls = {
      target: target.clone(),
      minPolarAngle: 0,
      maxPolarAngle: Math.PI,
      update: vi.fn(),
    };

    expect(rotateCameraAroundTarget(camera, controls, "right")).toBe(true);
    expect(controls.update).toHaveBeenCalledTimes(1);
    const afterRight = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
    expect(afterRight.radius).toBeCloseTo(10, 6);
    expect(afterRight.theta).toBeCloseTo(CAMERA_ROTATE_STEP, 6);
    expect(afterRight.phi).toBeCloseTo(Math.PI / 2, 6);

    expect(rotateCameraAroundTarget(camera, controls, "left")).toBe(true);
    expect(controls.update).toHaveBeenCalledTimes(2);
    const afterLeft = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
    expect(afterLeft.radius).toBeCloseTo(10, 6);
    expect(afterLeft.theta).toBeCloseTo(0, 6);
  });

  it("clamps polar angle to controls minPolarAngle and maxPolarAngle", () => {
    const camera = new THREE.PerspectiveCamera();
    const target = new THREE.Vector3(0, 0, 0);
    const minPolarAngle = Math.PI * 0.12;
    const maxPolarAngle = Math.PI * 0.45;
    const controls = { target, minPolarAngle, maxPolarAngle, update: vi.fn() };

    camera.position.setFromSpherical(new THREE.Spherical(20, minPolarAngle + 0.05, 0));
    rotateCameraAroundTarget(camera, controls, "up");
    const clampedUp = new THREE.Spherical().setFromVector3(camera.position);
    expect(clampedUp.phi).toBeCloseTo(minPolarAngle, 6);

    camera.position.setFromSpherical(new THREE.Spherical(20, maxPolarAngle - 0.05, 0));
    rotateCameraAroundTarget(camera, controls, "down");
    const clampedDown = new THREE.Spherical().setFromVector3(camera.position);
    expect(clampedDown.phi).toBeCloseTo(maxPolarAngle, 6);
    expect(controls.update).toHaveBeenCalledTimes(2);
  });

  it("falls back to lookAt when controls are missing and rejects degenerate states", () => {
    const camera = new THREE.PerspectiveCamera();
    const lookAtSpy = vi.spyOn(camera, "lookAt");
    camera.position.set(0, 0, 10);

    expect(rotateCameraAroundTarget(camera, null, "left", new THREE.Vector3(0, 0, 0))).toBe(true);
    expect(lookAtSpy).toHaveBeenCalledTimes(1);

    camera.position.set(0, 0, 0);
    expect(rotateCameraAroundTarget(camera, null, "left", new THREE.Vector3(0, 0, 0))).toBe(false);
    expect(rotateCameraAroundTarget(camera, null, "reset")).toBe(false);
  });
});
