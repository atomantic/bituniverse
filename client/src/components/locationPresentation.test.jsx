import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Bookmarks from "./Bookmarks";
import NavigationHistory from "./NavigationHistory";
import { StaticRouter } from "../utils/router";

describe("deep location labels", () => {
  it("shows the deepest history label as the title and its parents below", () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/string/2">
        <NavigationHistory
          active
          onClose={() => {}}
          currentPath="/string/2"
          history={[
            {
              id: 1,
              path: "/string/2",
              view: "quark",
              label: "Xaremias › Star System 42 › Planet 3 › Bitcoin Key 00000002",
              timestamp: Date.now(),
            },
          ]}
        />
      </StaticRouter>
    );

    expect(html).toContain('<span class="list-title">Bitcoin Key 00000002</span>');
    expect(html).toContain('<span class="list-sub">Xaremias › Star System 42 › Planet 3</span>');
  });

  it("keeps a custom bookmark name and puts the deepest location first below it", () => {
    const originalLocalStorage = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: () => JSON.stringify([
        {
          id: "bookmark-1",
          path: "/string/2",
          view: "quark",
          label: "Xaremias › Star System 42 › Planet 3 › Bitcoin Key 00000002",
          name: "My key",
          timestamp: Date.now(),
        },
      ]),
      setItem: () => {},
    };

    try {
      const html = renderToStaticMarkup(
        <StaticRouter location="/string/2">
          <Bookmarks active onClose={() => {}} currentPath="/string/2" currentView="quark" />
        </StaticRouter>
      );
      expect(html).toContain('<span class="list-title">My key</span>');
      expect(html).toContain('<span class="list-sub">Bitcoin Key 00000002 › Xaremias › Star System 42 › Planet 3</span>');
    } finally {
      globalThis.localStorage = originalLocalStorage;
    }
  });
});
