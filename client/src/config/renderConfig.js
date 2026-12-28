// Star count used to validate star ids until issue #137 removes the duplicate range check.
export const NUM_STARS = 100000000000;

// Camera settings — Y-up cinematic 3D oblique hero framing with breathing room for halo clusters
export const CAMERA = {
  position: [0, 10500, 18500],
  fov: 48,
  near: 1,
  far: 450000,
  up: [0, 1, 0],
};

// Orbit controls settings — fly from cosmic overview right into the Supermassive Black Hole core
export const ORBIT_CONTROLS = {
  minDistance: 95,
  maxDistance: 44000,
  maxPolarAngle: Math.PI,
  dampingFactor: 0.08,
  screenSpacePanning: false,
  enableDamping: true,
  rotateSpeed: 0.55,
  zoomSpeed: 0.85,
  panSpeed: 0.55,
  enableZoom: true,
  enableRotate: true,
  enablePan: true,
  target: [0, 0, 0],
};

// Fog settings (distant subtle cosmic depth falloff)
export const FOG = {
  color: "#030619",
  near: 45000,
  far: 240000,
};

// Bloom effect parameters (balanced for HDR UnrealBloomPass: luminous glow while keeping stars & dust crisp)
export const BLOOM_PARAMS = {
  bloomStrength: 0.42,
  bloomThreshold: 0.68,
  bloomRadius: 0.52,
};
