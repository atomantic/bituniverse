// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { HIERARCHY_LEVELS, resolveLocation } from "./utils/keyspaceHierarchy";
import { TOUR_TARGET } from "./components/GuidedTour";

// Real scenes, real React Three Fiber events and raycasts. Only drawing is replaced.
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
vi.mock("./components/3d/BloomComposer", () => ({ default: () => null }));
import App from "./App";

const SIZE = { left: 0, top: 0, x: 0, y: 0, width: 1280, height: 800, right: 1280, bottom: 800 };
let root;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // Repeated raycasts at the same coordinates need a stationary scene and camera.
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const result = matchMedia(query);
    if (query === "(prefers-reduced-motion: reduce)") {
      Object.defineProperty(result, "matches", { value: true });
    }
    return result;
  });
  Element.prototype.scrollTo = () => {};
  // happy-dom does no layout, so give the canvas a size.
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
  // happy-dom has no 2D canvas; scenes only use it to paint textures.
  const context = new Proxy(
    {},
    {
      get: (own, name) =>
        own[name] ??
        (/ImageData/.test(name)
          ? (width, height) => ({ width, height, data: new Uint8ClampedArray(4 * width * height) })
          : () => ({ addColorStop() {}, width: 10 })),
    }
  );
  HTMLCanvasElement.prototype.getContext = () => context;
});
afterAll(() => vi.restoreAllMocks());

async function close() {
  if (root) {
    const current = root;
    root = null;
    await act(async () => current.unmount());
  }
  document.body.innerHTML = "";
}
afterEach(close);

function fire(type, x, y) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { offsetX: { value: x }, offsetY: { value: y }, pointerId: { value: 1 } });
  document.querySelector("canvas").dispatchEvent(event);
}
const press = (x, y, releaseX = x) =>
  act(async () => {
    fire("pointermove", x, y);
    fire("pointerdown", x, y);
    fire("pointermove", releaseX, y);
    fire("pointerup", releaseX, y);
    fire("click", releaseX, y);
  });
const clickButton = (label) => act(async () => {
  const button = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent.trim() === label || candidate.getAttribute("aria-label") === label,
  );
  if (!button) throw new Error(`Could not find button: ${label}`);
  button.click();
});

async function open(path) {
  await close();
  window.history.replaceState(null, "", path);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<App />));
  await act(async () => new Promise((done) => setTimeout(done, 100)));
  expect(document.querySelectorAll(".stage").length).toBe(1);
  expect(document.querySelectorAll("canvas").length).toBe(1);
}

// Presses points across the scene until one opens something.
async function findChild(start) {
  for (let y = 60; y < 780; y += 60) {
    for (let x = 40; x < 1240; x += 78) {
      await press(x, y);
      if (window.location.pathname !== start) return { x, y, opened: window.location.pathname.slice(start.length) };
    }
  }
  return { opened: "" };
}

describe("Clicking in the 3D scenes", () => {
  it.each(HIERARCHY_LEVELS.slice(0, -1).map((level, i) => [level.name, level.id, HIERARCHY_LEVELS[i + 1].id]))(
    "%s: a click opens a child, a drag from the same spot does not",
    async (_name, id, child) => {
      const start = resolveLocation(id, TOUR_TARGET).path;
      await open(start);
      const { x, y, opened } = await findChild(start);
      expect(opened).toMatch(new RegExp(`^/${child}/\\d+$`));
      await open(start);
      await press(x, y, x + 40);
      expect(window.location.pathname).toBe(start);
    }
  );

  it("resumes star hover after the browser cancels a press", async () => {
    const start = resolveLocation("galaxy", TOUR_TARGET).path;
    await open(start);
    const { x, y } = await findChild(start);
    await open(start);
    const canvas = document.querySelector("canvas");
    const hover = () =>
      act(async () => {
        await new Promise((done) => setTimeout(done, 60)); // hover is throttled to 55 ms
        fire("mousemove", x, y);
      });

    await act(async () => fire("pointerdown", x, y));
    await hover();
    expect(canvas.style.cursor).not.toBe("pointer");

    await act(async () => window.dispatchEvent(new Event("pointercancel")));
    await hover();
    expect(canvas.style.cursor).toBe("pointer");
  });

  it("keeps orbit input while a paused tour gates scene clicks, then restores navigation when ended", async () => {
    const start = resolveLocation("galaxy", TOUR_TARGET).path;
    await open(start);
    const { x, y } = await findChild(start);
    expect(window.location.pathname).not.toBe(start);

    await open(start);
    await clickButton("Guided tour");
    await clickButton("Pause");
    expect(document.querySelector(".stage > div").style.pointerEvents).toBe("auto");
    await press(x, y);
    expect(window.location.pathname).toBe(start);

    await clickButton("End tour");
    await press(x, y);
    expect(window.location.pathname).not.toBe(start);
  });

  it("keeps orbit input and gates scene clicks after arriving at the final tour stop", async () => {
    const start = resolveLocation("galaxy", TOUR_TARGET).path;
    const finalPath = resolveLocation("string", TOUR_TARGET).path;
    await open(finalPath);
    const { x, y } = await findChild(finalPath);
    expect(window.location.pathname).not.toBe(finalPath);

    await open(start);
    await clickButton("Guided tour");
    for (let i = 0; i < HIERARCHY_LEVELS.length - 1; i++) await clickButton("Next stop");

    const arrived = window.location.pathname;
    expect(arrived).toBe(finalPath);
    expect(document.querySelector(".tour-status").textContent).toContain("Arrived");
    expect(document.querySelector(".stage > div").style.pointerEvents).toBe("auto");
    await press(x, y);
    expect(window.location.pathname).toBe(arrived);

    await clickButton("End tour");
    await press(x, y);
    expect(window.location.pathname).not.toBe(finalPath);
  });
});
