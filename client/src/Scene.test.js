// @vitest-environment happy-dom
import React, { act, forwardRef, useImperativeHandle } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { vi } from "vitest";
import { CAMERA_EVENT } from "./Scene";

const controlsInstance = {
  target: new THREE.Vector3(0, 0, 0),
  update: vi.fn(),
  minPolarAngle: 0,
  maxPolarAngle: Math.PI,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};

const fakeRenderer = (canvas) => ({
  domElement: canvas,
  xr: { addEventListener() {}, removeEventListener() {}, setAnimationLoop() {} },
  shadowMap: {},
  capabilities: { maxSamples: 4, getMaxAnisotropy: () => 1 },
  getPixelRatio: () => 1,
  setPixelRatio() {},
  setSize() {},
  render() {},
  dispose() {},
  forceContextLoss() {},
});

vi.mock("@react-three/fiber", async (original) => {
  const fiber = await original();
  return { ...fiber, Canvas: (props) => <fiber.Canvas {...props} gl={fakeRenderer} /> };
});

vi.mock("./components/3d/ScenePrimitives", async (original) => {
  const actual = await original();
  return {
    ...actual,
    OrbitControls: forwardRef(function MockOrbitControls(_props, ref) {
      useImperativeHandle(ref, () => controlsInstance, []);
      return null;
    }),
    Stars: () => null,
  };
});

vi.mock("./components/3d/BloomComposer", () => ({ default: () => null }));
let hoverChild;
vi.mock("./views/GalaxiesView", () => ({
  default: ({ onChildHover }) => {
    hoverChild = onChildHover;
    return null;
  },
}));

import App from "./App";

const SIZE = { left: 0, top: 0, x: 0, y: 0, width: 1280, height: 800, right: 1280, bottom: 800 };
let root;
const at = () => window.location.pathname;
const press = (key) =>
  act(async () =>
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
  );

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollTo = () => {};
  HTMLElement.prototype.getBoundingClientRect = () => SIZE;
  Object.defineProperties(HTMLElement.prototype, {
    clientWidth: { configurable: true, get: () => SIZE.width },
    clientHeight: { configurable: true, get: () => SIZE.height },
  });
  globalThis.ResizeObserver = class {
    constructor(notify) {
      this.notify = notify;
    }
    observe() {
      this.notify([{ contentRect: SIZE }]);
    }
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  controlsInstance.target.set(0, 0, 0);
  controlsInstance.update.mockClear();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

async function open(path) {
  window.history.replaceState(null, "", path);
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<App />));
  await act(async () => new Promise((done) => setTimeout(done, 50)));
}

describe("Scene galaxy orbit target reset", () => {
  it("resets orbit target on Next, Previous, and Random galaxy while preserving pan within a galaxy", async () => {
    await open("/galaxy/5");
    expect(at()).toBe("/galaxy/5");

    // Simulate panning within the current galaxy; opening/closing Inspector keeps the pan.
    controlsInstance.target.set(140, -35, 90);
    controlsInstance.update.mockClear();
    await press("i");
    await press("Escape");
    expect(at()).toBe("/galaxy/5");
    expect(controlsInstance.target.toArray()).toEqual([140, -35, 90]);

    // Next galaxy resets target to (0, 0, 0).
    await press("ArrowRight");
    expect(at()).toBe("/galaxy/6");
    expect(controlsInstance.target.toArray()).toEqual([0, 0, 0]);
    expect(controlsInstance.update).toHaveBeenCalledTimes(1);

    // Previous galaxy resets target to (0, 0, 0).
    controlsInstance.target.set(-60, 25, -45);
    controlsInstance.update.mockClear();
    await press("ArrowLeft");
    expect(at()).toBe("/galaxy/5");
    expect(controlsInstance.target.toArray()).toEqual([0, 0, 0]);
    expect(controlsInstance.update).toHaveBeenCalledTimes(1);

    // Random galaxy ('j') resets target to (0, 0, 0).
    controlsInstance.target.set(300, 12, -180);
    controlsInstance.update.mockClear();
    await press("j");
    expect(at()).toMatch(/^\/galaxy\/\d+$/);
    expect(controlsInstance.target.toArray()).toEqual([0, 0, 0]);
    expect(controlsInstance.update).toHaveBeenCalledTimes(1);
  });

  it("still resets orbit target for camera view presets", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
    }));
    await open("/galaxy/2");

    for (const detail of ["reset", "edge", "top", "core"]) {
      controlsInstance.target.set(50, 10, -20);
      controlsInstance.update.mockClear();
      await act(async () => {
        window.dispatchEvent(new CustomEvent(CAMERA_EVENT, { detail }));
      });
      expect(controlsInstance.target.toArray()).toEqual([0, 0, 0]);
      expect(controlsInstance.update).toHaveBeenCalledTimes(1);
    }
  });
});

describe("Scene hovered child", () => {
  it("descends into the hovered child on Enter and forgets it after navigation", async () => {
    await open("/galaxy/5");
    await act(async () => hoverChild(42));
    await press("Enter");
    expect(at()).toBe("/galaxy/5/star/42");

    await press("Escape");
    expect(at()).toBe("/galaxy/5");
    await act(async () => hoverChild(17));
    await press("ArrowRight");
    expect(at()).toBe("/galaxy/6");
    await press("Enter");
    expect(at()).not.toBe("/galaxy/6/star/17");
    expect(at()).toMatch(/^\/galaxy\/6\/star\/\d+$/);
  });
});
