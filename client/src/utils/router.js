import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

const EMPTY_PARAMS = Object.freeze({});
const DEFAULT_LOCATION = Object.freeze({ pathname: "/", search: "", hash: "" });
const noopNavigate = () => {};

const RouterContext = createContext({
  location: DEFAULT_LOCATION,
  navigate: noopNavigate,
  basename: "",
});

export function normalizeBasename(basename) {
  if (!basename) return "";
  const trimmed = String(basename).trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}` : "";
}

export function stripBasename(pathname, basename) {
  const base = normalizeBasename(basename);
  const path = pathname || "/";
  if (!base) return path;
  if (path.toLowerCase() === base.toLowerCase()) return "/";
  if (path.toLowerCase().startsWith(`${base.toLowerCase()}/`)) {
    return path.slice(base.length) || "/";
  }
  return path;
}

export function prependBasename(pathname, basename) {
  const base = normalizeBasename(basename);
  const path = !pathname ? "/" : pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (!base) return path;
  return path === "/" ? `${base}/` : `${base}${path}`;
}

const ParamsContext = createContext(EMPTY_PARAMS);

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseLocation(input) {
  if (!input) {
    return { pathname: "/", search: "", hash: "" };
  }

  if (typeof input === "object") {
    const rawPath = input.pathname || "/";
    const pathname = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    const search = input.search
      ? input.search.startsWith("?")
        ? input.search
        : `?${input.search}`
      : "";
    const hash = input.hash
      ? input.hash.startsWith("#")
        ? input.hash
        : `#${input.hash}`
      : "";
    return { pathname, search, hash };
  }

  let str = String(input);
  let hash = "";
  const hashIdx = str.indexOf("#");
  if (hashIdx >= 0) {
    hash = str.slice(hashIdx);
    str = str.slice(0, hashIdx);
  }

  let search = "";
  const searchIdx = str.indexOf("?");
  if (searchIdx >= 0) {
    search = str.slice(searchIdx);
    str = str.slice(0, searchIdx);
  }

  const pathname = !str ? "/" : str.startsWith("/") ? str : `/${str}`;
  return { pathname, search, hash };
}

export function readWindowLocation(
  win = typeof window !== "undefined" ? window : undefined,
  basename = ""
) {
  if (!win || !win.location) {
    return { pathname: "/", search: "", hash: "" };
  }
  return {
    pathname: stripBasename(win.location.pathname || "/", basename),
    search: win.location.search || "",
    hash: win.location.hash || "",
  };
}

function splitPath(path) {
  const trimmed = String(path || "").replace(/^\/+|\/+$/g, "");
  return trimmed ? trimmed.split("/") : [];
}

export function matchPath(pattern, pathname) {
  if (pattern == null) return null;

  const patternSegments = splitPath(pattern);
  const pathSegments = splitPath(pathname);
  const hasTrailingSplat = patternSegments[patternSegments.length - 1] === "*";
  const staticLen = hasTrailingSplat ? patternSegments.length - 1 : patternSegments.length;

  if (hasTrailingSplat ? pathSegments.length < staticLen : pathSegments.length !== staticLen) {
    return null;
  }

  const params = {};
  for (let i = 0; i < staticLen; i++) {
    const pSeg = patternSegments[i];
    const uSeg = pathSegments[i];
    if (pSeg.startsWith(":")) {
      if (!uSeg) return null;
      params[pSeg.slice(1)] = safeDecodeURIComponent(uSeg);
    } else if (pSeg.toLowerCase() !== uSeg.toLowerCase()) {
      return null;
    }
  }

  if (hasTrailingSplat) {
    params["*"] = pathSegments.slice(staticLen).map(safeDecodeURIComponent).join("/");
  }

  return params;
}

export function applyHistoryNavigation(
  to,
  options = {},
  win = typeof window !== "undefined" ? window : undefined,
  basename = ""
) {
  if (typeof to === "number") {
    if (win?.history && typeof win.history.go === "function") {
      win.history.go(to);
    }
    return null;
  }

  const next = parseLocation(to);
  const fullPath = prependBasename(next.pathname, basename);
  const url = `${fullPath}${next.search}${next.hash}`;
  if (win?.history) {
    if (options?.replace && typeof win.history.replaceState === "function") {
      win.history.replaceState(options.state ?? null, "", url);
    } else if (typeof win.history.pushState === "function") {
      win.history.pushState(options.state ?? null, "", url);
    }
  }

  return next;
}

export function subscribePopState(
  onPopState,
  win = typeof window !== "undefined" ? window : undefined,
  basename = ""
) {
  if (!win || typeof win.addEventListener !== "function") {
    return () => {};
  }
  const handler = () => onPopState(readWindowLocation(win, basename));
  win.addEventListener("popstate", handler);
  return () => {
    if (typeof win.removeEventListener === "function") {
      win.removeEventListener("popstate", handler);
    }
  };
}

function shallowEqualParams(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function collectRoutes(children, out = []) {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment) {
      collectRoutes(child.props.children, out);
      return;
    }
    if (child.props && child.props.path !== undefined) {
      out.push(child);
    }
  });
  return out;
}

export function BrowserRouter({ basename = "", children }) {
  const normalizedBase = useMemo(() => normalizeBasename(basename), [basename]);
  const [location, setLocation] = useState(() => readWindowLocation(undefined, normalizedBase));

  React.useEffect(() => subscribePopState(setLocation, undefined, normalizedBase), [normalizedBase]);

  const navigate = useCallback(
    (to, options = {}) => {
      const next = applyHistoryNavigation(to, options, undefined, normalizedBase);
      if (!next) return;
      setLocation((prev) =>
        prev.pathname === next.pathname &&
        prev.search === next.search &&
        prev.hash === next.hash
          ? prev
          : next
      );
    },
    [normalizedBase]
  );

  const value = useMemo(
    () => ({ location, navigate, basename: normalizedBase }),
    [location, navigate, normalizedBase]
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export { BrowserRouter as Router };

export function StaticRouter({ location = "/", basename = "", children }) {
  const normalizedBase = useMemo(() => normalizeBasename(basename), [basename]);
  const parsed = parseLocation(location);
  const strippedPath = stripBasename(parsed.pathname, normalizedBase);
  const stableLocation = useMemo(
    () => ({ pathname: strippedPath, search: parsed.search, hash: parsed.hash }),
    [strippedPath, parsed.search, parsed.hash]
  );
  const value = useMemo(
    () => ({ location: stableLocation, navigate: noopNavigate, basename: normalizedBase }),
    [stableLocation, normalizedBase]
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function Route() {
  return null;
}

export function Routes({ children }) {
  const { location } = useContext(RouterContext);
  const prevParamsRef = useRef(EMPTY_PARAMS);
  const routes = collectRoutes(children);

  for (const route of routes) {
    const matched = matchPath(route.props.path, location.pathname);
    if (matched !== null) {
      if (!shallowEqualParams(prevParamsRef.current, matched)) {
        prevParamsRef.current = matched;
      }
      return (
        <ParamsContext.Provider value={prevParamsRef.current}>
          {route.props.element ?? null}
        </ParamsContext.Provider>
      );
    }
  }

  return null;
}

export function Navigate({ to, replace = false, state }) {
  const navigate = useNavigate();

  React.useEffect(() => {
    navigate(to, { replace, state });
  }, [navigate, to, replace, state]);

  return null;
}

export function useLocation() {
  return useContext(RouterContext).location;
}

export function useNavigate() {
  return useContext(RouterContext).navigate;
}

export function useParams() {
  return useContext(ParamsContext);
}

export function useBasename() {
  return useContext(RouterContext).basename;
}
