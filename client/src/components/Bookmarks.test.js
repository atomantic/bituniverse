// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StaticRouter } from "../utils/router";
import Bookmarks from "./Bookmarks";
import { button, click, focus, press, setInput } from "./testUtils";

const STORAGE_KEY = "bituniverse_bookmarks";
const bookmark = (galaxy, id, name = null, timestamp = id) => ({
  id,
  path: `/galaxy/${galaxy}`,
  label: `Galaxy ${galaxy}`,
  name,
  timestamp,
});

function createMockStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key) => store.get(key) ?? null),
    setItem: vi.fn((key, value) => store.set(key, value)),
  };
}

let host;
let root;

async function renderPanel(galaxy = 0) {
  const path = `/galaxy/${galaxy}`;
  await act(async () => root.render(
    <StaticRouter location={path}>
      <Bookmarks label="Bookmarks" onClose={() => {}} currentPath={path} currentLabel={`Galaxy ${galaxy}`} />
    </StaticRouter>,
  ));
}

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
const rowNames = () => [...host.querySelectorAll(".list-title")].map((element) => element.textContent);
const kickerText = () => host.querySelector(".kicker").textContent;
const status = () => host.querySelector('[role="status"]');
const add = () => click("Bookmark this location");

function epochLabel() {
  const epoch = new Date(0);
  const month = epoch.toLocaleString("default", { month: "short" });
  const time = epoch.toLocaleTimeString("default", { hour: "2-digit", minute: "2-digit" });
  return `${month} ${epoch.getDate()}, ${time}`;
}

async function rename(oldName, newName) {
  await click(`Rename ${oldName}`);
  const input = host.querySelector(".inline-input");
  await setInput(input, newName);
  await press("Enter", input);
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  // Distinct IDs even when two saves occur in the same millisecond.
  let now = 1000;
  vi.spyOn(Date, "now").mockImplementation(() => (now += 1000));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Bookmarks persistence and multi-tab safety", () => {
  it("does not write to localStorage when opening the panel", async () => {
    const storage = createMockStorage({ [STORAGE_KEY]: "corrupt-json" });
    vi.stubGlobal("localStorage", storage);

    await renderPanel();

    expect(host.querySelector(".panel-lead").textContent).toContain("Bookmarks are saved in this browser only.");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("corrupt-json");
  });

  it("preserves a bookmark added by another tab when saving a new bookmark", async () => {
    await renderPanel(1);
    const fromOtherTab = bookmark(2, 1001);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([fromOtherTab]));

    await add();

    expect(stored().map((entry) => entry.path)).toEqual(["/galaxy/2", "/galaxy/1"]);
  });

  it("persists add, rename, and delete operations", async () => {
    await renderPanel(7);
    await add();
    expect(stored()).toEqual([expect.objectContaining({ path: "/galaxy/7", name: null })]);

    await rename("Galaxy 7", "Home Galaxy");
    expect(stored()).toEqual([expect.objectContaining({ path: "/galaxy/7", name: "Home Galaxy" })]);

    await click("Remove Home Galaxy");
    expect(stored()).toEqual([]);
    expect(rowNames()).toEqual([]);
  });

  it.each([
    [null, "Key 5"],
    ["Saved key", "Saved key"],
  ])("shows the removed deep bookmark's visible title with name %s", async (name, title) => {
    const label = "Galaxy 1 › Star 42 › Key 5";
    const entry = { ...bookmark(1, 100, name), label };
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry]));
    await renderPanel();

    await click(`Remove ${name || label}`);

    expect(status().querySelector(".bookmark-undo-name").textContent).toBe(title);
  });

  it("focuses Undo after each removal and returns focus to the restored bookmark", async () => {
    const initial = [
      bookmark(1, 100, "First", 1000),
      bookmark(2, 200, "Middle", 2000),
      bookmark(3, 300, "Last", 3000),
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    await renderPanel();
    expect(status()).toBeNull();

    await focus(button("Remove Middle"));
    await click("Remove Middle");
    expect(stored()).toEqual([initial[0], initial[2]]);
    expect(status().textContent).toContain("Removed Middle");
    expect(document.activeElement).toBe(button("Undo", status()));

    await focus(button("Remove First"));
    await click("Remove First");
    expect(status().textContent).toContain("Removed First");
    expect(status().textContent).not.toContain("Middle");
    expect(document.activeElement).toBe(button("Undo", status()));

    await click("Undo");
    expect(stored()).toEqual([initial[0], initial[2]]);
    expect(rowNames()).toEqual(["Last", "First"]);
    expect(status()).toBeNull();
    expect(document.activeElement).toBe(button("Remove First"));
  });

  it("preserves bookmarks from another tab when undoing a removal", async () => {
    const first = bookmark(1, 100);
    const last = bookmark(3, 300);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([first, last]));
    await renderPanel();
    await click("Remove Galaxy 1");

    const fromOtherTab = bookmark(2, 200);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([fromOtherTab, last]));
    await click("Undo");

    expect(stored()).toEqual([first, fromOtherTab, last]);
  });
});

describe("Bookmarks when storage is unavailable", () => {
  const quotaError = () => new DOMException("Quota exceeded", "QuotaExceededError");
  const accessError = () => new DOMException("Access denied", "SecurityError");

  describe("when writes fail", () => {
    it("keeps the bookmark after adding and then renaming it", async () => {
      const storage = createMockStorage();
      vi.stubGlobal("localStorage", storage);
      storage.setItem.mockImplementation(() => {
        throw quotaError();
      });

      await renderPanel(7);
      await add();

      await rename("Galaxy 7", "Home Galaxy");

      expect(rowNames()).toEqual(["Home Galaxy"]);
      expect(kickerText()).toContain("Storage unavailable");
      expect(host.querySelector(".panel-lead").textContent).toContain("will not be saved after you close this panel");
    });

    it("keeps both bookmarks when a second one is added at a different path", async () => {
      const storage = createMockStorage();
      vi.stubGlobal("localStorage", storage);
      storage.setItem.mockImplementation(() => {
        throw quotaError();
      });

      await renderPanel(1);
      await add();

      await renderPanel(2);
      await add();

      expect(rowNames()).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(kickerText()).toContain("Storage unavailable");
    });

    it("keeps every row after removing a bookmark and undoing it", async () => {
      const storage = createMockStorage();
      vi.stubGlobal("localStorage", storage);
      storage.setItem.mockImplementation(() => {
        throw quotaError();
      });

      await renderPanel(1);
      await add();
      await renderPanel(2);
      await add();

      await click("Remove Galaxy 2");

      expect(rowNames()).toEqual(["Galaxy 1"]);
      expect(kickerText()).toContain("Storage unavailable");

      await click("Undo");

      expect(rowNames()).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(kickerText()).toContain("Storage unavailable");
    });
  });

  describe("when reads fail", () => {
    it("keeps the bookmark after adding and then renaming it", async () => {
      const storage = createMockStorage({ [STORAGE_KEY]: "[]" });
      vi.stubGlobal("localStorage", storage);
      storage.getItem.mockImplementation(() => {
        throw accessError();
      });
      storage.setItem.mockImplementation(() => {
        throw accessError();
      });

      await renderPanel(7);
      expect(kickerText()).toContain("Storage unavailable");
      expect(host.querySelector(".panel-lead").textContent).toContain("will not be saved after you close this panel");

      await add();

      await rename("Galaxy 7", "Home Galaxy");

      expect(rowNames()).toEqual(["Home Galaxy"]);
      expect(kickerText()).toContain("Storage unavailable");
    });

    it("keeps both bookmarks and every row through add, delete, and undo", async () => {
      const storage = createMockStorage();
      vi.stubGlobal("localStorage", storage);
      storage.getItem.mockImplementation(() => {
        throw accessError();
      });
      storage.setItem.mockImplementation(() => {
        throw accessError();
      });

      await renderPanel(1);
      await add();
      await renderPanel(2);
      await add();

      expect(rowNames()).toEqual(["Galaxy 2", "Galaxy 1"]);
      await click("Remove Galaxy 2");

      expect(rowNames()).toEqual(["Galaxy 1"]);
      await click("Undo");

      expect(rowNames()).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(kickerText()).toContain("Storage unavailable");
    });

    it("merges with stored bookmarks when only the read at mount failed", async () => {
      const existing = bookmark(1, 100, null, 1000);
      const storage = createMockStorage({ [STORAGE_KEY]: JSON.stringify([existing]) });
      vi.stubGlobal("localStorage", storage);
      const failingGet = storage.getItem.mockImplementation(() => {
        throw accessError();
      });

      await renderPanel(2);
      expect(kickerText()).toContain("Storage unavailable");
      failingGet.mockReset();
      await add();

      expect(rowNames()).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(stored().map((bookmark) => bookmark.id)).toContain(100);
      expect(kickerText()).toContain("2 saved");
    });

    it("keeps the in-memory list when storage becomes unreadable after mount", async () => {
      const initial = [
        { id: 100, path: "/galaxy/1", view: "galaxy", label: "Galaxy 1", name: null, timestamp: 1000 },
      ];
      const storage = createMockStorage({ [STORAGE_KEY]: JSON.stringify(initial) });
      vi.stubGlobal("localStorage", storage);

      await renderPanel(0);
      expect(kickerText()).toContain("1 saved");

      storage.getItem.mockImplementation(() => {
        throw accessError();
      });
      storage.setItem.mockImplementation(() => {
        throw accessError();
      });

      await add();

      expect(rowNames()).toEqual(["Galaxy 0", "Galaxy 1"]);
      expect(kickerText()).toContain("Storage unavailable");
    });
  });

  it("clears Storage unavailable and resumes merging after a later save succeeds", async () => {
    const storage = createMockStorage();
    vi.stubGlobal("localStorage", storage);
    const failingSet = storage.setItem.mockImplementation(() => {
      throw quotaError();
    });

    await renderPanel(1);
    await add();
    expect(kickerText()).toContain("Storage unavailable");

    failingSet.mockReset();

    await renderPanel(2);
    await add();
    expect(kickerText()).toContain("2 saved");
    expect(kickerText()).not.toContain("Storage unavailable");
    expect(stored().map((bookmark) => bookmark.path)).toEqual(["/galaxy/1", "/galaxy/2"]);

    // Another tab writes while storage is healthy again; the next change should merge it in.
    const fromOtherTab = bookmark(9, 5000);
    const storedNow = stored();
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...storedNow, fromOtherTab]));

    await renderPanel(8);
    await add();

    expect(stored()).toContainEqual(fromOtherTab);
    expect(stored()).toHaveLength(4);
  });
});

describe("Bookmarks with malformed stored entries", () => {
  it("renders only valid entries from mixed corrupt storage and does not write on open", async () => {
    const valid = { id: 1, path: "/galaxy/3", label: "Galaxy 3", name: null, timestamp: 1000 };
    const raw = JSON.stringify([null, 42, {}, valid]);
    const storage = createMockStorage({ [STORAGE_KEY]: raw });
    vi.stubGlobal("localStorage", storage);

    await renderPanel();

    expect(rowNames()).toEqual(["Galaxy 3"]);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("drops entries with an invalid path, label, id or array shape, and coerces name and timestamp", async () => {
    const coerced = { id: 2, path: "/galaxy/4", label: "Galaxy 4", name: 5, timestamp: "soon" };
    const storage = createMockStorage({
      [STORAGE_KEY]: JSON.stringify([
        { id: 3, path: "galaxy/5", label: "Galaxy 5", name: null, timestamp: 1 },
        { id: 4, path: "/galaxy/6", name: null, timestamp: 1 },
        { id: null, path: "/galaxy/7", label: "Galaxy 7", name: null, timestamp: 1 },
        [{ id: 5, path: "/galaxy/8", label: "Galaxy 8" }],
        coerced,
      ]),
    });
    vi.stubGlobal("localStorage", storage);

    await renderPanel();

    expect(rowNames()).toEqual(["Galaxy 4"]);
    expect(document.querySelector(".list-meta").textContent).toBe(epochLabel());
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});
