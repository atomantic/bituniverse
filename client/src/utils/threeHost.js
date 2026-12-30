import {
  createContext,
  useContext,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import * as THREE from "three";

/**
 * Runs a Three.js scene from React without a second reconciler: scene components are ordinary
 * React components that own Three.js objects and render no DOM.
 *
 * - <Canvas> owns the renderer, scene, camera, frame loop and pointer events.
 * - useThree() reads that state; useFrame() runs a callback every frame.
 * - useThreeObject() places an object in the scene graph; components/3d/ThreeElements builds
 *   <Mesh>, <Group> and the rest on top of it.
 */

const HostContext = createContext(null);
export const ParentContext = createContext(null);

const POINTER_HANDLERS = ["onPointerOver", "onPointerOut"];
const CLICK_HANDLERS = ["onClick"];

/** Moves the pointer off the canvas, so nothing is hovered until the visitor moves it again. */
export function parkPointer(pointer) {
  pointer.set(9, 9);
}

function createRenderer(canvas, gl) {
  const renderer =
    typeof gl === "function"
      ? gl(canvas)
      : new THREE.WebGLRenderer({ canvas, alpha: true, powerPreference: "high-performance", ...gl });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  return renderer;
}

function createCamera({ position, up = [0, 1, 0], fov, near, far }) {
  const camera = new THREE.PerspectiveCamera(fov, 1, near, far);
  camera.up.fromArray(up);
  camera.position.fromArray(position);
  camera.lookAt(0, 0, 0);
  return camera;
}

/** Hover and click delivery for objects registered with event handlers. */
function createPointerEvents(container, { pointer, raycaster, camera }, getSize) {
  const interactive = new Map(); // object -> handlers
  const hovered = new Map(); // object -> { event, stopped }
  let press = { x: 0, y: 0, objects: [] };
  let last = null; // where the pointer was last seen: { x, y, nativeEvent }

  function aimAtLast() {
    const { width, height } = getSize();
    pointer.set((last.x / width) * 2 - 1, 1 - (last.y / height) * 2);
  }

  // Taps and scrolling count as well as moves: neither has to come with a pointermove.
  function track(event) {
    last = { x: event.offsetX, y: event.offsetY, nativeEvent: event };
    aimAtLast();
  }

  // Nearest hit under the pointer of each object that has one of the named handlers, front to back.
  function pick(names) {
    raycaster.setFromCamera(pointer, camera);
    const hits = [];
    for (const [object, handlers] of interactive) {
      if (!names.some((name) => handlers[name])) continue;
      const [nearest] = raycaster.intersectObject(object, false);
      if (nearest) hits.push(nearest);
    }
    return hits.sort((a, b) => a.distance - b.distance);
  }

  function leaveAllExcept(kept) {
    for (const [object, { event }] of hovered) {
      if (kept.includes(object)) continue;
      hovered.delete(object);
      interactive.get(object)?.onPointerOut?.({ ...event, stopPropagation() {} });
    }
  }

  function hover() {
    const { nativeEvent } = last;
    const hits = pick(POINTER_HANDLERS);
    leaveAllExcept(hits.map((hit) => hit.object));
    const reached = [];
    for (const hit of hits) {
      reached.push(hit.object);
      let entry = hovered.get(hit.object);
      if (entry) {
        if (entry.stopped) leaveAllExcept(reached);
      } else {
        entry = { stopped: false };
        entry.event = {
          ...hit,
          nativeEvent,
          // Leaves covered objects at once, before the covering handler goes on to set its own state.
          stopPropagation() {
            entry.stopped = true;
            leaveAllExcept(reached);
          },
        };
        hovered.set(hit.object, entry);
        interactive.get(hit.object)?.onPointerOver?.(entry.event);
      }
      if (entry.stopped) break;
    }
  }

  function leave() {
    last = null;
    parkPointer(pointer);
    leaveAllExcept([]);
  }

  const listeners = {
    pointermove(event) {
      track(event);
      hover();
    },
    wheel: track,
    pointerdown(event) {
      track(event);
      press = { x: last.x, y: last.y, objects: pick(CLICK_HANDLERS).map((hit) => hit.object) };
    },
    click(event) {
      track(event);
      const delta = Math.round(Math.hypot(last.x - press.x, last.y - press.y));
      for (const hit of pick(CLICK_HANDLERS)) {
        if (!press.objects.includes(hit.object)) continue;
        let stopped = false;
        interactive.get(hit.object)?.onClick?.({
          ...hit,
          delta,
          nativeEvent: event,
          stopPropagation() {
            stopped = true;
          },
        });
        if (stopped) break;
      }
    },
    pointerleave: leave,
    pointercancel: leave,
  };
  for (const [type, listener] of Object.entries(listeners)) container.addEventListener(type, listener);

  return {
    register(object, handlers) {
      interactive.set(object, handlers);
      return () => {
        interactive.delete(object);
        hovered.delete(object);
      };
    },
    // Re-tests the resting pointer, for scenes whose objects move beneath it.
    update() {
      if (!last) return;
      aimAtLast();
      hover();
    },
    disconnect() {
      for (const [type, listener] of Object.entries(listeners)) container.removeEventListener(type, listener);
    },
  };
}

function createHost(container, { gl: glConfig, camera: cameraConfig, frameloop }) {
  // Each host gets its own canvas: a canvas whose context was released cannot start another one.
  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  const gl = createRenderer(canvas, glConfig);
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = createCamera(cameraConfig);
  const raycaster = new THREE.Raycaster();
  raycaster.camera = camera;
  const pointer = new THREE.Vector2();
  parkPointer(pointer);
  const clock = new THREE.Clock(frameloop !== "never");
  const events = createPointerEvents(container, { pointer, raycaster, camera }, () => state.size);

  let state = {
    gl,
    scene,
    camera,
    raycaster,
    pointer,
    clock,
    size: { width: 0, height: 0 },
    viewport: { dpr: 0 },
    events: { connected: container, update: events.update },
    advance,
  };
  const subscribers = new Set();
  let frames = []; // { callback: ref, priority }, lowest priority first
  let request = 0;
  let disposed = false;
  const released = new Set();

  function runFrame(delta) {
    const current = frames;
    for (const { callback } of current) callback.current(state, delta);
    // A positive priority takes over rendering.
    if (!(current.at(-1)?.priority > 0)) gl.render(scene, camera);
    disposeReleased();
  }

  function disposeReleased() {
    for (const object of released) object.dispose();
    released.clear();
  }

  /** Steps one frame by hand when frameloop is "never"; `timestamp` becomes the clock's time. */
  function advance(timestamp) {
    const delta = timestamp - clock.elapsedTime;
    clock.elapsedTime = timestamp;
    runFrame(delta);
  }

  function loop() {
    request = requestAnimationFrame(loop);
    runFrame(clock.getDelta());
  }
  if (frameloop !== "never") request = requestAnimationFrame(loop);

  return {
    getState: () => state,
    subscribe(onChange) {
      subscribers.add(onChange);
      return () => subscribers.delete(onChange);
    },
    registerInteractive: events.register,
    addFrame(callback, priority) {
      const entry = { callback, priority };
      frames = [...frames, entry].sort((a, b) => a.priority - b.priority);
      return () => {
        frames = frames.filter((frame) => frame !== entry);
      };
    },
    /**
     * Disposes an object after the next frame. Navigation swaps one view's materials for another's;
     * waiting lets the new ones reuse a shared shader program instead of compiling it again.
     */
    release(object) {
      released.add(object);
      if (disposed) disposeReleased();
    },
    resize({ width, height }, dpr) {
      const { size, viewport } = state;
      const sameSize = width === size.width && height === size.height;
      if (sameSize && dpr === viewport.dpr) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      gl.setPixelRatio(dpr);
      gl.setSize(width, height);
      state = { ...state, size: sameSize ? size : { width, height }, viewport: { dpr } };
      for (const onChange of subscribers) onChange();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      events.disconnect();
      disposeReleased();
      gl.dispose();
      gl.forceContextLoss();
      canvas.remove();
    },
  };
}

/**
 * Hosts a Three.js scene. `gl` takes WebGLRenderer options or a `(canvas) => renderer` factory.
 * `gl`, `camera` and `frameloop` are read once, when the scene starts.
 */
export function Canvas({ camera, dpr, gl, frameloop = "always", style, children }) {
  const containerRef = useRef(null);
  const [size, setSize] = useState(null);
  const [host, setHost] = useState(null);
  const visible = size !== null;

  useLayoutEffect(() => {
    const container = containerRef.current;
    const measure = () => {
      const { width, height } = container.getBoundingClientRect();
      if (width > 0 && height > 0) setSize({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const resize = (target) => {
    const [min, max] = dpr;
    target.resize(size, THREE.MathUtils.clamp(window.devicePixelRatio || 1, min, max));
  };

  useLayoutEffect(() => {
    if (!visible) return undefined;
    const next = createHost(containerRef.current, { gl, camera, frameloop });
    resize(next);
    setHost(next);
    return () => next.dispose();
  }, [visible]);

  // Runs on every render because the pixel ratio can change without a new size.
  useLayoutEffect(() => {
    if (host) resize(host);
  });

  return (
    <div
      ref={containerRef}
      style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", ...style }}
    >
      {host && (
        <HostContext.Provider value={host}>
          <ParentContext.Provider value={host.getState().scene}>{children}</ParentContext.Provider>
        </HostContext.Provider>
      )}
    </div>
  );
}

export function useHost() {
  const host = useContext(HostContext);
  if (!host) throw new Error("Three.js scene hooks and elements must be used inside <Canvas>.");
  return host;
}

const wholeState = (state) => state;

/** Reads host state (gl, scene, camera, size, viewport, pointer, raycaster, clock, events). */
export function useThree(selector = wholeState) {
  const host = useHost();
  return useSyncExternalStore(host.subscribe, () => selector(host.getState()));
}

/**
 * Calls `callback(state, delta)` every frame, in ascending `priority`. While any callback has a
 * priority above 0, the host leaves rendering to it.
 */
export function useFrame(callback, priority = 0) {
  const host = useHost();
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  useLayoutEffect(() => host.addFrame(latest, priority), [host, priority]);
}

/**
 * Creates an object when `deps` change and attaches it to the nearest parent object: as a child, or
 * to the property named by `slot` ("geometry", "material"). The caller stays responsible for dispose().
 *
 * Attaches in an insertion effect because React runs those for the whole tree before any layout
 * effect. A layout effect can therefore read world positions even when its ancestors just mounted.
 */
export function useThreeObject(createObject, deps, slot) {
  const parent = useContext(ParentContext);
  const object = useMemo(createObject, deps);
  useInsertionEffect(() => {
    if (slot) {
      const previous = parent[slot];
      parent[slot] = object;
      return () => {
        parent[slot] = previous;
      };
    }
    parent.add(object);
    return () => parent.remove(object);
  }, [parent, object, slot]);
  return object;
}

/**
 * Sets the scene background color and `[color, near, far]` fog, and restores the previous ones on
 * unmount, so a view can override a base environment mounted before it.
 */
export function useSceneEnvironment({ background, fog }) {
  const { scene } = useHost().getState();
  useInsertionEffect(() => {
    const previous = { background: scene.background, fog: scene.fog };
    scene.background = new THREE.Color(background);
    scene.fog = new THREE.Fog(...fog);
    return () => Object.assign(scene, previous);
  }, [scene, background, ...fog]);
}
