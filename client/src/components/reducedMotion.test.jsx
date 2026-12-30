// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import NavigationHistory from "./NavigationHistory";
import ScaleComparison from "./ScaleComparison";
import { StaticRouter } from "../utils/router";

let root;
let host;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

function mockReducedMotion(reduce) {
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches: reduce && query === "(prefers-reduced-motion: reduce)",
    media: query,
  }));
}

const historyEntries = [
  { path: "/galaxy/1", id: 1, view: "galaxy", label: "Galaxy A", timestamp: Date.now() },
  { path: "/galaxy/2", id: 2, view: "galaxy", label: "Galaxy B", timestamp: Date.now() },
];

describe("reduced motion scroll behavior", () => {
  it.each([
    [true, "instant"],
    [false, "smooth"],
  ])("NavigationHistory scrolls to the current entry with behavior %s -> %s", async (reduce, behavior) => {
    mockReducedMotion(reduce);
    await act(async () =>
      root.render(
        <StaticRouter location="/galaxy/2">
          <NavigationHistory label="History" onClose={() => {}} history={historyEntries} currentPath="/galaxy/2" />
        </StaticRouter>
      )
    );
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior })
    );
  });

  it.each([
    [true, "instant"],
    [false, "smooth"],
  ])("ScaleComparison scrolls the selected level with behavior %s -> %s", async (reduce, behavior) => {
    mockReducedMotion(reduce);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(332);
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(1004);
    const scroll = vi.spyOn(Element.prototype, "scrollTo");
    await act(async () =>
      root.render(<ScaleComparison label="Compare" onClose={() => {}} view="galaxy" onSelectLevel={() => {}} />)
    );
    expect(scroll).toHaveBeenCalledWith(
      expect.objectContaining({ behavior })
    );
  });
});
