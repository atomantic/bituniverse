import React, {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { createSeededRandom, prefersReducedMotion } from "../../utils/sceneKit";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { OrbitControls as ThreeOrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { useFrame, useThree } from "@react-three/fiber";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

/**
 * Generates spherical-shell starfield buffers (positions, HSL colors, sizes).
 */
export function buildStarfieldData({
  radius = 100,
  depth = 50,
  count = 5000,
  saturation = 0,
  factor = 4,
} = {}) {
  const safeCount = Math.max(0, Math.floor(count));
  const positions = new Float32Array(safeCount * 3);
  const colors = new Float32Array(safeCount * 3);
  const sizes = new Float32Array(safeCount);
  if (safeCount === 0) {
    return { positions, colors, sizes };
  }

  const random = createSeededRandom("stars:" + safeCount);
  const color = new THREE.Color();
  const vec = new THREE.Vector3();
  const spherical = new THREE.Spherical();
  let r = radius + depth;
  const increment = depth / safeCount;

  for (let i = 0; i < safeCount; i++) {
    r -= increment * random();
    spherical.set(
      r,
      Math.acos(1 - random() * 2),
      random() * 2 * Math.PI
    );
    vec.setFromSpherical(spherical);
    positions[i * 3] = vec.x;
    positions[i * 3 + 1] = vec.y;
    positions[i * 3 + 2] = vec.z;

    color.setHSL(i / safeCount, saturation, 0.9);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;

    sizes[i] = (0.5 + 0.5 * random()) * factor;
  }

  return { positions, colors, sizes };
}

/**
 * Twinkling circular starfield ShaderMaterial (additive, vertex-colored, optional soft radial fade).
 */
export class StarfieldMaterial extends THREE.ShaderMaterial {
  constructor(fade = false) {
    super({
      uniforms: {
        time: { value: 0.0 },
        fade: { value: fade ? 1.0 : 0.0 },
      },
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      vertexColors: true,
      vertexShader: /* glsl */ `
        uniform float time;
        attribute float size;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 0.5);
          gl_PointSize = size * (30.0 / -mvPosition.z) * (3.0 + sin(time + 100.0));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float fade;
        varying vec3 vColor;
        void main() {
          float opacity = 1.0;
          if (fade == 1.0) {
            float d = distance(gl_PointCoord, vec2(0.5, 0.5));
            opacity = 1.0 / (1.0 + exp(16.0 * (d - 0.25)));
          }
          gl_FragColor = vec4(vColor, opacity);

          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }
}

/**
 * Procedural spherical starfield backdrop.
 */
export const Stars = forwardRef(function Stars(
  {
    radius = 100,
    depth = 50,
    count = 5000,
    saturation = 0,
    factor = 4,
    fade = false,
    speed = 1,
  },
  ref
) {
  const geometry = useMemo(() => {
    const { positions, colors, sizes } = buildStarfieldData({
      radius,
      depth,
      count,
      saturation,
      factor,
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    return geo;
  }, [radius, depth, count, saturation, factor]);

  const material = useMemo(() => new StarfieldMaterial(fade), []);

  useEffect(() => {
    material.uniforms.fade.value = fade ? 1.0 : 0.0;
  }, [material, fade]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((state) => {
    material.uniforms.time.value = prefersReducedMotion() ? 0 : state.clock.elapsedTime * speed;
  });

  return <points ref={ref} geometry={geometry} material={material} />;
});

/**
 * Thin React Three Fiber wrapper around three/examples/jsm/controls/OrbitControls.
 */
export const OrbitControls = forwardRef(function OrbitControls(
  {
    camera,
    domElement,
    enableDamping = true,
    onChange,
    onStart,
    onEnd,
    ...restProps
  },
  ref
) {
  const invalidate = useThree((state) => state.invalidate);
  const defaultCamera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const events = useThree((state) => state.events);

  const explCamera = camera || defaultCamera;
  const explDomElement = domElement || events.connected || gl.domElement;

  const controls = useMemo(
    () => new ThreeOrbitControls(explCamera),
    [explCamera]
  );

  useFrame(() => {
    if (controls.enabled) controls.update();
  }, -1);

  useEffect(() => {
    if (!explDomElement) return undefined;
    controls.connect(explDomElement);
    return () => {
      controls.disconnect();
    };
  }, [controls, explDomElement]);

  useEffect(() => {
    return () => {
      if (controls.domElement) {
        controls.dispose();
      }
    };
  }, [controls]);

  useEffect(() => {
    const handleChange = (e) => {
      invalidate();
      if (onChange) onChange(e);
    };
    const handleStart = (e) => {
      if (onStart) onStart(e);
    };
    const handleEnd = (e) => {
      if (onEnd) onEnd(e);
    };
    controls.addEventListener("change", handleChange);
    controls.addEventListener("start", handleStart);
    controls.addEventListener("end", handleEnd);
    return () => {
      controls.removeEventListener("change", handleChange);
      controls.removeEventListener("start", handleStart);
      controls.removeEventListener("end", handleEnd);
    };
  }, [controls, invalidate, onChange, onStart, onEnd]);

  return (
    <primitive
      ref={ref}
      object={controls}
      enableDamping={enableDamping}
      {...restProps}
    />
  );
});

/**
 * Projects a 3D Object3D's world position to 2D viewport pixel coordinates.
 */
export function calculateScreenPosition(object, camera, size) {
  _v1.setFromMatrixPosition(object.matrixWorld);
  _v1.project(camera);
  const widthHalf = size.width / 2;
  const heightHalf = size.height / 2;
  return [_v1.x * widthHalf + widthHalf, -(_v1.y * heightHalf) + heightHalf];
}

/**
 * Returns true if the 3D Object3D lies behind the camera's forward hemisphere.
 */
export function isObjectBehindCamera(object, camera) {
  const objectPos = _v1.setFromMatrixPosition(object.matrixWorld);
  const cameraPos = _v2.setFromMatrixPosition(camera.matrixWorld);
  const deltaCamObj = objectPos.sub(cameraPos);
  const camDir = camera.getWorldDirection(_v3);
  return deltaCamObj.angleTo(camDir) > Math.PI / 2;
}

/**
 * Maps an object's distance from the camera linearly onto zIndexRange.
 */
export function calculateObjectZIndex(object, camera, zIndexRange) {
  if (
    camera instanceof THREE.PerspectiveCamera ||
    camera instanceof THREE.OrthographicCamera
  ) {
    const span = camera.far - camera.near;
    if (span === 0) return Math.round(zIndexRange[0]);
    const objectPos = _v1.setFromMatrixPosition(object.matrixWorld);
    const cameraPos = _v2.setFromMatrixPosition(camera.matrixWorld);
    const dist = objectPos.distanceTo(cameraPos);
    const A = (zIndexRange[1] - zIndexRange[0]) / span;
    const B = zIndexRange[1] - A * camera.far;
    return Math.round(A * dist + B);
  }
  return undefined;
}

/**
 * Synchronizes a projected HTML overlay element with a 3D anchor group.
 */
export function updateHtmlOverlay(
  el,
  group,
  camera,
  size,
  tracking,
  { eps = 0.001, zIndexRange = [16777271, 0] } = {}
) {
  if (!el || !group) return false;
  camera.updateMatrixWorld();
  group.updateWorldMatrix(true, false);
  const vec = calculateScreenPosition(group, camera, size);
  const visible = !isObjectBehindCamera(group, camera);

  const labelWidth = el.firstElementChild?.offsetWidth ?? 0;
  const inset = labelWidth / 2 + 8;
  if (labelWidth && size.width > inset * 2) {
    vec[0] = THREE.MathUtils.clamp(vec[0], inset, size.width - inset);
  }

  const moved =
    !tracking.initialized ||
    tracking.visible !== visible ||
    Math.abs(tracking.zoom - camera.zoom) > eps ||
    Math.abs(tracking.position[0] - vec[0]) > eps ||
    Math.abs(tracking.position[1] - vec[1]) > eps;

  if (!moved) return false;

  if (!tracking.initialized || tracking.visible !== visible) {
    el.style.display = visible ? "block" : "none";
    tracking.visible = visible;
  }

  const zIndex = calculateObjectZIndex(group, camera, zIndexRange);
  if (zIndex !== undefined) {
    el.style.zIndex = `${zIndex}`;
  }
  el.style.transform = `translate3d(${vec[0]}px,${vec[1]}px,0)`;
  tracking.position = vec;
  tracking.zoom = camera.zoom;
  tracking.initialized = true;
  return true;
}

/**
 * Projects a DOM tooltip/label anchored to a 3D position in the R3F scene graph.
 */
export const Html = forwardRef(function Html(
  {
    children,
    eps = 0.001,
    style,
    className,
    center = false,
    zIndexRange = [16777271, 0],
    ...groupProps
  },
  ref
) {
  const { gl, camera, scene, size, events } = useThree();
  const elRef = useRef(null);
  const rootRef = useRef(null);
  const groupRef = useRef(null);
  const trackingRef = useRef({
    initialized: false,
    visible: true,
    zoom: 0,
    position: [0, 0],
  });

  const target = events.connected || gl.domElement?.parentNode;

  const hasDocument = typeof document !== "undefined";

  useIsomorphicLayoutEffect(() => {
    if (!hasDocument) return undefined;
    const el = document.createElement("div");
    el.style.cssText =
      "position:absolute;top:0;left:0;transform-origin:0 0;display:none;";
    elRef.current = el;

    const currentRoot = createRoot(el);
    rootRef.current = currentRoot;
    trackingRef.current = {
      initialized: false,
      visible: false,
      zoom: 0,
      position: [0, 0],
    };

    if (groupRef.current) {
      scene.updateMatrixWorld();
      updateHtmlOverlay(el, groupRef.current, camera, size, trackingRef.current, {
        eps,
        zIndexRange,
      });
    }

    if (target) {
      target.appendChild(el);
    }

    return () => {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
      elRef.current = null;
      rootRef.current = null;
      // Defer unmount on detached element to avoid React 18 sync-unmount warnings
      queueMicrotask(() => currentRoot.unmount());
    };
  }, [target, hasDocument]);

  const innerStyle = useMemo(
    () => ({
      position: "absolute",
      transform: center ? "translate3d(-50%,-50%,0)" : "none",
      ...style,
    }),
    [center, style]
  );

  useIsomorphicLayoutEffect(() => {
    if (!rootRef.current) return;
    rootRef.current.render(
      <div ref={ref} style={innerStyle} className={className}>
        {children}
      </div>
    );
  });

  useFrame(() => {
    updateHtmlOverlay(
      elRef.current,
      groupRef.current,
      camera,
      size,
      trackingRef.current,
      { eps, zIndexRange }
    );
  });

  return <group ref={groupRef} {...groupProps} />;
});
