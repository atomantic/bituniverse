import { useEffect, useRef, useState } from "react";
import { useThree, useFrame } from "./threeHost";
import * as THREE from "three";

/**
 * Deterministic seeded PRNG (Mulberry32) so every view generates rich,
 * reproducible geometry without noisy hash modulo artifacts.
 */
export function createSeededRandom(seed) {
  let a = typeof seed === "number" ? seed | 0 : 0;
  if (typeof seed === "string") {
    for (let i = 0; i < seed.length; i++) {
      a = (Math.imul(31, a) + seed.charCodeAt(i)) | 0;
    }
  }
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * True when the user asked the OS or browser to reduce motion. Read per call so
 * a change applies without a reload.
 */
export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

/** Animation clock for scene loops: frozen at 0 under reduced motion. */
export function motionTime(clock) {
  return prefersReducedMotion() ? 0 : clock.getElapsedTime();
}

/** Animation step for scene loops: 0 under reduced motion. */
export function motionDelta(delta) {
  return prefersReducedMotion() ? 0 : delta;
}

/**
 * Gate for static reduced-motion frames. Call once per frame with the frame's
 * inputs (mesh, data, active item). Returns true only when reduced motion is on
 * and every input is identical to the last frame that was rendered, so the
 * caller can skip rebuilding and re-uploading unchanged instance matrices.
 * Normal-motion frames clear the record.
 */
export function createStaticFrameGate() {
  let last = null;
  return function isStaticFrameCurrent(reduced, inputs) {
    if (!reduced) {
      last = null;
      return false;
    }
    const same =
      last !== null &&
      last.length === inputs.length &&
      inputs.every((value, i) => Object.is(value, last[i]));
    last = inputs;
    return same;
  };
}

/**
 * Smooth 2D value noise & fBm (true interpolated gradient/value noise,
 * NOT discontinuous white-noise sin-fract!) for organic terrain, ridges,
 * craters, rivers, and clouds.
 */
function hash2(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function smoothNoise2D(x, y, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);

  const ab = a + (b - a) * ux;
  const cd = c + (d - c) * ux;
  return (ab + (cd - ab) * uy) * 2 - 1;
}

export function smoothFbm2D(x, y, seed = 0, octaves = 5, lacunarity = 2.05, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * smoothNoise2D(x * freq, y * freq, seed + i * 97);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

export function ridgedFbm2D(x, y, seed = 0, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(smoothNoise2D(x * freq, y * freq, seed + i * 131));
    n = n * n * weight;
    weight = Math.max(0.2, Math.min(1, n * 1.8));
    sum += n * amp;
    norm += amp;
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum / norm;
}

/**
 * Shared planet-type biome visual themes so descending from Planet ->
 * Region -> Sector -> Area -> Ground -> Grain keeps full visual continuity
 * with the parent planet's geology and atmosphere!
 */
export function getPlanetBiomeTheme(planetTypeId) {
  const themes = {
    // 0: GAS_GIANT (floating cloud-deck / metallic core strata)
    0: {
      name: "Gas Giant Storm Deck",
      sky: "#181028",
      fog: "#241638",
      fogNear: 28,
      fogFar: 95,
      sunColor: "#ffe3b0",
      fillColor: "#8a5cf5",
      waterColor: "#4f2d1a",
      waterEmissive: "#b85c1e",
      waterEmissiveIntensity: 0.35,
      palette: ["#3a2117", "#7c4a26", "#c48b47", "#e8c488", "#fff0d1"],
      accent: "#ffae52",
      grainColors: ["#d4a265", "#b87938", "#e8c488", "#7c4a26", "#ffe3a8"],
      featureType: "stormSpires",
      isLiquidEmissive: true,
    },
    // 1: ICE_GIANT
    1: {
      name: "Cryo-Methane Basin",
      sky: "#081426",
      fog: "#0f2340",
      fogNear: 28,
      fogFar: 95,
      sunColor: "#d6f2ff",
      fillColor: "#4df4ff",
      waterColor: "#103b66",
      waterEmissive: "#1c7eb8",
      waterEmissiveIntensity: 0.28,
      palette: ["#153152", "#285c8a", "#5aa4cf", "#a6def5", "#ebf9ff"],
      accent: "#4df4ff",
      grainColors: ["#7fd3f7", "#4ba3d4", "#c9f0ff", "#2f6b99", "#e6faff"],
      featureType: "iceCrystals",
      isLiquidEmissive: false,
    },
    // 2: ROCKY
    2: {
      name: "Basalt Highlands",
      sky: "#100c14",
      fog: "#1d1522",
      fogNear: 30,
      fogFar: 98,
      sunColor: "#ffeedb",
      fillColor: "#8d99ae",
      waterColor: "#241d26",
      waterEmissive: "#000000",
      waterEmissiveIntensity: 0,
      palette: ["#2c2220", "#554238", "#7f6856", "#a8917b", "#d6c3ad"],
      accent: "#e2b887",
      grainColors: ["#9c836c", "#705948", "#c2aa8e", "#52433a", "#d9c6b0"],
      featureType: "basaltPillars",
      isLiquidEmissive: false,
    },
    // 3: DESERT
    3: {
      name: "Dune Sea & Canyons",
      sky: "#1c1118",
      fog: "#331e24",
      fogNear: 28,
      fogFar: 92,
      sunColor: "#ffdf9e",
      fillColor: "#d47a4a",
      waterColor: "#4d2f18",
      waterEmissive: "#000000",
      waterEmissiveIntensity: 0,
      palette: ["#5c3318", "#945622", "#c98536", "#e5b665", "#f7ddb0"],
      accent: "#ffb347",
      grainColors: ["#e0b060", "#c78b3c", "#f2cf88", "#9e6328", "#fae0a8"],
      featureType: "mesaSpires",
      isLiquidEmissive: false,
    },
    // 4: ICE
    4: {
      name: "Glacial Rift",
      sky: "#091324",
      fog: "#132642",
      fogNear: 30,
      fogFar: 98,
      sunColor: "#e6f7ff",
      fillColor: "#6be5ff",
      waterColor: "#0e385c",
      waterEmissive: "#2486bd",
      waterEmissiveIntensity: 0.25,
      palette: ["#1e4466", "#427ea3", "#7db8d9", "#c2e7f7", "#f2fbff"],
      accent: "#7df4ff",
      grainColors: ["#a8e0f5", "#6bb3d6", "#e3f8ff", "#498cb3", "#ffffff"],
      featureType: "iceCrystals",
      isLiquidEmissive: false,
    },
    // 5: OCEAN
    5: {
      name: "Pelagic Archipelago",
      sky: "#071426",
      fog: "#0e2745",
      fogNear: 30,
      fogFar: 98,
      sunColor: "#fff4d6",
      fillColor: "#38b6ff",
      waterColor: "#0a4375",
      waterEmissive: "#0f78a8",
      waterEmissiveIntensity: 0.22,
      palette: ["#0d3659", "#1d7a85", "#bfa87a", "#3d8556", "#88bf7a"],
      accent: "#4df4ff",
      grainColors: ["#d4c39a", "#8db8a8", "#ebe0c2", "#5fa39c", "#f7f0dc"],
      featureType: "coralTrees",
      isLiquidEmissive: false,
    },
    // 6: PARADISE
    6: {
      name: "Emerald Biosphere",
      sky: "#0c192b",
      fog: "#162d47",
      fogNear: 32,
      fogFar: 100,
      sunColor: "#fff5dc",
      fillColor: "#5cc8ff",
      waterColor: "#0e4d7a",
      waterEmissive: "#16759c",
      waterEmissiveIntensity: 0.18,
      palette: ["#1d4d3e", "#2d7548", "#4d9e50", "#8d7c60", "#dce8e2"],
      accent: "#7bffa0",
      grainColors: ["#cfb88c", "#9e8b6a", "#e6d4ad", "#7a9e74", "#f0e3c7"],
      featureType: "forest",
      isLiquidEmissive: false,
    },
    // 7: DWARF
    7: {
      name: "Cratered Regolith",
      sky: "#06060d",
      fog: "#10101e",
      fogNear: 32,
      fogFar: 100,
      sunColor: "#e8ecf5",
      fillColor: "#637096",
      waterColor: "#14141f",
      waterEmissive: "#000000",
      waterEmissiveIntensity: 0,
      palette: ["#22222c", "#424352", "#67697a", "#9294a6", "#c9cbd9"],
      accent: "#9bb8ff",
      grainColors: ["#7a7d8f", "#565866", "#a6a9bd", "#3e404d", "#cfd2e0"],
      featureType: "basaltPillars",
      isLiquidEmissive: false,
    },
    // 8: TOXIC
    8: {
      name: "Sulfur Fumarole Basin",
      sky: "#0f170a",
      fog: "#1c2b12",
      fogNear: 26,
      fogFar: 88,
      sunColor: "#e6ff9e",
      fillColor: "#7cff40",
      waterColor: "#33540a",
      waterEmissive: "#8be619",
      waterEmissiveIntensity: 0.55,
      palette: ["#1e2912", "#3b541c", "#6f8c26", "#a8cc35", "#dcff66"],
      accent: "#b7ff3d",
      grainColors: ["#8eb52b", "#5c7a1a", "#c9eb42", "#405412", "#e4ff7a"],
      featureType: "ventSpires",
      isLiquidEmissive: true,
    },
    // 9: LAVA
    9: {
      name: "Volcanic Caldera",
      sky: "#140608",
      fog: "#260b0c",
      fogNear: 26,
      fogFar: 88,
      sunColor: "#ff9b54",
      fillColor: "#ff4518",
      waterColor: "#b81d00",
      waterEmissive: "#ff5500",
      waterEmissiveIntensity: 1.3,
      palette: ["#181014", "#2e1c20", "#4d2724", "#8a321a", "#ff6e1a"],
      accent: "#ff6a2b",
      grainColors: ["#3b2c30", "#693122", "#d94a14", "#241b1e", "#ff8426"],
      featureType: "basaltPillars",
      isLiquidEmissive: true,
    },
  };
  return themes[planetTypeId] ?? themes[6];
}

/**
 * Smooth cinematic camera arrival rig.
 * Fixes the GalaxyView camera.up = [0,0,1] leak and smoothly eases the camera
 * from an approach position to the target vantage on mount or key change,
 * immediately yielding as soon as the user drags or zooms OrbitControls.
 */
export const RESET_CAMERA_EVENT = "bituniverse:reset-camera";
export const CAMERA_EVENT = "bituniverse:camera";
export const CAMERA_ROTATE_STEP = Math.PI / 12;

const CAMERA_ROTATE_COMMANDS = new Set(["left", "right", "up", "down"]);
const POLAR_EPSILON = 1e-6;
const _defaultOrbitTarget = new THREE.Vector3();

export function isCameraRotateCommand(command) {
  return CAMERA_ROTATE_COMMANDS.has(command);
}

/**
 * Orbit camera.position around controls.target (or fallbackTarget) by `step` radians,
 * clamped to the controls' polar and azimuth limits, then call controls.update().
 */
export function rotateCameraAroundTarget(
  camera,
  controls,
  direction,
  fallbackTarget = _defaultOrbitTarget,
  step = CAMERA_ROTATE_STEP
) {
  if (!camera || !isCameraRotateCommand(direction)) return false;
  const target = controls?.target ?? fallbackTarget ?? _defaultOrbitTarget;
  const offset = camera.position.clone().sub(target);
  if (offset.lengthSq() === 0) return false;

  const spherical = new THREE.Spherical().setFromVector3(offset);
  if (direction === "left") spherical.theta -= step;
  else if (direction === "right") spherical.theta += step;
  else if (direction === "up") spherical.phi -= step;
  else if (direction === "down") spherical.phi += step;

  const minPolar = Math.max(POLAR_EPSILON, controls?.minPolarAngle ?? 0);
  const maxPolar = Math.min(Math.PI - POLAR_EPSILON, controls?.maxPolarAngle ?? Math.PI);
  spherical.phi = THREE.MathUtils.clamp(spherical.phi, minPolar, maxPolar);

  const minAzimuth = controls?.minAzimuthAngle ?? -Infinity;
  const maxAzimuth = controls?.maxAzimuthAngle ?? Infinity;
  spherical.theta = THREE.MathUtils.clamp(spherical.theta, minAzimuth, maxAzimuth);

  offset.setFromSpherical(spherical);
  camera.position.copy(target).add(offset);
  if (controls?.update) {
    controls.update();
  } else {
    camera.lookAt(target);
  }
  return true;
}

function aimCamera(camera, controls, target) {
  if (controls) {
    controls.target.copy(target);
    controls.update();
  } else {
    camera.lookAt(target);
  }
}

export function CameraArrival({
  position = [0, 14, 22],
  startOffset = [0, 8, 16],
  target = [0, 0, 0],
  controlsRef,
  resetKey,
  focusKey,
  getFocusPosition,
  focusSpeed = 1.65,
}) {
  const { camera, clock } = useThree();
  const animRef = useRef({ active: false });
  const targetVecRef = useRef(new THREE.Vector3());
  const [manualReset, setManualReset] = useState(0);
  const isManualResetRef = useRef(false);

  useEffect(() => {
    const handleReset = () => {
      animRef.current.active = false;
      isManualResetRef.current = true;
      setManualReset((c) => c + 1);
    };
    const handleRotate = ({ detail }) => {
      if (!isCameraRotateCommand(detail)) return;
      animRef.current.active = false;
      rotateCameraAroundTarget(camera, controlsRef?.current, detail, targetVecRef.current);
    };
    window.addEventListener(RESET_CAMERA_EVENT, handleReset);
    window.addEventListener(CAMERA_EVENT, handleRotate);
    return () => {
      window.removeEventListener(RESET_CAMERA_EVENT, handleReset);
      window.removeEventListener(CAMERA_EVENT, handleRotate);
    };
  }, [camera, controlsRef]);

  useEffect(() => {
    const fromCurrent = isManualResetRef.current;
    isManualResetRef.current = false;
    camera.up.set(0, 1, 0);
    const reducedMotion = prefersReducedMotion();
    const end = new THREE.Vector3(position[0], position[1], position[2]);
    const start = reducedMotion ? end : fromCurrent
      ? camera.position.clone()
      : new THREE.Vector3(
          position[0] + startOffset[0],
          position[1] + startOffset[1],
          position[2] + startOffset[2]
        );
    const tgt = targetVecRef.current.fromArray(target);

    camera.position.copy(start);
    camera.lookAt(tgt);
    camera.updateProjectionMatrix();

    if (controlsRef?.current) {
      controlsRef.current.target.copy(tgt);
      controlsRef.current.update();
    }

    animRef.current = {
      active: !reducedMotion,
      progress: reducedMotion ? 1 : 0,
      speed: 1.45,
      start,
      end,
      ease: (progress) => 1 - Math.pow(1 - progress, 3),
    };

    const controls = controlsRef?.current;
    const cancel = () => {
      animRef.current.active = false;
    };
    controls?.addEventListener("start", cancel);
    return () => {
      controls?.removeEventListener("start", cancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, manualReset, camera]);

  useEffect(() => {
    if (focusKey == null) return;
    const position = getFocusPosition?.(clock);
    if (!position) return;

    const end = new THREE.Vector3().fromArray(position);
    if (prefersReducedMotion()) {
      animRef.current.active = false;
      camera.position.copy(end);
      aimCamera(camera, controlsRef?.current, targetVecRef.current);
      return;
    }

    const flight = {
      active: true,
      progress: 0,
      speed: focusSpeed,
      start: camera.position.clone(),
      end,
      ease: (progress) => THREE.MathUtils.smootherstep(progress, 0, 1),
    };
    animRef.current = flight;
    return () => {
      flight.active = false;
    };
  }, [camera, clock, controlsRef, focusKey, focusSpeed, getFocusPosition]);

  useFrame((_, delta) => {
    const flight = animRef.current;
    if (!flight.active) return;
    flight.progress = Math.min(1, flight.progress + Math.min(delta, 0.05) * flight.speed);
    camera.position.lerpVectors(flight.start, flight.end, flight.ease(flight.progress));
    aimCamera(camera, controlsRef?.current, targetVecRef.current);
    if (flight.progress >= 1) flight.active = false;
  });

  return null;
}

/**
 * Shared soft radial bokeh particle texture (eliminates boxy square WebGL points).
 */
let _softParticleTexture = null;
export function getSoftParticleTexture() {
  if (_softParticleTexture) return _softParticleTexture;
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.65)");
  grad.addColorStop(0.7, "rgba(255,255,255,0.18)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _softParticleTexture = tex;
  return tex;
}

/**
 * GLSL 3D Simplex Noise chunk reusable across Star, Planet, Cloud,
 * Ocean, and Quantum Field shaders.
 */
export const GLSL_SIMPLEX_3D = `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}

float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0/7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}

vec4 snoiseGrad(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0/7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m1 = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  vec4 m2 = m1 * m1;
  vec4 m4 = m2 * m2;
  vec4 px = vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3));
  vec4 temp = -8.0 * m2 * m1 * px;
  vec3 grad = temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3
            + m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3;
  return 42.0 * vec4(dot(m4, px), grad);
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * snoise(p);
    p = p * 2.03 + vec3(17.1, 31.7, 11.3);
    a *= 0.5;
  }
  return v;
}

vec4 fbm3Grad(vec3 p) {
  float v = 0.0;
  vec3 g = vec3(0.0);
  float a = 0.5;
  float freq = 1.0;
  for (int i = 0; i < 5; i++) {
    vec4 n = snoiseGrad(p);
    v += a * n.x;
    g += (a * freq) * n.yzw;
    p = p * 2.03 + vec3(17.1, 31.7, 11.3);
    freq *= 2.03;
    a *= 0.5;
  }
  return vec4(v, g);
}

float ridgedFbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(snoise(p));
    v += a * n * n;
    p = p * 2.1 + vec3(13.7, 7.3, 23.1);
    a *= 0.5;
  }
  return v;
}

vec4 ridgedFbm3Grad(vec3 p) {
  float v = 0.0;
  vec3 g = vec3(0.0);
  float a = 0.5;
  float freq = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 s = snoiseGrad(p);
    float n = 1.0 - abs(s.x);
    v += a * n * n;
    float sgn = s.x / sqrt(s.x * s.x + 1e-4);
    g += (-2.0 * a * freq * n * sgn) * s.yzw;
    p = p * 2.1 + vec3(13.7, 7.3, 23.1);
    freq *= 2.1;
    a *= 0.5;
  }
  return vec4(v, g);
}
`;
