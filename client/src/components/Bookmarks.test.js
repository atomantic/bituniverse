import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

function createHookHarness() {
  let states = [];
  let refs = [];
  let effects = [];
  let stateIdx = 0;
  let refIdx = 0;
  let effectIdx = 0;
  let currentComponent = null;
  let currentProps = null;
  let lastTree = null;

  const depsChanged = (prev, next) => {
    if (!prev || !next) return true;
    if (prev.length !== next.length) return true;
    return next.some((dep, i) => !Object.is(dep, prev[i]));
  };

  const hooks = {
    useState(initial) {
      const idx = stateIdx++;
      if (!(idx in states)) {
        states[idx] = typeof initial === "function" ? initial() : initial;
      }
      const setState = (updater) => {
        const next = typeof updater === "function" ? updater(states[idx]) : updater;
        if (!Object.is(next, states[idx])) {
          states[idx] = next;
        }
      };
      return [states[idx], setState];
    },
    useRef(initial) {
      const idx = refIdx++;
      if (!(idx in refs)) {
        refs[idx] = { current: initial };
      }
      return refs[idx];
    },
    useCallback(fn) {
      return fn;
    },
    useEffect(fn, deps) {
      const idx = effectIdx++;
      const prev = effects[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        effects[idx] = { deps, pending: fn };
      }
    },
    useContext(ctx) {
      return ctx._currentValue;
    },
  };

  function render(Component = currentComponent, props = currentProps) {
    currentComponent = Component;
    currentProps = props;
    stateIdx = 0;
    refIdx = 0;
    effectIdx = 0;
    lastTree = Component(props);
    for (const entry of effects) {
      if (entry?.pending) {
        const fn = entry.pending;
        entry.pending = null;
        fn();
      }
    }
    return lastTree;
  }

  function reset() {
    states = [];
    refs = [];
    effects = [];
    stateIdx = 0;
    refIdx = 0;
    effectIdx = 0;
    currentComponent = null;
    currentProps = null;
    lastTree = null;
  }

  return { hooks, render, reset };
}

const harness = createHookHarness();

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal();
  const patched = {
    ...actual,
    useState: (...args) => harness.hooks.useState(...args),
    useRef: (...args) => harness.hooks.useRef(...args),
    useCallback: (...args) => harness.hooks.useCallback(...args),
    useEffect: (...args) => harness.hooks.useEffect(...args),
    useContext: (...args) => harness.hooks.useContext(...args),
  };
  return { ...patched, default: patched };
});

const { default: Bookmarks } = await import("./Bookmarks");

function findElements(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props?.children) findElements(node.props.children, predicate, out);
  return out;
}

function createMockStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const getItem = vi.fn((key) => (store.has(key) ? store.get(key) : null));
  const setItem = vi.fn((key, value) => {
    store.set(key, String(value));
  });
  const removeItem = vi.fn((key) => {
    store.delete(key);
  });
  return { store, getItem, setItem, removeItem };
}

describe("Bookmarks persistence and multi-tab safety", () => {
  const origLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    harness.reset();
  });

  afterEach(() => {
    globalThis.localStorage = origLocalStorage;
  });

  it("does not write to localStorage when opening the panel", () => {
    const storage = createMockStorage({ bituniverse_bookmarks: "corrupt-json" });
    globalThis.localStorage = storage;

    harness.render(Bookmarks, {
      onClose: () => {},
      currentPath: "/galaxy/0",
      currentLabel: "Galaxy 0",
    });

    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.store.get("bituniverse_bookmarks")).toBe("corrupt-json");
  });

  it("preserves a bookmark added by another tab when saving a new bookmark", () => {
    const storage = createMockStorage();
    globalThis.localStorage = storage;

    const tree = harness.render(Bookmarks, {
      onClose: () => {},
      currentPath: "/galaxy/1",
      currentLabel: "Galaxy 1",
    });

    // Simulate another tab saving a bookmark while this panel is open.
    const fromOtherTab = {
      id: 1001,
      path: "/galaxy/2",
      view: "galaxy",
      label: "Galaxy 2",
      name: null,
      timestamp: 1001,
    };
    storage.store.set("bituniverse_bookmarks", JSON.stringify([fromOtherTab]));

    const [addBtn] = findElements(tree, (el) => el.type === "button" && el.props?.className?.includes("bookmark-add"));
    addBtn.props.onClick();

    const saved = JSON.parse(storage.store.get("bituniverse_bookmarks"));
    expect(saved).toHaveLength(2);
    expect(saved.map((b) => b.path)).toEqual(["/galaxy/2", "/galaxy/1"]);
  });

  it("persists add, rename, and delete operations", () => {
    const storage = createMockStorage();
    globalThis.localStorage = storage;

    const props = {
      onClose: () => {},
      currentPath: "/galaxy/7",
      currentLabel: "Galaxy 7",
    };

    let tree = harness.render(Bookmarks, props);
    const [addBtn] = findElements(tree, (el) => el.type === "button" && el.props?.className?.includes("bookmark-add"));
    addBtn.props.onClick();

    let saved = JSON.parse(storage.store.get("bituniverse_bookmarks"));
    expect(saved).toHaveLength(1);
    expect(saved[0].path).toBe("/galaxy/7");
    const addedId = saved[0].id;

    tree = harness.render(Bookmarks, props);
    const [entry] = findElements(tree, (el) => typeof el.type === "function" && el.props?.bookmark?.id === addedId);
    entry.props.onRename(addedId, "Home Galaxy");

    saved = JSON.parse(storage.store.get("bituniverse_bookmarks"));
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe("Home Galaxy");

    tree = harness.render(Bookmarks, props);
    const [renamedEntry] = findElements(
      tree,
      (el) => typeof el.type === "function" && el.props?.bookmark?.id === addedId,
    );
    renamedEntry.props.onDelete(addedId);

    saved = JSON.parse(storage.store.get("bituniverse_bookmarks"));
    expect(saved).toEqual([]);
  });

  it("offers Undo in a status row after removal and restores the bookmark in its original id-sorted position", () => {
    const initial = [
      { id: 100, path: "/galaxy/1", view: "galaxy", label: "Galaxy 1", name: "First", timestamp: 1000 },
      { id: 200, path: "/galaxy/2", view: "galaxy", label: "Galaxy 2", name: "Middle", timestamp: 2000 },
      { id: 300, path: "/galaxy/3", view: "galaxy", label: "Galaxy 3", name: "Last", timestamp: 3000 },
    ];
    const storage = createMockStorage({ bituniverse_bookmarks: JSON.stringify(initial) });
    globalThis.localStorage = storage;

    const props = {
      onClose: () => {},
      currentPath: "/galaxy/0",
      currentLabel: "Galaxy 0",
    };

    let tree = harness.render(Bookmarks, props);
    expect(findElements(tree, (el) => el.props?.role === "status")).toHaveLength(0);

    const [middleEntry] = findElements(
      tree,
      (el) => typeof el.type === "function" && el.props?.bookmark?.id === 200,
    );
    middleEntry.props.onDelete(200);

    expect(JSON.parse(storage.store.get("bituniverse_bookmarks")).map((b) => b.id)).toEqual([100, 300]);

    tree = harness.render(Bookmarks, props);
    const [statusRow] = findElements(tree, (el) => el.props?.role === "status");
    expect(statusRow).toBeDefined();
    expect(JSON.stringify(statusRow)).toContain("Removed");
    expect(JSON.stringify(statusRow)).toContain("Middle");

    const [undoBtn] = findElements(statusRow, (el) => el.type === "button" && el.props?.className === "chip");
    expect(undoBtn).toBeDefined();
    const undoFocus = vi.fn();
    const undoRefObj = undoBtn.ref ?? undoBtn.props?.ref;
    expect(undoRefObj).toBeTruthy();
    undoRefObj.current = { focus: undoFocus };

    // Removing a second bookmark replaces the Undo target with the newly removed one and focuses Undo.
    const [firstEntry] = findElements(
      tree,
      (el) => typeof el.type === "function" && el.props?.bookmark?.id === 100,
    );
    firstEntry.props.onDelete(100);

    tree = harness.render(Bookmarks, props);
    const [updatedStatus] = findElements(tree, (el) => el.props?.role === "status");
    expect(JSON.stringify(updatedStatus)).toContain("First");
    expect(JSON.stringify(updatedStatus)).not.toContain("Middle");
    expect(undoFocus).toHaveBeenCalledTimes(1);

    // Undo restores the bookmark with its name, timestamp, and id-sorted position, and clears the status row.
    const [secondUndoBtn] = findElements(updatedStatus, (el) => el.type === "button" && el.props?.className === "chip");
    secondUndoBtn.props.onClick();

    const saved = JSON.parse(storage.store.get("bituniverse_bookmarks"));
    expect(saved).toEqual([
      { id: 100, path: "/galaxy/1", view: "galaxy", label: "Galaxy 1", name: "First", timestamp: 1000 },
      { id: 300, path: "/galaxy/3", view: "galaxy", label: "Galaxy 3", name: "Last", timestamp: 3000 },
    ]);

    tree = harness.render(Bookmarks, props);
    expect(findElements(tree, (el) => el.props?.role === "status")).toHaveLength(0);
    const renderedIds = findElements(tree, (el) => typeof el.type === "function" && el.props?.bookmark).map(
      (el) => el.props.bookmark.id,
    );
    // Displayed newest first (300, then restored 100).
    expect(renderedIds).toEqual([300, 100]);
  });

  it("preserves bookmarks from another tab when undoing a removal", () => {
    const initial = [
      { id: 100, path: "/galaxy/1", view: "galaxy", label: "Galaxy 1", name: null, timestamp: 1000 },
      { id: 300, path: "/galaxy/3", view: "galaxy", label: "Galaxy 3", name: null, timestamp: 3000 },
    ];
    const storage = createMockStorage({ bituniverse_bookmarks: JSON.stringify(initial) });
    globalThis.localStorage = storage;

    const props = {
      onClose: () => {},
      currentPath: "/galaxy/0",
      currentLabel: "Galaxy 0",
    };

    let tree = harness.render(Bookmarks, props);
    const [firstEntry] = findElements(
      tree,
      (el) => typeof el.type === "function" && el.props?.bookmark?.id === 100,
    );
    firstEntry.props.onDelete(100);

    // Another tab adds a bookmark while the Undo row is visible.
    const fromOtherTab = { id: 200, path: "/galaxy/2", view: "galaxy", label: "Galaxy 2", name: null, timestamp: 2000 };
    storage.store.set(
      "bituniverse_bookmarks",
      JSON.stringify([fromOtherTab, initial[1]]),
    );

    tree = harness.render(Bookmarks, props);
    const [undoBtn] = findElements(tree, (el) => el.type === "button" && el.props?.className === "chip");
    undoBtn.props.onClick();

    const saved = JSON.parse(storage.store.get("bituniverse_bookmarks"));
    expect(saved.map((b) => b.id)).toEqual([100, 200, 300]);
  });
});

describe("Bookmarks when storage is unavailable", () => {
  const origLocalStorage = globalThis.localStorage;
  const quotaError = () => new DOMException("Quota exceeded", "QuotaExceededError");
  const accessError = () => new DOMException("Access denied", "SecurityError");

  const createStorage = (initial = {}) => {
    const store = new Map(Object.entries(initial));
    return {
      store,
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        store.set(key, String(value));
      },
      removeItem: (key) => {
        store.delete(key);
      },
    };
  };

  const panelProps = (currentPath) => ({
    onClose: () => {},
    currentPath,
    currentLabel: `Galaxy ${currentPath.split("/").pop()}`,
  });
  const rowEntries = (tree) => findElements(tree, (el) => typeof el.type === "function" && el.props?.bookmark);
  const rowNames = (tree) => rowEntries(tree).map((el) => el.props.bookmark.name || el.props.bookmark.label);
  const kickerText = (tree) => JSON.stringify(findElements(tree, (el) => el.props?.className === "kicker"));
  const addButton = (tree) =>
    findElements(tree, (el) => el.type === "button" && el.props?.className?.includes("bookmark-add"))[0];
  const undoButton = (tree) => findElements(tree, (el) => el.type === "button" && el.props?.className === "chip")[0];
  const storedIds = (storage) => JSON.parse(storage.store.get("bituniverse_bookmarks")).map((b) => b.id);

  beforeEach(() => {
    harness.reset();
    // Bookmark ids come from Date.now(), so give each call a distinct value.
    let now = 1000;
    vi.spyOn(Date, "now").mockImplementation(() => (now += 1000));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    globalThis.localStorage = origLocalStorage;
  });

  describe("when writes fail", () => {
    it("keeps the bookmark after adding and then renaming it", () => {
      const storage = createStorage();
      globalThis.localStorage = storage;
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw quotaError();
      });

      let tree = harness.render(Bookmarks, panelProps("/galaxy/7"));
      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/7"));
      rowEntries(tree)[0].props.onRename(rowEntries(tree)[0].props.bookmark.id, "Home Galaxy");

      tree = harness.render(Bookmarks, panelProps("/galaxy/7"));
      expect(rowNames(tree)).toEqual(["Home Galaxy"]);
      expect(kickerText(tree)).toContain("Storage unavailable");
    });

    it("keeps both bookmarks when a second one is added at a different path", () => {
      const storage = createStorage();
      globalThis.localStorage = storage;
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw quotaError();
      });

      let tree = harness.render(Bookmarks, panelProps("/galaxy/1"));
      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(rowNames(tree)).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(kickerText(tree)).toContain("Storage unavailable");
    });

    it("keeps every row after removing a bookmark and undoing it", () => {
      const storage = createStorage();
      globalThis.localStorage = storage;
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw quotaError();
      });

      let tree = harness.render(Bookmarks, panelProps("/galaxy/1"));
      addButton(tree).props.onClick();
      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      rowEntries(tree)[0].props.onDelete(rowEntries(tree)[0].props.bookmark.id);

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(rowNames(tree)).toEqual(["Galaxy 1"]);
      expect(kickerText(tree)).toContain("Storage unavailable");

      undoButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(rowNames(tree)).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(kickerText(tree)).toContain("Storage unavailable");
    });
  });

  describe("when reads fail", () => {
    it("keeps the bookmark after adding and then renaming it", () => {
      const storage = createStorage({ bituniverse_bookmarks: "[]" });
      globalThis.localStorage = storage;
      vi.spyOn(storage, "getItem").mockImplementation(() => {
        throw accessError();
      });
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw accessError();
      });

      let tree = harness.render(Bookmarks, panelProps("/galaxy/7"));
      expect(kickerText(tree)).toContain("Storage unavailable");

      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/7"));
      rowEntries(tree)[0].props.onRename(rowEntries(tree)[0].props.bookmark.id, "Home Galaxy");

      tree = harness.render(Bookmarks, panelProps("/galaxy/7"));
      expect(rowNames(tree)).toEqual(["Home Galaxy"]);
      expect(kickerText(tree)).toContain("Storage unavailable");
    });

    it("keeps both bookmarks and every row through add, delete, and undo", () => {
      const storage = createStorage();
      globalThis.localStorage = storage;
      vi.spyOn(storage, "getItem").mockImplementation(() => {
        throw accessError();
      });
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw accessError();
      });

      let tree = harness.render(Bookmarks, panelProps("/galaxy/1"));
      addButton(tree).props.onClick();
      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(rowNames(tree)).toEqual(["Galaxy 2", "Galaxy 1"]);
      rowEntries(tree)[0].props.onDelete(rowEntries(tree)[0].props.bookmark.id);

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(rowNames(tree)).toEqual(["Galaxy 1"]);
      undoButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(rowNames(tree)).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(kickerText(tree)).toContain("Storage unavailable");
    });

    it("merges with stored bookmarks when only the read at mount failed", () => {
      const stored = { id: 100, path: "/galaxy/1", view: "galaxy", label: "Galaxy 1", name: null, timestamp: 1000 };
      const storage = createStorage({ bituniverse_bookmarks: JSON.stringify([stored]) });
      globalThis.localStorage = storage;
      const failingGet = vi.spyOn(storage, "getItem").mockImplementation(() => {
        throw accessError();
      });

      let tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(kickerText(tree)).toContain("Storage unavailable");
      failingGet.mockRestore();
      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
      expect(rowNames(tree)).toEqual(["Galaxy 2", "Galaxy 1"]);
      expect(storedIds(storage)).toContain(100);
      expect(kickerText(tree)).toContain("2 saved");
    });

    it("keeps the in-memory list when storage becomes unreadable after mount", () => {
      const initial = [
        { id: 100, path: "/galaxy/1", view: "galaxy", label: "Galaxy 1", name: null, timestamp: 1000 },
      ];
      const storage = createStorage({ bituniverse_bookmarks: JSON.stringify(initial) });
      globalThis.localStorage = storage;

      let tree = harness.render(Bookmarks, panelProps("/galaxy/0"));
      expect(kickerText(tree)).toContain("1 saved");

      vi.spyOn(storage, "getItem").mockImplementation(() => {
        throw accessError();
      });
      vi.spyOn(storage, "setItem").mockImplementation(() => {
        throw accessError();
      });

      addButton(tree).props.onClick();

      tree = harness.render(Bookmarks, panelProps("/galaxy/0"));
      expect(rowNames(tree)).toEqual(["Galaxy 0", "Galaxy 1"]);
      expect(kickerText(tree)).toContain("Storage unavailable");
    });
  });

  it("clears Storage unavailable and resumes merging after a later save succeeds", () => {
    const storage = createStorage();
    globalThis.localStorage = storage;
    const failingSet = vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw quotaError();
    });

    let tree = harness.render(Bookmarks, panelProps("/galaxy/1"));
    addButton(tree).props.onClick();
    tree = harness.render(Bookmarks, panelProps("/galaxy/1"));
    expect(kickerText(tree)).toContain("Storage unavailable");

    failingSet.mockRestore();

    tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
    addButton(tree).props.onClick();
    tree = harness.render(Bookmarks, panelProps("/galaxy/2"));
    expect(kickerText(tree)).toContain("2 saved");
    expect(kickerText(tree)).not.toContain("Storage unavailable");
    expect(storedIds(storage)).toEqual(rowEntries(tree).map((el) => el.props.bookmark.id).reverse());

    // Another tab writes while storage is healthy again; the next change should merge it in.
    const fromOtherTab = { id: 5000, path: "/galaxy/9", view: "galaxy", label: "Galaxy 9", name: null, timestamp: 5000 };
    const storedNow = JSON.parse(storage.store.get("bituniverse_bookmarks"));
    storage.store.set("bituniverse_bookmarks", JSON.stringify([...storedNow, fromOtherTab]));

    tree = harness.render(Bookmarks, panelProps("/galaxy/8"));
    addButton(tree).props.onClick();

    expect(storedIds(storage)).toContain(5000);
    expect(storedIds(storage)).toHaveLength(4);
  });
});

describe("Bookmarks with malformed stored entries", () => {
  const origLocalStorage = globalThis.localStorage;
  const panelProps = {
    onClose: () => {},
    currentPath: "/galaxy/0",
    currentLabel: "Galaxy 0",
  };
  const rowBookmarks = (tree) =>
    findElements(tree, (el) => typeof el.type === "function" && el.props?.bookmark).map((el) => el.props.bookmark);

  beforeEach(() => {
    harness.reset();
  });

  afterEach(() => {
    globalThis.localStorage = origLocalStorage;
  });

  it("renders only valid entries from mixed corrupt storage and does not write on open", () => {
    const valid = { id: 1, path: "/galaxy/3", label: "Galaxy 3", name: null, timestamp: 1000 };
    const raw = JSON.stringify([null, 42, {}, valid]);
    const storage = createMockStorage({ bituniverse_bookmarks: raw });
    globalThis.localStorage = storage;

    const tree = harness.render(Bookmarks, panelProps);

    expect(rowBookmarks(tree)).toEqual([valid]);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.store.get("bituniverse_bookmarks")).toBe(raw);
  });

  it("drops entries with an invalid path, label, id or array shape, and coerces name and timestamp", () => {
    const coerced = { id: 2, path: "/galaxy/4", label: "Galaxy 4", name: 5, timestamp: "soon" };
    const storage = createMockStorage({
      bituniverse_bookmarks: JSON.stringify([
        { id: 3, path: "galaxy/5", label: "Galaxy 5", name: null, timestamp: 1 },
        { id: 4, path: "/galaxy/6", name: null, timestamp: 1 },
        { id: null, path: "/galaxy/7", label: "Galaxy 7", name: null, timestamp: 1 },
        [{ id: 5, path: "/galaxy/8", label: "Galaxy 8" }],
        coerced,
      ]),
    });
    globalThis.localStorage = storage;

    const tree = harness.render(Bookmarks, panelProps);

    expect(rowBookmarks(tree)).toEqual([{ ...coerced, name: null, timestamp: 0 }]);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});
