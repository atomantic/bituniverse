// @vitest-environment happy-dom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ControlsOverlay from "./ControlsOverlay";
import { shortcuts } from "./Explorer";

describe("ControlsOverlay", () => {
  it("derives every tool row from the Explorer shortcut table", () => {
    const html = renderToStaticMarkup(<ControlsOverlay label="Controls" onClose={() => {}} />);
    for (const [key, [, label]] of Object.entries(shortcuts)) {
      expect(html).toContain(label);
      expect(html).toContain(`<kbd>${key.toUpperCase()}</kbd>`);
    }
    expect(html).toContain("<kbd>C</kbd>");
    expect(html).not.toContain("Show controls");
  });

  it("documents selection and galaxy-specific camera shortcuts", () => {
    const html = renderToStaticMarkup(<ControlsOverlay label="Controls" onClose={() => {}} />);
    expect(html).toContain("Enter selection<kbd>Click / Enter / Space</kbd>");
    expect(html).toContain("Focus galaxy core / reset<kbd>M / O</kbd>");
  });

  it("documents Guided Tour stepping keys", () => {
    const html = renderToStaticMarkup(<ControlsOverlay label="Controls" onClose={() => {}} />);
    expect(html).toContain("Step tour");
    expect(html).toContain("← → / N / P");
  });
});
