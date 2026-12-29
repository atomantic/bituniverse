// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Bookmarks from "./Bookmarks";
import { StaticRouter } from "../utils/router";

const STORAGE_KEY = "bituniverse_bookmarks";

function createStorage(initial) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    getItem: vi.fn((key) => (store.has(key) ? store.get(key) : null)),
    setItem: vi.fn((key, value) => {
      store.set(key, String(value));
    }),
    removeItem: vi.fn((key) => {
      store.delete(key);
    }),
  };
}

describe("Bookmarks panel with malformed localStorage entries", () => {
  let host;
  let root;
  let storage;

  const mount = () => {
    act(() => {
      root.render(
        <StaticRouter location="/galaxy/0">
          <Bookmarks label="Bookmarks" onClose={() => {}} currentPath="/galaxy/0" currentLabel="Galaxy 0" />
        </StaticRouter>,
      );
    });
  };
  const rowTitles = () => Array.from(host.querySelectorAll(".list-row .list-title")).map((el) => el.textContent);

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    storage = createStorage({
      [STORAGE_KEY]: JSON.stringify([
        null,
        42,
        {},
        { id: 1, path: "/galaxy/3", label: "Galaxy 3", name: null, timestamp: 1000 },
        { id: 2, path: "/galaxy/4", label: "Galaxy 4", name: "Home", timestamp: 2000 },
      ]),
    });
    vi.stubGlobal("localStorage", storage);
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it("opens without throwing, lists only the valid entries, and does not write to localStorage", () => {
    expect(() => mount()).not.toThrow();

    expect(rowTitles()).toEqual(["Home", "Galaxy 3"]);
    expect(host.querySelector(".kicker").textContent).toContain("2 saved");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.store.get(STORAGE_KEY)).toBe(JSON.stringify([
      null,
      42,
      {},
      { id: 1, path: "/galaxy/3", label: "Galaxy 3", name: null, timestamp: 1000 },
      { id: 2, path: "/galaxy/4", label: "Galaxy 4", name: "Home", timestamp: 2000 },
    ]));
  });

  it("still removes a valid entry and persists the change", () => {
    mount();

    const remove = host.querySelector('button[aria-label="Remove Home"]');
    expect(remove).not.toBeNull();
    act(() => remove.click());

    expect(rowTitles()).toEqual(["Galaxy 3"]);
    expect(JSON.parse(storage.store.get(STORAGE_KEY)).map((b) => b.id)).toEqual([1]);
  });
});
