// Cinema-grade volumetric 3D Galaxy shaders — locked 60fps via pre-baked procedural FBM
// cloud/dust sprite textures + real-time GPU raymarched 3D bulge, optical diffraction
// stars, Doppler-beamed Supermassive Black Hole accretion disk, and relativistic AGN jets.

// Camera distances at which a layer draws nothing at all. Galaxy.update()
// skips the draw call past these, so they are shared with the shaders.
export const GAS_DISK_HIDDEN_WITHIN = 1500; // gas fade is exactly zero
export const BULGE_HIDDEN_WITHIN = 690; // every bulge fragment is below its alpha cutoff
export const BLACK_HOLE_HIDDEN_BEYOND = 6200; // horizon and disk reveal are zero

const NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise2(p);
      p = rot * p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float vnoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }
`;

// ---------------------------------------------------------------------------
// 1. 280k Astrophysically Stratified 3D Stars with Optical Diffraction Spikes
// ---------------------------------------------------------------------------
export const galaxyStarVertexShader = /* glsl */ `
  attribute float size;
  attribute float starId;
  attribute float aSpikes;
  attribute float aTwinkle;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float hoveredStarIndex;

  varying vec3 vColor;
  varying float vStarId;
  varying float vSpikes;
  varying float vTwinkle;
  varying float vNearAtten;

  void main() {
    vColor = color;
    vStarId = starId;
    vSpikes = aSpikes;

    float phase = aTwinkle * 6.28318 + starId * 0.013;
    vTwinkle = 0.90 + 0.10 * sin(uTime * (1.3 + aTwinkle * 2.0) + phase);

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float camDist = max(-mvPosition.z, 1.0);

    // Prevent additive whiteout when flying straight into the dense galactic core
    vNearAtten = mix(0.36, 1.0, smoothstep(250.0, 3200.0, camDist));

    float spikeBoost = aSpikes > 0.5 ? 2.1 : 1.0;
    float basePt = size * spikeBoost * (480.0 / pow(camDist, 0.74)) * uPixelRatio;

    bool isHovered = abs(starId - hoveredStarIndex) < 0.5;
    if (isHovered) {
      basePt = max(basePt * 2.5, 24.0 * uPixelRatio);
    }

    float maxPt = aSpikes > 0.5 ? 32.0 * uPixelRatio : 12.0 * uPixelRatio;
    if (isHovered) maxPt = 42.0 * uPixelRatio;

    gl_PointSize = clamp(basePt, 1.15 * uPixelRatio, maxPt);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const galaxyStarFragmentShader = /* glsl */ `
  uniform float uPixelRatio;
  uniform float hoveredStarIndex;

  varying vec3 vColor;
  varying float vStarId;
  varying float vSpikes;
  varying float vTwinkle;
  varying float vNearAtten;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float distSq = dot(uv, uv);
    if (distSq > 0.2401) discard;

    bool isHovered = abs(vStarId - hoveredStarIndex) < 0.5;

    // Silky smooth radial mask guarantees zero square quad clipping on large hero stars
    float edgeMask = 1.0 - smoothstep(0.0576, 0.2401, distSq);

    // Crisp hot pinpoint core + delicate optical Airy halo
    float core = exp(-distSq * 68.0);
    float halo = exp(-distSq * 16.0) * 0.28 * edgeMask;

    // 4-point JWST/Hubble optical diffraction spikes on bright OB supergiants
    float spikes = 0.0;
    if (vSpikes > 0.5) {
      float ax = abs(uv.x);
      float ay = abs(uv.y);
      float hSpike = exp(-ay * 58.0) * exp(-ax * 6.5);
      float vSpike = exp(-ax * 58.0) * exp(-ay * 6.5);
      spikes = (hSpike + vSpike) * 0.58 * vSpikes * edgeMask;
    }

    float intensity = (core * 1.25 + halo + spikes) * vTwinkle * vNearAtten;
    // White-hot pinpoint core transitioning smoothly into rich spectral star hue
    vec3 col = mix(vColor, vec3(1.0), clamp(core * 0.32, 0.0, 0.78)) * (0.42 + intensity * 0.85);
    float alpha = clamp((core + halo * 0.78 + spikes * 0.85) * vNearAtten, 0.0, 1.0);

    // Interactive cyan target reticle ring on hovered star
    if (isHovered) {
      float ring = exp(-pow((sqrt(distSq) - 0.36) * 28.0, 2.0));
      vec3 ringCol = vec3(0.32, 0.96, 1.0);
      col = mix(col, ringCol * 1.65, clamp(ring, 0.0, 1.0));
      col += ringCol * core * 0.7;
      alpha = max(alpha, ring * 0.95);
    }

    gl_FragColor = vec4(col, alpha * min(0.62, 0.7 * uPixelRatio));
  }
`;

// ---------------------------------------------------------------------------
// 2. Single-Pass Raymarched 3D Volumetric Triaxial Galactic Bulge
// ---------------------------------------------------------------------------
export const volumetricBulgeVertexShader = /* glsl */ `
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const volumetricBulgeFragmentShader = /* glsl */ `
  ${NOISE_GLSL}

  uniform vec3 uRadii;       // 3D triaxial ellipsoid semi-axes (rx, ry, rz)
  uniform vec3 uCoreColor;   // Blazing warm white-gold nucleus
  uniform vec3 uOuterColor;  // Warm amber/honey outer bulge
  uniform float uIntensity;
  uniform float uTime;
  uniform vec3 uCameraLocal; // Camera position in galaxy local space

  varying vec3 vLocalPos;

  void main() {
    // Part the golden core veil smoothly as camera flies in to inspect the Supermassive Black Hole!
    float camDistCore = length(uCameraLocal);
    float closeFade = smoothstep(620.0, 3200.0, camDistCore);
    // The raymarched densitySum never exceeds 0.65, so this discards only
    // fragments the final alpha test would discard anyway.
    if (0.65 * uIntensity * 0.65 * closeFade < 0.002) discard;

    vec3 ro = uCameraLocal / uRadii;
    vec3 rdWorld = normalize(vLocalPos - uCameraLocal);
    vec3 rdUnnorm = rdWorld / uRadii;
    float rdLen = length(rdUnnorm);
    vec3 rd = rdUnnorm / rdLen;

    float b = dot(ro, rd);
    float c = dot(ro, ro) - 1.0;
    float disc = b * b - c;
    if (disc <= 0.0) discard;

    float s = sqrt(disc);
    float t0 = max(-b - s, 0.0);
    float t1 = -b + s;
    if (t1 <= t0) discard;

    const int STEPS = 8;
    float dt = (t1 - t0) / float(STEPS);
    vec3 accum = vec3(0.0);
    float densitySum = 0.0;

    for (int i = 0; i < STEPS; i++) {
      float t = t0 + (float(i) + 0.5) * dt;
      vec3 p = ro + rd * t;
      float r = length(p);
      float shellFade = smoothstep(1.0, 0.14, r);

      vec3 np = p * 2.2 + vec3(uTime * 0.012, 0.0, -uTime * 0.01);
      float n = 0.82 + 0.18 * vnoise3(np);

      // Authentic golden Sersic bulge profile
      float d = exp(-r * 3.35) * shellFade * n;
      vec3 stepCol = mix(uCoreColor, uOuterColor, smoothstep(0.06, 0.65, r));
      accum += stepCol * d * dt;
      densitySum += d * dt;
    }

    vec3 finalCol = accum * uIntensity * 1.36 * closeFade;
    float alpha = clamp(densitySum * uIntensity * 0.65 * closeFade, 0.0, 0.85);

    if (alpha < 0.002) discard;
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

// ---------------------------------------------------------------------------
// 3. High-Speed Textured Volumetric Swirling Ionized Gas & H-II Nebula Clouds
// ---------------------------------------------------------------------------
export const volumetricNebulaVertexShader = /* glsl */ `
  attribute float size;
  attribute float opacity;
  attribute float aRotation;
  attribute float aSpin;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlphaScale;
  varying vec2 vRotCS;

  void main() {
    vColor = color;
    float rot = aRotation + uTime * aSpin;
    vRotCS = vec2(cos(rot), sin(rot));

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float camDist = max(-mvPosition.z, 1.0);

    // Fade smoothly to gossamer veils when flying inside the galaxy
    vAlphaScale = opacity * smoothstep(600.0, 3400.0, camDist);

    // Every fragment would be discarded, so clip the sprite before rasterizing
    if (vAlphaScale < 0.001) {
      gl_PointSize = 1.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float pt = size * (1300.0 / camDist) * uPixelRatio;
    gl_PointSize = clamp(pt, 3.0 * uPixelRatio, 130.0 * uPixelRatio);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const volumetricNebulaFragmentShader = /* glsl */ `
  uniform sampler2D uCloudMap;

  varying vec3 vColor;
  varying float vAlphaScale;
  varying vec2 vRotCS;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    if (dot(p, p) > 0.25) discard;

    vec2 ruv = mat2(vRotCS.x, -vRotCS.y, vRotCS.y, vRotCS.x) * p + vec2(0.5);

    // Pre-baked multi-octave FBM wisp texture (20x faster than per-fragment FBM -> 60fps!)
    float wisp = texture2D(uCloudMap, ruv).r;
    float alpha = wisp * vAlphaScale;
    if (alpha < 0.001) discard;

    vec3 col = vColor * (0.68 + wisp * 0.45);
    gl_FragColor = vec4(col, min(alpha, 0.24));
  }
`;

// ---------------------------------------------------------------------------
// 4. 3D Front-Occluding Filamentary Dark Interstellar Dust Lanes (60fps!)
// ---------------------------------------------------------------------------
export const darkDustVertexShader = /* glsl */ `
  attribute float size;
  attribute float opacity;
  attribute float aRotation;

  uniform float uPixelRatio;
  uniform float uBulgeRadius;

  varying vec3 vColor;
  varying float vOpacity;
  varying vec2 vRotCS;
  varying float vBacklit;

  void main() {
    vColor = color;
    vRotCS = vec2(cos(aRotation), sin(aRotation));

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPosition = viewMatrix * worldPos;
    float camDist = max(-mvPosition.z, 1.0);

    // 3D front-vs-back occlusion relative to galactic center:
    // Near-side dust silhouettes dramatically across the glowing 3D golden bulge & arms;
    // far-side dust softens so the golden bulge glows naturally in front of it!
    float camToCore = length(cameraPosition);
    float depthDelta = camToCore - camDist;
    float frontFactor = smoothstep(-uBulgeRadius * 0.9, uBulgeRadius * 0.4, depthDelta);

    // Subtle warm amber-crimson rim scattering near the blazing galactic core
    float radialDist = length(position.xz);
    vBacklit = exp(-radialDist / max(uBulgeRadius * 1.45, 1.0)) * frontFactor;

    float proxFade = smoothstep(500.0, 2600.0, camDist);
    float occlusionWeight = mix(0.18, 1.0, frontFactor);
    vOpacity = opacity * proxFade * occlusionWeight;

    // Every fragment would be discarded, so clip the sprite before rasterizing
    if (vOpacity < 0.004) {
      gl_PointSize = 1.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    float pt = size * (1180.0 / camDist) * uPixelRatio;
    gl_PointSize = clamp(pt, 3.0 * uPixelRatio, 125.0 * uPixelRatio);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const darkDustFragmentShader = /* glsl */ `
  uniform sampler2D uDustMap;

  varying vec3 vColor;
  varying float vOpacity;
  varying vec2 vRotCS;
  varying float vBacklit;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    if (dot(p, p) > 0.25) discard;

    vec2 ruv = mat2(vRotCS.x, -vRotCS.y, vRotCS.y, vRotCS.x) * p + vec2(0.5);

    // Pre-baked turbulent filamentary dust tendril texture
    float filament = texture2D(uDustMap, ruv).r;
    float alpha = filament * vOpacity;
    if (alpha < 0.004) discard;

    // Deep obsidian-charcoal dust with warm amber backlit scattering on thin wispy edges
    float edgeMask = smoothstep(0.68, 0.16, filament);
    vec3 backlitRim = vec3(0.22, 0.08, 0.03) * vBacklit * edgeMask;
    gl_FragColor = vec4(vColor + backlitRim, min(alpha, 0.75));
  }
`;

// ---------------------------------------------------------------------------
// 5. Supermassive Black Hole: Event Horizon + Doppler Relativistic Accretion Disk
// ---------------------------------------------------------------------------
export const blackHoleHorizonVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vReveal;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    // Smoothly materialize inside the galactic nucleus when zooming within 5,500 units
    vReveal = 1.0 - smoothstep(2400.0, ${BLACK_HOLE_HIDDEN_BEYOND}.0, length(cameraPosition));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const blackHoleHorizonFragmentShader = /* glsl */ `
  uniform vec3 uPhotonColor;

  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vReveal;

  void main() {
    if (vReveal < 0.01) discard;
    float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    // Velvet pitch-black event horizon encircled by a razor-sharp blazing Einstein photon ring
    float photonRing = pow(1.0 - ndotv, 7.2);
    float outerHalo = pow(1.0 - ndotv, 3.0) * 0.24;
    vec3 col = uPhotonColor * (photonRing * 2.8 + outerHalo);
    gl_FragColor = vec4(col, vReveal);
  }
`;

export const accretionDiskVertexShader = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying float vReveal;

  void main() {
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    // Hidden behind the glowing bulge from cosmic overview; reveals dramatically as you fly into Core!
    vReveal = 1.0 - smoothstep(2200.0, 5600.0, length(cameraPosition));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const accretionDiskFragmentShader = /* glsl */ `
  ${NOISE_GLSL}

  uniform float uTime;
  uniform vec3 uInnerColor;
  uniform vec3 uOuterColor;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying float vReveal;

  void main() {
    if (vReveal < 0.01) discard;
    vec2 p = vLocalPos.xz;
    float r = length(p);
    if (r < 0.21 || r > 1.0) discard;

    float nr = (r - 0.21) / 0.79;
    float angle = atan(p.y, p.x);

    // Relativistic Keplerian spiral plasma streams (inner orbits whip much faster)
    float spiralAngle = angle + 5.2 / (nr + 0.24) - uTime * (2.1 / (nr + 0.32));
    float bands = fbm2(vec2(nr * 10.0, spiralAngle * 1.45));
    float fine = fbm2(vec2(nr * 24.0 - uTime * 0.75, spiralAngle * 3.2));
    float plasma = smoothstep(0.16, 0.92, bands * 0.65 + fine * 0.45);

    // Relativistic Doppler beaming: plasma moving toward camera glows hotter & brighter
    vec3 tangentDir = normalize(vec3(-p.y, 0.0, p.x));
    vec3 toCam = normalize(cameraPosition - vWorldPos);
    float doppler = 0.72 + 0.48 * dot(tangentDir, toCam);

    float innerEdge = smoothstep(0.0, 0.07, nr);
    float outerFade = pow(1.0 - nr, 1.75);
    float photonBoost = exp(-nr * 10.5) * 1.85;

    vec3 col = mix(uInnerColor, uOuterColor, smoothstep(0.06, 0.82, nr));
    col *= (0.68 + plasma * 1.2 + photonBoost) * doppler;

    float alpha = innerEdge * outerFade * (0.48 + plasma * 0.72) * vReveal;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, min(alpha, 0.96));
  }
`;

// ---------------------------------------------------------------------------
// 6. Relativistic AGN Polar Plasma Jets (for Quasar / Active Galaxies)
// ---------------------------------------------------------------------------
export const relativisticJetVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const relativisticJetFragmentShader = /* glsl */ `
  ${NOISE_GLSL}

  uniform float uTime;
  uniform vec3 uJetColor;
  uniform float uDirection;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float h = uDirection > 0.0 ? vUv.y : (1.0 - vUv.y);
    float edgeSoft = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.45);

    float n1 = fbm2(vec2(vUv.x * 5.0, h * 8.0 - uTime * 0.65));
    float n2 = fbm2(vec2(vUv.x * 10.0 + 3.1, h * 16.0 - uTime * 1.2));
    float knots = smoothstep(0.22, 0.86, n1 * 0.62 + n2 * 0.48);

    float baseFade = smoothstep(0.0, 0.04, h);
    float tipFade = pow(1.0 - h, 1.65);
    float coreBeam = exp(-pow(1.0 - edgeSoft, 2.0) * 5.0) * 0.25;
    float alpha = (edgeSoft * (0.18 + knots * 0.44) + coreBeam) * baseFade * tipFade;

    if (alpha < 0.003) discard;
    vec3 col = mix(vec3(0.95, 0.98, 1.0), uJetColor, smoothstep(0.0, 0.5, h));
    col *= 1.05 + knots * 1.1;
    gl_FragColor = vec4(col, min(alpha, 0.58));
  }
`;

// ---------------------------------------------------------------------------
// 7. Hubble Ultra Deep Field Distant Background Galaxies
// ---------------------------------------------------------------------------
export const deepFieldGalaxiesVertexShader = /* glsl */ `
  attribute float size;
  attribute float aAngle;
  attribute float aAspect;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAngle;
  varying float vAspect;

  void main() {
    vColor = color;
    vAngle = aAngle;
    vAspect = aAspect;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(size * uPixelRatio, 3.0 * uPixelRatio, 24.0 * uPixelRatio);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const deepFieldGalaxiesFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAngle;
  varying float vAspect;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float cs = cos(vAngle);
    float sn = sin(vAngle);
    vec2 rp = mat2(cs, -sn, sn, cs) * p;
    rp.y *= vAspect;

    float r = length(rp);
    if (r > 0.5) discard;

    float core = exp(-r * r * 42.0);
    float disk = exp(-r * r * 11.0) * 0.45;
    float alpha = clamp((core + disk) * 0.55, 0.0, 0.72);
    vec3 col = mix(vColor, vec3(1.0, 0.97, 0.92), core * 0.65);

    gl_FragColor = vec4(col, alpha);
  }
`;

// Gas between the discrete stars. Sample noise in the rotating frame of
// the spiral so the fine filaments follow its pitch, even when seen edge-on.
export const gasDiskVertex = /* glsl */ `
  varying vec2 vDisk;
  void main() {
    vDisk = (uv - .5) * 2.6;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;
export const gasDiskFragment = /* glsl */ `
  ${NOISE_GLSL}
  varying vec2 vDisk;
  uniform float pitch;
  uniform float arms;
  uniform vec3 gas;
  uniform vec3 glow;
  void main() {
    float r = length(vDisk);
    float fade = (1. - smoothstep(.58, 1.26, r)) * smoothstep(${GAS_DISK_HIDDEN_WITHIN}., 6800., length(cameraPosition));
    if (fade <= 0.) discard;
    float turn = pitch * log(1. + 5. * r);
    vec2 spiral = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vDisk;
    float warp = fbm2(spiral * 9.);
    float lane = atan(spiral.y, spiral.x) + .27 * (warp - .5);
    float density = .5 + .5 * cos(arms * lane);
    float fog = fbm2(vDisk * 22. + warp * 2.);
    float lace = fbm2(spiral * 95. + fog * 5.);
    float strands = smoothstep(.31, .78, .45 * warp + .35 * fog + .38 * lace);
    float trail = pow(density, 6.) + .19 * pow(1. - density, 5.) + .07;
    vec3 dust = mix(glow, gas, smoothstep(.17,.56,r));
    vec3 col = dust * strands * strands * trail * .88;
    col += glow * exp(-7. * r) * (1.2 + fog * 2.);
    col += vec3(.4, .12, .23) * pow(strands, 4.) * density * .56;
    gl_FragColor = vec4(col, fade);
  }
`;
