import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

export const DRAG_CLICK_THRESHOLD_PX = 6;
export const DEFAULT_HOVER_THROTTLE_MS = 45;

/**
 * Returns true when an R3F pointer click event moved past the drag threshold
 * (so orbiting the camera with OrbitControls never triggers level navigation).
 */
export function isDragEvent(event, threshold = DRAG_CLICK_THRESHOLD_PX) {
  return (
    typeof event?.delta === "number" &&
    Number.isFinite(event.delta) &&
    event.delta > threshold
  );
}

/**
 * Normalized device coordinates inside [-1, 1] indicate the pointer is over
 * the canvas. Scene.js parks the pointer at (9, 9) initially and on pointerleave.
 */
export function isPointerInViewport(pointer) {
  return (
    Boolean(pointer) &&
    Number.isFinite(pointer.x) &&
    Number.isFinite(pointer.y) &&
    Math.abs(pointer.x) <= 1 &&
    Math.abs(pointer.y) <= 1
  );
}

/**
 * Detects whether pointer coordinates or camera pose changed since the last
 * hover raycast snapshot, allowing static 3D scenes to skip redundant picking.
 */
export function hasViewOrPointerChanged(prev, pointer, camera, eps = 1e-5) {
  if (!prev || !prev.valid) return true;
  if (Math.abs(prev.px - pointer.x) > eps || Math.abs(prev.py - pointer.y) > eps) {
    return true;
  }
  const p = camera.position;
  const q = camera.quaternion;
  return (
    Math.abs(prev.cx - p.x) > eps ||
    Math.abs(prev.cy - p.y) > eps ||
    Math.abs(prev.cz - p.z) > eps ||
    Math.abs(prev.qx - q.x) > eps ||
    Math.abs(prev.qy - q.y) > eps ||
    Math.abs(prev.qz - q.z) > eps ||
    Math.abs(prev.qw - q.w) > eps ||
    Math.abs(prev.zoom - camera.zoom) > eps
  );
}

function captureSnapshot(target, pointer, camera) {
  target.valid = true;
  target.px = pointer.x;
  target.py = pointer.y;
  target.cx = camera.position.x;
  target.cy = camera.position.y;
  target.cz = camera.position.z;
  target.qx = camera.quaternion.x;
  target.qy = camera.quaternion.y;
  target.qz = camera.quaternion.z;
  target.qw = camera.quaternion.w;
  target.zoom = camera.zoom;
}

/**
 * Highlights the hovered instance of an InstancedMesh with `highlightHex` and
 * restores the previously hovered instance to its base color.
 * `getBaseColor(index)` returns the base THREE.Color for an existing item, or
 * null when there is no item at that index. `deps` lists the data the base
 * colors come from; the effect re-runs only on hover or those deps, so an
 * inline getBaseColor arrow does not retrigger it.
 */
export function useInstancedHoverColor(meshRef, hoveredIdx, getBaseColor, highlightHex, deps = []) {
  const prevHoverRef = useRef(null);
  const getBaseColorRef = useRef(getBaseColor);
  getBaseColorRef.current = getBaseColor;
  const highlight = useMemo(() => new THREE.Color(highlightHex), [highlightHex]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !mesh.instanceColor) {
      prevHoverRef.current = hoveredIdx;
      return;
    }
    const baseColorOf = getBaseColorRef.current;
    const prev = prevHoverRef.current;
    if (prev !== null && prev !== hoveredIdx) {
      const base = baseColorOf(prev);
      if (base) mesh.setColorAt(prev, base);
    }
    if (hoveredIdx !== null && baseColorOf(hoveredIdx)) {
      mesh.setColorAt(hoveredIdx, highlight);
    }
    prevHoverRef.current = hoveredIdx;
    mesh.instanceColor.needsUpdate = true;
  }, [hoveredIdx, highlight, ...deps]);
}

/**
 * Gated, throttled 3D hover picker for heavy meshes & instanced scenes.
 * - Skips raycasting completely while the pointer is off-canvas or dragging.
 * - For static meshes (dynamic=false), skips raycasting when neither pointer
 *   nor camera moved.
 * - For rotating/animated meshes (dynamic=true), throttles hover picking.
 * - A custom pick(raycaster) can return a stable hover value or null.
 */
export function useHoverPick(
  targetRef,
  {
    extractHit,
    pick,
    onHover,
    dynamic = false,
    throttleMs = DEFAULT_HOVER_THROTTLE_MS,
    resetKey,
    enabled = true,
  } = {}
) {
  const { raycaster, pointer, camera, gl, events } = useThree();
  const [hovered, setHovered] = useState(null);
  const hoveredRef = useRef(null);
  const draggingRef = useRef(false);
  const lastCheckRef = useRef(-Infinity);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const snapshotRef = useRef({
    valid: false,
    px: 0,
    py: 0,
    cx: 0,
    cy: 0,
    cz: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    zoom: 1,
  });
  const extractHitRef = useRef(extractHit);
  const onHoverRef = useRef(onHover);
  extractHitRef.current = extractHit;
  onHoverRef.current = onHover;

  useEffect(() => {
    const targetEl = events?.connected || gl.domElement;
    if (!targetEl) return undefined;

    const handleDown = (event) => {
      if (event.button === 0) draggingRef.current = true;
    };
    const handleUp = () => {
      draggingRef.current = false;
      snapshotRef.current.valid = false;
    };

    targetEl.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      targetEl.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      draggingRef.current = false;
    };
  }, [events, gl]);

  const commit = useCallback((next) => {
    if (next === hoveredRef.current) return;
    hoveredRef.current = next;
    setHovered(next);
    onHoverRef.current?.(next);
    if (typeof document !== "undefined") {
      document.body.style.cursor = next !== null ? "pointer" : "default";
    }
  }, []);

  useEffect(() => {
    snapshotRef.current.valid = false;
    lastCheckRef.current = -Infinity;
    commit(null);
  }, [enabled, resetKey, commit]);

  useEffect(
    () => () => {
      if (hoveredRef.current !== null && typeof document !== "undefined") {
        document.body.style.cursor = "default";
      }
    },
    []
  );

  useFrame(() => {
    if (!enabledRef.current || (!pick && !targetRef.current)) {
      snapshotRef.current.valid = false;
      commit(null);
      return;
    }

    if (!isPointerInViewport(pointer)) {
      snapshotRef.current.valid = false;
      commit(null);
      return;
    }

    if (draggingRef.current) {
      snapshotRef.current.valid = false;
      return;
    }

    const now = performance.now();
    if (!dynamic) {
      if (!hasViewOrPointerChanged(snapshotRef.current, pointer, camera)) return;
      if (now - lastCheckRef.current < throttleMs) return;
      captureSnapshot(snapshotRef.current, pointer, camera);
    } else if (now - lastCheckRef.current < throttleMs) {
      return;
    }

    lastCheckRef.current = now;
    raycaster.setFromCamera(pointer, camera);
    if (pick) {
      commit(pick(raycaster));
      return;
    }

    const hits = raycaster.intersectObject(targetRef.current);
    const next = hits.length > 0 ? (extractHitRef.current?.(hits[0]) ?? null) : null;
    commit(next);
  });

  return hovered;
}
