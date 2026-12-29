// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { HIERARCHY_LEVELS, keyToLocation, resolveLocation } from "./utils/keyspaceHierarchy";
import { TOUR_TARGET } from "./components/GuidedTour";
import { describeLocationContext } from "./utils/solarSystemData";
import { hashPhrase } from "./components/KeyLookup";

// The 3D scene needs WebGL. Everything around it is ordinary DOM.
vi.mock("@react-three/fiber", async (original) => ({ ...(await original()), Canvas: vi.fn(() => null) }));
import { Canvas } from "@react-three/fiber";
import App from "./App";

const KEY = "bituniverse_bookmarks";
const LAST = HIERARCHY_LEVELS.at(-1).id;
let root;
const at = () => window.location.pathname;
const press = (key, target = document.body) =>
  act(async () => target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
const button = (label) =>
  [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent.trim()) === label);
const click = (label) => {
  const b = button(label);
  if (!b) throw new Error("no button: " + label);
  return act(async () => b.click());
};
const type = (input, value) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const panel = () => document.querySelector("dialog h2")?.textContent ?? null;
const wait = (ms) => act(async () => vi.advanceTimersByTimeAsync(ms));

async function open(path) {
  window.history.replaceState(null, "", path);
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<App />));
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  Element.prototype.scrollTo = () => {};
});
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllEnvs();
  Canvas.mockReset();
  vi.restoreAllMocks();
});

describe("App", () => {
  it("opens / on a galaxy and corrects an out-of-range link", async () => {
    await open("/");
    expect(at()).toBe("/galaxy/0");
    await act(async () => root.unmount());
    await open("/galaxy/0/star/1005");
    expect(at()).toBe("/galaxy/0/star/4");
  });

  it("keeps HUD tools usable when the Canvas fails to start", async () => {
    Canvas.mockImplementation(() => {
      throw new Error("WebGL unavailable");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await open("/galaxy/0");
    const fallback = document.querySelector('.webgl-error[role="alert"]');
    expect(fallback?.textContent).toContain("The 3D view could not start");

    await click("Tools");
    expect(panel()).toBe("Tools");
    await press("Escape", document.activeElement);
    expect(panel()).toBeNull();
    expect(fallback.isConnected).toBe(true);
  });

  it("shows Galaxy and Planet telemetry without the 3D view", async () => {
    const rows = () => [...document.querySelectorAll("dialog div.line")].map((row) => row.firstChild.textContent);
    const galaxy = (id) => describeLocationContext(0, { galaxyId: id }).detail;
    await open("/galaxy/0");
    expect(document.body.textContent).toContain(galaxy("0"));

    await press("ArrowRight");
    expect(at()).toBe("/galaxy/1");
    expect(document.body.textContent).toContain(galaxy("1"));
    expect(document.body.textContent).not.toContain(galaxy("0"));
    await press("i");
    expect(rows()).toEqual(["Morphology", "Palette", "Spiral arms", "Halo clusters"]);

    await act(async () => root.unmount());
    await open("/galaxy/0/star/42/planet/3");
    expect(document.body.textContent).toContain(
      describeLocationContext(2, { galaxyId: "0", starId: "42", planetId: "3" }).detail
    );
    await press("i");
    expect(rows()).toEqual(["Biome", "Gravity", "Temperature", "Orbit", "Rotation", "Atmosphere"]);
  });

  it("goes down through all 12 levels and back up from the keyboard", async () => {
    await open("/galaxy/7");
    for (const { id } of HIERARCHY_LEVELS.slice(1)) {
      await press("Enter");
      expect(at()).toBe(resolveLocation(id, { ...TOUR_TARGET, galaxyId: 7 }).path);
    }
    for (const { id } of HIERARCHY_LEVELS.slice(0, -1).reverse()) {
      await press("Escape");
      expect(at()).toBe(resolveLocation(id, { ...TOUR_TARGET, galaxyId: 7 }).path);
    }
    await press("ArrowRight");
    expect(at()).toBe("/galaxy/8");
    await press("h");
    expect(panel()).toBe("Navigation history");
    expect(document.querySelectorAll(".list-row").length).toBeGreaterThan(12);
  });

  it("opens every modal and dismisses it with Escape without navigating back", async () => {
    const pathname = "/galaxy/0/star/42";
    await open(pathname);
    await click("Tools");
    expect(panel()).toBe("Tools");
    await press("Escape", document.activeElement);
    expect(panel()).toBeNull();
    expect(at()).toBe(pathname);

    await click("Tools");
    const lookup = [...document.querySelectorAll("dialog .line")].find((item) => item.textContent.startsWith("Find a location"));
    await act(async () => lookup.click());
    expect(panel()).toBe("Find a location");
    expect(document.activeElement).toBe(document.querySelector("dialog input"));
    await press("Escape", document.activeElement);
    expect(panel()).toBeNull();

    for (const key of ["f", "k", "h", "x", "b", "c", "i", "s"]) {
      await press(key);
      const dialog = document.querySelector("dialog[open]");
      expect(dialog).not.toBeNull();
      await press("Escape", dialog.querySelector(".dismiss"));
      expect(panel()).toBeNull();
      expect(at()).toBe(pathname);
    }

    const field = document.body.appendChild(document.createElement("input"));
    await press("k", field);
    expect(panel()).toBeNull();
  });

  it("saves, renames and removes one bookmark without touching the others", async () => {
    const saved = () => JSON.parse(localStorage.getItem(KEY)).map((b) => [b.path, b.name]);
    localStorage.setItem(KEY, JSON.stringify([{ id: 1, path: "/galaxy/1", view: "galaxy", label: "One", name: "One", timestamp: 1 }]));
    await open("/galaxy/5");
    await press("k");
    await click("Bookmark this location");
    expect(saved()).toEqual([["/galaxy/1", "One"], ["/galaxy/5", null]]);
    expect(JSON.parse(localStorage.getItem(KEY))[1]).not.toHaveProperty("view");
    await click("Rename One");
    const field = document.querySelector(".inline-input");
    await type(field, "First");
    await press("Enter", field);
    expect(saved()).toEqual([["/galaxy/1", "First"], ["/galaxy/5", null]]);
    await click("Remove First");
    expect(saved()).toEqual([["/galaxy/5", null]]);
  });

  it("cancels inline bookmark rename with Escape and keeps the dialog open", async () => {
    const saved = JSON.stringify([{ id: 1, path: "/galaxy/1", label: "One", name: "One", timestamp: 1 }]);
    localStorage.setItem(KEY, saved);
    await open("/galaxy/5");
    await press("k");
    await click("Rename One");
    const field = document.querySelector(".inline-input");
    await type(field, "Discard this");
    await press("Escape", field);
    expect(document.querySelector(".inline-input")).toBeNull();
    expect(panel()).toBe("Bookmarks");
    expect(localStorage.getItem(KEY)).toBe(saved);
    await press("Escape", document.activeElement);
    expect(panel()).toBeNull();
  });

  it("renders and opens old bookmarks at every depth without rewriting storage", async () => {
    const legacyViews = [
      "galaxy", "solarSystem", "planet", "map", "sector", "region",
      "area", "ground", "grain", "molecule", "atom", "quark",
    ];
    const leafPath = "/galaxy/0/star/0/planet/0/region/0/sector/0/area/0/ground/0/grain/0/molecule/0/atom/0/quark/0/string/42";
    const stored = JSON.stringify(legacyViews.map((view, i) => ({
      id: i,
      view,
      path: leafPath.split("/").slice(0, (i + 1) * 2 + 1).join("/"),
      label: HIERARCHY_LEVELS[i].name,
      timestamp: i,
    })));
    localStorage.setItem(KEY, stored);
    await open("/galaxy/7");

    for (const { label, path } of JSON.parse(stored)) {
      await press("k");
      const entry = [...document.querySelectorAll("dialog .list-jump")].find((b) => b.textContent === label);
      const icon = entry.closest(".list-row").querySelector(".list-icon svg").innerHTML;
      const rail = document.querySelector('nav[aria-label="Zoom depth"]');
      const railButton = [...rail.querySelectorAll("button")].find((b) => b.textContent === label);
      expect(icon).toBe(railButton.querySelector("svg").innerHTML);
      expect(icon).not.toBe("");
      await act(async () => entry.click());
      expect(at()).toBe(path);
      expect(railButton.getAttribute("aria-current")).toBe("step");
    }
    expect(localStorage.getItem(KEY)).toBe(stored);
  });

  it("opens every level from the jump depth menu and the zoom rail", async () => {
    const target = keyToLocation("2a");
    await open("/galaxy/7");
    for (const { id } of HIERARCHY_LEVELS) {
      await press("f");
      await click("Hex lookup");
      await type(document.querySelector("dialog input"), "2a");
      const depth = document.querySelector('select[aria-label="Jump depth"]');
      await act(async () => {
        depth.value = id;
        depth.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await click("Jump");
      expect(at()).toBe(resolveLocation(id, target).path);
    }
    for (const { id, name } of [...HIERARCHY_LEVELS].reverse()) {
      await click(name);
      expect(at()).toBe(resolveLocation(id, target).path);
    }
  });

  it("shares a tour link that replays to the same key under the GitHub Pages path", async () => {
    vi.stubEnv("BASE_URL", "/bituniverse/");
    const start = resolveLocation(LAST, TOUR_TARGET);
    await open("/bituniverse" + start.path);
    await press("s");
    await click("Play a tour");
    const link = new URL(document.querySelector("dialog code").textContent);
    expect(link.pathname).toBe("/bituniverse/galaxy/0");
    await act(async () => root.unmount());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await open(link.pathname + link.hash);
    expect(at()).toBe("/bituniverse/galaxy/0");
    for (let i = 0; i < 11; i++) await click("Next stop");
    expect(at()).toBe("/bituniverse" + start.path);
  });

  it("gives every tour stop its full time, then stops at the key", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await open("/galaxy/0");
    await press("t");
    for (const { id } of HIERARCHY_LEVELS.slice(0, -1)) {
      expect(at()).toBe(resolveLocation(id, TOUR_TARGET).path);
      await wait(5400);
      expect(at()).toBe(resolveLocation(id, TOUR_TARGET).path);
      await wait(100);
    }
    expect(at()).toBe(resolveLocation(LAST, TOUR_TARGET).path);
  });

  it("drives the tour from the keyboard: Space pauses, n/arrows step, p steps back, Enter on the last stop opens the Bit Inspector", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const stopPath = (i) => resolveLocation(HIERARCHY_LEVELS[i].id, TOUR_TARGET).path;
    const lastIndex = HIERARCHY_LEVELS.length - 1;
    await open("/galaxy/0");
    await press("t");
    expect(at()).toBe(stopPath(0));

    await wait(2000);
    await press(" ");
    expect(button("Resume")).toBeTruthy();
    await wait(60000);
    expect(at()).toBe(stopPath(0));
    await press(" ");
    expect(button("Pause")).toBeTruthy();
    await wait(3400);
    expect(at()).toBe(stopPath(0));
    await wait(200);
    expect(at()).toBe(stopPath(1));

    await press("n");
    expect(at()).toBe(stopPath(2));
    await press("ArrowRight");
    expect(at()).toBe(stopPath(3));
    await press("p");
    expect(at()).toBe(stopPath(2));
    await press("ArrowLeft");
    expect(at()).toBe(stopPath(1));

    for (let i = 1; i < lastIndex; i++) await press("ArrowRight");
    expect(at()).toBe(stopPath(lastIndex));
    expect(button("End tour")).toBeTruthy();

    await press("Enter");
    expect(panel()).toBe("Flip a bit");
    expect(button("End tour")).toBeUndefined();
    expect(at()).toBe(stopPath(lastIndex));
  });

  it("ends an active tour with t and stops advancing", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await open("/galaxy/0");
    await press("t");
    expect(button("End tour")).toBeTruthy();
    await press("t");
    expect(button("End tour")).toBeUndefined();
    const stopped = at();
    await wait(20000);
    expect(at()).toBe(stopped);
  });

  it("auto-explore visits every level and stops when asked", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await open("/galaxy/0");
    await press("a");
    for (const { depth } of HIERARCHY_LEVELS) {
      expect(at().split("/").slice(1).filter((_, i) => i % 2 === 0)).toEqual(
        HIERARCHY_LEVELS.slice(0, depth).map((level) => level.id),
      );
      if (depth < 12) await wait(depth === 1 ? 4000 : depth <= 3 ? 3500 : 3000);
    }
    const last = at();
    await press("Escape");
    await wait(20000);
    expect(at()).toBe(last);
  });

  it("stops auto-explore when choosing a level from the rail or clicking the logo", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await open("/galaxy/0");
    await press("a");
    await click("Planet");
    const planetPath = at();
    expect(planetPath.split("/").length).toBe(7);
    await wait(20000);
    expect(at()).toBe(planetPath);

    await press("a");
    await wait(4000);
    expect(at().split("/").length).toBe(5);
    await click("BitUniverse home");
    const galaxyPath = at();
    expect(galaxyPath.split("/").length).toBe(3);
    await wait(20000);
    expect(at()).toBe(galaxyPath);
  });

  it("jumps to a typed hex key and flips the chosen bit", async () => {
    await open("/galaxy/0");
    await press("f");
    await click("Hex lookup");
    await type(document.querySelector("dialog input"), "2a");
    await click("Jump");
    expect(at()).toBe(keyToLocation("2a").path);
    expect(panel()).toBeNull();
    await press("i");
    await act(async () => document.querySelectorAll(".matrix button")[255].click());
    expect(at()).toBe(keyToLocation("2b").path);
    await click("Undo all");
    expect(at()).toBe(keyToLocation("2a").path);
  });

  it("traces a hashed phrase from its galaxy down to the hashed key", async () => {
    const hex = await hashPhrase("Hello, universe");
    const target = keyToLocation(hex);
    await open("/galaxy/7");
    await press("f");
    await click("Hello, universe");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(button("Trace route").disabled).toBe(false);
    });
    await click("Trace route");
    expect(panel()).toBeNull();
    expect(at()).toBe(resolveLocation("galaxy", target).path);
    expect(document.querySelector(".tour-context").textContent).toBe("Tracing “Hello, universe”");
    for (let i = 1; i < HIERARCHY_LEVELS.length; i++) await click("Next stop");
    expect(at()).toBe(resolveLocation(LAST, target).path);
    expect(resolveLocation(LAST, target).start).toBe(BigInt("0x" + hex));
  });

  it("throttles held arrow keys to stay under Safari's history limit while allowing rapid taps", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await open("/galaxy/0");
    const fireKey = (key, { repeat = false, timeStamp }) =>
      act(async () => {
        const event = new KeyboardEvent("keydown", { key, repeat, bubbles: true, cancelable: true });
        Object.defineProperty(event, "timeStamp", { value: timeStamp });
        document.body.dispatchEvent(event);
      });

    // Rapid distinct taps (30ms apart) all step.
    await fireKey("ArrowRight", { repeat: false, timeStamp: 1000 });
    await fireKey("ArrowRight", { repeat: false, timeStamp: 1030 });
    await fireKey("ArrowRight", { repeat: false, timeStamp: 1060 });
    expect(at()).toBe("/galaxy/3");

    // Held key repeating every 33ms for 10 seconds (~303 events) stays under 100 history updates.
    let t = 2000;
    await fireKey("ArrowRight", { repeat: false, timeStamp: t });
    for (let i = 1; i <= 300; i++) {
      t += 33;
      await fireKey("ArrowRight", { repeat: true, timeStamp: t });
    }
    const finalGalaxy = Number(at().split("/").at(-1));
    // Initial 3 + 1 press + at most 80 repeats in 9.9s (125ms interval -> 1 per 4*33ms=132ms -> 75 steps).
    expect(finalGalaxy).toBeGreaterThan(50);
    expect(finalGalaxy - 3).toBeLessThanOrEqual(85);

    // Pressing 'a' right after still starts auto-explore.
    await fireKey("a", { repeat: false, timeStamp: t + 10 });
    await wait(4000);
    expect(at().split("/").length).toBe(5);
  });

  it("stops a guided tour on browser back (popstate)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    await open("/galaxy/7");
    await press("t");
    expect(at()).toBe("/galaxy/0");
    await wait(5500);
    expect(at()).toBe("/galaxy/0/star/42");
    expect(button("End tour")).toBeTruthy();

    await act(async () => window.history.back());
    expect(at()).toBe("/galaxy/7");
    expect(button("End tour")).toBeUndefined();

    await wait(20000);
    expect(at()).toBe("/galaxy/7");
  });

  it("stops auto-explore on browser back and replaces history on subsequent steps", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const pushSpy = vi.spyOn(window.history, "pushState");
    const replaceSpy = vi.spyOn(window.history, "replaceState");

    await open("/galaxy/7");
    pushSpy.mockClear();
    replaceSpy.mockClear();

    await press("a");
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(replaceSpy).not.toHaveBeenCalled();
    expect(at().split("/").length).toBe(3);

    await wait(4000);
    expect(at().split("/").length).toBe(5);
    await wait(3500);
    expect(at().split("/").length).toBe(7);
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(replaceSpy).toHaveBeenCalledTimes(2);
    expect(document.querySelector(".auto-stop")).toBeTruthy();

    await act(async () => window.history.back());
    expect(at()).toBe("/galaxy/7");
    expect(document.querySelector(".auto-stop")).toBeNull();

    await wait(20000);
    expect(at()).toBe("/galaxy/7");
  });
});

describe("App shared tour links", () => {
  const ONES = "1".repeat(64);
  const EFFS = "f".repeat(64);
  const stop = (hex, level = "galaxy") => resolveLocation(level, keyToLocation(hex)).path;
  const context = () => document.querySelector(".tour-context")?.textContent ?? null;
  const tracing = (hex) => `Tracing ···${hex.slice(-8).toUpperCase()}`;

  // Chromium renders and runs effects between two popstate listeners; happy-dom does not,
  // so each listener gets its own act().
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    const wrapped = new Map();
    vi.spyOn(window, "addEventListener").mockImplementation((type, fn, options) => {
      if (type === "popstate") wrapped.set(fn, (event) => act(() => fn(event)));
      add(type, wrapped.get(fn) ?? fn, options);
    });
    vi.spyOn(window, "removeEventListener").mockImplementation((type, fn, options) =>
      remove(type, wrapped.get(fn) ?? fn, options),
    );
  });

  // What a same-document link or a history traversal does: change the URL, then fire popstate.
  const visit = async (url) => {
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
    await act(async () => {});
  };

  it("keeps a tour opened by a same-document link, then switches to a second one", async () => {
    await open("/");
    await visit("/galaxy/0#tour=" + ONES);
    expect(context()).toBe(tracing(ONES));
    expect(at()).toBe(stop(ONES));
    expect(window.location.hash).toBe("");
    await wait(5500);
    expect(at()).toBe(stop(ONES, "star"));

    await visit("/galaxy/0#tour=" + EFFS);
    expect(context()).toBe(tracing(EFFS));
    expect(at()).toBe(stop(EFFS));
    await wait(5500);
    expect(at()).toBe(stop(EFFS, "star"));
  });

  it("gives a second link's opening stop its full time", async () => {
    await open("/galaxy/0");
    await visit("/galaxy/0#tour=" + ONES);
    await wait(5000);
    expect(at()).toBe(stop(ONES));
    await visit("/galaxy/0#tour=" + EFFS);
    await wait(5400);
    expect(at()).toBe(stop(EFFS));
    await wait(100);
    expect(at()).toBe(stop(EFFS, "star"));
  });

  it.each(["/", "/no/such/page"])("starts a tour shared as %s#tour=", async (path) => {
    await open(path + "#tour=" + EFFS);
    expect(context()).toBe(tracing(EFFS));
    expect(at()).toBe(stop(EFFS));
  });

  it("closes an open modal when a tour link arrives", async () => {
    await open("/galaxy/0");
    await press("h");
    expect(panel()).toBe("Navigation history");
    await visit("/galaxy/0#tour=" + EFFS);
    expect(panel()).toBeNull();
    expect(context()).toBe(tracing(EFFS));
  });

  it("closes Auto-Explore when a tour link arrives", async () => {
    await open("/galaxy/0");
    await press("a");
    await visit("/galaxy/0#tour=" + EFFS);
    expect(document.querySelector(".auto-stop")).toBeNull();
    expect(context()).toBe(tracing(EFFS));
    await wait(5500);
    expect(at()).toBe(stop(EFFS, "star"));
  });

  it("stops a linked tour on Back, including when the path does not change", async () => {
    await open("/galaxy/7");
    await visit("/galaxy/0#tour=" + EFFS);
    await act(async () => window.history.back());
    expect(at()).toBe("/galaxy/7");
    expect(context()).toBeNull();

    await visit("/galaxy/7#tour=" + EFFS);
    await visit(stop(EFFS));
    expect(context()).toBeNull();
    await wait(20000);
    expect(at()).toBe(stop(EFFS));
  });
});
