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

  it("hides row actions and date while renaming, then saves and restores focus on Enter", () => {
    mount();

    const rename = host.querySelector('button[aria-label="Rename Home"]');
    act(() => rename.click());

    const row = host.querySelector(".inline-input").closest(".list-row");
    const input = row.querySelector(".inline-input");
    expect(row.querySelector(".list-actions")).toBeNull();
    expect(row.querySelector(".list-meta")).toBeNull();
    expect(document.activeElement).toBe(input);

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "New Home");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    expect(row.querySelector(".list-title").textContent).toBe("New Home");
    expect(document.activeElement).toBe(row.querySelector('button[aria-label="Rename New Home"]'));
  });

  it("cancels a rename and restores focus to Rename on Escape", () => {
    mount();

    const rename = host.querySelector('button[aria-label="Rename Home"]');
    act(() => rename.click());
    const row = host.querySelector(".inline-input").closest(".list-row");
    const input = row.querySelector(".inline-input");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Discard this");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(row.querySelector(".list-title").textContent).toBe("Home");
    expect(document.activeElement).toBe(row.querySelector('button[aria-label="Rename Home"]'));
  });
});

describe("Bookmarks panel across tabs", () => {
  let host;
  let root;
  let storage;

  const entry = (id, path, label, name = null) => ({ id, path, label, name, timestamp: id * 1000 });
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
  const addButton = () => host.querySelector(".bookmark-add");
  const undoBanner = () => host.querySelector(".bookmark-undo");
  const click = (selector) => act(() => host.querySelector(selector).click());
  const clickByLabel = (label) => click(`button[aria-label="${label}"]`);
  const stored = () => JSON.parse(storage.store.get(STORAGE_KEY));
  // Simulates another tab writing storage: the browser fires "storage" only in other tabs.
  const otherTabWrites = (list, key = STORAGE_KEY) => {
    if (list === null) storage.store.delete(STORAGE_KEY);
    else storage.store.set(STORAGE_KEY, JSON.stringify(list));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key }));
    });
  };
  // Writes storage without dispatching an event, to exercise a stale in-memory list.
  const silentlyWrite = (list) => storage.store.set(STORAGE_KEY, JSON.stringify(list));

  const initialList = () => [entry(1, "/galaxy/3", "Galaxy 3"), entry(2, "/galaxy/4", "Galaxy 4", "Home")];

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    storage = createStorage({ [STORAGE_KEY]: JSON.stringify(initialList()) });
    vi.stubGlobal("localStorage", storage);
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it("updates rows and the current-location state when another tab changes the list", () => {
    mount();
    expect(addButton().textContent).toContain("Bookmark this location");

    otherTabWrites([...initialList(), entry(3, "/galaxy/0", "Galaxy 0")]);
    expect(rowTitles()).toContain("Galaxy 0");
    expect(addButton().getAttribute("aria-disabled")).toBe("true");
    expect(addButton().textContent).toContain("Current location bookmarked");

    otherTabWrites([initialList()[0]]);
    expect(rowTitles()).toEqual(["Galaxy 3"]);
    expect(addButton().textContent).toContain("Bookmark this location");
  });

  it("treats a storage event with a null key as a cleared store", () => {
    mount();
    storage.store.delete(STORAGE_KEY);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(rowTitles()).toEqual([]);
    expect(host.querySelector(".list-empty")).not.toBeNull();
  });

  it("ignores storage events for other keys", () => {
    mount();
    otherTabWrites([], "some_other_key");
    expect(rowTitles()).toEqual(["Home", "Galaxy 3"]);
  });

  it("does not write to localStorage when reacting to a storage event", () => {
    mount();
    otherTabWrites([initialList()[1]]);
    otherTabWrites(null);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("removes the listener on unmount", () => {
    mount();
    storage.getItem.mockClear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    });
    expect(storage.getItem).toHaveBeenCalledWith(STORAGE_KEY);

    act(() => root.unmount());
    root = createRoot(host);
    storage.getItem.mockClear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    });
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("keeps unsaved in-memory bookmarks when a storage event arrives after a failed save", () => {
    mount();
    storage.setItem.mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    click(".bookmark-add");
    expect(rowTitles()).toContain("Galaxy 0");

    otherTabWrites([]);
    expect(rowTitles()).toContain("Galaxy 0");
    expect(host.querySelector(".kicker").textContent).toContain("Storage unavailable");
  });

  it("Undo restores another tab's rename instead of the stale pre-rename entry", () => {
    mount();
    // Another tab renames "Home" but this tab's panel has not received the event yet.
    silentlyWrite([initialList()[0], entry(2, "/galaxy/4", "Galaxy 4", "Classroom Demo")]);

    clickByLabel("Remove Home");
    click(".bookmark-undo .chip");

    expect(stored().find((b) => b.id === 2).name).toBe("Classroom Demo");
  });

  it("Remove on a row another tab already deleted refreshes the list without offering Undo", () => {
    mount();
    silentlyWrite([initialList()[0]]);

    clickByLabel("Remove Home");

    expect(undoBanner()).toBeNull();
    expect(rowTitles()).toEqual(["Galaxy 3"]);
    expect(stored().map((b) => b.id)).toEqual([1]);
  });

  it("keeps an earlier pending Undo when Remove targets an entry another tab already deleted", () => {
    mount();
    clickByLabel("Remove Home");
    silentlyWrite([]);

    clickByLabel("Remove Galaxy 3");

    expect(undoBanner().textContent).toContain("Home");
    click(".bookmark-undo .chip");
    expect(stored().map((b) => b.id)).toEqual([2]);
  });

  it("drops the Undo offer when another tab restores the removed entry", () => {
    mount();
    clickByLabel("Remove Home");
    expect(undoBanner()).not.toBeNull();

    otherTabWrites(initialList());

    expect(undoBanner()).toBeNull();
    expect(rowTitles()).toEqual(["Home", "Galaxy 3"]);
  });
});
