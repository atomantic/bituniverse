import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import {
  BrowserRouter,
  Router,
  StaticRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  matchPath,
  parseLocation,
  readWindowLocation,
  applyHistoryNavigation,
  subscribePopState,
  normalizeBasename,
  stripBasename,
  prependBasename,
} from "./router";

const P = "/galaxy/:galaxyId/star/:starId/planet/:planetId";
const D1 = `${P}/region/:regionId`;
const D2 = `${D1}/sector/:sectorId`;
const D3 = `${D2}/area/:areaId`;
const D4 = `${D3}/ground/:groundId`;
const D5 = `${D4}/grain/:grainId`;
const D6 = `${D5}/molecule/:moleculeId`;
const D7 = `${D6}/atom/:atomId`;
const D8 = `${D7}/quark/:quarkId`;
const D9 = `${D8}/string/:stringId`;

const APP_ROUTES = [
  { path: "/", view: "universe", sample: "/", expectedParams: {} },
  { path: "/galaxy/:galaxyId", view: "galaxy", sample: "/galaxy/42", expectedParams: { galaxyId: "42" } },
  {
    path: "/galaxy/:galaxyId/star/:starId",
    view: "solarSystem",
    sample: "/galaxy/42/star/7",
    expectedParams: { galaxyId: "42", starId: "7" },
  },
  {
    path: P,
    view: "planet",
    sample: "/galaxy/42/star/7/planet/3",
    expectedParams: { galaxyId: "42", starId: "7", planetId: "3" },
  },
  {
    path: D1,
    view: "map",
    sample: "/galaxy/42/star/7/planet/3/region/12",
    expectedParams: { galaxyId: "42", starId: "7", planetId: "3", regionId: "12" },
  },
  {
    path: D2,
    view: "sector",
    sample: "/galaxy/42/star/7/planet/3/region/12/sector/5",
    expectedParams: { galaxyId: "42", starId: "7", planetId: "3", regionId: "12", sectorId: "5" },
  },
  {
    path: D3,
    view: "region",
    sample: "/galaxy/42/star/7/planet/3/region/12/sector/5/area/9",
    expectedParams: {
      galaxyId: "42",
      starId: "7",
      planetId: "3",
      regionId: "12",
      sectorId: "5",
      areaId: "9",
    },
  },
  {
    path: D4,
    view: "area",
    sample: "/galaxy/42/star/7/planet/3/region/12/sector/5/area/9/ground/2",
    expectedParams: {
      galaxyId: "42",
      starId: "7",
      planetId: "3",
      regionId: "12",
      sectorId: "5",
      areaId: "9",
      groundId: "2",
    },
  },
  {
    path: D5,
    view: "ground",
    sample: "/galaxy/42/star/7/planet/3/region/12/sector/5/area/9/ground/2/grain/11",
    expectedParams: {
      galaxyId: "42",
      starId: "7",
      planetId: "3",
      regionId: "12",
      sectorId: "5",
      areaId: "9",
      groundId: "2",
      grainId: "11",
    },
  },
  {
    path: D6,
    view: "grain",
    sample: "/galaxy/42/star/7/planet/3/region/12/sector/5/area/9/ground/2/grain/11/molecule/4",
    expectedParams: {
      galaxyId: "42",
      starId: "7",
      planetId: "3",
      regionId: "12",
      sectorId: "5",
      areaId: "9",
      groundId: "2",
      grainId: "11",
      moleculeId: "4",
    },
  },
  {
    path: D7,
    view: "molecule",
    sample: "/galaxy/42/star/7/planet/3/region/12/sector/5/area/9/ground/2/grain/11/molecule/4/atom/8",
    expectedParams: {
      galaxyId: "42",
      starId: "7",
      planetId: "3",
      regionId: "12",
      sectorId: "5",
      areaId: "9",
      groundId: "2",
      grainId: "11",
      moleculeId: "4",
      atomId: "8",
    },
  },
  {
    path: D8,
    view: "atom",
    sample:
      "/galaxy/42/star/7/planet/3/region/12/sector/5/area/9/ground/2/grain/11/molecule/4/atom/8/quark/1",
    expectedParams: {
      galaxyId: "42",
      starId: "7",
      planetId: "3",
      regionId: "12",
      sectorId: "5",
      areaId: "9",
      groundId: "2",
      grainId: "11",
      moleculeId: "4",
      atomId: "8",
      quarkId: "1",
    },
  },
  {
    path: D9,
    view: "quark",
    sample:
      "/galaxy/42/star/7/planet/3/region/12/sector/5/area/9/ground/2/grain/11/molecule/4/atom/8/quark/1/string/6",
    expectedParams: {
      galaxyId: "42",
      starId: "7",
      planetId: "3",
      regionId: "12",
      sectorId: "5",
      areaId: "9",
      groundId: "2",
      grainId: "11",
      moleculeId: "4",
      atomId: "8",
      quarkId: "1",
      stringId: "6",
    },
  },
];

function createMockWindow(initialPath = "/", initialSearch = "", initialHash = "") {
  const listeners = new Map();
  const win = {
    location: {
      pathname: initialPath,
      search: initialSearch,
      hash: initialHash,
    },
    history: {
      pushState: vi.fn((_state, _title, url) => {
        const parsed = parseLocation(url);
        win.location.pathname = parsed.pathname;
        win.location.search = parsed.search;
        win.location.hash = parsed.hash;
      }),
      replaceState: vi.fn((_state, _title, url) => {
        const parsed = parseLocation(url);
        win.location.pathname = parsed.pathname;
        win.location.search = parsed.search;
        win.location.hash = parsed.hash;
      }),
      go: vi.fn(),
    },
    addEventListener: vi.fn((type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    }),
    removeEventListener: vi.fn((type, fn) => {
      listeners.get(type)?.delete(fn);
    }),
    dispatchPopState(nextUrl) {
      const parsed = parseLocation(nextUrl);
      win.location.pathname = parsed.pathname;
      win.location.search = parsed.search;
      win.location.hash = parsed.hash;
      for (const fn of listeners.get("popstate") || []) {
        fn({ type: "popstate" });
      }
    },
    _listeners: listeners,
  };
  return win;
}

describe("router parity tests", () => {
  it("exports Router as an alias of BrowserRouter", () => {
    expect(Router).toBe(BrowserRouter);
  });

  describe("parseLocation", () => {
    it("parses pathname, search, and hash from strings", () => {
      expect(parseLocation("/galaxy/3?foo=1#top")).toEqual({
        pathname: "/galaxy/3",
        search: "?foo=1",
        hash: "#top",
      });
      expect(parseLocation("galaxy/3")).toEqual({
        pathname: "/galaxy/3",
        search: "",
        hash: "",
      });
      expect(parseLocation("?a=1#b")).toEqual({
        pathname: "/",
        search: "?a=1",
        hash: "#b",
      });
      expect(parseLocation("")).toEqual({ pathname: "/", search: "", hash: "" });
      expect(parseLocation(null)).toEqual({ pathname: "/", search: "", hash: "" });
    });

    it("normalizes location objects", () => {
      expect(parseLocation({ pathname: "galaxy/5", search: "x=1", hash: "sec" })).toEqual({
        pathname: "/galaxy/5",
        search: "?x=1",
        hash: "#sec",
      });
      expect(parseLocation({ pathname: "/galaxy/5", search: "?x=1", hash: "#sec" })).toEqual({
        pathname: "/galaxy/5",
        search: "?x=1",
        hash: "#sec",
      });
    });
  });

  describe("matchPath", () => {
    it("matches all 13 BitUniverse route shapes and extracts params", () => {
      for (const route of APP_ROUTES) {
        expect(matchPath(route.path, route.sample)).toEqual(route.expectedParams);
        // Trailing slash parity
        if (route.sample !== "/") {
          expect(matchPath(route.path, `${route.sample}/`)).toEqual(route.expectedParams);
        }
      }
    });

    it("percent-decodes params and tolerates malformed percent sequences", () => {
      expect(matchPath("/galaxy/:galaxyId/star/:starId", "/galaxy/hello%20world/star/a%2Fb")).toEqual({
        galaxyId: "hello world",
        starId: "a/b",
      });
      expect(matchPath("/galaxy/:galaxyId", "/galaxy/%E0%A4%A")).toEqual({
        galaxyId: "%E0%A4%A",
      });
    });

    it("matches static segments case-insensitively and rejects mismatched or empty segments", () => {
      expect(matchPath("/galaxy/:galaxyId", "/Galaxy/9")).toEqual({ galaxyId: "9" });
      expect(matchPath("/galaxy/:galaxyId", "/star/9")).toBeNull();
      expect(matchPath("/galaxy/:galaxyId/star/:starId", "/galaxy//star/1")).toBeNull();
      expect(matchPath("/galaxy/:galaxyId", "/galaxy/9/extra")).toBeNull();
      expect(matchPath("/", "/galaxy/0")).toBeNull();
    });

    it("matches * catch-all and trailing splat routes", () => {
      expect(matchPath("*", "/unknown/deep/path")).toEqual({ "*": "unknown/deep/path" });
      expect(matchPath("*", "/")).toEqual({ "*": "" });
      expect(matchPath("/*", "/foo/bar")).toEqual({ "*": "foo/bar" });
      expect(matchPath("/galaxy/*", "/galaxy/1/2")).toEqual({ "*": "1/2" });
    });
  });

  describe("Routes, Route, StaticRouter, and hooks", () => {
    function Capture({ view, onCapture }) {
      const params = useParams();
      const location = useLocation();
      onCapture({ view, params, location });
      return React.createElement("div", { "data-view": view }, JSON.stringify(params));
    }

    it("renders the matching route for all 13 BitUniverse paths via StaticRouter", () => {
      for (const route of APP_ROUTES) {
        let captured = null;
        const html = renderToStaticMarkup(
          <StaticRouter location={`${route.sample}?q=1#h`}>
            <Routes>
              {APP_ROUTES.map((r) => (
                <Route
                  key={r.path}
                  path={r.path}
                  element={<Capture view={r.view} onCapture={(val) => { captured = val; }} />}
                />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </StaticRouter>
        );

        expect(html).toContain(`data-view="${route.view}"`);
        expect(captured.view).toBe(route.view);
        expect(captured.params).toEqual(route.expectedParams);
        expect(captured.location).toEqual({
          pathname: route.sample,
          search: "?q=1",
          hash: "#h",
        });
      }
    });

    it("falls through to * route with Navigate on unknown paths", () => {
      const effects = [];
      const effectSpy = vi.spyOn(React, "useEffect").mockImplementation((cb) => {
        effects.push(cb);
      });

      const origWindow = globalThis.window;
      const win = createMockWindow("/does/not/exist");
      globalThis.window = win;

      try {
        const html = renderToStaticMarkup(
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<div>home</div>} />
              <Route path="/galaxy/:galaxyId" element={<div>galaxy</div>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        );

        expect(html).toBe("");
        // Run captured effects (BrowserRouter popstate + Navigate redirect)
        for (const fn of effects) fn();
        expect(win.history.replaceState).toHaveBeenCalledWith(null, "", "/");
        expect(win.location.pathname).toBe("/");
      } finally {
        effectSpy.mockRestore();
        globalThis.window = origWindow;
      }
    });

    it("returns empty params outside Routes and a safe no-op navigate inside StaticRouter", () => {
      let capturedParams = null;
      let capturedNav = null;
      let capturedLoc = null;

      function Probe() {
        capturedParams = useParams();
        capturedNav = useNavigate();
        capturedLoc = useLocation();
        return null;
      }

      renderToStaticMarkup(
        <StaticRouter>
          <Probe />
        </StaticRouter>
      );

      expect(capturedParams).toEqual({});
      expect(capturedLoc).toEqual({ pathname: "/", search: "", hash: "" });
      expect(() => capturedNav("/galaxy/1")).not.toThrow();
    });

    it("supports React.Fragment children inside Routes", () => {
      const html = renderToStaticMarkup(
        <StaticRouter location="/galaxy/7">
          <Routes>
            <>
              <Route path="/" element={<div>home</div>} />
              <Route path="/galaxy/:galaxyId" element={<div>matched-fragment</div>} />
            </>
          </Routes>
        </StaticRouter>
      );
      expect(html).toBe("<div>matched-fragment</div>");
    });
  });

  describe("BrowserRouter, History API, and popstate", () => {
    it("calls pushState, replaceState, and history.go via applyHistoryNavigation", () => {
      const win = createMockWindow("/galaxy/0");

      const pushed = applyHistoryNavigation("/galaxy/5?tab=1#info", {}, win);
      expect(pushed).toEqual({ pathname: "/galaxy/5", search: "?tab=1", hash: "#info" });
      expect(win.history.pushState).toHaveBeenCalledWith(null, "", "/galaxy/5?tab=1#info");

      const replaced = applyHistoryNavigation("/galaxy/6", { replace: true, state: { from: 5 } }, win);
      expect(replaced).toEqual({ pathname: "/galaxy/6", search: "", hash: "" });
      expect(win.history.replaceState).toHaveBeenCalledWith({ from: 5 }, "", "/galaxy/6");

      const delta = applyHistoryNavigation(-1, {}, win);
      expect(delta).toBeNull();
      expect(win.history.go).toHaveBeenCalledWith(-1);
    });

    it("handles SSR safely when window is undefined", () => {
      expect(readWindowLocation(undefined)).toEqual({ pathname: "/", search: "", hash: "" });
      expect(applyHistoryNavigation("/galaxy/1", {}, undefined)).toEqual({
        pathname: "/galaxy/1",
        search: "",
        hash: "",
      });
      const unsub = subscribePopState(() => {}, undefined);
      expect(() => unsub()).not.toThrow();
    });

    it("subscribes to popstate and unsubscribes on cleanup", () => {
      const win = createMockWindow("/galaxy/0");
      const updates = [];
      const unsubscribe = subscribePopState((loc) => updates.push(loc), win);

      expect(win.addEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));

      win.dispatchPopState("/galaxy/3/star/2?mode=fast#top");
      expect(updates).toEqual([{ pathname: "/galaxy/3/star/2", search: "?mode=fast", hash: "#top" }]);

      unsubscribe();
      expect(win.removeEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));

      win.dispatchPopState("/galaxy/9");
      expect(updates).toHaveLength(1);
    });

    it("BrowserRouter reads initial window.location, wires popstate, and exposes navigate", () => {
      const origWindow = globalThis.window;
      const win = createMockWindow("/galaxy/12", "?a=1", "#z");
      globalThis.window = win;

      let capturedLoc = null;
      let capturedNav = null;
      const cleanups = [];
      const effectSpy = vi.spyOn(React, "useEffect").mockImplementation((cb) => {
        const cleanup = cb();
        if (typeof cleanup === "function") cleanups.push(cleanup);
      });

      function Probe() {
        capturedLoc = useLocation();
        capturedNav = useNavigate();
        return null;
      }

      try {
        renderToStaticMarkup(
          <BrowserRouter>
            <Probe />
          </BrowserRouter>
        );

        expect(capturedLoc).toEqual({ pathname: "/galaxy/12", search: "?a=1", hash: "#z" });
        expect(win.addEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));

        capturedNav("/galaxy/13");
        expect(win.history.pushState).toHaveBeenCalledWith(null, "", "/galaxy/13");

        capturedNav("/galaxy/14", { replace: true });
        expect(win.history.replaceState).toHaveBeenCalledWith(null, "", "/galaxy/14");

        for (const fn of cleanups) fn();
        expect(win.removeEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));
      } finally {
        effectSpy.mockRestore();
        globalThis.window = origWindow;
      }
    });

    it("supports subpath basename for GitHub Pages deployment", () => {
      expect(normalizeBasename("/")).toBe("");
      expect(normalizeBasename("/bituniverse/")).toBe("/bituniverse");
      expect(stripBasename("/bituniverse", "/bituniverse/")).toBe("/");
      expect(stripBasename("/bituniverse/", "/bituniverse/")).toBe("/");
      expect(stripBasename("/bituniverse/galaxy/42/star/7", "/bituniverse/")).toBe("/galaxy/42/star/7");
      expect(stripBasename("/bituniverse-other/galaxy/1", "/bituniverse/")).toBe("/bituniverse-other/galaxy/1");
      expect(prependBasename("/", "/bituniverse/")).toBe("/bituniverse/");
      expect(prependBasename("/galaxy/42", "/bituniverse/")).toBe("/bituniverse/galaxy/42");
      expect(prependBasename("/galaxy/42", "/")).toBe("/galaxy/42");

      const origWindow = globalThis.window;
      const win = createMockWindow("/bituniverse/galaxy/42/star/7");
      globalThis.window = win;

      let capturedLoc = null;
      let capturedNav = null;
      const effectSpy = vi.spyOn(React, "useEffect").mockImplementation(() => {});

      function Probe() {
        capturedLoc = useLocation();
        capturedNav = useNavigate();
        return null;
      }

      try {
        renderToStaticMarkup(
          <BrowserRouter basename="/bituniverse/">
            <Probe />
          </BrowserRouter>
        );
        expect(capturedLoc.pathname).toBe("/galaxy/42/star/7");
        capturedNav("/galaxy/42/star/7/planet/3");
        expect(win.history.pushState).toHaveBeenCalledWith(null, "", "/bituniverse/galaxy/42/star/7/planet/3");
      } finally {
        effectSpy.mockRestore();
        globalThis.window = origWindow;
      }
    });
  });
});
