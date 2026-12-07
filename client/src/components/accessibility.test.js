import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import BreadcrumbNav from "./BreadcrumbNav";
import ZoomDepthGauge from "./ZoomDepthGauge";
import KeyLookup from "./KeyLookup";
import Bookmarks from "./Bookmarks";
import ShareOverlay from "./ShareOverlay";
import BruteForceCalculator from "./BruteForceCalculator";
import NavigationHistory from "./NavigationHistory";
import ScaleComparison from "./ScaleComparison";

describe("Accessibility semantics", () => {
  const origWindow = globalThis.window;
  const origLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    globalThis.window = { location: { origin: "http://localhost:3218" } };
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  });

  afterEach(() => {
    globalThis.window = origWindow;
    globalThis.localStorage = origLocalStorage;
  });

  it("BreadcrumbNav renders nav landmark, native button ancestors, and aria-current page", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <BreadcrumbNav
          items={[
            { label: "Universe", path: "/" },
            { label: "Galaxy 0", path: "/galaxy/0" },
          ]}
        />
      </StaticRouter>
    );

    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toMatch(/<button[^>]*type="button"/);
    expect(html).toContain('aria-current="page"');
  });

  it("ZoomDepthGauge renders nav landmark, native buttons for jump targets, and aria-current step", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/galaxy/0">
        <ZoomDepthGauge view="galaxy" />
      </StaticRouter>
    );

    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Zoom depth"');
    expect(html).toContain('aria-current="step"');
    expect(html).toMatch(/<button[^>]*type="button"/);
  });

  it("Modal dialogs expose role=dialog, aria-modal=true, labelled headings, and native buttons", () => {
    const dialogs = [
      <KeyLookup active onClose={() => {}} />,
      <Bookmarks active onClose={() => {}} currentPath="/galaxy/0" currentView="galaxy" currentLabel="Galaxy 0" />,
      <ShareOverlay active onClose={() => {}} view="galaxy" />,
      <BruteForceCalculator active onClose={() => {}} />,
      <NavigationHistory active onClose={() => {}} history={[]} currentPath="/galaxy/0" />,
      <ScaleComparison active onClose={() => {}} view="galaxy" />,
    ];

    for (const el of dialogs) {
      const html = renderToStaticMarkup(<StaticRouter location="/galaxy/0">{el}</StaticRouter>);
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain("aria-labelledby=");
      expect(html).toMatch(/<button[^>]*type="button"/);
    }
  });
});
