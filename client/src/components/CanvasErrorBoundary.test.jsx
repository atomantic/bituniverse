import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CanvasErrorBoundary from "./CanvasErrorBoundary";

describe("CanvasErrorBoundary", () => {
  it("replaces a failed scene with an accessible WebGL startup message", () => {
    const state = CanvasErrorBoundary.getDerivedStateFromError(new Error("WebGL unavailable"));
    const boundary = new CanvasErrorBoundary({ children: <canvas /> });
    boundary.state = state;

    const html = renderToStaticMarkup(boundary.render());
    expect(html).toContain('class="webgl-error" role="alert"');
    expect(html).toContain(
      "The 3D view could not start. Check that hardware acceleration is turned on in your browser, then reload. The other tools still work.",
    );
  });
});
