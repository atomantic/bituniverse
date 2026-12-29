import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

const EMPTY_PARAMS = Object.freeze({});
const DEFAULT_LOCATION = Object.freeze({ pathname: "/", search: "", hash: "" });
const noopNavigate = () => {};

const RouterContext = createContext({
  location: DEFAULT_LOCATION,
  navigate: noopNavigate,
  basename: "",
  popCount: 0,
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

export function parseLocation(path) {
  try {
    const { pathname, search, hash } = new URL(path || "/", "http://local");
    return { pathname, search, hash };
  } catch {
    return { ...DEFAULT_LOCATION };
  }
}

function readWindowLocation(basename = "") {
  return {
    pathname: stripBasename(window.location.pathname || "/", basename),
    search: window.location.search || "",
    hash: window.location.hash || "",
  };
}

function splitPath(path) {
  const trimmed = String(path || "").replace(/^\/+|\/+$/g, "");
  return trimmed ? trimmed.split("/") : [];
}

export function matchPath(pattern, pathname) {
  if (pattern === "*") return {};
  if (pattern == null) return null;

  const patternSegments = splitPath(pattern);
  const pathSegments = splitPath(pathname);
  if (pathSegments.length !== patternSegments.length) return null;

  const params = {};
  for (let i = 0; i < patternSegments.length; i++) {
    const pSeg = patternSegments[i];
    const uSeg = pathSegments[i];
    if (pSeg.startsWith(":")) {
      if (!uSeg) return null;
      params[pSeg.slice(1)] = safeDecodeURIComponent(uSeg);
    } else if (pSeg.toLowerCase() !== uSeg.toLowerCase()) {
      return null;
    }
  }

  return params;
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

export function BrowserRouter({ basename = "", children }) {
  const normalizedBase = useMemo(() => normalizeBasename(basename), [basename]);
  // popCount changes in the same render as a popstate's location, never on navigate().
  const [{ location, popCount }, setState] = useState(() => ({
    location: readWindowLocation(normalizedBase),
    popCount: 0,
  }));

  React.useEffect(() => {
    const onPopState = () => {
      const location = readWindowLocation(normalizedBase);
      setState((prev) => ({ location, popCount: prev.popCount + 1 }));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [normalizedBase]);

  const navigate = useCallback(
    (to, { replace = false } = {}) => {
      const next = parseLocation(to);
      const url = `${prependBasename(next.pathname, normalizedBase)}${next.search}${next.hash}`;
      try {
        if (replace) {
          window.history.replaceState(null, "", url);
        } else {
          window.history.pushState(null, "", url);
        }
      } catch {
        // Sandboxed or rate-limited History API: keep routing in memory.
      }
      setState((prev) =>
        prev.location.pathname === next.pathname &&
        prev.location.search === next.search &&
        prev.location.hash === next.hash
          ? prev
          : { ...prev, location: next }
      );
    },
    [normalizedBase]
  );

  const value = useMemo(
    () => ({ location, navigate, basename: normalizedBase, popCount }),
    [location, navigate, normalizedBase, popCount]
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function StaticRouter({ location = "/", basename = "", children }) {
  const normalizedBase = useMemo(() => normalizeBasename(basename), [basename]);
  const parsed = parseLocation(location);
  const strippedPath = stripBasename(parsed.pathname, normalizedBase);
  const stableLocation = useMemo(
    () => ({ pathname: strippedPath, search: parsed.search, hash: parsed.hash }),
    [strippedPath, parsed.search, parsed.hash]
  );
  const value = useMemo(
    () => ({ location: stableLocation, navigate: noopNavigate, basename: normalizedBase, popCount: 0 }),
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

  for (const child of React.Children.toArray(children)) {
    if (!React.isValidElement(child) || child.props.path === undefined) continue;
    const matched = matchPath(child.props.path, location.pathname);
    if (matched !== null) {
      if (!shallowEqualParams(prevParamsRef.current, matched)) {
        prevParamsRef.current = matched;
      }
      return (
        <ParamsContext.Provider value={prevParamsRef.current}>
          {child.props.element ?? null}
        </ParamsContext.Provider>
      );
    }
  }

  return null;
}

export function Navigate({ to, replace = false }) {
  const navigate = useNavigate();

  React.useEffect(() => {
    navigate(to, { replace });
  }, [navigate, to, replace]);

  return null;
}

export function useLocation() {
  return useContext(RouterContext).location;
}

// How many popstate events (Back, Forward, same-document links) the router has seen.
export function usePopCount() {
  return useContext(RouterContext).popCount;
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
