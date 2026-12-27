import React, { useRef, useMemo, useCallback, useEffect, useLayoutEffect } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { OrbitControls } from "../components/3d/ScenePrimitives";
import SceneCallout from "../components/3d/SceneCallout";
import { useParams, useNavigate } from "../utils/router";
import { getRandomPlanetType, hashString } from "../config/planetTypes";
import {
  CameraArrival,
  smoothFbm2D,
  ridgedFbm2D,
  getPlanetBiomeTheme,
  createSeededRandom,
  getSoftParticleTexture,
} from "../utils/sceneKit";
import { isDragEvent, useHoverPick } from "../utils/sceneInteraction";
import {
  liquidSurfaceVertexShader,
  liquidSurfaceFragmentShader,
} from "../shaders/CosmicShaders";

const ROUTE_BUILDERS = {
  sector: (p, idx) =>
    `/galaxy/${p.galaxyId}/star/${p.starId}/planet/${p.planetId}/region/${p.regionId}/sector/${p.sectorId}/area/${idx}`,
  area: (p, idx) =>
    `/galaxy/${p.galaxyId}/star/${p.starId}/planet/${p.planetId}/region/${p.regionId}/sector/${p.sectorId}/area/${p.areaId}/ground/${idx}`,
  ground: (p, idx) =>
    `/galaxy/${p.galaxyId}/star/${p.starId}/planet/${p.planetId}/region/${p.regionId}/sector/${p.sectorId}/area/${p.areaId}/ground/${p.groundId}/grain/${idx}`,
};

const SEED_BUILDERS = {
  sector: (p) => `${p.galaxyId}:${p.starId}:${p.planetId}:r${p.regionId}:s${p.sectorId}`,
  area: (p) => `${p.galaxyId}:${p.starId}:${p.planetId}:r${p.regionId}:s${p.sectorId}:a${p.areaId}`,
  ground: (p) => `${p.galaxyId}:${p.starId}:${p.planetId}:r${p.regionId}:s${p.sectorId}:a${p.areaId}:g${p.groundId}`,
};

// Distinct scale regimes so Sector -> Area -> Ground feel genuinely 10,000,000x closer at every step!
const LEVEL_CONFIG = {
  sector: {
    childLabel: "Area",
    keysText: "~10⁴⁰ keys",
    scaleUnit: "km",
    slabW: 36,
    slabD: 22,
    amp: 4.4,
    freq: 0.11,
    hasStream: true,
    streamY: -0.35,
    cameraPos: [0, 17, 23],
    cameraStart: [0, 12, 16],
    propMode: "valley", // trees / spires / rock pillars
    microNoise: 0.22,
    featureNames: ["canyon floor", "terraced ridge", "basalt shelf", "mineral basin", "highland crest"],
  },
  area: {
    childLabel: "Ground",
    keysText: "~10³³ keys",
    scaleUnit: "m",
    slabW: 30,
    slabD: 18,
    amp: 2.6,
    freq: 0.18,
    hasStream: false,
    streamY: -99,
    cameraPos: [4, 12.5, 17.5],
    cameraStart: [6, 10, 14],
    propMode: "outcrop", // sculpted stratified boulders + glowing mineral veins
    microNoise: 0.34,
    featureNames: ["eroded gully", "sediment outcrop", "mineral seam", "scree slope", "weathered ledge"],
  },
  ground: {
    childLabel: "Grain",
    keysText: "~10²⁶ keys",
    scaleUnit: "mm",
    slabW: 24,
    slabD: 14,
    amp: 1.15,
    freq: 0.28,
    hasStream: false,
    streamY: -99,
    cameraPos: [2, 8.2, 12.2],
    cameraStart: [4, 7, 10],
    propMode: "pebbles", // dense macro bed of faceted pebbles, quartz shards & soil clods
    microNoise: 0.42,
    featureNames: ["quartz bed", "fine sand ripple", "feldspar grit", "mica deposit", "mineral silt"],
  },
};

function sampleHeight(x, z, seedVal, cfg) {
  const base = smoothFbm2D(x * cfg.freq, z * cfg.freq, seedVal, 5);
  const ridge = ridgedFbm2D(x * cfg.freq * 1.6 + 15, z * cfg.freq * 1.6 - 9, seedVal + 53, 4);
  const micro = smoothFbm2D(x * cfg.freq * 4.5, z * cfg.freq * 4.5, seedVal + 193, 3) * cfg.microNoise;

  if (cfg.propMode === "valley") {
    // Carve a dramatic winding canyon / river channel right through the valley
    const meander = Math.sin(x * 0.16 + (seedVal % 7)) * 3.8;
    const distToRiver = Math.abs(z - meander);
    const canyonMask = THREE.MathUtils.smoothstep(distToRiver, 0.8, 5.2);
    const terraced = Math.floor((ridge * 0.65 + base * 0.45 + 0.5) * 7) / 7;
    return ((base * 0.5 + terraced * 0.5) * canyonMask + ridge * 0.55 * canyonMask - 0.32) * cfg.amp + micro;
  }

  if (cfg.propMode === "outcrop") {
    // Stepped sedimentary strata & rocky erosion ledges
    const raw = base * 0.55 + ridge * 0.65;
    const strata = raw + Math.sin(raw * 11.0) * 0.08;
    return (strata - 0.2) * cfg.amp + micro;
  }

  // Macro ground bed: wind-rippled sand waves + micro-pebble undulations
  const ripple = Math.sin(x * 1.15 + z * 0.35 + base * 2.4) * 0.22;
  return (base * 0.55 + ridge * 0.25 + ripple) * cfg.amp + micro;
}

function blendPalette(palette, t) {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const scaled = clamped * (palette.length - 1);
  const idx = Math.min(palette.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  return new THREE.Color(palette[idx]).lerp(new THREE.Color(palette[idx + 1]), frac);
}

// Sculpted terrain relief mesh with strata pedestal
function SculptedTerrain({ seedVal, cfg, theme }) {
  const { terrainGeo, baseGeo } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(cfg.slabW, cfg.slabD, 128, 84);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleHeight(x, z, seedVal, cfg);
      pos.setY(i, y);

      const normY = (y + cfg.amp * 0.55) / (cfg.amp * 1.45);
      const c = blendPalette(theme.palette, normY);
      // Add subtle mineral/strata banding at closer scales
      const band =
        cfg.propMode === "outcrop"
          ? Math.sin(y * 7.5) * 0.055
          : smoothFbm2D(x * 1.2, z * 1.2, seedVal + 313, 2) * 0.05;
      colors[i * 3] = THREE.MathUtils.clamp(c.r + band, 0, 1);
      colors[i * 3 + 1] = THREE.MathUtils.clamp(c.g + band, 0, 1);
      colors[i * 3 + 2] = THREE.MathUtils.clamp(c.b + band, 0, 1);
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const pedestal = new THREE.BoxGeometry(cfg.slabW + 0.3, 1.2, cfg.slabD + 0.3);
    pedestal.translate(0, -cfg.amp * 0.55 - 0.85, 0);

    return { terrainGeo: geo, baseGeo: pedestal };
  }, [seedVal, cfg, theme]);

  useEffect(
    () => () => {
      terrainGeo.dispose();
      baseGeo.dispose();
    },
    [terrainGeo, baseGeo]
  );

  return (
    <group>
      <mesh geometry={terrainGeo} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          roughness={cfg.propMode === "pebbles" ? 0.68 : 0.84}
          metalness={cfg.propMode === "pebbles" ? 0.18 : 0.08}
        />
      </mesh>
      <mesh geometry={baseGeo}>
        <meshStandardMaterial color="#090b16" roughness={0.95} metalness={0.25} />
      </mesh>
    </group>
  );
}

const FLOWER_COLORS = ["#ff6688", "#ffdd44", "#aa66ff", "#ff8844", "#ffffff"];

function WoodlandGroundCover({ seedVal, cfg }) {
  const grassRef = useRef();
  const flowerRef = useRef();
  const { grass, flowers } = useMemo(() => {
    const random = createSeededRandom(`ground-cover:${seedVal}`);
    const grass = [];
    const flowers = [];
    for (let i = 0; i < 320; i++) {
      const x = (random() - 0.5) * (cfg.slabW - 2.2);
      const z = (random() - 0.5) * (cfg.slabD - 2.2);
      const y = sampleHeight(x, z, seedVal, cfg);
      if (y < cfg.streamY + 0.35) continue;

      const scale = 0.65 + random() * 0.7;
      const rotation = random() * Math.PI * 2;
      grass.push({ x, y: y + 0.16 * scale, z, scale, rotation });
      if (random() < 0.15) {
        const color = FLOWER_COLORS[Math.floor(random() * FLOWER_COLORS.length)];
        flowers.push({ x, y: y + 0.31 * scale, z, scale, rotation, color });
      }
    }
    return { grass, flowers };
  }, [seedVal, cfg]);

  useLayoutEffect(() => {
    const transform = new THREE.Object3D();
    const color = new THREE.Color();
    for (const [mesh, plants] of [[grassRef.current, grass], [flowerRef.current, flowers]]) {
      if (!mesh) continue;
      plants.forEach((plant, index) => {
        transform.position.set(plant.x, plant.y, plant.z);
        transform.rotation.y = plant.rotation;
        transform.scale.setScalar(plant.scale);
        transform.updateMatrix();
        mesh.setMatrixAt(index, transform.matrix);
        if (plant.color) mesh.setColorAt(index, color.set(plant.color));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [grass, flowers]);

  return (
    <>
      {grass.length > 0 && (
        <instancedMesh ref={grassRef} args={[undefined, undefined, grass.length]}>
          <coneGeometry args={[0.09, 0.34, 3]} />
          <meshStandardMaterial color="#4d9e50" roughness={0.9} />
        </instancedMesh>
      )}
      {flowers.length > 0 && (
        <instancedMesh ref={flowerRef} args={[undefined, undefined, flowers.length]}>
          <sphereGeometry args={[0.07, 5, 5]} />
          <meshStandardMaterial roughness={0.65} />
        </instancedMesh>
      )}
    </>
  );
}

// Level-specific environmental detail props (valley spires/trees, outcrop boulders/crystals, macro pebbles/quartz)
function EnvironmentalProps({ seedVal, cfg, theme }) {
  const primaryRef = useRef();
  const accentRef = useRef();

  const { primaryGeo, primaryMat, accentGeo, accentMat, primaries, accents } = useMemo(() => {
    const rand = createSeededRandom(`props:${cfg.propMode}:${seedVal}`);
    let pGeo, pMat, aGeo, aMat;
    const pList = [];
    const aList = [];

    if (cfg.propMode === "valley") {
      const isIce = theme.featureType === "iceCrystals";
      const isVent = theme.featureType === "ventSpires" || theme.featureType === "stormSpires";
      pGeo = isIce
        ? new THREE.OctahedronGeometry(0.24, 0)
        : theme.featureType === "forest" || theme.featureType === "coralTrees"
          ? new THREE.ConeGeometry(0.26, 0.95, 6)
          : isVent
            ? new THREE.ConeGeometry(0.24, 0.95, 6)
            : new THREE.CylinderGeometry(0.12, 0.28, 1.05, 6);
      pMat = isIce
        ? new THREE.MeshStandardMaterial({
            color: "#ffffff",
            emissive: "#1a6899",
            emissiveIntensity: 0.38,
            roughness: 0.22,
            metalness: 0.12,
            flatShading: true,
          })
        : isVent
          ? new THREE.MeshStandardMaterial({
              color: "#ffffff",
              emissive: theme.accent,
              emissiveIntensity: 0.24,
              roughness: 0.65,
              flatShading: true,
            })
          : new THREE.MeshStandardMaterial({
              color: "#ffffff",
              roughness: 0.85,
              metalness: 0.08,
              flatShading: true,
            });

      aGeo = new THREE.DodecahedronGeometry(0.24, 0);
      aMat = new THREE.MeshStandardMaterial({
        color: "#ffffff",
        roughness: isIce ? 0.38 : 0.92,
        flatShading: true,
      });

      for (let i = 0; i < 360; i++) {
        const x = (rand() - 0.5) * (cfg.slabW - 2.2);
        const z = (rand() - 0.5) * (cfg.slabD - 2.2);
        const y = sampleHeight(x, z, seedVal, cfg);
        if (y < cfg.streamY + 0.35) continue;
        const s = 0.5 + rand() * 1.15;
        if (i < 250) {
          const instanceColor = isIce
            ? new THREE.Color(theme.palette[3 + Math.floor(rand() * 2)])
            : new THREE.Color(theme.palette[1 + Math.floor(rand() * 2)]);
          pList.push({
            x,
            y: y + s * 0.32,
            z,
            sx: s,
            sy: s * (isIce ? 2.1 : 1.15),
            sz: s,
            rx: 0,
            ry: rand() * Math.PI * 2,
            rz: (rand() - 0.5) * 0.15,
            color: instanceColor,
          });
        } else {
          aList.push({
            x,
            y: y + s * 0.1,
            z,
            sx: s * 1.2,
            sy: s * 0.7,
            sz: s * 1.1,
            rx: rand() * Math.PI,
            ry: rand() * Math.PI,
            rz: 0,
            color: new THREE.Color(theme.palette[3]),
          });
        }
      }
    } else if (cfg.propMode === "outcrop") {
      // Rugged boulders + glowing crystalline mineral seams
      pGeo = new THREE.DodecahedronGeometry(0.32, 0);
      pMat = new THREE.MeshStandardMaterial({
        roughness: 0.88,
        metalness: 0.14,
        flatShading: true,
      });
      aGeo = new THREE.OctahedronGeometry(0.16, 0);
      aMat = new THREE.MeshStandardMaterial({
        color: theme.accent,
        emissive: theme.accent,
        emissiveIntensity: 0.7,
        roughness: 0.2,
        metalness: 0.4,
      });

      for (let i = 0; i < 280; i++) {
        const x = (rand() - 0.5) * (cfg.slabW - 1.6);
        const z = (rand() - 0.5) * (cfg.slabD - 1.6);
        const y = sampleHeight(x, z, seedVal, cfg);
        const s = 0.45 + rand() * 1.45;
        pList.push({
          x,
          y: y + s * 0.12,
          z,
          sx: s * (0.8 + rand() * 0.7),
          sy: s * (0.45 + rand() * 0.55),
          sz: s * (0.8 + rand() * 0.7),
          rx: rand() * Math.PI,
          ry: rand() * Math.PI,
          rz: rand() * Math.PI,
          color: blendPalette(theme.palette, 0.25 + rand() * 0.65),
        });
      }
      for (let i = 0; i < 90; i++) {
        const x = (rand() - 0.5) * (cfg.slabW - 2.0);
        const z = (rand() - 0.5) * (cfg.slabD - 2.0);
        const y = sampleHeight(x, z, seedVal, cfg);
        const s = 0.5 + rand() * 1.1;
        aList.push({
          x,
          y: y + s * 0.16,
          z,
          sx: s * 0.65,
          sy: s * 1.9,
          sz: s * 0.65,
          rx: (rand() - 0.5) * 0.5,
          ry: rand() * Math.PI * 2,
          rz: (rand() - 0.5) * 0.5,
          color: new THREE.Color(theme.accent),
        });
      }
    } else {
      // Macro soil & pebble bed — hundreds of faceted mineral pebbles & glittering quartz shards
      pGeo = new THREE.IcosahedronGeometry(0.2, 0);
      pMat = new THREE.MeshStandardMaterial({
        roughness: 0.55,
        metalness: 0.22,
        flatShading: true,
      });
      aGeo = new THREE.OctahedronGeometry(0.13, 0);
      aMat = new THREE.MeshStandardMaterial({
        roughness: 0.18,
        metalness: 0.45,
        emissive: new THREE.Color(theme.accent),
        emissiveIntensity: 0.25,
        flatShading: true,
      });

      for (let i = 0; i < 520; i++) {
        const x = (rand() - 0.5) * (cfg.slabW - 1.2);
        const z = (rand() - 0.5) * (cfg.slabD - 1.2);
        const y = sampleHeight(x, z, seedVal, cfg);
        const s = 0.35 + rand() * 1.35;
        const gCol = new THREE.Color(theme.grainColors[Math.floor(rand() * theme.grainColors.length)]);
        pList.push({
          x,
          y: y + s * 0.08,
          z,
          sx: s * (0.8 + rand() * 0.6),
          sy: s * (0.45 + rand() * 0.45),
          sz: s * (0.8 + rand() * 0.6),
          rx: rand() * Math.PI,
          ry: rand() * Math.PI,
          rz: rand() * Math.PI,
          color: gCol,
        });
      }
      for (let i = 0; i < 180; i++) {
        const x = (rand() - 0.5) * (cfg.slabW - 1.2);
        const z = (rand() - 0.5) * (cfg.slabD - 1.2);
        const y = sampleHeight(x, z, seedVal, cfg);
        const s = 0.4 + rand() * 0.95;
        aList.push({
          x,
          y: y + s * 0.09,
          z,
          sx: s * 0.85,
          sy: s * 1.15,
          sz: s * 0.85,
          rx: rand() * Math.PI,
          ry: rand() * Math.PI,
          rz: rand() * Math.PI,
          color: new THREE.Color(theme.grainColors[Math.floor(rand() * theme.grainColors.length)]).lerp(
            new THREE.Color("#ffffff"),
            0.35
          ),
        });
      }
    }

    return { primaryGeo: pGeo, primaryMat: pMat, accentGeo: aGeo, accentMat: aMat, primaries: pList, accents: aList };
  }, [seedVal, cfg, theme]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (primaryRef.current) {
      primaries.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        primaryRef.current.setMatrixAt(i, dummy.matrix);
        primaryRef.current.setColorAt(i, p.color);
      });
      primaryRef.current.instanceMatrix.needsUpdate = true;
      if (primaryRef.current.instanceColor) primaryRef.current.instanceColor.needsUpdate = true;
    }
    if (accentRef.current) {
      accents.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        accentRef.current.setMatrixAt(i, dummy.matrix);
        accentRef.current.setColorAt(i, p.color);
      });
      accentRef.current.instanceMatrix.needsUpdate = true;
      if (accentRef.current.instanceColor) accentRef.current.instanceColor.needsUpdate = true;
    }
  }, [primaries, accents]);

  useEffect(
    () => () => {
      primaryGeo.dispose();
      primaryMat.dispose();
      accentGeo.dispose();
      accentMat.dispose();
    },
    [primaryGeo, primaryMat, accentGeo, accentMat]
  );

  return (
    <>
      {primaries.length > 0 && <instancedMesh ref={primaryRef} args={[primaryGeo, primaryMat, primaries.length]} castShadow receiveShadow />}
      {accents.length > 0 && <instancedMesh ref={accentRef} args={[accentGeo, accentMat, accents.length]} castShadow />}
    </>
  );
}

// Animated valley river/magma channel for Sector level
function ValleyStream({ cfg, theme }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: liquidSurfaceVertexShader,
        fragmentShader: liquidSurfaceFragmentShader,
        uniforms: {
          deepColor: { value: new THREE.Color(theme.waterColor).multiplyScalar(0.55) },
          shallowColor: { value: new THREE.Color(theme.waterColor).lerp(new THREE.Color(theme.accent), 0.4) },
          emissiveColor: { value: new THREE.Color(theme.waterEmissive) },
          emissiveStrength: { value: theme.waterEmissiveIntensity },
          time: { value: 0 },
          waveAmp: { value: 0.05 },
          opacity: { value: theme.isLiquidEmissive ? 0.95 : 0.85 },
        },
        transparent: true,
      }),
    [theme]
  );

  useEffect(() => () => mat.dispose(), [mat]);

  useFrame(({ clock }) => {
    mat.uniforms.time.value = clock.getElapsedTime();
  });

  if (!cfg.hasStream) return null;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, cfg.streamY, 0]} material={mat}>
      <planeGeometry args={[cfg.slabW - 0.5, cfg.slabD - 0.5, 64, 40]} />
    </mesh>
  );
}

// Floating atmospheric dust / ember motes for tactile macro depth
function FloatingMotes({ seedVal, cfg, theme }) {
  const ref = useRef();
  const count = 160;
  const geo = useMemo(() => {
    const rand = createSeededRandom(`motes:${cfg.propMode}:${seedVal}`);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * cfg.slabW;
      pos[i * 3 + 1] = 0.5 + rand() * 4.5;
      pos[i * 3 + 2] = (rand() - 0.5) * cfg.slabD;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, [seedVal, cfg]);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.position.y = Math.sin(clock.getElapsedTime() * 0.7) * 0.25;
  });

  const spriteTex = useMemo(() => getSoftParticleTexture(), []);

  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial
        map={spriteTex}
        color={theme.accent}
        size={0.42}
        transparent
        opacity={0.62}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
}

// 20x10 = 200 interactive holographic LIDAR survey grid cells
function SurveyGrid({
  seedVal,
  cfg,
  theme,
  gridCols,
  gridRows,
  interactive = true,
  onChildHover,
  onChildClick,
}) {
  const hitMeshRef = useRef();

  const cellW = cfg.slabW / gridCols;
  const cellD = cfg.slabD / gridRows;

  const cells = useMemo(() => {
    const list = [];
    for (let c = 0; c < gridCols; c++) {
      for (let r = 0; r < gridRows; r++) {
        const wx = (c + 0.5) * cellW - cfg.slabW / 2;
        const wz = (r + 0.5) * cellD - cfg.slabD / 2;
        const rawY = sampleHeight(wx, wz, seedVal, cfg);
        const wy = Math.max(cfg.streamY + 0.08, rawY + 0.08);
        const fIdx = Math.abs(hashString(`${seedVal}:${c}:${r}`)) % cfg.featureNames.length;
        list.push({
          idx: c * gridRows + r,
          wx,
          wy,
          wz,
          feature: cfg.featureNames[fIdx],
        });
      }
    }
    return list;
  }, [seedVal, cfg, gridCols, gridRows, cellW, cellD]);

  const gridGeo = useMemo(() => {
    const pts = [];
    for (let r = 0; r <= gridRows; r++) {
      const z = r * cellD - cfg.slabD / 2;
      for (let c = 0; c < gridCols; c++) {
        const x1 = c * cellW - cfg.slabW / 2;
        const x2 = (c + 1) * cellW - cfg.slabW / 2;
        const y1 = Math.max(cfg.streamY + 0.08, sampleHeight(x1, z, seedVal, cfg) + 0.07);
        const y2 = Math.max(cfg.streamY + 0.08, sampleHeight(x2, z, seedVal, cfg) + 0.07);
        pts.push(new THREE.Vector3(x1, y1, z), new THREE.Vector3(x2, y2, z));
      }
    }
    for (let c = 0; c <= gridCols; c++) {
      const x = c * cellW - cfg.slabW / 2;
      for (let r = 0; r < gridRows; r++) {
        const z1 = r * cellD - cfg.slabD / 2;
        const z2 = (r + 1) * cellD - cfg.slabD / 2;
        const y1 = Math.max(cfg.streamY + 0.08, sampleHeight(x, z1, seedVal, cfg) + 0.07);
        const y2 = Math.max(cfg.streamY + 0.08, sampleHeight(x, z2, seedVal, cfg) + 0.07);
        pts.push(new THREE.Vector3(x, y1, z1), new THREE.Vector3(x, y2, z2));
      }
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [seedVal, cfg, gridCols, gridRows, cellW, cellD]);

  const hitGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(cfg.slabW, cfg.slabD, 40, 24);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, Math.max(cfg.streamY + 0.06, sampleHeight(x, z, seedVal, cfg) + 0.06));
    }
    geo.computeVertexNormals();
    return geo;
  }, [seedVal, cfg]);

  useEffect(
    () => () => {
      gridGeo.dispose();
      hitGeo.dispose();
    },
    [gridGeo, hitGeo]
  );

  const pointToIdx = useCallback(
    (pt) => {
      const c = Math.floor(((pt.x + cfg.slabW / 2) / cfg.slabW) * gridCols);
      const r = Math.floor(((pt.z + cfg.slabD / 2) / cfg.slabD) * gridRows);
      if (c < 0 || c >= gridCols || r < 0 || r >= gridRows) return null;
      return c * gridRows + r;
    },
    [cfg.slabW, cfg.slabD, gridCols, gridRows]
  );

  const hoveredIdx = useHoverPick(hitMeshRef, {
    extractHit: (hit) => pointToIdx(hit.point),
    onHover: onChildHover,
    dynamic: false,
    resetKey: seedVal,
    enabled: interactive,
  });

  const hovered = hoveredIdx !== null ? cells[hoveredIdx] : null;

  return (
    <group>
      <lineSegments geometry={gridGeo}>
        <lineBasicMaterial color={theme.accent} transparent opacity={0.14} />
      </lineSegments>

      <mesh
        ref={hitMeshRef}
        geometry={hitGeo}
        onClick={(e) => {
          if (!interactive || isDragEvent(e)) return;
          e.stopPropagation();
          const idx = pointToIdx(e.point);
          if (idx !== null) onChildClick?.(idx);
        }}
      >
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {hovered && (
        <group position={[hovered.wx, hovered.wy + 0.06, hovered.wz]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[cellW * 0.92, cellD * 0.92]} />
            <meshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={0.42}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0, 1.05, 0]}>
            <cylinderGeometry args={[0.03, 0.16, 2.1, 10, 1, true]} />
            <meshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={0.34}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <SceneCallout
            position={[0, 2.35, 0]}
            title={`${cfg.childLabel} #${hovered.idx} · ${hovered.feature}`}
            subtitle={cfg.keysText}
            action="Click to enter"
          />
        </group>
      )}
    </group>
  );
}

export default function TerrainTileView({
  level,
  gridCols = 20,
  gridRows = 10,
  interactive = true,
  onChildHover,
}) {
  const params = useParams();
  const navigate = useNavigate();
  const controlsRef = useRef();

  const cfg = LEVEL_CONFIG[level] || LEVEL_CONFIG.sector;
  const planetSeed = `${params.galaxyId}${params.starId}${params.planetId}`;
  const planetType = useMemo(() => getRandomPlanetType(planetSeed), [planetSeed]);
  const theme = useMemo(() => getPlanetBiomeTheme(planetType.id), [planetType.id]);
  const seedStr = SEED_BUILDERS[level]?.(params) ?? "default";
  const seedVal = useMemo(() => hashString(seedStr), [seedStr]);

  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  const handleChildClick = useCallback(
    (idx) => {
      const buildRoute = ROUTE_BUILDERS[level];
      if (buildRoute) navigate(buildRoute(params, idx));
    },
    [navigate, params, level]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        minDistance={5}
        maxDistance={46}
        target={[0, 0.3, 0]}
        enableZoom
        enablePan
        enableRotate
        enableDamping
        dampingFactor={0.07}
        minPolarAngle={Math.PI * 0.12}
        maxPolarAngle={Math.PI * 0.45}
      />
      <CameraArrival
        position={cfg.cameraPos}
        startOffset={cfg.cameraStart}
        target={[0, 0.3, 0]}
        controlsRef={controlsRef}
        resetKey={seedStr}
      />

      <color attach="background" args={[theme.sky]} />
      <fog attach="fog" args={[theme.fog, theme.fogNear * 0.85, theme.fogFar * 0.85]} />

      <ambientLight intensity={0.44} color={theme.fillColor} />
      <directionalLight position={[-18, 22, 16]} intensity={1.75} color={theme.sunColor} castShadow />
      <directionalLight position={[14, 10, -12]} intensity={0.42} color={theme.fillColor} />

      <SculptedTerrain seedVal={seedVal} cfg={cfg} theme={theme} />
      <ValleyStream cfg={cfg} theme={theme} />
      <EnvironmentalProps seedVal={seedVal} cfg={cfg} theme={theme} />
      {cfg.propMode === "valley" && theme.featureType === "forest" && (
        <WoodlandGroundCover seedVal={seedVal} cfg={cfg} />
      )}
      <FloatingMotes seedVal={seedVal} cfg={cfg} theme={theme} />
      <SurveyGrid
        seedVal={seedVal}
        cfg={cfg}
        theme={theme}
        gridCols={gridCols}
        gridRows={gridRows}
        interactive={interactive}
        onChildHover={onChildHover}
        onChildClick={handleChildClick}
      />
    </>
  );
}
