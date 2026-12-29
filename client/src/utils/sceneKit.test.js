// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CAMERA_EVENT,
  CAMERA_ROTATE_STEP,
  CameraArrival,
  RESET_CAMERA_EVENT,
  createStaticFrameGate,
  isCameraRotateCommand,
  motionDelta,
  motionTime,
  prefersReducedMotion,
  rotateCameraAroundTarget,
} from "./sceneKit";

const clock = { getElapsedTime: () => 12.5 };
let camera;
let stepFrame;

vi.mock("@react-three/fiber", () => ({
  useThree: () => ({ camera, clock }),
  useFrame: (callback) => {
    stepFrame = () => callback({ clock }, 0.05);
  },
}));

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

describe("static reduced-motion frame gate", () => {
  it("skips only repeated reduced-motion frames with identical inputs", () => {
    const gate = createStaticFrameGate();
    const mesh = {};
    const data = [1, 2];
    expect(gate(true, [mesh, data, null])).toBe(false);
    expect(gate(true, [mesh, data, null])).toBe(true);
    expect(gate(true, [mesh, data, null])).toBe(true);
  });

  it("renders again when the mesh, data, or active item changes", () => {
    const gate = createStaticFrameGate();
    const mesh = {};
    const data = [1, 2];
    const other = {};
    const nextData = [1, 2];
    gate(true, [mesh, data, null]);
    expect(gate(true, [other, data, null])).toBe(false);
    expect(gate(true, [other, data, null])).toBe(true);
    expect(gate(true, [other, nextData, null])).toBe(false);
    expect(gate(true, [other, nextData, 4])).toBe(false);
    expect(gate(true, [other, nextData, 4])).toBe(true);
  });

  it("never skips normal-motion frames and forgets its state on them", () => {
    const gate = createStaticFrameGate();
    const inputs = [{}, [1], null];
    expect(gate(true, inputs)).toBe(false);
    expect(gate(false, inputs)).toBe(false);
    expect(gate(true, inputs)).toBe(false);
    expect(gate(true, inputs)).toBe(true);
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

describe("CameraArrival", () => {
  const arrivalPosition = [42, 36, 64];
  const focusPosition = [15, 20, 55];
  const target = [1, 2, 3];
  let root;

  async function mountCamera(reducedMotion = false) {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: reducedMotion });
    camera = new THREE.PerspectiveCamera();
    const controls = Object.assign(new THREE.EventDispatcher(), {
      target: new THREE.Vector3(),
      update: vi.fn(),
    });
    const controlsRef = { current: controls };
    const getFocusPosition = vi.fn(() => focusPosition);
    root = createRoot(document.createElement("div"));
    const render = (focusKey) => act(async () => {
      root.render(createElement(CameraArrival, {
        position: arrivalPosition,
        target,
        controlsRef,
        focusKey,
        getFocusPosition,
      }));
    });
    await render(null);
    return { controls, getFocusPosition, render };
  }

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.restoreAllMocks();
  });

  it("snaps on reduced-motion arrival, focus, and reset without later frame writes", async () => {
    const { controls, getFocusPosition, render } = await mountCamera(true);
    expect(camera.position.toArray()).toEqual(arrivalPosition);
    expect(controls.target.toArray()).toEqual(target);

    camera.position.set(9, 8, 7);
    stepFrame();
    expect(camera.position.toArray()).toEqual([9, 8, 7]);

    await render(0);
    expect(getFocusPosition).toHaveBeenCalledWith(clock);
    expect(camera.position.toArray()).toEqual(focusPosition);
    expect(controls.target.toArray()).toEqual(target);
    stepFrame();
    expect(camera.position.toArray()).toEqual(focusPosition);

    await act(async () => window.dispatchEvent(new Event(RESET_CAMERA_EVENT)));
    expect(camera.position.toArray()).toEqual(arrivalPosition);
    controls.target.set(5, 6, 7);
    camera.position.set(9, 8, 7);
    stepFrame();
    expect(camera.position.toArray()).toEqual([9, 8, 7]);
    expect(controls.target.toArray()).toEqual([5, 6, 7]);
  });

  it("replaces an in-progress arrival with one flight from the current camera to focus", async () => {
    const { render } = await mountCamera();
    stepFrame();
    const duringArrival = camera.position.clone();

    await render(0);
    expect(camera.position.equals(duringArrival)).toBe(true);
    for (let frame = 0; frame < 14; frame++) stepFrame();
    expect(camera.position.toArray()).toEqual(focusPosition);
  });

  it("keeps a keyboard rotation made during a focus flight", async () => {
    const { render } = await mountCamera();
    await render(0);
    stepFrame();
    const beforeRotate = camera.position.clone();
    window.dispatchEvent(new CustomEvent(CAMERA_EVENT, { detail: "right" }));

    const rotated = camera.position.clone();
    expect(rotated.equals(beforeRotate)).toBe(false);
    stepFrame();
    expect(camera.position.equals(rotated)).toBe(true);
  });

  it("starts the reset from the current position when a focus flight is active", async () => {
    const { render } = await mountCamera();
    await render(0);
    stepFrame();
    const duringFocus = camera.position.clone();

    await act(async () => window.dispatchEvent(new Event(RESET_CAMERA_EVENT)));
    expect(camera.position.equals(duringFocus)).toBe(true);
    for (let frame = 0; frame < 16; frame++) stepFrame();
    expect(camera.position.toArray()).toEqual(arrivalPosition);
  });

  it("yields to an OrbitControls drag during a focus flight", async () => {
    const { controls, render } = await mountCamera();
    await render(0);
    stepFrame();
    controls.dispatchEvent({ type: "start" });
    camera.position.set(9, 8, 7);
    stepFrame();
    expect(camera.position.toArray()).toEqual([9, 8, 7]);
  });
});
