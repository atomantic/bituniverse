// @vitest-environment happy-dom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CanvasErrorBoundary from "./CanvasErrorBoundary";
import { cleanup, mount, setup } from "./testUtils";

function ThrowingScene() {
  throw new Error("WebGL unavailable");
}

beforeEach(setup);
afterEach(cleanup);

describe("CanvasErrorBoundary", () => {
  it("renders healthy children without showing the fallback", async () => {
    await mount(<CanvasErrorBoundary><canvas aria-label="3D view" /></CanvasErrorBoundary>);

    expect(document.querySelector('canvas[aria-label="3D view"]')).not.toBeNull();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("replaces a failed scene with an accessible WebGL startup message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await mount(<CanvasErrorBoundary><ThrowingScene /></CanvasErrorBoundary>);

    const alert = document.querySelector('.webgl-error[role="alert"]');
    expect(alert?.textContent).toContain(
      "The 3D view could not start. Check that hardware acceleration is turned on in your browser, then reload. The other tools still work.",
    );
  });
});
