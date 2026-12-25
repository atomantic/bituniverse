import { GLSL_SIMPLEX_3D } from "../utils/sceneKit";

// ============================================================================
// 1. LIVING STAR PHOTOSPHERE & VOLUMETRIC CORONA SHADERS
// ============================================================================
export const starPhotosphereVertexShader = `
  varying vec3 vNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = normalize(position);
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const starPhotosphereFragmentShader = `
  uniform vec3 starColor;
  uniform float time;
  uniform float seed;
  uniform float boost;

  varying vec3 vNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  ${GLSL_SIMPLEX_3D}

  void main() {
    vec3 p = vLocalPos * 3.4 + vec3(seed * 0.13);
    // Domain-warped boiling plasma convection cells
    vec3 warp = vec3(
      snoise(p * 1.2 + vec3(time * 0.14, 0.0, 0.0)),
      snoise(p * 1.2 + vec3(0.0, time * 0.12, 4.1)),
      snoise(p * 1.2 + vec3(7.3, 0.0, time * 0.16))
    );
    float granules = fbm3(p * 2.4 + warp * 0.65 + vec3(0.0, time * 0.08, 0.0));
    float flares = ridgedFbm3(p * 1.8 - warp * 0.5 + vec3(time * 0.06));
    float sunspots = smoothstep(-0.35, -0.05, snoise(vLocalPos * 2.2 + vec3(seed * 0.7, time * 0.02, 0.0)));

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = max(dot(normalize(vWorldNormal), viewDir), 0.0);
    // Physical limb darkening + hot core
    float limb = pow(ndotv, 0.45);
    float rimFlare = pow(1.0 - ndotv, 2.8);

    vec3 deepColor = starColor * vec3(0.32, 0.14, 0.08);
    vec3 midColor = starColor * 0.92;
    vec3 hotCore = mix(starColor, vec3(1.0, 0.97, 0.9), 0.48);
    vec3 col = mix(deepColor, midColor, clamp(granules * 0.8 + 0.52, 0.0, 1.0));
    col = mix(col, hotCore, clamp(flares * 0.65, 0.0, 1.0));
    col *= mix(0.28, 1.0, sunspots);
    col *= mix(0.58, 1.18, limb);
    col += mix(starColor, vec3(1.0, 0.95, 0.85), 0.35) * rimFlare * 0.75;

    gl_FragColor = vec4(col * (1.18 + boost * 0.35), 1.0);
  }
`;

export const starCoronaVertexShader = `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const starCoronaFragmentShader = `
  uniform vec3 starColor;
  uniform float time;
  uniform float intensity;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  ${GLSL_SIMPLEX_3D}

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    // Soft radial corona: peaks near the inner photosphere and feathers smoothly to 0 at the outer rim
    float ndotv = abs(dot(normalize(vWorldNormal), viewDir));
    float softRadial = pow(ndotv, 1.85) * smoothstep(0.02, 0.45, ndotv);
    float streamer = 0.65 + 0.55 * fbm3(vLocalPos * 4.5 + vec3(time * 0.22, -time * 0.15, time * 0.18));
    float alpha = softRadial * streamer * intensity;
    vec3 col = mix(starColor, vec3(1.0, 0.97, 0.9), pow(ndotv, 3.0) * 0.45);
    gl_FragColor = vec4(col * 1.18, clamp(alpha, 0.0, 0.72));
  }
`;

// ============================================================================
// 2. CINEMA-GRADE PROCEDURAL PLANET SHADER (ALL 10 PLANET TYPES)
// ============================================================================
export const planetSurfaceVertexShader = `
  varying vec3 vLocalDir;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldX;
  varying vec3 vWorldY;
  varying vec3 vWorldZ;

  void main() {
    vLocalDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    mat3 rot = mat3(modelMatrix);
    vWorldNormal = normalize(rot * normal);
    vWorldX = normalize(rot[0]);
    vWorldY = normalize(rot[1]);
    vWorldZ = normalize(rot[2]);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const planetSurfaceFragmentShader = `
  uniform vec3 colorLow;
  uniform vec3 colorMid;
  uniform vec3 colorHigh;
  uniform vec3 atmosphereColor;
  uniform vec3 lightPos;
  uniform float planetType;
  uniform float seed;
  uniform float time;
  uniform float hoverBoost;

  varying vec3 vLocalDir;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldX;
  varying vec3 vWorldY;
  varying vec3 vWorldZ;

  ${GLSL_SIMPLEX_3D}

  // Compute procedural elevation, analytic 3D gradient & surface detail in a single pass (zero UV seams!)
  vec3 evalSurface(vec3 dir, out float heightOut, out vec3 gradOut, out float specOut, out vec3 emissiveOut) {
    vec3 p = dir * 2.6 + vec3(seed * 0.017, seed * 0.031, seed * 0.011);
    emissiveOut = vec3(0.0);
    specOut = 0.08;

    // 0 = GAS_GIANT, 1 = ICE_GIANT -> Swirling zonal jet-stream bands + Great Storm vortices
    if (planetType < 1.5) {
      float lat = dir.y;
      vec3 warp = vec3(
        fbm3(p * 1.6 + vec3(time * 0.015, 0.0, 0.0)),
        fbm3(p * 1.6 + vec3(4.2, time * 0.012, 1.9)),
        fbm3(p * 1.6 + vec3(1.1, 7.3, -time * 0.01))
      );
      float bandFreq = planetType < 0.5 ? 9.0 : 6.0;
      float bandCoord = lat * bandFreq + warp.x * 1.45 + warp.y * 0.65;
      float bands = 0.5 + 0.5 * sin(bandCoord * 3.14159);
      vec4 fineG = fbm3Grad(p * 5.0 + warp * 1.8);
      float fineTurbulence = fineG.x;
      // Giant anticyclonic storm eye
      vec3 stormCenter = normalize(vec3(cos(seed), sin(seed * 1.7) * 0.45, sin(seed)));
      float stormDist = length(dir - stormCenter);
      float storm = exp(-stormDist * stormDist * 26.0);
      float swirl = sin(stormDist * 32.0 - atan(dir.y - stormCenter.y, dir.x - stormCenter.x) * 2.0) * storm;

      float h = clamp(bands * 0.65 + fineTurbulence * 0.35 + swirl * 0.25, 0.0, 1.0);
      heightOut = h;
      vec3 bandGrad = vec3(0.0, cos(bandCoord * 3.14159) * 3.14159 * 0.5 * bandFreq, 0.0);
      gradOut = 0.65 * bandGrad + (0.35 * 5.0 * 2.6 * 0.35) * fineG.yzw;
      specOut = 0.14;
      vec3 c = mix(colorLow, colorMid, smoothstep(0.15, 0.55, h));
      c = mix(c, colorHigh, smoothstep(0.55, 0.92, h));
      // Warm storm tint for gas giants, icy cyan tint for ice giants
      vec3 stormTint = planetType < 0.5 ? vec3(0.92, 0.42, 0.22) : vec3(0.55, 0.95, 1.0);
      c = mix(c, stormTint, storm * 0.65);
      return c;
    }

    // Domain-warped continental & ridged mountain heightfield for terrestrial worlds
    vec3 w = vec3(
      fbm3(p * 0.95 + vec3(2.1, 5.4, 1.3)),
      fbm3(p * 0.95 + vec3(8.7, 1.2, 6.4)),
      fbm3(p * 0.95 + vec3(3.5, 9.1, 2.8))
    );
    vec4 baseG = fbm3Grad(p * 1.15 + w * 0.65);
    vec4 ridgesG = ridgedFbm3Grad(p * 2.3 + w * 0.35);
    vec4 microG = fbm3Grad(p * 7.5);
    float base = baseG.x;
    float ridges = ridgesG.x;
    float micro = microG.x;
    float h = clamp((base * 0.55 + 0.5) * 0.68 + ridges * 0.34 + micro * 0.08, 0.0, 1.0);
    heightOut = h;
    // Analytic gradient wrt unit sphere direction (attenuating ultra-high micro octaves to avoid limb shimmer)
    gradOut = 2.6 * (0.374 * 1.15 * baseG.yzw + 0.34 * 2.3 * ridgesG.yzw + 0.08 * 2.2 * microG.yzw);

    // 9 = LAVA: Cooled obsidian basalt plates + blazing molten lava rivers!
    if (planetType > 8.5) {
      float crack = 1.0 - smoothstep(0.0, 0.19, abs(snoise(p * 2.2 + w * 1.1)));
      float lavaPool = smoothstep(0.36, 0.18, h);
      float lavaMask = clamp(max(crack * 0.95, lavaPool), 0.0, 1.0);
      float pulse = 0.85 + 0.15 * sin(time * 2.4 + h * 14.0);
      vec3 crust = mix(vec3(0.07, 0.05, 0.06), vec3(0.22, 0.12, 0.10), h);
      vec3 magma = mix(vec3(0.95, 0.22, 0.02), vec3(1.0, 0.78, 0.22), clamp(lavaMask * 1.2 + micro * 0.3, 0.0, 1.0));
      emissiveOut = magma * lavaMask * 1.65 * pulse;
      specOut = mix(0.22, 0.05, lavaMask);
      return mix(crust, magma, lavaMask);
    }

    // 8 = TOXIC: Swirling sulfur seas & bioluminescent acid fissures
    if (planetType > 7.5) {
      float pool = smoothstep(0.45, 0.32, h);
      float vein = 1.0 - smoothstep(0.0, 0.12, abs(snoise(p * 3.1 + w * 0.9)));
      vec3 rock = mix(colorLow, colorMid, smoothstep(0.35, 0.85, h));
      vec3 acid = mix(vec3(0.35, 0.75, 0.12), vec3(0.75, 1.0, 0.28), clamp(vein + micro * 0.3, 0.0, 1.0));
      emissiveOut = acid * max(pool * 0.55, vein * 0.65) * (0.85 + 0.15 * sin(time * 1.8 + p.x * 4.0));
      specOut = mix(0.12, 0.65, pool);
      return mix(rock, acid, clamp(pool + vein * 0.5, 0.0, 1.0));
    }

    // 5 = OCEAN & 6 = PARADISE: Deep oceans, turquoise reefs, golden shores, lush continents, snowcaps!
    if (planetType > 4.5 && planetType < 6.5) {
      float seaLevel = planetType < 5.5 ? 0.58 : 0.44;
      float polar = smoothstep(0.72, 0.92, abs(dir.y) + micro * 0.12);
      if (h < seaLevel) {
        float depth = clamp(h / seaLevel, 0.0, 1.0);
        vec3 deepOcean = vec3(0.03, 0.11, 0.28);
        vec3 shallowOcean = vec3(0.06, 0.42, 0.58);
        vec3 reef = vec3(0.14, 0.72, 0.72);
        vec3 water = mix(deepOcean, shallowOcean, smoothstep(0.25, 0.88, depth));
        water = mix(water, reef, smoothstep(0.86, 0.99, depth));
        specOut = 0.78;
        return mix(water, vec3(0.88, 0.96, 1.0), polar);
      } else {
        float land = clamp((h - seaLevel) / (1.0 - seaLevel), 0.0, 1.0);
        vec3 beach = vec3(0.78, 0.71, 0.52);
        vec3 forest = planetType < 5.5 ? vec3(0.15, 0.45, 0.32) : vec3(0.16, 0.52, 0.28);
        vec3 highland = vec3(0.42, 0.40, 0.34);
        vec3 snow = vec3(0.92, 0.96, 1.0);
        vec3 c = mix(beach, forest, smoothstep(0.0, 0.14, land));
        c = mix(c, highland, smoothstep(0.45, 0.75, land));
        c = mix(c, snow, clamp(smoothstep(0.76, 0.93, land) + polar, 0.0, 1.0));
        specOut = mix(0.08, 0.35, polar);
        return c;
      }
    }

    // 4 = ICE: Glacial frost + deep sapphire crevasses
    if (planetType > 3.5 && planetType < 4.5) {
      float fissure = 1.0 - smoothstep(0.0, 0.1, abs(snoise(p * 3.5 + w * 0.7)));
      vec3 c = mix(colorLow, colorMid, smoothstep(0.2, 0.65, h));
      c = mix(c, colorHigh, smoothstep(0.65, 0.95, h));
      c = mix(c, vec3(0.10, 0.45, 0.72), fissure * 0.75);
      emissiveOut = vec3(0.08, 0.32, 0.55) * fissure * 0.35;
      specOut = 0.55;
      return c;
    }

    // 3 = DESERT, 2 = ROCKY, 7 = DWARF: Canyons, wind-rippled dunes, craters
    float dunes = 0.5 + 0.5 * sin((p.x * 10.0 + p.z * 6.0) + w.y * 5.0);
    float craters = smoothstep(0.55, 0.78, abs(snoise(p * 4.5)));
    vec3 c = mix(colorLow, colorMid, smoothstep(0.22, 0.58, h));
    c = mix(c, colorHigh, smoothstep(0.58, 0.90, h));
    if (planetType > 2.5 && planetType < 3.5) {
      c = mix(c, c * 1.15, dunes * 0.25);
    } else {
      c *= mix(0.84, 1.05, craters);
    }
    specOut = 0.12;
    return c;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(lightPos - vWorldPos);
    vec3 V = normalize(cameraPosition - vWorldPos);

    float h0, specStrength;
    vec3 localGrad, emissive;
    vec3 albedo = evalSurface(vLocalDir, h0, localGrad, specStrength, emissive);

    // Analytic tangent-plane bump perturbation transformed into world space from a single
    // evalSurface pass: zero 2x2 derivative blockiness, world-space aligned across tilt and
    // spin, and 3x fewer 3D simplex noise evaluations per planet fragment.
    vec3 gTanLocal = localGrad - dot(localGrad, vLocalDir) * vLocalDir;
    vec3 gTanWorld = vWorldX * gTanLocal.x + vWorldY * gTanLocal.y + vWorldZ * gTanLocal.z;
    float bumpStrength = planetType < 1.5 ? 0.35 : 1.85;
    vec3 bumpN = normalize(N - gTanWorld * (bumpStrength * 0.015));

    float ndotl = dot(bumpN, L);
    float smoothLight = smoothstep(-0.18, 0.72, ndotl);
    float diffuse = max(dot(bumpN, L), 0.0);

    // Specular Blinn-Phong for oceans, ice, glossy mineral plains
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(bumpN, H), 0.0), 42.0) * specStrength * smoothstep(0.0, 0.2, ndotl);

    // Warm twilight terminator band
    float terminator = exp(-pow((ndotl + 0.03) * 5.2, 2.0));
    vec3 twilight = mix(atmosphereColor, vec3(1.0, 0.45, 0.25), 0.45) * terminator * 0.22;

    // Atmospheric Fresnel rim on sunlit side
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    float sunFacing = smoothstep(-0.35, 0.45, dot(N, L));
    vec3 rimGlow = atmosphereColor * fresnel * (0.16 + 0.55 * sunFacing);

    // Subtle deep-space ambient bounce so dark side still shows silhouette
    vec3 ambient = albedo * vec3(0.045, 0.055, 0.09);

    vec3 finalColor = ambient + albedo * (diffuse * 0.85 + smoothLight * 0.16) + vec3(1.0, 0.97, 0.92) * spec * 0.8 + twilight * 0.85 + rimGlow * 1.15 + emissive * 1.15;
    finalColor *= (1.0 + hoverBoost * 0.22);

    gl_FragColor = vec4(finalColor, 1.0);
  }
`;

// ============================================================================
// 3. ANIMATED VOLUMETRIC PLANET CLOUD LAYER
// ============================================================================
export const planetCloudVertexShader = `
  varying vec3 vLocalDir;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vLocalDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const planetCloudFragmentShader = `
  uniform vec3 cloudColor;
  uniform vec3 lightPos;
  uniform float time;
  uniform float seed;
  uniform float coverage;

  varying vec3 vLocalDir;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SIMPLEX_3D}

  void main() {
    float angle = time * 0.025;
    mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
    vec3 dir = vLocalDir;
    dir.xz = rot * dir.xz;

    vec3 p = dir * 3.1 + vec3(seed * 0.11);
    vec3 warp = vec3(
      fbm3(p * 0.8 + vec3(time * 0.02, 0.0, 0.0)),
      fbm3(p * 0.8 + vec3(3.1, 0.0, -time * 0.018)),
      fbm3(p * 0.8 + vec3(0.0, 5.4, time * 0.015))
    );
    float density = fbm3(p * 1.45 + warp * 0.95);
    float alpha = smoothstep(0.52 - coverage * 0.45, 0.72, density * 0.5 + 0.5);
    if (alpha < 0.01) discard;

    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(lightPos - vWorldPos);
    float ndotl = dot(N, L);
    float lit = smoothstep(-0.2, 0.65, ndotl);
    float sunset = exp(-pow((ndotl + 0.02) * 5.0, 2.0));

    vec3 col = mix(cloudColor * 0.08, cloudColor * 1.08, lit);
    col += vec3(0.95, 0.48, 0.25) * sunset * 0.25;

    gl_FragColor = vec4(col, alpha * 0.72);
  }
`;

// ============================================================================
// 4. RAYLEIGH / FRESNEL ATMOSPHERIC SCATTERING HALO
// ============================================================================
export const planetAtmosphereVertexShader = `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const planetAtmosphereFragmentShader = `
  uniform vec3 atmosphereColor;
  uniform vec3 lightPos;
  uniform float intensity;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(lightPos - vWorldPos);

    // BackSide outer atmosphere: peak close to the planet limb and feather smoothly to 0 at outer edge
    float ndotv = abs(dot(N, V));
    float softLimb = pow(ndotv, 2.6) * smoothstep(0.02, 0.42, ndotv);
    float dayFactor = smoothstep(-0.35, 0.55, dot(N, L));
    float alpha = softLimb * (0.14 + 0.86 * dayFactor) * intensity * 0.82;
    vec3 col = mix(atmosphereColor, vec3(1.0, 0.96, 0.92), pow(ndotv, 3.5) * dayFactor * 0.3);

    gl_FragColor = vec4(col * 1.12, clamp(alpha, 0.0, 0.68));
  }
`;

// ============================================================================
// 5. HIGH-DETAIL PLANETARY RINGS WITH CASSINI DIVISIONS & PLANET SHADOW
// ============================================================================
export const planetRingVertexShader = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const planetRingFragmentShader = `
  uniform vec3 ringColorInner;
  uniform vec3 ringColorOuter;
  uniform vec3 planetCenter;
  uniform vec3 lightPos;
  uniform float planetRadius;
  uniform float innerRadius;
  uniform float outerRadius;
  uniform float seed;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  float hash1(float n) {
    return fract(sin(n) * 43758.5453123);
  }

  void main() {
    float dist = length(vLocalPos.xy);
    float r = clamp((dist - innerRadius) / max(outerRadius - innerRadius, 0.001), 0.0, 1.0);

    // Multi-frequency Saturn/Cassini ringlets
    float ringletA = 0.5 + 0.5 * sin(r * 95.0 + seed * 3.1);
    float ringletB = 0.5 + 0.5 * sin(r * 230.0 - seed * 7.3);
    float cassiniGap = 1.0 - smoothstep(0.56, 0.585, r) * (1.0 - smoothstep(0.625, 0.65, r));
    float enckeGap = 1.0 - smoothstep(0.84, 0.85, r) * (1.0 - smoothstep(0.865, 0.875, r));
    float innerFade = smoothstep(0.0, 0.08, r);
    float outerFade = 1.0 - smoothstep(0.92, 1.0, r);

    float density = (0.35 + 0.45 * ringletA + 0.2 * ringletB) * cassiniGap * enckeGap * innerFade * outerFade;
    if (density < 0.015) discard;

    // Analytic sphere shadow from the parent planet onto the ring plane
    vec3 toLight = normalize(lightPos - vWorldPos);
    vec3 oc = vWorldPos - planetCenter;
    float proj = dot(oc, toLight);
    float shadow = 1.0;
    if (proj < 0.0) {
      vec3 closest = oc - toLight * proj;
      float d = length(closest);
      shadow = smoothstep(planetRadius * 0.96, planetRadius * 1.06, d);
    }

    vec3 col = mix(ringColorInner, ringColorOuter, r) * (0.75 + 0.35 * ringletA);
    col *= mix(0.14, 1.15, shadow);
    gl_FragColor = vec4(col, density * 0.78);
  }
`;

// ============================================================================
// 6. ANIMATED PLANETARY WATER / LAVA / METHANE SURFACE SHADER
// ============================================================================
export const liquidSurfaceVertexShader = `
  uniform float time;
  uniform float waveAmp;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vWave;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float w1 = sin(pos.x * 0.55 + time * 1.1) * cos(pos.y * 0.45 + time * 0.8);
    float w2 = sin(pos.x * 1.35 - pos.y * 1.1 + time * 1.7) * 0.4;
    vWave = (w1 + w2) * waveAmp;
    pos.z += vWave;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const liquidSurfaceFragmentShader = `
  uniform vec3 deepColor;
  uniform vec3 shallowColor;
  uniform vec3 emissiveColor;
  uniform float emissiveStrength;
  uniform float time;
  uniform float opacity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vWave;

  ${GLSL_SIMPLEX_3D}

  void main() {
    float ripple = fbm3(vec3(vWorldPos.x * 0.22, vWorldPos.z * 0.22, time * 0.28));
    float caustic = pow(clamp(0.5 + 0.5 * snoise(vec3(vWorldPos.xz * 0.45, time * 0.4)), 0.0, 1.0), 3.0);

    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(V.y, 0.0), 3.0);

    vec3 base = mix(deepColor, shallowColor, clamp(0.45 + ripple * 0.55 + vWave * 2.5, 0.0, 1.0));
    base += shallowColor * caustic * 0.28;
    base += mix(shallowColor, vec3(0.85, 0.96, 1.0), 0.5) * fresnel * 0.45;
    base += emissiveColor * emissiveStrength * (0.65 + 0.45 * caustic + 0.25 * ripple);

    gl_FragColor = vec4(base, opacity);
  }
`;

// ============================================================================
// 7. QUANTUM PROBABILITY CLOUD / FRESNEL ENERGY FIELD SHADER
// ============================================================================
export const quantumFieldVertexShader = `
  uniform float time;
  uniform float pulseAmp;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalDir;

  ${GLSL_SIMPLEX_3D}

  void main() {
    vLocalDir = normalize(position);
    float disp = snoise(vLocalDir * 2.5 + vec3(time * 0.45)) * pulseAmp;
    vec3 displaced = position + normal * disp;
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const quantumFieldFragmentShader = `
  uniform vec3 colorA;
  uniform vec3 colorB;
  uniform float time;
  uniform float opacity;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalDir;

  ${GLSL_SIMPLEX_3D}

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = abs(dot(normalize(vWorldNormal), V));
    // Soft ethereal edge feather so the probability cloud never has a hard bubble outline
    float edgeFeather = smoothstep(0.0, 0.38, ndotv);
    float innerHalo = pow(1.0 - ndotv, 1.6) * edgeFeather;
    float bands = 0.5 + 0.5 * sin(vLocalDir.y * 12.0 - time * 2.0 + snoise(vLocalDir * 2.8 + time * 0.3) * 3.0);
    vec3 col = mix(colorA, colorB, bands);
    float alpha = (0.12 * edgeFeather + innerHalo * 0.95) * opacity * (0.65 + 0.35 * bands);
    gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 0.78));
  }
`;
