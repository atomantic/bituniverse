// @vitest-environment happy-dom
import React, { act, forwardRef, useEffect, useImperativeHandle } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { vi } from "vitest";
import { CAMERA_EVENT, formatDocumentTitle } from "./Scene";
import { CAMERA } from "./config/renderConfig";
import { resolveLocation } from "./utils/keyspaceHierarchy";
import { generateGalaxyName } from "./utils/galaxyNames";

// Lets a test hold back the invalid-URL redirect so the first render's output can be inspected.
const redirect = vi.hoisted(() => ({ hold: false, held: [] }));
vi.mock("./utils/router", async (original) => {
  const actual = await original();
  return {
    ...actual,
    useNavigate: () => {
      const navigate = actual.useNavigate();
      return (to, options) => {
        if (redirect.hold && options?.replace) return redirect.held.push(to);
        return navigate(to, options);
      };
    },
  };
});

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
  // frameloop "never": tests step frames with explicit timestamps instead of a background loop.
  return { ...fiber, Canvas: (props) => <fiber.Canvas frameloop="never" {...props} gl={fakeRenderer} /> };
});

const orbitSubscription = vi.fn();
vi.mock("./components/3d/ScenePrimitives", async (original) => {
  const actual = await original();
  return {
    ...actual,
    OrbitControls: forwardRef(function MockOrbitControls({ onStart }, ref) {
      useEffect(() => {
        orbitSubscription(onStart);
      }, [onStart]);
      useImperativeHandle(ref, () => controlsInstance, []);
      return null;
    }),
    Stars: () => null,
  };
});

vi.mock("./components/3d/BloomComposer", () => ({ default: () => null }));
let hoverChild;
let scene;
vi.mock("./views/GalaxiesView", async () => {
  const { useThree } = await import("@react-three/fiber");
  return {
    default: ({ onChildHover }) => {
      hoverChild = onChildHover;
      scene = useThree();
      return null;
    },
  };
});

const explorerRender = vi.fn();
vi.mock("./components/Explorer", async (original) => {
  const actual = await original();
  const Explorer = actual.default;
  return {
    ...actual,
    default: (props) => {
      explorerRender();
      return <Explorer {...props} />;
    },
  };
});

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
  redirect.hold = false;
  redirect.held = [];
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

it("shows a WebGL recovery alert while keeping the tools usable", async () => {
  await open("/galaxy/5");
  const canvas = document.querySelector("canvas");
  const alert = () => document.querySelector('.webgl-error[role="alert"]');
  const loss = new Event("webglcontextlost", { cancelable: true });
  expect(alert()).toBeNull();

  await act(async () => canvas.dispatchEvent(loss));
  expect(loss.defaultPrevented).toBe(true);
  expect(alert()?.textContent).toMatch(/3D graphics context was lost.*resume automatically.*reload/s);

  await act(async () => document.querySelector('button[aria-label="Tools"]').click());
  const tools = document.querySelector('dialog[aria-label="Tools"]');
  expect(tools?.open).toBe(true);

  await act(async () => canvas.dispatchEvent(new Event("webglcontextrestored")));
  expect(alert()).toBeNull();
  expect(document.querySelector("canvas")).toBe(canvas);
  expect(tools.isConnected).toBe(true);
});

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

describe("Scene guided tour camera start", () => {
  const defaultZoom = () => Math.min(1, Math.max(0.36, scene.camera.aspect / 1.21));
  let now = 0;
  const advanceFrames = (count) =>
    act(async () => {
      for (let i = 0; i < count; i++) scene.advance((now += 1000 / 60));
    });
  const clickButton = (label) =>
    act(async () => {
      [...document.querySelectorAll("button")].find((b) => b.textContent.includes(label)).click();
    });

  beforeEach(() => {
    now = 0;
  });

  it("resets pan, zoom, and an in-flight preset when a tour starts from the galaxy on screen", async () => {
    await open("/galaxy/0");
    await press("m");
    await advanceFrames(30);
    const flightStart = scene.camera.position.clone();
    expect(flightStart.toArray()).not.toEqual(CAMERA.position);

    controlsInstance.target.set(140, -35, 90);
    scene.camera.zoom = 3;
    await press("t");
    expect(at()).toBe("/galaxy/0");

    expect(controlsInstance.target.toArray()).toEqual([0, 0, 0]);
    expect(scene.camera.position.toArray()).toEqual(CAMERA.position);
    expect(scene.camera.zoom).toBe(defaultZoom());

    // The core flight must not resume: the orbit keeps the camera at its height.
    await advanceFrames(30);
    expect(scene.camera.position.y).toBeCloseTo(CAMERA.position[1], 3);
  });

  it("labels the view Oblique again when the tour ends on its first stop", async () => {
    const label = () => document.querySelector(".angles > button").textContent.trim();
    await open("/galaxy/0");
    await press("m");
    expect(label()).toBe("Core view");
    await press("t");
    await press("Escape");
    expect(at()).toBe("/galaxy/0");
    expect(label()).toBe("Oblique view");
  });

  it("keeps the visitor's camera when Resume follows a Pause", async () => {
    await open("/galaxy/0");
    await press("t");
    await advanceFrames(3);
    await clickButton("Pause");

    const moved = [4000, 9000, 15000];
    scene.camera.position.set(...moved);
    await clickButton("Resume");
    expect(scene.camera.position.toArray()).toEqual(moved);
  });
});

describe("Scene hovered child", () => {
  it("keeps Explorer renders and listeners stable across hover changes and navigation", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    await open("/galaxy/5");
    const renders = explorerRender.mock.calls.length;
    const subscriptions = orbitSubscription.mock.calls.length;
    const keydownCalls = (spy) => spy.mock.calls.filter(([type]) => type === "keydown");
    const additions = keydownCalls(add).length;
    const removals = keydownCalls(remove).length;

    for (const id of [42, 17, null, 23]) {
      await act(async () => hoverChild(id));
    }
    expect(explorerRender).toHaveBeenCalledTimes(renders);
    expect(orbitSubscription).toHaveBeenCalledTimes(subscriptions);
    expect(keydownCalls(add)).toHaveLength(additions);
    expect(keydownCalls(remove)).toHaveLength(removals);

    await press("ArrowRight");
    expect(at()).toBe("/galaxy/6");
    expect(explorerRender.mock.calls.length).toBeGreaterThan(renders);
    expect(orbitSubscription).toHaveBeenCalledTimes(subscriptions);
    expect(keydownCalls(add)).toHaveLength(additions);
    expect(keydownCalls(remove)).toHaveLength(removals);

    await act(async () => hoverChild(42));
    await press(" ");
    expect(at()).toBe("/galaxy/6/star/42");
  });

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

describe("Scene invalid deep links", () => {
  it("renders normalized heading and document title on the first render, before the redirect lands", async () => {
    redirect.hold = true;
    await open("/galaxy/0/star/1005");
    const { ids, path } = resolveLocation("star", { galaxyId: "0", starId: "1005" });
    const expected = "Star System " + Number(ids.starId).toLocaleString("en-US");
    expect(redirect.held).toEqual([path]);
    expect(document.querySelector("h1").textContent).toBe(expected);
    expect(document.title).toBe(formatDocumentTitle(expected));
    expect(document.title).not.toMatch(/NaN|1,005/);
  });

  it("normalizes a non-numeric galaxy id before the title is derived", async () => {
    redirect.hold = true;
    await open("/galaxy/abc");
    const galaxyId = resolveLocation("galaxy", { galaxyId: "abc" }).ids.galaxyId;
    const expected = generateGalaxyName(galaxyId);
    expect(document.querySelector("h1").textContent).toBe(expected);
    expect(document.title).toBe(formatDocumentTitle(expected));
    expect(document.title).not.toMatch(/NaN/);
  });
});
