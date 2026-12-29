import React, {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { createSeededRandom, motionTime, prefersReducedMotion } from "../../utils/sceneKit";
import {
  quantumFieldVertexShader,
  quantumFieldFragmentShader,
} from "../../shaders/CosmicShaders";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { OrbitControls as ThreeOrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { useFrame, useThree } from "@react-three/fiber";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const HTML_EPS = 0.001;
const MAX_Z_INDEX = 16777271;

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
 * Twinkling circular starfield ShaderMaterial (additive, vertex-colored, soft radial fade).
 */
export class StarfieldMaterial extends THREE.ShaderMaterial {
  constructor() {
    super({
      uniforms: {
        time: { value: 0.0 },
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
        varying vec3 vColor;
        void main() {
          float d = distance(gl_PointCoord, vec2(0.5, 0.5));
          float opacity = 1.0 / (1.0 + exp(16.0 * (d - 0.25)));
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

  const material = useMemo(() => new StarfieldMaterial(), []);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((state) => {
    material.uniforms.time.value = prefersReducedMotion() ? 0 : state.clock.elapsedTime * speed;
  });

  return <points ref={ref} geometry={geometry} material={material} />;
});

/**
 * Translucent shimmering quantum field sphere shared by the deep-zoom atom, quark
 * and key views. Time follows motionTime(clock), so reduced motion freezes it.
 */
export function QuantumFieldShell({
  radius,
  segments = 48,
  scale,
  colorA,
  colorB,
  pulseAmp,
  opacity,
  side = THREE.DoubleSide,
}) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: quantumFieldVertexShader,
        fragmentShader: quantumFieldFragmentShader,
        uniforms: {
          colorA: { value: new THREE.Color(colorA) },
          colorB: { value: new THREE.Color(colorB) },
          time: { value: 0 },
          pulseAmp: { value: pulseAmp },
          opacity: { value: opacity },
        },
        transparent: true,
        side,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [colorA, colorB, pulseAmp, opacity, side]
  );

  useEffect(() => () => mat.dispose(), [mat]);

  useFrame(({ clock }) => {
    mat.uniforms.time.value = motionTime(clock);
  });

  return (
    <mesh material={mat} scale={scale}>
      <sphereGeometry args={[radius, segments, segments]} />
    </mesh>
  );
}

/**
 * Thin React Three Fiber wrapper around three/examples/jsm/controls/OrbitControls.
 */
export const OrbitControls = forwardRef(function OrbitControls(
  {
    enableDamping = true,
    onStart,
    ...restProps
  },
  ref
) {
  const invalidate = useThree((state) => state.invalidate);
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const events = useThree((state) => state.events);

  const domElement = events.connected || gl.domElement;

  const controls = useMemo(
    () => new ThreeOrbitControls(camera),
    [camera]
  );

  useFrame(() => {
    if (controls.enabled) controls.update();
  }, -1);

  useEffect(() => {
    if (!domElement) return undefined;
    controls.connect(domElement);
    return () => {
      controls.disconnect();
    };
  }, [controls, domElement]);

  useEffect(() => {
    return () => {
      if (controls.domElement) {
        controls.dispose();
      }
    };
  }, [controls]);

  useEffect(() => {
    const handleChange = () => invalidate();
    controls.addEventListener("change", handleChange);
    if (onStart) controls.addEventListener("start", onStart);
    return () => {
      controls.removeEventListener("change", handleChange);
      if (onStart) controls.removeEventListener("start", onStart);
    };
  }, [controls, invalidate, onStart]);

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
 * Maps an object's distance from the camera linearly onto [MAX_Z_INDEX, 0].
 */
export function calculateObjectZIndex(object, camera) {
  if (
    camera instanceof THREE.PerspectiveCamera ||
    camera instanceof THREE.OrthographicCamera
  ) {
    const span = camera.far - camera.near;
    if (span === 0) return MAX_Z_INDEX;
    const objectPos = _v1.setFromMatrixPosition(object.matrixWorld);
    const cameraPos = _v2.setFromMatrixPosition(camera.matrixWorld);
    const dist = objectPos.distanceTo(cameraPos);
    return Math.round(((camera.far - dist) / span) * MAX_Z_INDEX);
  }
  return undefined;
}

/**
 * Synchronizes a projected HTML overlay element with a 3D anchor group.
 */
export function updateHtmlOverlay(el, group, camera, size, tracking) {
  if (!el || !group) return false;
  camera.updateMatrixWorld();
  group.updateWorldMatrix(true, false);
  const vec = calculateScreenPosition(group, camera, size);
  const visible = !isObjectBehindCamera(group, camera);

  const labelWidth = tracking.labelWidth ?? el.firstElementChild?.offsetWidth ?? 0;
  const inset = labelWidth / 2 + 8;
  if (labelWidth && size.width > inset * 2) {
    vec[0] = THREE.MathUtils.clamp(vec[0], inset, size.width - inset);
  }

  const moved =
    !tracking.initialized ||
    tracking.visible !== visible ||
    Math.abs(tracking.zoom - camera.zoom) > HTML_EPS ||
    Math.abs(tracking.position[0] - vec[0]) > HTML_EPS ||
    Math.abs(tracking.position[1] - vec[1]) > HTML_EPS;

  if (!moved) return false;

  if (!tracking.initialized || tracking.visible !== visible) {
    el.style.display = visible ? "block" : "none";
    tracking.visible = visible;
  }

  const zIndex = calculateObjectZIndex(group, camera);
  if (zIndex !== undefined) {
    el.style.zIndex = `${zIndex}`;
  }
  el.style.transform = `translate3d(${vec[0]}px,${vec[1]}px,0)`;
  tracking.position = vec;
  tracking.zoom = camera.zoom;
  tracking.initialized = true;
  return true;
}

function HtmlContent({ style, children, tracking }) {
  const labelRef = useRef(null);

  useIsomorphicLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return undefined;
    const label = labelRef.current;
    const observer = new ResizeObserver(() => {
      tracking.labelWidth = label.offsetWidth;
    });
    // The positioned wrapper has no intrinsic width. Observe the label itself.
    observer.observe(label, { box: "border-box" });
    return () => observer.disconnect();
  }, [tracking]);

  useIsomorphicLayoutEffect(() => {
    if (typeof ResizeObserver !== "undefined") return undefined;
    const frame = requestAnimationFrame(() => {
      tracking.labelWidth = labelRef.current.offsetWidth;
    });
    return () => cancelAnimationFrame(frame);
  }, [style, children, tracking]);

  return <div ref={labelRef} style={style}>{children}</div>;
}

/**
 * Projects a DOM tooltip/label anchored to a 3D position in the R3F scene graph.
 */
export function Html({ position, center = false, style, children }) {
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
      labelWidth: 0,
      zoom: 0,
      position: [0, 0],
    };

    if (groupRef.current) {
      scene.updateMatrixWorld();
      updateHtmlOverlay(el, groupRef.current, camera, size, trackingRef.current);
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
      <HtmlContent style={innerStyle} tracking={trackingRef.current}>{children}</HtmlContent>
    );
  }, [target, hasDocument, innerStyle, children]);

  useFrame(() => {
    updateHtmlOverlay(
      elRef.current,
      groupRef.current,
      camera,
      size,
      trackingRef.current
    );
  });

  return <group ref={groupRef} position={position} />;
}
