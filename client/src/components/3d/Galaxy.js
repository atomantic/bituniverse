import * as THREE from "three";
import {
  generateGalaxyConfig,
  createSeededRng,
} from "../../utils/galaxyConfigGenerator";
import { starTypes } from "../../config/starDistributions";
import { STARS_PER_GALAXY } from "../../utils/keyspaceHierarchy";
import {
  buildStarSpatialIndex,
  pickStarInSpatialIndex,
} from "../../utils/starSpatialIndex";
import {
  gasDiskVertex, gasDiskFragment,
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

// Fast Box-Muller Gaussian sample using a deterministic PRNG
function seededGaussian(rng) {
  const u1 = Math.max(rng(), 1e-7);
  const u2 = rng();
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
  const cloudData = new Uint8Array(size * size * 4);
  const dustData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) / size - 0.5;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size - 0.5;
      const r = Math.hypot(nx, ny);
      const offset = (y * size + x) * 4;

      if (r >= 0.495) {
        cloudData[offset] = cloudData[offset + 1] = cloudData[offset + 2] = cloudData[offset + 3] = 0;
        dustData[offset] = dustData[offset + 1] = dustData[offset + 2] = dustData[offset + 3] = 0;
        continue;
      }

      const radial = Math.exp(-r * r * 10.5) * THREE.MathUtils.smoothstep(0.495 - r, 0, 0.3);

      // Soft billowing FBM ionized gas wisp
      const cn1 = fbm2d(nx * 5.2 + 4.1, ny * 5.2 + 2.3, 101, 4);
      const cn2 = fbm2d(nx * 9.0 + cn1 * 1.1, ny * 9.0 - cn1 * 0.9, 203, 3);
      const cloudVal = THREE.MathUtils.clamp(
        radial * (0.28 + 0.95 * THREE.MathUtils.smoothstep(cn1 * 0.6 + cn2 * 0.45, 0.22, 0.82)),
        0,
        1
      );
      const cb = Math.round(cloudVal * 255);
      cloudData[offset] = cloudData[offset + 1] = cloudData[offset + 2] = cloudData[offset + 3] = cb;

      // Fractured turbulent filamentary interstellar dust tendrils (stretched & lacy, never a solid blob!)
      const dn1 = fbm2d(nx * 4.4 + 1.7, ny * 7.8 + 6.2, 409, 4);
      const dn2 = fbm2d(nx * 10.5 + dn1 * 1.4, ny * 14.5 - dn1 * 1.2, 521, 3);
      // Carve lace-like gaps through dust so stars & backlit nebula peek through!
      const ridge = 1.0 - Math.abs(dn1 * 2.0 - 1.0);
      const filament = THREE.MathUtils.smoothstep(ridge * 0.65 + dn2 * 0.45, 0.44, 0.88);
      const dustVal = THREE.MathUtils.clamp(radial * filament * 1.15, 0, 1);
      const db = Math.round(dustVal * 255);
      dustData[offset] = dustData[offset + 1] = dustData[offset + 2] = dustData[offset + 3] = db;
    }
  }

  _cachedCloudTex = new THREE.DataTexture(cloudData, size, size, THREE.RGBAFormat);
  _cachedCloudTex.minFilter = THREE.LinearFilter;
  _cachedCloudTex.magFilter = THREE.LinearFilter;
  _cachedCloudTex.needsUpdate = true;

  _cachedDustTex = new THREE.DataTexture(dustData, size, size, THREE.RGBAFormat);
  _cachedDustTex.minFilter = THREE.LinearFilter;
  _cachedDustTex.magFilter = THREE.LinearFilter;
  _cachedDustTex.needsUpdate = true;

  return { cloudMap: _cachedCloudTex, dustMap: _cachedDustTex };
}

// Compute logarithmic spiral angle with optional central bar root and 3D galactic warp
function computeSpiralPoint(cfg, rNorm, armIndex, angularJitter, radialJitter) {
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
  const x = Math.cos(theta) * r;
  const z = Math.sin(theta) * r;
  const warp = cfg.warpAmplitude * rNorm * rNorm * Math.sin(theta - cfg.warpPhase);
  return { x, z, r, theta, warp };
}

export class Galaxy {
  constructor(galaxyIndex = 0) {
    this.galaxyIndex = galaxyIndex;
    this.time = 0;
    this.config = generateGalaxyConfig(galaxyIndex);
    this.rng = createSeededRng(`galaxy_build_v4_${this.config.galaxyIndex}`);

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
    this.selectedStarIndex = -1;
    this.onStarHover = null;
    this.onStarClick = null;

    this.stars = null;
    this.nebulaClouds = null;
    this.dustLanes = null;
    this.bulgeMesh = null;
    this.blackHoleGroup = null;
    this.accretionDiskMat = null;
    this.jetMaterials = [];
    this.deepField = null;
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
    this.rootGroup.add(new THREE.Mesh(geometry, material));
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

    for (let i = 0; i < knotCount; i++) {
      const armIdx = i % cfg.arms;
      let rNorm;
      if (cfg.ringFocus > 0.7) {
        rNorm = 0.68 + seededGaussian(rng) * 0.065;
      } else if (cfg.ringFocus > 0.3) {
        rNorm = 0.54 + seededGaussian(rng) * 0.14;
      } else {
        rNorm = 0.22 + Math.pow(rng(), 0.72) * 0.72;
      }
      rNorm = THREE.MathUtils.clamp(rNorm, 0.18, 0.96);

      const jitter = seededGaussian(rng) * cfg.armSpread * 0.22;
      const pt = computeSpiralPoint(cfg, rNorm, armIdx, jitter, seededGaussian(rng) * 0.03);
      const y = seededGaussian(rng) * cfg.thinDiskHeight * 0.4 + pt.warp;
      const radius = 125 + rng() * 185;

      this.h2KnotCenters.push({
        x: pt.x,
        y,
        z: pt.z,
        rNorm,
        radius,
        colorHex: cfg.palette.h2Colors[Math.floor(rng() * cfg.palette.h2Colors.length)],
      });
    }
  }

  // -------------------------------------------------------------------------
  // Layer 4: 280,000 Astrophysically Stratified 3D Stars
  // -------------------------------------------------------------------------
  generateStarData() {
    const cfg = this.config;
    const rng = this.rng;
    const total = this.totalStars;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const starIds = new Float32Array(total);
    const spikes = new Float32Array(total);
    const twinkles = new Float32Array(total);

    const bulgePalette = cfg.palette.bulgeStars.map((c) => new THREE.Color(c));
    const armPalette = cfg.palette.armStars.map((c) => new THREE.Color(c));
    const tempCol = new THREE.Color();
    const whiteCol = new THREE.Color(0xffffff);

    // Gravitational tidal evacuation radius around the central Supermassive Black Hole
    // so flying into Core reveals the accretion disk & event horizon unobstructed!
    const bhCavity = 380 * cfg.blackHoleScale;

    let idx = 0;

    const pushStar = (x, y, z, col, size, _starType, spikeAmt) => {
      if (idx >= total) return;
      const i3 = idx * 3;
      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;
      colors[i3] = col.r;
      colors[i3 + 1] = col.g;
      colors[i3 + 2] = col.b;
      sizes[idx] = size;
      starIds[idx] = idx;
      spikes[idx] = spikeAmt;
      twinkles[idx] = rng();
      idx++;
    };

    // 1) 3D Triaxial Galactic Bulge + Optional Stellar Bar (~21%)
    const bulgeCount = Math.floor(total * (cfg.archetypeId === "sombrero" ? 0.29 : 0.21));
    const barCount = cfg.barLength > 0 ? Math.floor(bulgeCount * 0.45) : 0;
    const sphereBulgeCount = bulgeCount - barCount;

    for (let i = 0; i < sphereBulgeCount; i++) {
      const u = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const sinT = Math.sqrt(Math.max(0, 1 - u * u));
      const radial = Math.pow(rng(), 1.55) * 1.48;

      let x = sinT * Math.cos(phi) * cfg.bulgeRadius * radial;
      let y = u * cfg.bulgeHeight * radial;
      let z = sinT * Math.sin(phi) * cfg.bulgeRadius * cfg.bulgeRatioZ * radial;

      // Gently push stars outside the black hole tidal evacuation cavity
      const distCore = Math.hypot(x, y, z);
      if (distCore < bhCavity) {
        const pushScale = (bhCavity + rng() * 340) / Math.max(distCore, 1);
        x *= pushScale;
        y *= pushScale;
        z *= pushScale;
      }

      const base = bulgePalette[Math.floor(rng() * bulgePalette.length)];
      tempCol.copy(base).lerp(whiteCol, Math.max(0, 0.35 - radial * 0.32));

      const isBright = rng() < 0.008;
      const size = isBright ? 6.5 + rng() * 4.0 : 2.1 + Math.pow(rng(), 2.1) * 3.8;
      pushStar(x, y, z, tempCol, size, Math.min(7, 4 + Math.floor(rng() * 3)), isBright ? 0.72 : 0);
    }

    // Central 3D Stellar Bar (for Barred Spiral archetypes)
    for (let i = 0; i < barCount; i++) {
      const sign = rng() < 0.5 ? 1 : -1;
      const along = sign * (bhCavity * 0.9 + rng() * (cfg.barLength - bhCavity * 0.9));
      const tNorm = Math.abs(along) / cfg.barLength;
      const taper = 1.0 - tNorm * 0.52;
      const across = seededGaussian(rng) * cfg.bulgeRadius * 0.24 * taper;
      const y = seededGaussian(rng) * cfg.bulgeHeight * 0.36 * taper;

      const base = bulgePalette[Math.floor(rng() * bulgePalette.length)];
      tempCol.copy(base).lerp(whiteCol, (1.0 - tNorm) * 0.25);
      const isBright = rng() < 0.008;
      pushStar(
        along,
        y,
        across,
        tempCol,
        isBright ? 6.2 + rng() * 3.8 : 2.2 + rng() * 3.4,
        4 + Math.floor(rng() * 3),
        isBright ? 0.7 : 0
      );
    }

    // 2) Thin Disk Logarithmic Spiral Arms & Secondary Feather Spurs (~45%)
    const armCount = Math.floor(total * (cfg.archetypeId === "sombrero" ? 0.39 : 0.45));
    for (let i = 0; i < armCount; i++) {
      const armIdx = i % cfg.arms;
      let rNorm;
      if (cfg.ringFocus > 0.7) {
        // Hoag's Object / Cartwheel Starburst Ring: dramatic clean dark moat + blazing outer ring!
        if (rng() < 0.84) {
          rNorm = 0.70 + seededGaussian(rng) * 0.078;
        } else {
          rNorm = 0.22 + rng() * 0.48;
        }
      } else if (cfg.ringFocus > 0.3) {
        rNorm = 0.34 + Math.pow(rng(), 0.65) * 0.64;
      } else {
        rNorm = 0.11 + Math.pow(rng(), 0.76) * 0.89;
      }
      rNorm = THREE.MathUtils.clamp(rNorm, 0.09, 1.08);

      const isSpur = rng() < 0.30;
      const spreadScale = cfg.armSpread * (0.58 + rNorm * 0.85);
      const angularJitter = isSpur
        ? cfg.spinDirection * (0.14 + rng() * 0.44) + seededGaussian(rng) * spreadScale * 0.45
        : seededGaussian(rng) * spreadScale;
      const radialJitter = seededGaussian(rng) * (0.042 + rNorm * 0.052);

      const pt = computeSpiralPoint(cfg, rNorm, armIdx, angularJitter, radialJitter);

      const scaleH =
        cfg.thinDiskHeight * (0.68 + 0.48 * rNorm) +
        cfg.outerFlare * rNorm * rNorm;
      const y = seededGaussian(rng) * scaleH + pt.warp;

      const ridgeCloseness = Math.exp(-Math.abs(angularJitter) * 4.2);
      let starType;
      if (ridgeCloseness > 0.42 && rng() < 0.75) {
        tempCol.copy(armPalette[Math.floor(rng() * armPalette.length)]);
        starType = Math.floor(rng() * 3);
      } else if (rng() < 0.28) {
        tempCol.copy(bulgePalette[Math.floor(rng() * bulgePalette.length)]);
        starType = 4 + Math.floor(rng() * 3);
      } else {
        tempCol.copy(armPalette[Math.floor(rng() * armPalette.length)]).lerp(whiteCol, 0.35);
        starType = 1 + Math.floor(rng() * 4);
      }

      const isHero = ridgeCloseness > 0.52 && rng() < 0.014;
      const size = isHero
        ? 7.8 + rng() * 5.2
        : 1.9 + Math.pow(rng(), 2.2) * (4.2 + ridgeCloseness * 1.9);

      pushStar(pt.x, y, pt.z, tempCol, size, starType, isHero ? 0.72 + rng() * 0.25 : 0);
    }

    // 3) 3D Thick Disk (~16%) — lush vertical stellar envelope when rotated edge-on!
    const thickDiskCount = Math.floor(total * 0.16);
    for (let i = 0; i < thickDiskCount; i++) {
      const rNorm = cfg.ringFocus > 0.7
        ? THREE.MathUtils.clamp(0.68 + seededGaussian(rng) * 0.14, 0.25, 1.05)
        : Math.pow(rng(), 0.72) * 1.02;
      const r = Math.max(bhCavity * 1.2, rNorm * cfg.diskRadius);
      const theta = rng() * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const warp = cfg.warpAmplitude * 0.72 * rNorm * rNorm * Math.sin(theta - cfg.warpPhase);
      const scaleH = cfg.thickDiskHeight * (1.05 - 0.35 * rNorm) + cfg.outerFlare * 0.65 * rNorm * rNorm;
      const y = seededGaussian(rng) * scaleH + warp;

      const warmBase = bulgePalette[Math.floor(rng() * bulgePalette.length)];
      const coolBase = armPalette[Math.floor(rng() * armPalette.length)];
      tempCol.copy(warmBase).lerp(coolBase, rNorm * 0.55).multiplyScalar(0.8);

      pushStar(x, y, z, tempCol, 1.8 + Math.pow(rng(), 2.1) * 3.1, 3 + Math.floor(rng() * 4), 0);
    }

    // 4) H-II Starburst Cluster Pearls (~8%)
    const h2StarCount = Math.floor(total * 0.08);
    const knots = this.h2KnotCenters;
    if (knots.length > 0) {
      for (let i = 0; i < h2StarCount; i++) {
        const knot = knots[i % knots.length];
        const rad = Math.pow(rng(), 1.45) * knot.radius;
        const u = rng() * 2 - 1;
        const phi = rng() * Math.PI * 2;
        const sinT = Math.sqrt(Math.max(0, 1 - u * u));

        const x = knot.x + sinT * Math.cos(phi) * rad;
        const y = knot.y + u * rad * 0.72;
        const z = knot.z + sinT * Math.sin(phi) * rad;

        if (rng() < 0.62) {
          tempCol.setHex(knot.colorHex).lerp(whiteCol, rng() * 0.28);
        } else {
          tempCol.copy(armPalette[Math.floor(rng() * armPalette.length)]).lerp(whiteCol, 0.25);
        }

        const isHero = rng() < 0.02;
        const size = isHero ? 7.2 + rng() * 4.2 : 2.3 + Math.pow(rng(), 1.9) * 4.2;
        pushStar(x, y, z, tempCol, size, rng() < 0.5 ? 7 : 1, isHero ? 0.78 : 0);
      }
    }

    // 5) 3D Orbiting Globular Star Clusters (~5%) — hovering in full 3D space above/below disk!
    const globularStarBudget = Math.floor(total * 0.05);
    const perCluster = Math.max(120, Math.floor(globularStarBudget / cfg.globularCount));
    for (let c = 0; c < cfg.globularCount; c++) {
      const gcDist = cfg.bulgeRadius * 1.35 + Math.pow(rng(), 0.72) * (cfg.diskRadius * 0.92);
      const gcPhi = rng() * Math.PI * 2;
      const sign = c % 2 === 0 ? 1 : -1;
      const gcElev = sign * (0.24 + rng() * 0.62);
      const cx = Math.cos(gcElev) * Math.cos(gcPhi) * gcDist;
      const cy = Math.sin(gcElev) * gcDist * 0.85;
      const cz = Math.cos(gcElev) * Math.sin(gcPhi) * gcDist;
      const clusterRadius = 115 + rng() * 140;

      for (let s = 0; s < perCluster && idx < total; s++) {
        const u = rng() * 2 - 1;
        const phi = rng() * Math.PI * 2;
        const sinT = Math.sqrt(Math.max(0, 1 - u * u));
        const r = Math.pow(rng(), 2.25) * clusterRadius;

        const x = cx + sinT * Math.cos(phi) * r;
        const y = cy + u * r;
        const z = cz + sinT * Math.sin(phi) * r;

        const base = bulgePalette[Math.floor(rng() * bulgePalette.length)];
        tempCol.copy(base).lerp(whiteCol, Math.max(0, 0.45 - (r / clusterRadius) * 0.42));
        // Keep cluster cores silky round (no large square diffraction spikes on globulars)
        pushStar(x, y, z, tempCol, s === 0 ? 5.2 : 1.85 + rng() * 2.4, 4, 0);
      }
    }

    // 6) Diffuse 3D Spherical Stellar Halo (remaining ~5%)
    while (idx < total) {
      const u = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const sinT = Math.sqrt(Math.max(0, 1 - u * u));
      const r = cfg.bulgeRadius * 0.9 + Math.pow(rng(), 0.85) * cfg.diskRadius * 1.18;

      const x = sinT * Math.cos(phi) * r;
      const y = u * r * 0.68;
      const z = sinT * Math.sin(phi) * r;

      const base = rng() < 0.65
        ? bulgePalette[Math.floor(rng() * bulgePalette.length)]
        : armPalette[Math.floor(rng() * armPalette.length)];
      tempCol.copy(base).multiplyScalar(0.72);
      pushStar(x, y, z, tempCol, 1.7 + rng() * 2.5, 5, 0);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("starId", new THREE.BufferAttribute(starIds, 1));
    geometry.setAttribute("aSpikes", new THREE.BufferAttribute(spikes, 1));
    geometry.setAttribute("aTwinkle", new THREE.BufferAttribute(twinkles, 1));
    geometry.computeBoundingSphere();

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
        selectedStarIndex: { value: -1 },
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
    const armGasCount = 5400;
    const h2GasCount = 2400;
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

    // 5a) Sweeping deep-colored volumetric ionized gas billowing along the spiral arms
    for (let i = 0; i < armGasCount; i++) {
      const armIdx = i % cfg.arms;
      let rNorm;
      if (cfg.ringFocus > 0.7) {
        rNorm = 0.70 + seededGaussian(rng) * 0.085;
      } else if (cfg.ringFocus > 0.3) {
        rNorm = 0.38 + Math.pow(rng(), 0.68) * 0.58;
      } else {
        rNorm = 0.14 + Math.pow(rng(), 0.74) * 0.86;
      }
      rNorm = THREE.MathUtils.clamp(rNorm, 0.14, 1.04);

      const angularJitter = seededGaussian(rng) * cfg.armSpread * (0.7 + rNorm * 0.55);
      const radialJitter = seededGaussian(rng) * 0.07;
      const pt = computeSpiralPoint(cfg, rNorm, armIdx, angularJitter, radialJitter);

      const cloudH = cfg.thinDiskHeight * (1.2 + rNorm * 0.85) + cfg.outerFlare * 0.5 * rNorm * rNorm;
      const y = seededGaussian(rng) * cloudH + pt.warp;

      const c1 = primaryCols[Math.floor(rng() * primaryCols.length)];
      const c2 = secondaryCols[Math.floor(rng() * secondaryCols.length)];
      tempCol.copy(c1).lerp(c2, rng() * 0.35);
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

      sizes[idx] = (540 + rNorm * 900) * (0.65 + rng() * 0.8);
      // Calibrated opacity keeps deep JWST sapphire/indigo/gold richness without white clipping
      opacities[idx] = (0.017 + (1.0 - rNorm * 0.4) * 0.018) * (0.65 + rng() * 0.7);
      rotations[idx] = rng() * Math.PI * 2;
      spins[idx] = (rng() - 0.5) * 0.05;
      idx++;
    }

    // 5b) Vibrant ruby-rose / magenta H-II star-forming emission nebulae around starburst pearls
    const knots = this.h2KnotCenters;
    for (let i = 0; i < h2GasCount && knots.length > 0; i++) {
      const knot = knots[i % knots.length];
      const rad = Math.pow(rng(), 0.9) * knot.radius * 1.4;
      const u = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const sinT = Math.sqrt(Math.max(0, 1 - u * u));

      const i3 = idx * 3;
      positions[i3] = knot.x + sinT * Math.cos(phi) * rad;
      positions[i3 + 1] = knot.y + u * rad * 0.78;
      positions[i3 + 2] = knot.z + sinT * Math.sin(phi) * rad;

      tempCol.setHex(knot.colorHex);
      colors[i3] = tempCol.r;
      colors[i3 + 1] = tempCol.g;
      colors[i3 + 2] = tempCol.b;

      sizes[idx] = (230 + rng() * 380) * (0.85 + cfg.h2Intensity * 0.22);
      opacities[idx] = 0.032 * cfg.h2Intensity * (0.65 + rng() * 0.7);
      rotations[idx] = rng() * Math.PI * 2;
      spins[idx] = (rng() - 0.5) * 0.08;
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
    const armDustCount = Math.round((isRing ? 1400 : 2600) * cfg.dustIntensity);
    const eqDustCount = Math.round((cfg.archetypeId === "sombrero" ? 2200 : isRing ? 800 : 1200) * cfg.dustIntensity);
    const total = armDustCount + eqDustCount;

    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const opacities = new Float32Array(total);
    const rotations = new Float32Array(total);

    const baseDust = new THREE.Color(0x040207);
    const tempCol = new THREE.Color();
    let idx = 0;

    // 6a) Delicate fractured dark dust veins threading inside the spiral arms
    for (let i = 0; i < armDustCount; i++) {
      const armIdx = i % cfg.arms;
      const rNorm = isRing
        ? THREE.MathUtils.clamp(0.66 + seededGaussian(rng) * 0.055, 0.52, 0.88)
        : THREE.MathUtils.clamp(0.14 + Math.pow(rng(), 0.78) * 0.78, 0.12, 0.94);

      // Split dust across 2-3 lacy sub-filaments instead of one thick opaque tube
      const veinSlot = (i % 3) - 1; // -1, 0, +1
      const innerEdgeShift = -cfg.spinDirection * (0.11 + veinSlot * 0.08 + rng() * 0.06);
      const jitter = innerEdgeShift + seededGaussian(rng) * cfg.armSpread * 0.24;
      const pt = computeSpiralPoint(cfg, rNorm, armIdx, jitter, seededGaussian(rng) * 0.035);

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

      sizes[idx] = (380 + rNorm * 560) * (0.55 + rng() * 0.85);
      opacities[idx] = (0.12 + (1.0 - rNorm * 0.4) * 0.14) * cfg.dustIntensity;
      rotations[idx] = rng() * Math.PI * 2;
      idx++;
    }

    // 6b) Sculpted 3D Equatorial Dark Dust Belt (slices boldly across the bulge when edge-on!)
    for (let i = 0; i < eqDustCount; i++) {
      const rNorm = cfg.archetypeId === "sombrero"
        ? THREE.MathUtils.clamp(0.62 + seededGaussian(rng) * 0.13, 0.36, 0.96)
        : isRing
          ? THREE.MathUtils.clamp(0.68 + seededGaussian(rng) * 0.07, 0.52, 0.88)
          : 0.24 + rng() * 0.70;
      const r = rNorm * cfg.diskRadius;
      const theta = rng() * Math.PI * 2;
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

      sizes[idx] = (440 + rNorm * 520) * (0.6 + rng() * 0.75);
      opacities[idx] = (cfg.archetypeId === "sombrero" ? 0.28 : 0.14) * cfg.dustIntensity;
      rotations[idx] = rng() * Math.PI * 2;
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
    const rng = createSeededRng(`deep_field_${this.config.galaxyIndex}`);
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
      const u = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const sinT = Math.sqrt(Math.max(0, 1 - u * u));
      const r = 80000 + rng() * 90000;

      const i3 = i * 3;
      positions[i3] = sinT * Math.cos(phi) * r;
      positions[i3 + 1] = u * r;
      positions[i3 + 2] = sinT * Math.sin(phi) * r;

      col.copy(tints[Math.floor(rng() * tints.length)]).multiplyScalar(0.55 + rng() * 0.45);
      colors[i3] = col.r;
      colors[i3 + 1] = col.g;
      colors[i3 + 2] = col.b;

      sizes[i] = 6 + Math.pow(rng(), 2.2) * 18;
      angles[i] = rng() * Math.PI;
      aspects[i] = 1.4 + rng() * 2.6;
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

    this.deepField = new THREE.Points(geometry, material);
    this.deepField.renderOrder = 0;
    this.deepField.frustumCulled = false;
    this.backdropGroup.add(this.deepField);
    this.disposables.push(geometry, material);
  }

  // -------------------------------------------------------------------------
  // Live 60fps Per-Frame Animation & Uniform Sync
  // -------------------------------------------------------------------------
  update(delta, camera) {
    const reduced =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const dt = reduced ? 0 : Math.min(delta || 0.016, 0.05);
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
    }
  }

  updateScale(camera) {
    if (camera) {
      this.update(0, camera);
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
      this.selectedStarIndex = star.index;
      this.stars.material.uniforms.selectedStarIndex.value = star.index;
      if (this.onStarHover) this.onStarHover(star);
      if (this.onStarClick) this.onStarClick(star);
      return star;
    }

    this.clearSelection();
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

  clearSelection() {
    this.selectedStarIndex = -1;
    if (this.stars?.material?.uniforms?.selectedStarIndex) {
      this.stars.material.uniforms.selectedStarIndex.value = -1;
    }
    if (this.onStarHover) {
      this.onStarHover(null);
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
    this.blackHoleGroup = null;
    this.accretionDiskMat = null;
    this.jetMaterials = [];
    this.deepField = null;
    this.starData = null;
    this.starSpatialIndex = null;
    this.hoveredStar = null;
    this.lastHoverClientPos = null;
  }
}
