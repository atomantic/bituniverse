import * as THREE from "three";
import {
  generateGalaxyConfig,
  SeededRng,
} from "../../utils/galaxyConfigGenerator";
import { starTypes } from "../../config/starDistributions";
import { STARS_PER_GALAXY } from "../../utils/keyspaceHierarchy";
import {
  buildStarSpatialIndex,
  pickStarInSpatialIndex,
} from "../../utils/starSpatialIndex";
import {
  gasDiskVertex, gasDiskFragment,
  GAS_DISK_HIDDEN_WITHIN,
  BULGE_HIDDEN_WITHIN,
  BLACK_HOLE_HIDDEN_BEYOND,
  galaxyStarVertexShader,
  galaxyStarFragmentShader,
  volumetricBulgeVertexShader,
  volumetricBulgeFragmentShader,
  volumetricNebulaVertexShader,
  volumetricNebulaFragmentShader,
  darkDustVertexShader,
  darkDustFragmentShader,
  blackHoleHorizonVertexShader,
  blackHoleHorizonFragmentShader,
  accretionDiskVertexShader,
  accretionDiskFragmentShader,
  relativisticJetVertexShader,
  relativisticJetFragmentShader,
  deepFieldGalaxiesVertexShader,
  deepFieldGalaxiesFragmentShader,
} from "../../shaders/GalaxyShaders";
import { motionDelta } from "../../utils/sceneKit";

// Fast Box-Muller Gaussian sample using a deterministic PRNG
function seededGaussian(rng) {
  const u1 = Math.max(rng.next(), 1e-7);
  const u2 = rng.next();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

// ---------------------------------------------------------------------------
// Pre-baked 256x256 Procedural Multi-Octave FBM Cloud & Filament Dust Textures
// Computed once per session (~10ms) and shared across galaxies -> locked 60fps!
// ---------------------------------------------------------------------------
let _cachedCloudTex = null;
let _cachedDustTex = null;

function hash2d(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function vnoise2d(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2d(x, y, seed, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * vnoise2d(x * freq, y * freq, seed + i * 31);
    const nx = x * 0.8 - y * 0.6;
    const ny = x * 0.6 + y * 0.8;
    x = nx + 3.17;
    y = ny + 5.41;
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

function getSharedProceduralTextures() {
  if (_cachedCloudTex && _cachedDustTex) {
    return { cloudMap: _cachedCloudTex, dustMap: _cachedDustTex };
  }

  const size = 256;
  // One byte per texel: both sprite shaders sample only .r
  const cloudData = new Uint8Array(size * size);
  const dustData = new Uint8Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) / size - 0.5;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size - 0.5;
      const r = Math.hypot(nx, ny);
      const offset = y * size + x;

      // Outside the sprite circle both arrays keep their initial zero
      if (r >= 0.495) continue;

      const radial = Math.exp(-r * r * 10.5) * THREE.MathUtils.smoothstep(0.495 - r, 0, 0.3);

      // Soft billowing FBM ionized gas wisp
      const cn1 = fbm2d(nx * 5.2 + 4.1, ny * 5.2 + 2.3, 101, 4);
      const cn2 = fbm2d(nx * 9.0 + cn1 * 1.1, ny * 9.0 - cn1 * 0.9, 203, 3);
      const cloudVal = THREE.MathUtils.clamp(
        radial * (0.28 + 0.95 * THREE.MathUtils.smoothstep(cn1 * 0.6 + cn2 * 0.45, 0.22, 0.82)),
        0,
        1
      );
      cloudData[offset] = Math.round(cloudVal * 255);

      // Fractured turbulent filamentary interstellar dust tendrils (stretched & lacy, never a solid blob!)
      const dn1 = fbm2d(nx * 4.4 + 1.7, ny * 7.8 + 6.2, 409, 4);
      const dn2 = fbm2d(nx * 10.5 + dn1 * 1.4, ny * 14.5 - dn1 * 1.2, 521, 3);
      // Carve lace-like gaps through dust so stars & backlit nebula peek through!
      const ridge = 1.0 - Math.abs(dn1 * 2.0 - 1.0);
      const filament = THREE.MathUtils.smoothstep(ridge * 0.65 + dn2 * 0.45, 0.44, 0.88);
      const dustVal = THREE.MathUtils.clamp(radial * filament * 1.15, 0, 1);
      dustData[offset] = Math.round(dustVal * 255);
    }
  }

  _cachedCloudTex = new THREE.DataTexture(cloudData, size, size, THREE.RedFormat);
  _cachedCloudTex.minFilter = THREE.LinearFilter;
  _cachedCloudTex.magFilter = THREE.LinearFilter;
  _cachedCloudTex.needsUpdate = true;

  _cachedDustTex = new THREE.DataTexture(dustData, size, size, THREE.RedFormat);
  _cachedDustTex.minFilter = THREE.LinearFilter;
  _cachedDustTex.magFilter = THREE.LinearFilter;
  _cachedDustTex.needsUpdate = true;

  return { cloudMap: _cachedCloudTex, dustMap: _cachedDustTex };
}

const sharedStarIds = new Map();

function getSharedStarIds(total) {
  let ids = sharedStarIds.get(total);
  if (!ids) {
    ids = new Float32Array(total);
    for (let i = 0; i < total; i++) ids[i] = i;
    sharedStarIds.set(total, ids);
  }
  return ids;
}

function createLinearPalette(hexColors) {
  // Keep Three.js's double precision until the final write to the vertex buffer.
  const channels = new Float64Array(hexColors.length * 3);
  const color = new THREE.Color();
  for (let i = 0; i < hexColors.length; i++) {
    color.setHex(hexColors[i]);
    channels[i * 3] = color.r;
    channels[i * 3 + 1] = color.g;
    channels[i * 3 + 2] = color.b;
  }
  return channels;
}

// Compute logarithmic spiral angle with optional central bar root and 3D galactic warp
function computeSpiralPoint(cfg, rNorm, armIndex, angularJitter, radialJitter, out) {
  const R = cfg.diskRadius;
  const r = Math.max(120, rNorm * R * (1 + radialJitter));
  const armBase = (armIndex * Math.PI * 2) / cfg.arms;

  const logTerm = Math.log(1.0 + r / (R * 0.2));
  const twist = cfg.spinDirection * cfg.armTwist * logTerm;

  let barOffset = 0;
  if (cfg.barLength > 0 && r < cfg.barLength * 1.15) {
    const t = Math.max(0, 1.0 - r / (cfg.barLength * 1.15));
    barOffset = -twist * t * 0.72;
  }

  const theta = armBase + twist + barOffset + angularJitter;
  out.x = Math.cos(theta) * r;
  out.z = Math.sin(theta) * r;
  out.warp = cfg.warpAmplitude * rNorm * rNorm * Math.sin(theta - cfg.warpPhase);
}

// Refill in batches so the star loops can consume a draw without a refill check.
const STAR_DRAW_RESERVE = 24;

class BufferedStarRng {
  constructor(source) {
    this.source = source;
    this.buffer = new Float64Array(1024);
    this.index = this.buffer.length;
  }

  // Call before each star or cluster header. Even a ring-arm star with every
  // conditional draw uses at most 19 slots.
  reserve() {
    if (this.index + STAR_DRAW_RESERVE <= this.buffer.length) return;
    this.finish();
    this.source.fill(this.buffer);
    this.index = 0;
  }

  next() {
    return this.buffer[this.index++];
  }

  skip() {
    this.index++;
  }

  finish() {
    // Return unread lookahead before refilling or handing the stream to the nebula.
    this.source.rewind(this.buffer.length - this.index);
  }
}

function writeWhitenedColor(colors, palette, base, amount, dest) {
  const r = palette[base];
  const g = palette[base + 1];
  const b = palette[base + 2];
  colors[dest] = r + (1 - r) * amount;
  colors[dest + 1] = g + (1 - g) * amount;
  colors[dest + 2] = b + (1 - b) * amount;
}

function writeStar(data, idx, x, y, z, size, spike, twinkle) {
  const i3 = idx * 3;
  data.positions[i3] = x;
  data.positions[i3 + 1] = y;
  data.positions[i3 + 2] = z;
  data.sizes[idx] = size;
  data.spikes[idx] = spike;
  data.twinkles[idx] = twinkle;
}

// 1) 3D Triaxial Galactic Bulge + Optional Stellar Bar (~21%)
function generateBulgeStars(data, bulgeCount) {
  const { cfg, rng, colors, bulgePalette, bulgeColorCount, bhCavity } = data;
  const barCount = cfg.barLength > 0 ? Math.floor(bulgeCount * 0.45) : 0;
  const sphereBulgeEnd = bulgeCount - barCount;

  // u is sampled in [-1, 1), so 1 - u * u is nonnegative.
  for (let idx = 0; idx < sphereBulgeEnd; idx++) {
    rng.reserve();
    const u = rng.next() * 2 - 1;
    const phi = rng.next() * Math.PI * 2;
    const sinT = Math.sqrt(1 - u * u);
    const radial = Math.pow(rng.next(), 1.55) * 1.48;

    let x = sinT * Math.cos(phi) * cfg.bulgeRadius * radial;
    let y = u * cfg.bulgeHeight * radial;
    let z = sinT * Math.sin(phi) * cfg.bulgeRadius * cfg.bulgeRatioZ * radial;

    // Gently push stars outside the black hole tidal evacuation cavity
    const distCore = Math.abs(x) < bhCavity && Math.abs(y) < bhCavity && Math.abs(z) < bhCavity
      ? Math.hypot(x, y, z)
      : bhCavity;
    if (distCore < bhCavity) {
      const pushScale = (bhCavity + rng.next() * 340) / Math.max(distCore, 1);
      x *= pushScale;
      y *= pushScale;
      z *= pushScale;
    }

    const base = (rng.next() * bulgeColorCount | 0) * 3;
    writeWhitenedColor(colors, bulgePalette, base, Math.max(0, 0.35 - radial * 0.32), idx * 3);

    const isBright = rng.next() < 0.008;
    const sizeDraw = rng.next();
    const size = isBright ? 6.5 + sizeDraw * 4.0 : 2.1 + Math.pow(sizeDraw, 2.1) * 3.8;
    rng.skip(); // Preserve the original spectral-type draw.
    writeStar(data, idx, x, y, z, size, isBright ? 0.72 : 0, rng.next());
  }

  // Central 3D Stellar Bar (for Barred Spiral archetypes)
  for (let idx = sphereBulgeEnd; idx < bulgeCount; idx++) {
    rng.reserve();
    const sign = rng.next() < 0.5 ? 1 : -1;
    const along = sign * (bhCavity * 0.9 + rng.next() * (cfg.barLength - bhCavity * 0.9));
    const tNorm = Math.abs(along) / cfg.barLength;
    const taper = 1.0 - tNorm * 0.52;
    const across = seededGaussian(rng) * cfg.bulgeRadius * 0.24 * taper;
    const y = seededGaussian(rng) * cfg.bulgeHeight * 0.36 * taper;

    const base = (rng.next() * bulgeColorCount | 0) * 3;
    writeWhitenedColor(colors, bulgePalette, base, (1.0 - tNorm) * 0.25, idx * 3);
    const isBright = rng.next() < 0.008;
    const sizeDraw = rng.next();
    const size = isBright ? 6.2 + sizeDraw * 3.8 : 2.2 + sizeDraw * 3.4;
    rng.skip();
    writeStar(data, idx, along, y, across, size, isBright ? 0.7 : 0, rng.next());
  }
}

// 2) Thin Disk Logarithmic Spiral Arms & Secondary Feather Spurs (~45%)
function generateArmStars(data, start, end) {
  const { cfg, rng, colors, bulgePalette, armPalette, bulgeColorCount, armColorCount, whiteArmPalette } = data;
  const pt = { x: 0, z: 0, warp: 0 };
  const armCount = cfg.arms;
  let armIdx = 0;
  for (let idx = start; idx < end; idx++) {
    rng.reserve();
    const radiusDraw = rng.next();
    let rNorm;
    if (cfg.ringFocus > 0.7) {
      // Hoag's Object / Cartwheel Starburst Ring: dramatic clean dark moat + blazing outer ring!
      if (radiusDraw < 0.84) {
        rNorm = THREE.MathUtils.clamp(0.70 + seededGaussian(rng) * 0.078, 0.09, 1.08);
      } else {
        rNorm = 0.22 + rng.next() * 0.48;
      }
    } else if (cfg.ringFocus > 0.3) {
      rNorm = 0.34 + Math.pow(radiusDraw, 0.65) * 0.64;
    } else {
      rNorm = 0.11 + Math.pow(radiusDraw, 0.76) * 0.89;
    }

    const isSpur = rng.next() < 0.30;
    const spreadScale = cfg.armSpread * (0.58 + rNorm * 0.85);
    const spurShift = isSpur ? cfg.spinDirection * (0.14 + rng.next() * 0.44) : 0;
    const angularScatter = seededGaussian(rng) * spreadScale;
    const angularJitter = isSpur ? spurShift + angularScatter * 0.45 : angularScatter;
    const radialJitter = seededGaussian(rng) * (0.042 + rNorm * 0.052);

    computeSpiralPoint(cfg, rNorm, armIdx, angularJitter, radialJitter, pt);

    const scaleH =
      cfg.thinDiskHeight * (0.68 + 0.48 * rNorm) +
      cfg.outerFlare * rNorm * rNorm;
    const y = seededGaussian(rng) * scaleH + pt.warp;

    const ridgeCloseness = Math.exp(-Math.abs(angularJitter) * 4.2);
    const armRidge = ridgeCloseness > 0.42 && rng.next() < 0.75;
    const warm = !armRidge && rng.next() < 0.28;
    const base = (rng.next() * (warm ? bulgeColorCount : armColorCount) | 0) * 3;
    const i3 = idx * 3;
    const starPalette = warm ? bulgePalette : armRidge ? armPalette : whiteArmPalette;
    colors[i3] = starPalette[base];
    colors[i3 + 1] = starPalette[base + 1];
    colors[i3 + 2] = starPalette[base + 2];
    rng.skip();

    const isHero = ridgeCloseness > 0.52 && rng.next() < 0.014;
    const sizeDraw = rng.next();
    const size = isHero
      ? 7.8 + sizeDraw * 5.2
      : 1.9 + Math.pow(sizeDraw, 2.2) * (4.2 + ridgeCloseness * 1.9);

    writeStar(data, idx, pt.x, y, pt.z, size, isHero ? 0.72 + rng.next() * 0.25 : 0, rng.next());
    if (++armIdx === armCount) armIdx = 0;
  }
}

// 3) 3D Thick Disk (~16%) — lush vertical stellar envelope when rotated edge-on!
function generateThickDiskStars(data, start, end) {
  const { cfg, rng, colors, bulgePalette, armPalette, bulgeColorCount, armColorCount, bhCavity } = data;
  for (let idx = start; idx < end; idx++) {
    rng.reserve();
    const rNorm = cfg.ringFocus > 0.7
      ? THREE.MathUtils.clamp(0.68 + seededGaussian(rng) * 0.14, 0.25, 1.05)
      : Math.pow(rng.next(), 0.72) * 1.02;
    const r = Math.max(bhCavity * 1.2, rNorm * cfg.diskRadius);
    const theta = rng.next() * Math.PI * 2;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const warp = cfg.warpAmplitude * 0.72 * rNorm * rNorm * Math.sin(theta - cfg.warpPhase);
    const scaleH = cfg.thickDiskHeight * (1.05 - 0.35 * rNorm) + cfg.outerFlare * 0.65 * rNorm * rNorm;
    const y = seededGaussian(rng) * scaleH + warp;

    const warmBase = (rng.next() * bulgeColorCount | 0) * 3;
    const coolBase = (rng.next() * armColorCount | 0) * 3;
    const blend = rNorm * 0.55;
    const i3 = idx * 3;
    for (let channel = 0; channel < 3; channel++) {
      const warm = bulgePalette[warmBase + channel];
      const cool = armPalette[coolBase + channel];
      colors[i3 + channel] = (warm + (cool - warm) * blend) * 0.8;
    }

    const size = 1.8 + Math.pow(rng.next(), 2.1) * 3.1;
    rng.skip();
    writeStar(data, idx, x, y, z, size, 0, rng.next());
  }
}

// 4) H-II Starburst Cluster Pearls (~8%)
function generateKnotStars(data, start, end, knots, knotPalette) {
  const { rng, colors, knotArmPalette, armColorCount } = data;
  let knotIndex = 0;
  for (let idx = start; idx < end; idx++) {
    rng.reserve();
    const knot = knots[knotIndex];
    const rad = Math.pow(rng.next(), 1.45) * knot.radius;
    const u = rng.next() * 2 - 1;
    const phi = rng.next() * Math.PI * 2;
    const sinT = Math.sqrt(1 - u * u);

    const x = knot.x + sinT * Math.cos(phi) * rad;
    const y = knot.y + u * rad * 0.72;
    const z = knot.z + sinT * Math.sin(phi) * rad;

    if (rng.next() < 0.62) {
      writeWhitenedColor(colors, knotPalette, knotIndex * 3, rng.next() * 0.28, idx * 3);
    } else {
      const base = (rng.next() * armColorCount | 0) * 3;
      const i3 = idx * 3;
      colors[i3] = knotArmPalette[base];
      colors[i3 + 1] = knotArmPalette[base + 1];
      colors[i3 + 2] = knotArmPalette[base + 2];
    }

    const isHero = rng.next() < 0.02;
    const sizeDraw = rng.next();
    const size = isHero ? 7.2 + sizeDraw * 4.2 : 2.3 + Math.pow(sizeDraw, 1.9) * 4.2;
    rng.skip();
    writeStar(data, idx, x, y, z, size, isHero ? 0.78 : 0, rng.next());
    if (++knotIndex === knots.length) knotIndex = 0;
  }
}

// 5) 3D Orbiting Globular Star Clusters (~5%) — hovering in full 3D space above/below disk!
function generateGlobularStars(data, start, total) {
  const { cfg, rng, colors, bulgePalette, bulgeColorCount } = data;
  let idx = start;
  const globularStarBudget = Math.floor(total * 0.05);
  const perCluster = Math.max(120, Math.floor(globularStarBudget / cfg.globularCount));
  for (let c = 0; c < cfg.globularCount; c++) {
    rng.reserve();
    const gcDist = cfg.bulgeRadius * 1.35 + Math.pow(rng.next(), 0.72) * (cfg.diskRadius * 0.92);
    const gcPhi = rng.next() * Math.PI * 2;
    const sign = c % 2 === 0 ? 1 : -1;
    const gcElev = sign * (0.24 + rng.next() * 0.62);
    const cx = Math.cos(gcElev) * Math.cos(gcPhi) * gcDist;
    const cy = Math.sin(gcElev) * gcDist * 0.85;
    const cz = Math.cos(gcElev) * Math.sin(gcPhi) * gcDist;
    const clusterRadius = 115 + rng.next() * 140;

    for (let s = 0; s < perCluster && idx < total; s++, idx++) {
      rng.reserve();
      const u = rng.next() * 2 - 1;
      const phi = rng.next() * Math.PI * 2;
      const sinT = Math.sqrt(1 - u * u);
      const r = Math.pow(rng.next(), 2.25) * clusterRadius;

      const x = cx + sinT * Math.cos(phi) * r;
      const y = cy + u * r;
      const z = cz + sinT * Math.sin(phi) * r;

      const base = (rng.next() * bulgeColorCount | 0) * 3;
      writeWhitenedColor(colors, bulgePalette, base, Math.max(0, 0.45 - (r / clusterRadius) * 0.42), idx * 3);
      // Keep cluster cores silky round (no large square diffraction spikes on globulars)
      writeStar(data, idx, x, y, z, s === 0 ? 5.2 : 1.85 + rng.next() * 2.4, 0, rng.next());
    }
  }
  return idx;
}

// 6) Diffuse 3D Spherical Stellar Halo (remaining ~5%)
function generateHaloStars(data, start, total) {
  const { cfg, rng, colors, haloBulgePalette, haloArmPalette, bulgeColorCount, armColorCount } = data;
  for (let idx = start; idx < total; idx++) {
    rng.reserve();
    const u = rng.next() * 2 - 1;
    const phi = rng.next() * Math.PI * 2;
    const sinT = Math.sqrt(1 - u * u);
    const r = cfg.bulgeRadius * 0.9 + Math.pow(rng.next(), 0.85) * cfg.diskRadius * 1.18;

    const x = sinT * Math.cos(phi) * r;
    const y = u * r * 0.68;
    const z = sinT * Math.sin(phi) * r;

    const warm = rng.next() < 0.65;
    const palette = warm ? haloBulgePalette : haloArmPalette;
    const base = (rng.next() * (warm ? bulgeColorCount : armColorCount) | 0) * 3;
    const i3 = idx * 3;
    colors[i3] = palette[base];
    colors[i3 + 1] = palette[base + 1];
    colors[i3 + 2] = palette[base + 2];
    writeStar(data, idx, x, y, z, 1.7 + rng.next() * 2.5, 0, rng.next());
  }
}

export class Galaxy {
  constructor(galaxyIndex = 0) {
    this.time = 0;
    this.config = generateGalaxyConfig(galaxyIndex);
    this.rng = new SeededRng(`galaxy_build_v4_${this.config.galaxyIndex}`);

    this.rootGroup = new THREE.Group();
    this.rootGroup.name = `galaxy-${this.config.galaxyIndex}`;

    this.backdropGroup = new THREE.Group();
    this.backdropGroup.name = "deep-field-backdrop";

    this.sceneGroup = new THREE.Group();
    this.sceneGroup.add(this.backdropGroup);
    this.sceneGroup.add(this.rootGroup);
    this.sceneGroup.rotation.z = 0.29;

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.hoveredStarIndex = -1;
    this.hoveredStar = null;
    this.lastHoverClientPos = null;
    this.onStarHover = null;
    this.onStarClick = null;

    this.stars = null;
    this.nebulaClouds = null;
    this.dustLanes = null;
    this.bulgeMesh = null;
    this.gasDiskMesh = null;
    this.blackHoleGroup = null;
    this.accretionDiskMat = null;
    this.jetMaterials = [];
    this.disposables = [];

    this.totalStars = 280000;
    this.h2KnotCenters = [];
    this.starSpatialIndex = null;
    this._localCam = new THREE.Vector3();
    this._invMatrix = new THREE.Matrix4();
    this._localRay = new THREE.Ray();

    // Shared procedural FBM sprite maps (cached, not disposed per galaxy)
    this.textures = getSharedProceduralTextures();

    this.buildGasDisk();
    this.buildVolumetricBulge();
    this.buildBlackHoleCore();
    if (this.config.hasJets) {
      this.buildRelativisticJets();
    }
    this.generateH2KnotCenters();
    this.generateStarData();
    this.generateVolumetricNebula();
    this.generateDarkDustLanes();
    this.generateDeepFieldGalaxies();
  }

  // -------------------------------------------------------------------------
  // Layer 1: Single-Pass Raymarched 3D Triaxial Galactic Bulge
  // -------------------------------------------------------------------------
  buildGasDisk() {
    const cfg = this.config;
    const diameter = cfg.diskRadius * 2.6;
    const geometry = new THREE.PlaneGeometry(diameter, diameter);
    geometry.rotateX(Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        pitch: { value: cfg.armTwist * cfg.spinDirection },
        arms: { value: cfg.arms },
        gas: { value: new THREE.Color(cfg.palette.nebulaPrimary[0]) },
        glow: { value: new THREE.Color(0xff974c) },
      },
      vertexShader: gasDiskVertex, fragmentShader: gasDiskFragment,
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.AdditiveBlending, forceSinglePass: true,
    });
    this.gasDiskMesh = new THREE.Mesh(geometry, material);
    this.rootGroup.add(this.gasDiskMesh);
    this.disposables.push(geometry, material);
  }

  buildVolumetricBulge() {
    const cfg = this.config;
    const rx = cfg.bulgeRadius * 1.5;
    const ry = cfg.bulgeHeight * 1.5;
    const rz = cfg.bulgeRadius * cfg.bulgeRatioZ * 1.5;

    const geometry = new THREE.SphereGeometry(1, 44, 32);
    geometry.scale(rx, ry, rz);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uRadii: { value: new THREE.Vector3(rx, ry, rz) },
        uCoreColor: { value: new THREE.Color(cfg.palette.coreInner) },
        uOuterColor: { value: new THREE.Color(cfg.palette.coreOuter) },
        uIntensity: { value: cfg.bulgeIntensity },
        uTime: { value: 0 },
        uCameraLocal: { value: new THREE.Vector3(0, 8200, 17800) },
      },
      vertexShader: volumetricBulgeVertexShader,
      fragmentShader: volumetricBulgeFragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      toneMapped: false,
    });

    this.bulgeMesh = new THREE.Mesh(geometry, material);
    this.bulgeMesh.renderOrder = 1;
    this.bulgeMesh.frustumCulled = false;
    this.rootGroup.add(this.bulgeMesh);
    this.disposables.push(geometry, material);
  }

  // -------------------------------------------------------------------------
  // Layer 2: Supermassive Black Hole + Doppler-Beamed Accretion Disk
  // -------------------------------------------------------------------------
  buildBlackHoleCore() {
    const cfg = this.config;
    const s = cfg.blackHoleScale;
    const group = new THREE.Group();
    group.name = "supermassive-black-hole";

    // Event horizon velvet shadow + blazing Einstein photon ring
    const horizonGeo = new THREE.SphereGeometry(44 * s, 40, 32);
    const horizonMat = new THREE.ShaderMaterial({
      uniforms: {
        uPhotonColor: { value: new THREE.Color(cfg.palette.coreInner) },
      },
      vertexShader: blackHoleHorizonVertexShader,
      fragmentShader: blackHoleHorizonFragmentShader,
      transparent: true,
      depthWrite: true,
      depthTest: true,
      toneMapped: false,
    });
    const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
    horizonMesh.renderOrder = 2;
    group.add(horizonMesh);
    this.disposables.push(horizonGeo, horizonMat);

    // Primary relativistic swirling accretion disk (tilted for iconic Gargantua framing!)
    const diskRadius = 310 * s;
    const diskGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
    diskGeo.rotateX(-Math.PI / 2);

    const diskMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInnerColor: { value: new THREE.Color(0xfff9ec) },
        uOuterColor: { value: new THREE.Color(cfg.hasJets ? cfg.palette.jetColor : cfg.palette.coreOuter) },
      },
      vertexShader: accretionDiskVertexShader,
      fragmentShader: accretionDiskFragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const primaryDisk = new THREE.Mesh(diskGeo, diskMat);
    primaryDisk.scale.set(diskRadius, 1, diskRadius);
    primaryDisk.rotation.set(0.16, 0, -0.08);
    primaryDisk.renderOrder = 3;
    group.add(primaryDisk);

    // Subtle secondary gravitationally lensed photon arch (M87* / Gargantua silhouette)
    const lensedDisk = new THREE.Mesh(diskGeo, diskMat);
    const lensedRadius = 155 * s;
    lensedDisk.scale.set(lensedRadius, 1, lensedRadius);
    lensedDisk.rotation.set(Math.PI * 0.48, 0.35, 0.1);
    lensedDisk.renderOrder = 3;
    group.add(lensedDisk);

    this.accretionDiskMat = diskMat;
    this.blackHoleGroup = group;
    this.rootGroup.add(group);
    this.disposables.push(diskGeo, diskMat);
  }

  // -------------------------------------------------------------------------
  // Layer 3 (AGN / Quasar): Twin Relativistic Polar Plasma Jets
  // -------------------------------------------------------------------------
  buildRelativisticJets() {
    const cfg = this.config;
    const jetLen = cfg.jetLength * 1.15;
    const jetCol = new THREE.Color(cfg.palette.jetColor);

    for (const dir of [1, -1]) {
      const geo = new THREE.CylinderGeometry(
        dir > 0 ? 440 : 24,
        dir > 0 ? 24 : 440,
        jetLen,
        28,
        1,
        true
      );
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uJetColor: { value: jetCol },
          uDirection: { value: dir },
        },
        vertexShader: relativisticJetVertexShader,
        fragmentShader: relativisticJetFragmentShader,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        toneMapped: false,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = dir * (jetLen * 0.5 + 36);
      mesh.renderOrder = 4;
      mesh.frustumCulled = false;
      this.rootGroup.add(mesh);
      this.jetMaterials.push(mat);
      this.disposables.push(geo, mat);
    }
  }

  // -------------------------------------------------------------------------
  // H-II Starburst Knot Centers beaded along spiral arms
  // -------------------------------------------------------------------------
  generateH2KnotCenters() {
    const cfg = this.config;
    const rng = this.rng;
    const knotCount = Math.round(92 * cfg.h2Intensity);
    this.h2KnotCenters = [];

    const pt = { x: 0, z: 0, warp: 0 };
    for (let i = 0; i < knotCount; i++) {
      const armIdx = i % cfg.arms;
      let rNorm;
      if (cfg.ringFocus > 0.7) {
        rNorm = 0.68 + seededGaussian(rng) * 0.065;
      } else if (cfg.ringFocus > 0.3) {
        rNorm = 0.54 + seededGaussian(rng) * 0.14;
      } else {
        rNorm = 0.22 + Math.pow(rng.next(), 0.72) * 0.72;
      }
      rNorm = THREE.MathUtils.clamp(rNorm, 0.18, 0.96);

      const jitter = seededGaussian(rng) * cfg.armSpread * 0.22;
      computeSpiralPoint(cfg, rNorm, armIdx, jitter, seededGaussian(rng) * 0.03, pt);
      const y = seededGaussian(rng) * cfg.thinDiskHeight * 0.4 + pt.warp;
      const radius = 125 + rng.next() * 185;

      this.h2KnotCenters.push({
        x: pt.x,
        y,
        z: pt.z,
        rNorm,
        radius,
        colorHex: cfg.palette.h2Colors[Math.floor(rng.next() * cfg.palette.h2Colors.length)],
      });
    }
  }

  // -------------------------------------------------------------------------
  // Layer 4: 280,000 Astrophysically Stratified 3D Stars
  // -------------------------------------------------------------------------
  generateStarData() {
    const cfg = this.config;
    const rng = new BufferedStarRng(this.rng);
    const total = this.totalStars;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const spikes = new Float32Array(total);
    const twinkles = new Float32Array(total);

    const bulgePalette = createLinearPalette(cfg.palette.bulgeStars);
    const armPalette = createLinearPalette(cfg.palette.armStars);
    const knots = this.h2KnotCenters;
    const knotPalette = createLinearPalette(knots.map((knot) => knot.colorHex));
    const bulgeColorCount = cfg.palette.bulgeStars.length;
    const armColorCount = cfg.palette.armStars.length;

    const data = {
      cfg, rng, positions, colors, sizes, spikes, twinkles,
      bulgePalette, armPalette, bulgeColorCount, armColorCount,
      whiteArmPalette: armPalette.map((channel) => channel + (1 - channel) * 0.35),
      knotArmPalette: armPalette.map((channel) => channel + (1 - channel) * 0.25),
      haloBulgePalette: bulgePalette.map((channel) => channel * 0.72),
      haloArmPalette: armPalette.map((channel) => channel * 0.72),
      // Gravitational tidal evacuation radius around the central black hole.
      bhCavity: 380 * cfg.blackHoleScale,
    };
    const sombrero = cfg.archetypeId === "sombrero";
    const bulgeEnd = Math.floor(total * (sombrero ? 0.29 : 0.21));
    const armEnd = bulgeEnd + Math.floor(total * (sombrero ? 0.39 : 0.45));
    const diskEnd = armEnd + Math.floor(total * 0.16);
    const knotEnd = diskEnd + (knots.length ? Math.floor(total * 0.08) : 0);

    generateBulgeStars(data, bulgeEnd);
    generateArmStars(data, bulgeEnd, armEnd);
    generateThickDiskStars(data, armEnd, diskEnd);
    generateKnotStars(data, diskEnd, knotEnd, knots, knotPalette);
    const haloStart = generateGlobularStars(data, knotEnd, total);
    generateHaloStars(data, haloStart, total);

    rng.finish();

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("starId", new THREE.BufferAttribute(getSharedStarIds(total), 1));
    geometry.setAttribute("aSpikes", new THREE.BufferAttribute(spikes, 1));
    geometry.setAttribute("aTwinkle", new THREE.BufferAttribute(twinkles, 1));
    // Covers the Sombrero halo and the maximum arm jitter allowed by the Gaussian clamp.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), cfg.diskRadius * 1.85);

    this.starData = {
      positions,
    };
    this.starSpatialIndex = null;

    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 1.6) : 1;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        hoveredStarIndex: { value: -1 },
      },
      vertexShader: galaxyStarVertexShader,
      fragmentShader: galaxyStarFragmentShader,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });

    this.stars = new THREE.Points(geometry, material);
    // Render stars AFTER dark dust lanes (renderOrder 3) so foreground stars sparkle crisply
    // while dust lanes sculpturally shadow the glowing volumetric bulge & nebula behind them!
    this.stars.renderOrder = 4;
    this.stars.frustumCulled = false;
    this.rootGroup.add(this.stars);
    this.disposables.push(geometry, material);
  }

  // -------------------------------------------------------------------------
  // Layer 5: 60fps Pre-Baked FBM Volumetric Swirling Ionized Gas & H-II Nebulae
  // -------------------------------------------------------------------------
  generateVolumetricNebula() {
    const cfg = this.config;
    const rng = this.rng;
    const armGasCount = 1800;
    const h2GasCount = 800;
    const total = armGasCount + h2GasCount;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const opacities = new Float32Array(total);
    const rotations = new Float32Array(total);
    const spins = new Float32Array(total);

    const primaryCols = cfg.palette.nebulaPrimary.map((c) => new THREE.Color(c));
    const secondaryCols = cfg.palette.nebulaSecondary.map((c) => new THREE.Color(c));
    const coreOuterCol = new THREE.Color(cfg.palette.coreOuter);
    const tempCol = new THREE.Color();

    let idx = 0;

    const pt = { x: 0, z: 0, warp: 0 };
    // 5a) Sweeping deep-colored volumetric ionized gas billowing along the spiral arms
    for (let i = 0; i < armGasCount; i++) {
      const armIdx = i % cfg.arms;
      let rNorm;
      if (cfg.ringFocus > 0.7) {
        rNorm = 0.70 + seededGaussian(rng) * 0.085;
      } else if (cfg.ringFocus > 0.3) {
        rNorm = 0.38 + Math.pow(rng.next(), 0.68) * 0.58;
      } else {
        rNorm = 0.14 + Math.pow(rng.next(), 0.74) * 0.86;
      }
      rNorm = THREE.MathUtils.clamp(rNorm, 0.14, 1.04);

      const angularJitter = seededGaussian(rng) * cfg.armSpread * (0.7 + rNorm * 0.55);
      const radialJitter = seededGaussian(rng) * 0.07;
      computeSpiralPoint(cfg, rNorm, armIdx, angularJitter, radialJitter, pt);

      const cloudH = cfg.thinDiskHeight * (1.2 + rNorm * 0.85) + cfg.outerFlare * 0.5 * rNorm * rNorm;
      const y = seededGaussian(rng) * cloudH + pt.warp;

      const c1 = primaryCols[Math.floor(rng.next() * primaryCols.length)];
      const c2 = secondaryCols[Math.floor(rng.next() * secondaryCols.length)];
      tempCol.copy(c1).lerp(c2, rng.next() * 0.35);
      if (rNorm < 0.30) {
        tempCol.lerp(coreOuterCol, (0.30 - rNorm) * 2.2);
      }

      const i3 = idx * 3;
      positions[i3] = pt.x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = pt.z;
      colors[i3] = tempCol.r;
      colors[i3 + 1] = tempCol.g;
      colors[i3 + 2] = tempCol.b;

      sizes[idx] = (540 + rNorm * 900) * (0.65 + rng.next() * 0.8);
      // Calibrated opacity keeps deep JWST sapphire/indigo/gold richness without white clipping
      opacities[idx] = (0.048 + (1.0 - rNorm * 0.4) * 0.05) * (0.65 + rng.next() * 0.7);
      rotations[idx] = rng.next() * Math.PI * 2;
      spins[idx] = (rng.next() - 0.5) * 0.05;
      idx++;
    }

    // 5b) Vibrant ruby-rose / magenta H-II star-forming emission nebulae around starburst pearls
    const knots = this.h2KnotCenters;
    for (let i = 0; i < h2GasCount && knots.length > 0; i++) {
      const knot = knots[i % knots.length];
      const rad = Math.pow(rng.next(), 0.9) * knot.radius * 1.4;
      const u = rng.next() * 2 - 1;
      const phi = rng.next() * Math.PI * 2;
      const sinT = Math.sqrt(Math.max(0, 1 - u * u));

      const i3 = idx * 3;
      positions[i3] = knot.x + sinT * Math.cos(phi) * rad;
      positions[i3 + 1] = knot.y + u * rad * 0.78;
      positions[i3 + 2] = knot.z + sinT * Math.sin(phi) * rad;

      tempCol.setHex(knot.colorHex);
      colors[i3] = tempCol.r;
      colors[i3 + 1] = tempCol.g;
      colors[i3 + 2] = tempCol.b;

      sizes[idx] = (230 + rng.next() * 380) * (0.85 + cfg.h2Intensity * 0.22);
      opacities[idx] = 0.09 * cfg.h2Intensity * (0.65 + rng.next() * 0.7);
      rotations[idx] = rng.next() * Math.PI * 2;
      spins[idx] = (rng.next() - 0.5) * 0.08;
      idx++;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, idx * 3), 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors.subarray(0, idx * 3), 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes.subarray(0, idx), 1));
    geometry.setAttribute("opacity", new THREE.BufferAttribute(opacities.subarray(0, idx), 1));
    geometry.setAttribute("aRotation", new THREE.BufferAttribute(rotations.subarray(0, idx), 1));
    geometry.setAttribute("aSpin", new THREE.BufferAttribute(spins.subarray(0, idx), 1));
    geometry.computeBoundingSphere();

    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 1.6) : 1;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uCloudMap: { value: this.textures.cloudMap },
      },
      vertexShader: volumetricNebulaVertexShader,
      fragmentShader: volumetricNebulaFragmentShader,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });

    this.nebulaClouds = new THREE.Points(geometry, material);
    this.nebulaClouds.renderOrder = 2;
    this.nebulaClouds.frustumCulled = false;
    this.rootGroup.add(this.nebulaClouds);
    this.disposables.push(geometry, material);
  }

  // -------------------------------------------------------------------------
  // Layer 6: 3D Front-Occluding Filamentary Dark Interstellar Dust Lanes
  // -------------------------------------------------------------------------
  generateDarkDustLanes() {
    const cfg = this.config;
    const rng = this.rng;
    const isRing = cfg.ringFocus > 0.7;
    const armDustCount = Math.round((isRing ? 650 : 1100) * cfg.dustIntensity);
    const eqDustCount = Math.round((cfg.archetypeId === "sombrero" ? 1000 : isRing ? 400 : 550) * cfg.dustIntensity);
    const total = armDustCount + eqDustCount;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const opacities = new Float32Array(total);
    const rotations = new Float32Array(total);

    const baseDust = new THREE.Color(0x040207);
    const tempCol = new THREE.Color();
    let idx = 0;

    const pt = { x: 0, z: 0, warp: 0 };
    // 6a) Delicate fractured dark dust veins threading inside the spiral arms
    for (let i = 0; i < armDustCount; i++) {
      const armIdx = i % cfg.arms;
      const rNorm = isRing
        ? THREE.MathUtils.clamp(0.66 + seededGaussian(rng) * 0.055, 0.52, 0.88)
        : THREE.MathUtils.clamp(0.14 + Math.pow(rng.next(), 0.78) * 0.78, 0.12, 0.94);

      // Split dust across 2-3 lacy sub-filaments instead of one thick opaque tube
      const veinSlot = (i % 3) - 1; // -1, 0, +1
      const innerEdgeShift = -cfg.spinDirection * (0.11 + veinSlot * 0.08 + rng.next() * 0.06);
      const jitter = innerEdgeShift + seededGaussian(rng) * cfg.armSpread * 0.24;
      computeSpiralPoint(cfg, rNorm, armIdx, jitter, seededGaussian(rng) * 0.035, pt);

      const dustH = cfg.thinDiskHeight * (0.52 + 0.32 * rNorm);
      const y = seededGaussian(rng) * dustH + pt.warp;

      tempCol.copy(baseDust);
      const i3 = idx * 3;
      positions[i3] = pt.x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = pt.z;
      colors[i3] = tempCol.r;
      colors[i3 + 1] = tempCol.g;
      colors[i3 + 2] = tempCol.b;

      sizes[idx] = (380 + rNorm * 560) * (0.55 + rng.next() * 0.85);
      opacities[idx] = (0.22 + (1.0 - rNorm * 0.4) * 0.26) * cfg.dustIntensity;
      rotations[idx] = rng.next() * Math.PI * 2;
      idx++;
    }

    // 6b) Sculpted 3D Equatorial Dark Dust Belt (slices boldly across the bulge when edge-on!)
    for (let i = 0; i < eqDustCount; i++) {
      const rNorm = cfg.archetypeId === "sombrero"
        ? THREE.MathUtils.clamp(0.62 + seededGaussian(rng) * 0.13, 0.36, 0.96)
        : isRing
          ? THREE.MathUtils.clamp(0.68 + seededGaussian(rng) * 0.07, 0.52, 0.88)
          : 0.24 + rng.next() * 0.70;
      const r = rNorm * cfg.diskRadius;
      const theta = rng.next() * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const warp = cfg.warpAmplitude * rNorm * rNorm * Math.sin(theta - cfg.warpPhase);
      const y = seededGaussian(rng) * (cfg.thinDiskHeight * 0.42) + warp;

      tempCol.copy(baseDust);
      const i3 = idx * 3;
      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;
      colors[i3] = tempCol.r;
      colors[i3 + 1] = tempCol.g;
      colors[i3 + 2] = tempCol.b;

      sizes[idx] = (440 + rNorm * 520) * (0.6 + rng.next() * 0.75);
      opacities[idx] = (cfg.archetypeId === "sombrero" ? 0.5 : 0.26) * cfg.dustIntensity;
      rotations[idx] = rng.next() * Math.PI * 2;
      idx++;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, idx * 3), 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors.subarray(0, idx * 3), 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes.subarray(0, idx), 1));
    geometry.setAttribute("opacity", new THREE.BufferAttribute(opacities.subarray(0, idx), 1));
    geometry.setAttribute("aRotation", new THREE.BufferAttribute(rotations.subarray(0, idx), 1));
    geometry.computeBoundingSphere();

    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 1.6) : 1;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: dpr },
        uBulgeRadius: { value: cfg.bulgeRadius * 1.15 },
        uDustMap: { value: this.textures.dustMap },
      },
      vertexShader: darkDustVertexShader,
      fragmentShader: darkDustFragmentShader,
      vertexColors: true,
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });

    this.dustLanes = new THREE.Points(geometry, material);
    // Render AFTER bulge (1) + nebula (2) and BEFORE foreground stars (4):
    // dark filaments dramatically slice across the glowing golden bulge & ionized nebula
    // while foreground stars still sparkle crisply right through!
    this.dustLanes.renderOrder = 3;
    this.dustLanes.frustumCulled = false;
    this.rootGroup.add(this.dustLanes);
    this.disposables.push(geometry, material);
  }

  // -------------------------------------------------------------------------
  // Layer 7: Hubble Ultra Deep Field Distant Background Galaxies
  // -------------------------------------------------------------------------
  generateDeepFieldGalaxies() {
    const rng = new SeededRng(`deep_field_${this.config.galaxyIndex}`);
    const count = 240;

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const angles = new Float32Array(count);
    const aspects = new Float32Array(count);

    const tints = [0xffe0b2, 0xb8d4ff, 0xffc6de, 0xfff0d4, 0x9ec0ff, 0xffd0a8].map(
      (c) => new THREE.Color(c)
    );
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const u = rng.next() * 2 - 1;
      const phi = rng.next() * Math.PI * 2;
      const sinT = Math.sqrt(Math.max(0, 1 - u * u));
      const r = 80000 + rng.next() * 90000;

      const i3 = i * 3;
      positions[i3] = sinT * Math.cos(phi) * r;
      positions[i3 + 1] = u * r;
      positions[i3 + 2] = sinT * Math.sin(phi) * r;

      col.copy(tints[Math.floor(rng.next() * tints.length)]).multiplyScalar(0.55 + rng.next() * 0.45);
      colors[i3] = col.r;
      colors[i3 + 1] = col.g;
      colors[i3 + 2] = col.b;

      sizes[i] = 6 + Math.pow(rng.next(), 2.2) * 18;
      angles[i] = rng.next() * Math.PI;
      aspects[i] = 1.4 + rng.next() * 2.6;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aAngle", new THREE.BufferAttribute(angles, 1));
    geometry.setAttribute("aAspect", new THREE.BufferAttribute(aspects, 1));
    geometry.computeBoundingSphere();

    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 1.6) : 1;
    const material = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: dpr } },
      vertexShader: deepFieldGalaxiesVertexShader,
      fragmentShader: deepFieldGalaxiesFragmentShader,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });

    const deepField = new THREE.Points(geometry, material);
    deepField.renderOrder = 0;
    deepField.frustumCulled = false;
    this.backdropGroup.add(deepField);
    this.disposables.push(geometry, material);
  }

  // -------------------------------------------------------------------------
  // Live 60fps Per-Frame Animation & Uniform Sync
  // -------------------------------------------------------------------------
  update(delta, camera) {
    const dt = motionDelta(Math.min(delta || 0.016, 0.05));
    this.time += dt;
    // Point sprites are sized in pixels, so match the projected disk as
    // the camera zooms out on a narrow screen.
    const scale = Math.min(camera?.zoom ?? 1, 1);
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 1.6) * scale;
    for (const cloud of [this.stars, this.dustLanes, this.nebulaClouds]) {
      if (cloud) cloud.material.uniforms.uPixelRatio.value = ratio;
    }

    // Gentle majestic galactic rotation
    if (dt > 0) {
      this.rootGroup.rotation.y += dt * 0.012 * this.config.spinDirection;
    }

    if (this.stars?.material?.uniforms?.uTime) {
      this.stars.material.uniforms.uTime.value = this.time;
    }
    if (this.nebulaClouds?.material?.uniforms?.uTime) {
      this.nebulaClouds.material.uniforms.uTime.value = this.time;
    }
    if (this.accretionDiskMat?.uniforms?.uTime) {
      this.accretionDiskMat.uniforms.uTime.value = this.time;
    }
    for (let i = 0; i < this.jetMaterials.length; i++) {
      this.jetMaterials[i].uniforms.uTime.value = this.time;
    }
    if (this.bulgeMesh?.material?.uniforms && camera) {
      this.bulgeMesh.material.uniforms.uTime.value = this.time;
      this.rootGroup.updateMatrixWorld();
      this._invMatrix.copy(this.rootGroup.matrixWorld).invert();
      this._localCam.copy(camera.position).applyMatrix4(this._invMatrix);
      this.bulgeMesh.material.uniforms.uCameraLocal.value.copy(this._localCam);
      this.bulgeMesh.visible = this._localCam.length() > BULGE_HIDDEN_WITHIN;
    }
    // Skip draw calls for layers their shaders have faded out completely
    if (camera) {
      const camDist = camera.position.length();
      if (this.gasDiskMesh) this.gasDiskMesh.visible = camDist > GAS_DISK_HIDDEN_WITHIN;
      if (this.blackHoleGroup) this.blackHoleGroup.visible = camDist < BLACK_HOLE_HIDDEN_BEYOND;
    }
  }

  // -------------------------------------------------------------------------
  // Pixel-Exact 3D Star Picking (Hover & Click) via 3D Spatial Grid
  // -------------------------------------------------------------------------
  pickStar(event, camera, domElement, pixelTolerance = 14) {
    if (!this.stars || !this.starData || !camera) return null;
    if (!this.starSpatialIndex) {
      this.starSpatialIndex = buildStarSpatialIndex(this.starData.positions);
    }

    const rect = domElement
      ? domElement.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    if (!rect.width || !rect.height) return null;

    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.rootGroup.updateMatrixWorld(true);

    const cameraDist = Math.max(camera.position.length(), 1);
    const vFovRad = THREE.MathUtils.degToRad((camera.fov || 48) * 0.5);
    const worldPerPixel = (2 * cameraDist * Math.tan(vFovRad)) / (rect.height * camera.zoom);
    const threshold = Math.max(6, worldPerPixel * pixelTolerance);

    this.raycaster.setFromCamera(this.mouse, camera);
    this._invMatrix.copy(this.stars.matrixWorld).invert();
    this._localRay.copy(this.raycaster.ray).applyMatrix4(this._invMatrix);

    const { origin, direction } = this._localRay;
    const index = pickStarInSpatialIndex(
      this.starSpatialIndex,
      origin.x,
      origin.y,
      origin.z,
      direction.x,
      direction.y,
      direction.z,
      threshold,
      { near: camera.near ?? 0, far: camera.far ?? Infinity }
    );
    if (index < 0) return null;

    const starId = index % Number(STARS_PER_GALAXY);
    const starType = starId % starTypes.color.length;
    const localPosition = new THREE.Vector3(
      this.starData.positions[index * 3],
      this.starData.positions[index * 3 + 1],
      this.starData.positions[index * 3 + 2]
    );
    const position = localPosition.clone().applyMatrix4(this.stars.matrixWorld);
    const color = starTypes.color[starType];

    return {
      index,
      starId,
      type: starType,
      localPosition,
      position,
      temperature: starTypes.temperature[starType],
      mass: starTypes.mass[starType],
      luminosity: starTypes.luminosity[starType],
      color,
      colorHex: `#${color.toString(16).padStart(6, "0")}`,
    };
  }

  handleMouseMove(event, camera, domElement) {
    if (!this.stars || !this.starData) return null;

    const star = this.pickStar(event, camera, domElement, 12);
    if (star) {
      this.hoveredStar = star;
      this.lastHoverClientPos = { x: event.clientX, y: event.clientY };
      if (this.hoveredStarIndex !== star.index) {
        this.hoveredStarIndex = star.index;
        this.stars.material.uniforms.hoveredStarIndex.value = star.index;
      }
      if (domElement) domElement.style.cursor = "pointer";
      if (this.onStarHover) this.onStarHover(star);
      return star;
    }

    this.hoveredStar = null;
    this.lastHoverClientPos = null;
    if (this.hoveredStarIndex !== -1) {
      this.hoveredStarIndex = -1;
      this.stars.material.uniforms.hoveredStarIndex.value = -1;
    }
    if (domElement) domElement.style.cursor = "default";
    if (this.onStarHover) this.onStarHover(null);
    return null;
  }

  handleClick(event, camera, domElement) {
    if (!this.stars || !this.starData) return null;

    // Prefer the star currently highlighted by hover if the click lands right on it,
    // so gentle galactic rotation between hover and click never enters a different star.
    let star = null;
    if (this.hoveredStar && this.lastHoverClientPos) {
      const dist = Math.hypot(
        event.clientX - this.lastHoverClientPos.x,
        event.clientY - this.lastHoverClientPos.y
      );
      if (dist <= 12) {
        star = this.hoveredStar;
      }
    }
    if (!star) {
      star = this.pickStar(event, camera, domElement, 16);
    }
    if (star) {
      if (this.onStarHover) this.onStarHover(star);
      if (this.onStarClick) this.onStarClick(star);
      return star;
    }

    if (this.onStarHover) {
      this.onStarHover(null);
    }
    return null;
  }

  clearHover() {
    this.hoveredStar = null;
    this.lastHoverClientPos = null;
    if (this.hoveredStarIndex !== -1) {
      this.hoveredStarIndex = -1;
      if (this.stars?.material?.uniforms?.hoveredStarIndex) {
        this.stars.material.uniforms.hoveredStarIndex.value = -1;
      }
      if (this.onStarHover) {
        this.onStarHover(null);
      }
    }
  }

  toThreeObject() {
    return this.sceneGroup;
  }

  cleanup() {
    for (let i = 0; i < this.disposables.length; i++) {
      const res = this.disposables[i];
      if (res && typeof res.dispose === "function") {
        res.dispose();
      }
    }
    this.disposables = [];
    this.rootGroup.clear();
    this.backdropGroup.clear();
    this.stars = null;
    this.nebulaClouds = null;
    this.dustLanes = null;
    this.bulgeMesh = null;
    this.gasDiskMesh = null;
    this.blackHoleGroup = null;
    this.accretionDiskMat = null;
    this.jetMaterials = [];
    this.starData = null;
    this.starSpatialIndex = null;
    this.hoveredStar = null;
    this.lastHoverClientPos = null;
  }
}
