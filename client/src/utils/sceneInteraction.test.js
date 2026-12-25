import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DRAG_CLICK_THRESHOLD_PX,
  isDragEvent,
  isPointerInViewport,
  hasViewOrPointerChanged,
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
