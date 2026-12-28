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
      active: true,
      onClose: () => {},
      currentPath: "/galaxy/0",
      currentView: "galaxy",
      currentLabel: "Galaxy 0",
    });

    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.store.get("bituniverse_bookmarks")).toBe("corrupt-json");
  });

  it("preserves a bookmark added by another tab when saving a new bookmark", () => {
    const storage = createMockStorage();
    globalThis.localStorage = storage;

    const tree = harness.render(Bookmarks, {
      active: true,
      onClose: () => {},
      currentPath: "/galaxy/1",
      currentView: "galaxy",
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
      active: true,
      onClose: () => {},
      currentPath: "/galaxy/7",
      currentView: "galaxy",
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
});
