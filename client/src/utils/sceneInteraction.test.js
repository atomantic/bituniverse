// @vitest-environment happy-dom
import React, { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DRAG_CLICK_THRESHOLD_PX,
  isDragEvent,
  isPointerInViewport,
  hasViewOrPointerChanged,
  useInstancedHoverColor,
} from "./sceneInteraction";
import { SceneCalloutBody } from "../components/3d/SceneCallout";

describe("sceneInteraction helpers", () => {
  it("classifies pointer drags past the pixel threshold while allowing taps and clicks", () => {
    expect(isDragEvent(null)).toBe(false);
    expect(isDragEvent({})).toBe(false);
    expect(isDragEvent({ delta: 0 })).toBe(false);
    expect(isDragEvent({ delta: DRAG_CLICK_THRESHOLD_PX })).toBe(false);
    expect(isDragEvent({ delta: DRAG_CLICK_THRESHOLD_PX + 0.5 })).toBe(true);
    expect(isDragEvent({ delta: 42 })).toBe(true);
    expect(isDragEvent({ delta: Number.NaN })).toBe(false);
    expect(isDragEvent({ delta: 4 }, 3)).toBe(true);
  });

  it("detects when normalized pointer coordinates lie inside the viewport", () => {
    expect(isPointerInViewport({ x: 0, y: 0 })).toBe(true);
    expect(isPointerInViewport({ x: -1, y: 1 })).toBe(true);
    expect(isPointerInViewport({ x: 9, y: 9 })).toBe(false);
    expect(isPointerInViewport({ x: 1.01, y: 0 })).toBe(false);
    expect(isPointerInViewport({ x: 0, y: -1.5 })).toBe(false);
    expect(isPointerInViewport({ x: Number.NaN, y: 0 })).toBe(false);
    expect(isPointerInViewport(null)).toBe(false);
  });

  it("detects pointer and camera movement for static hover-pick gating", () => {
    const pointer = { x: 0.25, y: -0.5 };
    const camera = {
      position: { x: 0, y: 10, z: 41 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 },
      zoom: 1,
    };

    expect(hasViewOrPointerChanged(null, pointer, camera)).toBe(true);
    expect(hasViewOrPointerChanged({ valid: false }, pointer, camera)).toBe(true);

    const snapshot = {
      valid: true,
      px: 0.25,
      py: -0.5,
      cx: 0,
      cy: 10,
      cz: 41,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      zoom: 1,
    };

    expect(hasViewOrPointerChanged(snapshot, pointer, camera)).toBe(false);
    expect(hasViewOrPointerChanged(snapshot, { x: 0.26, y: -0.5 }, camera)).toBe(true);
    expect(
      hasViewOrPointerChanged(snapshot, pointer, {
        ...camera,
        position: { x: 0.1, y: 10, z: 41 },
      })
    ).toBe(true);
    expect(
      hasViewOrPointerChanged(snapshot, pointer, {
        ...camera,
        quaternion: { x: 0.01, y: 0, z: 0, w: 1 },
      })
    ).toBe(true);
    expect(
      hasViewOrPointerChanged(snapshot, pointer, {
        ...camera,
        zoom: 1.28,
      })
    ).toBe(true);
  });

  it("renders unified frosted-glass SceneCallout markup with title, scale metadata, and action", () => {
    const html = renderToStaticMarkup(
      <SceneCalloutBody
        title="Region #19"
        subtitle="26°N 103°E · ~10⁵⁴ keys"
        action="Click to enter"
      />
    );

    expect(html).toContain('class="scene-callout"');
    expect(html).toContain('class="scene-callout-title"');
    expect(html).toContain("Region #19");
    expect(html).toContain("~10⁵⁴ keys");
    expect(html).toContain('class="scene-callout-action"');
    expect(html).toContain("Click to enter");

    const infoOnly = renderToStaticMarkup(
      <SceneCalloutBody
        title="Host Star"
        subtitle="Select an orbiting planet to descend"
        accent="#ffaa44"
      />
    );
    expect(infoOnly).toContain("Host Star");
    expect(infoOnly).toContain("background:#ffaa44");
    expect(infoOnly).not.toContain("scene-callout-action");
  });
});

describe("useInstancedHoverColor", () => {
  const HIGHLIGHT = "#7df7ff";
  let root;

  function HoverHost({ meshRef, hoveredIdx, getBaseColor, deps }) {
    useInstancedHoverColor(meshRef, hoveredIdx, getBaseColor, HIGHLIGHT, deps);
    return null;
  }

  function makeMesh({ withInstanceColor = true } = {}) {
    return {
      instanceColor: withInstanceColor ? { needsUpdate: false } : null,
      setColorAt: vi.fn(),
    };
  }

  function mount(mesh) {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    root = createRoot(document.createElement("div"));
    const meshRef = { current: mesh };
    const render = (props) =>
      act(async () => {
        root.render(createElement(HoverHost, { meshRef, ...props }));
      });
    return { meshRef, render };
  }

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const colors = () => [
    new THREE.Color("#ff0000"),
    new THREE.Color("#00ff00"),
    new THREE.Color("#0000ff"),
  ];
  const getBaseFrom = (list) => (idx) => list[idx] ?? null;
  const lastCall = (mesh) => mesh.setColorAt.mock.calls.at(-1);

  it("highlights the hovered instance with the highlight color and flags the buffer dirty", async () => {
    const items = colors();
    const mesh = makeMesh();
    const { render } = mount(mesh);

    await render({ hoveredIdx: 1, getBaseColor: getBaseFrom(items), deps: [items] });

    expect(mesh.setColorAt).toHaveBeenCalledTimes(1);
    const [idx, color] = lastCall(mesh);
    expect(idx).toBe(1);
    expect(color).toBeInstanceOf(THREE.Color);
    expect(color.getHexString()).toBe("7df7ff");
    expect(mesh.instanceColor.needsUpdate).toBe(true);
  });

  it("restores the previously hovered instance to its base color when hover moves", async () => {
    const items = colors();
    const mesh = makeMesh();
    const { render } = mount(mesh);

    await render({ hoveredIdx: 1, getBaseColor: getBaseFrom(items), deps: [items] });
    await render({ hoveredIdx: 2, getBaseColor: getBaseFrom(items), deps: [items] });

    expect(mesh.setColorAt.mock.calls.map(([i]) => i)).toEqual([1, 1, 2]);
    expect(mesh.setColorAt.mock.calls[1][1]).toBe(items[1]);
    expect(mesh.setColorAt.mock.calls[2][1].getHexString()).toBe("7df7ff");
  });

  it("restores the base color on unhover without highlighting anything", async () => {
    const items = colors();
    const mesh = makeMesh();
    const { render } = mount(mesh);

    await render({ hoveredIdx: 0, getBaseColor: getBaseFrom(items), deps: [items] });
    mesh.setColorAt.mockClear();
    await render({ hoveredIdx: null, getBaseColor: getBaseFrom(items), deps: [items] });

    expect(mesh.setColorAt).toHaveBeenCalledTimes(1);
    expect(mesh.setColorAt.mock.calls[0][0]).toBe(0);
    expect(mesh.setColorAt.mock.calls[0][1]).toBe(items[0]);
  });

  it("restores the current base color when it changes between hovers (KeyView active string)", async () => {
    const items = colors();
    const mesh = makeMesh();
    const { render } = mount(mesh);
    const gold = new THREE.Color("#ffd166");
    const baseFor = (active) => (idx) => {
      if (!items[idx]) return null;
      return idx === active ? gold : items[idx];
    };

    // Index 0 is the active string: while hovered away from it, it restores to gold
    await render({ hoveredIdx: 1, getBaseColor: baseFor(0), deps: [items, 0] });
    await render({ hoveredIdx: 2, getBaseColor: baseFor(0), deps: [items, 0] });
    const restoreOf1 = mesh.setColorAt.mock.calls.filter(([i]) => i === 1)[1];
    expect(restoreOf1[1]).toBe(items[1]);

    // Active string becomes 1 while hovering 1: the effect re-runs through deps
    await render({ hoveredIdx: 1, getBaseColor: baseFor(1), deps: [items, 1] });

    // Hover moves off index 1, which is now active, so it restores to gold
    mesh.setColorAt.mockClear();
    await render({ hoveredIdx: 0, getBaseColor: baseFor(1), deps: [items, 1] });
    const restored1 = mesh.setColorAt.mock.calls.find(([i]) => i === 1);
    expect(restored1[1]).toBe(gold);
  });

  it("does not re-run when only the getBaseColor callback identity changes", async () => {
    const items = colors();
    const mesh = makeMesh();
    const { render } = mount(mesh);

    await render({ hoveredIdx: 1, getBaseColor: (i) => items[i], deps: [items] });
    expect(mesh.setColorAt).toHaveBeenCalledTimes(1);

    // Fresh inline arrow, same hovered index and deps: effect must not fire again
    await render({ hoveredIdx: 1, getBaseColor: (i) => items[i], deps: [items] });
    await render({ hoveredIdx: 1, getBaseColor: (i) => items[i], deps: [items] });
    expect(mesh.setColorAt).toHaveBeenCalledTimes(1);
  });

  it("re-runs when the item data changes", async () => {
    const items = colors();
    const mesh = makeMesh();
    const { render } = mount(mesh);

    await render({ hoveredIdx: 1, getBaseColor: getBaseFrom(items), deps: [items] });
    const next = colors();
    await render({ hoveredIdx: 1, getBaseColor: getBaseFrom(next), deps: [next] });
    expect(mesh.setColorAt).toHaveBeenCalledTimes(2);
  });

  it("skips all writes when the mesh has no instanceColor, then restores once it appears", async () => {
    const items = colors();
    const mesh = makeMesh({ withInstanceColor: false });
    const { render } = mount(mesh);

    await render({ hoveredIdx: 1, getBaseColor: getBaseFrom(items), deps: [items] });
    await render({ hoveredIdx: 2, getBaseColor: getBaseFrom(items), deps: [items] });
    expect(mesh.setColorAt).not.toHaveBeenCalled();

    mesh.instanceColor = { needsUpdate: false };
    await render({ hoveredIdx: 0, getBaseColor: getBaseFrom(items), deps: [items] });
    // Hover moved from 2 to 0 while the mesh is ready: 2 restores, 0 highlights
    expect(mesh.setColorAt.mock.calls[0][0]).toBe(2);
    expect(mesh.setColorAt.mock.calls[0][1]).toBe(items[2]);
    expect(mesh.setColorAt.mock.calls[1][0]).toBe(0);
  });

  it("does not highlight an index that has no item", async () => {
    const items = colors();
    const mesh = makeMesh();
    const { render } = mount(mesh);

    await render({ hoveredIdx: 9, getBaseColor: getBaseFrom(items), deps: [items] });

    expect(mesh.setColorAt).not.toHaveBeenCalled();
    expect(mesh.instanceColor.needsUpdate).toBe(true);
  });
});
