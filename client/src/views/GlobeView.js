import React, { useRef, useMemo, useState, useCallback, useEffect } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "../components/3d/ScenePrimitives";
import { useParams, useNavigate } from "react-router-dom";
import { getRandomPlanetType, hashString } from "../config/planetTypes";
import {
  CameraArrival,
  smoothFbm2D,
  ridgedFbm2D,
  getPlanetBiomeTheme,
  createSeededRandom,
  getSoftParticleTexture,
} from "../utils/sceneKit";
import {
  liquidSurfaceVertexShader,
  liquidSurfaceFragmentShader,
} from "../shaders/CosmicShaders";

// 22 x 14 = 308 sectors (matches VISIBLE_SECTORS in keyspaceHierarchy.js)
const COLS = 22;
const ROWS = 14;
const SLAB_W = 40;
const SLAB_D = 26;
const WATER_LEVEL = 0.0;

function sampleRegionHeight(x, z, seedVal) {
  const nx = x / (SLAB_W * 0.5);
  const nz = z / (SLAB_D * 0.5);
  const radial = Math.sqrt(nx * nx * 0.85 + nz * nz * 0.95);
  const continent = smoothFbm2D(x * 0.085, z * 0.085, seedVal, 5);
  const mountain = ridgedFbm2D(x * 0.14 + 12, z * 0.14 - 7, seedVal + 71, 4);
  const micro = smoothFbm2D(x * 0.42, z * 0.42, seedVal + 211, 3) * 0.25;
  const falloff = Math.max(0, 1 - Math.pow(radial * 0.92, 2.2));
  const raw = (continent * 0.65 + 0.28) * falloff + mountain * 0.85 * Math.pow(falloff, 1.3) + micro;
  return (raw - 0.36) * 5.2;
}

function classifyElevation(y, theme) {
  if (y < WATER_LEVEL - 0.15) return theme.isLiquidEmissive ? "magma basin" : "deep basin";
  if (y < WATER_LEVEL + 0.35) return "shoreline";
  if (y < 1.35) return "lowlands";
  if (y < 2.55) return "highlands";
  return "alpine ridge";
}

function colorForHeight(y, palette) {
  const c0 = new THREE.Color(palette[0]);
  const c1 = new THREE.Color(palette[1]);
  const c2 = new THREE.Color(palette[2]);
  const c3 = new THREE.Color(palette[3]);
  const c4 = new THREE.Color(palette[4]);
  const t = THREE.MathUtils.clamp((y + 1.8) / 5.4, 0, 1);
  if (t < 0.25) return c0.lerp(c1, t / 0.25);
  if (t < 0.5) return c1.lerp(c2, (t - 0.25) / 0.25);
  if (t < 0.78) return c2.lerp(c3, (t - 0.5) / 0.28);
  return c3.lerp(c4, (t - 0.78) / 0.22);
}

// Sculpted continuous planetary region relief + cutaway geological crust base
function RegionRelief({ seedVal, theme }) {
  const { terrainGeo, crustGeo } = useMemo(() => {
    const segX = 140;
    const segZ = 96;
    const geo = new THREE.PlaneGeometry(SLAB_W, SLAB_D, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleRegionHeight(x, z, seedVal);
      pos.setY(i, y);

      const c = colorForHeight(y, theme.palette);
      // Slight slope/ridge micro-variation
      const v = smoothFbm2D(x * 0.9, z * 0.9, seedVal + 409, 2) * 0.06;
      colors[i * 3] = THREE.MathUtils.clamp(c.r + v, 0, 1);
      colors[i * 3 + 1] = THREE.MathUtils.clamp(c.g + v, 0, 1);
      colors[i * 3 + 2] = THREE.MathUtils.clamp(c.b + v, 0, 1);
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // Subtle geological cutaway pedestal slab beneath the relief
    const base = new THREE.BoxGeometry(SLAB_W + 0.4, 1.4, SLAB_D + 0.4);
    base.translate(0, -2.55, 0);

    return { terrainGeo: geo, crustGeo: base };
  }, [seedVal, theme]);

  useEffect(
    () => () => {
      terrainGeo.dispose();
      crustGeo.dispose();
    },
    [terrainGeo, crustGeo]
  );

  return (
    <group>
      <mesh geometry={terrainGeo} receiveShadow castShadow>
        <meshStandardMaterial vertexColors roughness={0.82} metalness={0.08} />
      </mesh>
      <mesh geometry={crustGeo}>
        <meshStandardMaterial color="#0b0c18" roughness={0.95} metalness={0.2} />
      </mesh>
      {/* Glowing holographic surveyor rim frame around the region slab */}
      <lineSegments position={[0, -1.85, 0]}>
        <edgesGeometry args={[new THREE.BoxGeometry(SLAB_W + 0.6, 1.45, SLAB_D + 0.6)]} />
        <lineBasicMaterial color={theme.accent} transparent opacity={0.35} />
      </lineSegments>
    </group>
  );
}

// Animated shader liquid (ocean / molten magma / cryo-methane / acid pools)
function AnimatedLiquid({ theme }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: liquidSurfaceVertexShader,
        fragmentShader: liquidSurfaceFragmentShader,
        uniforms: {
          deepColor: { value: new THREE.Color(theme.waterColor).multiplyScalar(0.55) },
          shallowColor: { value: new THREE.Color(theme.waterColor).lerp(new THREE.Color(theme.accent), 0.35) },
          emissiveColor: { value: new THREE.Color(theme.waterEmissive) },
          emissiveStrength: { value: theme.waterEmissiveIntensity },
          time: { value: 0 },
          waveAmp: { value: 0.08 },
          opacity: { value: theme.isLiquidEmissive ? 0.96 : 0.84 },
        },
        transparent: true,
      }),
    [theme]
  );

  useEffect(() => () => mat.dispose(), [mat]);

  useFrame(({ clock }) => {
    mat.uniforms.time.value = clock.getElapsedTime();
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, WATER_LEVEL, 0]} material={mat}>
      <planeGeometry args={[SLAB_W, SLAB_D, 72, 48]} />
    </mesh>
  );
}

// Planet-type-aware procedural landmark features (alpine spires, ice shards, volcanic columns, etc.)
function BiomeLandmarks({ seedVal, theme }) {
  const meshRef = useRef();

  const { geometry, material, instances } = useMemo(() => {
    const rand = createSeededRandom(`regionProps:${seedVal}`);
    let geo;
    let mat;
    if (theme.featureType === "iceCrystals") {
      geo = new THREE.OctahedronGeometry(0.28, 0);
      geo.scale(0.65, 2.3, 0.65);
      mat = new THREE.MeshStandardMaterial({
        color: "#b8f0ff",
        emissive: "#1a6899",
        emissiveIntensity: 0.35,
        roughness: 0.18,
        metalness: 0.35,
      });
    } else if (theme.featureType === "basaltPillars" || theme.featureType === "mesaSpires") {
      geo = new THREE.CylinderGeometry(0.14, 0.24, 0.85, 6);
      mat = new THREE.MeshStandardMaterial({
        color: theme.palette[2],
        roughness: 0.9,
        metalness: 0.12,
        flatShading: true,
      });
    } else if (theme.featureType === "ventSpires" || theme.featureType === "stormSpires") {
      geo = new THREE.ConeGeometry(0.22, 0.85, 6);
      mat = new THREE.MeshStandardMaterial({
        color: theme.palette[3],
        emissive: theme.accent,
        emissiveIntensity: 0.25,
        roughness: 0.65,
      });
    } else {
      // Forest / coral conifers
      geo = new THREE.ConeGeometry(0.22, 0.78, 6);
      mat = new THREE.MeshStandardMaterial({
        color: theme.palette[1],
        roughness: 0.85,
        flatShading: true,
      });
    }

    const list = [];
    for (let i = 0; i < 420; i++) {
      const x = (rand() - 0.5) * (SLAB_W - 2.4);
      const z = (rand() - 0.5) * (SLAB_D - 2.4);
      const y = sampleRegionHeight(x, z, seedVal);
      if (y < WATER_LEVEL + 0.35 || y > 2.65) continue;
      const s = 0.55 + rand() * 1.15;
      list.push({ x, y: y + s * 0.28, z, s, ry: rand() * Math.PI * 2 });
    }
    return { geometry: geo, material: mat, instances: list };
  }, [seedVal, theme]);

  useEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    instances.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.ry, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [instances]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  if (instances.length === 0) return null;
  return <instancedMesh ref={meshRef} args={[geometry, material, instances.length]} castShadow />;
}

// Floating atmospheric cloud/ember wisps drifting over the region
function AtmosphericWisps({ seedVal, theme }) {
  const ptsRef = useRef();
  const count = 240;

  const geometry = useMemo(() => {
    const rand = createSeededRandom(`wisps:${seedVal}`);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * (SLAB_W + 4);
      pos[i * 3 + 1] = 2.8 + rand() * 4.5;
      pos[i * 3 + 2] = (rand() - 0.5) * (SLAB_D + 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, [seedVal]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((_, delta) => {
    if (!ptsRef.current) return;
    const pos = ptsRef.current.geometry.attributes.position;
    for (let i = 0; i < count; i++) {
      let x = pos.getX(i) + delta * 0.65;
      if (x > SLAB_W * 0.55) x = -SLAB_W * 0.55;
      pos.setX(i, x);
    }
    pos.needsUpdate = true;
  });

  const spriteTex = useMemo(() => getSoftParticleTexture(), []);

  return (
    <points ref={ptsRef} geometry={geometry}>
      <pointsMaterial
        map={spriteTex}
        color={theme.isLiquidEmissive ? theme.accent : "#d8f0ff"}
        size={theme.isLiquidEmissive ? 0.55 : 0.78}
        transparent
        opacity={0.55}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
}

// 22x14 = 308 interactive holographic survey sectors draped over the sculpted terrain
function SectorSurveyGrid({ seedVal, theme, onSectorHover, onSectorClick }) {
  const hitMeshRef = useRef();
  const beaconRef = useRef();
  const { raycaster, pointer, camera } = useThree();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const cellW = SLAB_W / COLS;
  const cellD = SLAB_D / ROWS;

  const sectors = useMemo(() => {
    const list = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const wx = (c + 0.5) * cellW - SLAB_W / 2;
        const wz = (r + 0.5) * cellD - SLAB_D / 2;
        const rawY = sampleRegionHeight(wx, wz, seedVal);
        const y = Math.max(WATER_LEVEL + 0.06, rawY + 0.08);
        list.push({
          idx: r * COLS + c,
          col: c,
          row: r,
          wx,
          wy: y,
          wz,
          rawY,
          biome: classifyElevation(rawY, theme),
        });
      }
    }
    return list;
  }, [seedVal, theme, cellW, cellD]);

  // Crisp holographic grid wireframe conforming to terrain height
  const gridGeo = useMemo(() => {
    const pts = [];
    for (let r = 0; r <= ROWS; r++) {
      const z = r * cellD - SLAB_D / 2;
      for (let c = 0; c < COLS; c++) {
        const x1 = c * cellW - SLAB_W / 2;
        const x2 = (c + 1) * cellW - SLAB_W / 2;
        const y1 = Math.max(WATER_LEVEL + 0.06, sampleRegionHeight(x1, z, seedVal) + 0.08);
        const y2 = Math.max(WATER_LEVEL + 0.06, sampleRegionHeight(x2, z, seedVal) + 0.08);
        pts.push(new THREE.Vector3(x1, y1, z), new THREE.Vector3(x2, y2, z));
      }
    }
    for (let c = 0; c <= COLS; c++) {
      const x = c * cellW - SLAB_W / 2;
      for (let r = 0; r < ROWS; r++) {
        const z1 = r * cellD - SLAB_D / 2;
        const z2 = (r + 1) * cellD - SLAB_D / 2;
        const y1 = Math.max(WATER_LEVEL + 0.06, sampleRegionHeight(x, z1, seedVal) + 0.08);
        const y2 = Math.max(WATER_LEVEL + 0.06, sampleRegionHeight(x, z2, seedVal) + 0.08);
        pts.push(new THREE.Vector3(x, y1, z1), new THREE.Vector3(x, y2, z2));
      }
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [seedVal, cellW, cellD]);

  // Invisible sculpted hit surface matching the grid for pinpoint raycasting
  const hitGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(SLAB_W, SLAB_D, 44, 28);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, Math.max(WATER_LEVEL + 0.05, sampleRegionHeight(x, z, seedVal) + 0.06));
    }
    geo.computeVertexNormals();
    return geo;
  }, [seedVal]);

  useEffect(
    () => () => {
      gridGeo.dispose();
      hitGeo.dispose();
    },
    [gridGeo, hitGeo]
  );

  const pointToIdx = useCallback(
    (pt) => {
      const c = Math.floor(((pt.x + SLAB_W / 2) / SLAB_W) * COLS);
      const r = Math.floor(((pt.z + SLAB_D / 2) / SLAB_D) * ROWS);
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
      return r * COLS + c;
    },
    []
  );

  useFrame(({ clock }) => {
    if (beaconRef.current) {
      beaconRef.current.position.y = 1.15 + Math.sin(clock.getElapsedTime() * 4) * 0.14;
    }
    if (!hitMeshRef.current) return;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(hitMeshRef.current);
    const idx = hits.length > 0 ? pointToIdx(hits[0].point) : null;
    if (idx !== hoveredIdx) {
      setHoveredIdx(idx);
      onSectorHover?.(idx);
      document.body.style.cursor = idx !== null ? "pointer" : "default";
    }
  });

  const hovered = hoveredIdx !== null ? sectors[hoveredIdx] : null;

  return (
    <group>
      <lineSegments geometry={gridGeo}>
        <lineBasicMaterial color={theme.accent} transparent opacity={0.14} />
      </lineSegments>

      <mesh
        ref={hitMeshRef}
        geometry={hitGeo}
        onClick={(e) => {
          e.stopPropagation();
          const idx = pointToIdx(e.point);
          if (idx !== null) onSectorClick?.(idx);
        }}
      >
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {hovered && (
        <group position={[hovered.wx, hovered.wy + 0.06, hovered.wz]}>
          {/* Glowing holographic survey pad */}
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[cellW * 0.94, cellD * 0.94]} />
            <meshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={0.38}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Vertical LIDAR scan pillar */}
          <mesh position={[0, 1.4, 0]}>
            <cylinderGeometry args={[0.04, 0.22, 2.8, 12, 1, true]} />
            <meshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={0.32}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Floating beacon ring */}
          <mesh ref={beaconRef} rotation={[Math.PI / 2, 0, 0]} position={[0, 1.15, 0]}>
            <ringGeometry args={[0.35, 0.48, 24]} />
            <meshBasicMaterial
              color="#7df7ff"
              transparent
              opacity={0.85}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <Html position={[0, 2.9, 0]} center style={{ pointerEvents: "none" }}>
            <div
              style={{
                background: "rgba(8, 6, 26, 0.9)",
                border: "1px solid rgba(77, 244, 255, 0.45)",
                borderRadius: 5,
                padding: "4px 10px",
                fontFamily: '"Roboto Mono", monospace',
                whiteSpace: "nowrap",
                boxShadow: "0 0 16px rgba(77, 244, 255, 0.28)",
              }}
            >
              <div style={{ color: "#4df4ff", fontSize: "0.66rem", fontWeight: 600 }}>
                Sector #{hovered.idx} · {hovered.biome}
              </div>
              <div style={{ color: "#b6f7ff", fontSize: "0.5rem", opacity: 0.8 }}>
                Elev {(hovered.rawY * 420).toFixed(0)}m · ~10⁴⁷ keys · Click to dive
              </div>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

export default function GlobeView({ onSectorHover }) {
  const { galaxyId, starId, planetId, regionId } = useParams();
  const navigate = useNavigate();
  const controlsRef = useRef();

  const planetSeed = `${galaxyId}${starId}${planetId}`;
  const planetType = useMemo(() => getRandomPlanetType(planetSeed), [planetSeed]);
  const theme = useMemo(() => getPlanetBiomeTheme(planetType.id), [planetType.id]);
  const seedVal = useMemo(() => hashString(`${planetSeed}:r${regionId}`), [planetSeed, regionId]);

  const handleSectorHover = useCallback(
    (idx) => {
      onSectorHover?.(idx);
    },
    [onSectorHover]
  );

  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  const handleSectorClick = useCallback(
    (idx) => {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${regionId}/sector/${idx}`);
    },
    [navigate, galaxyId, starId, planetId, regionId]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        minDistance={12}
        maxDistance={64}
        target={[0, 0.4, 0]}
        enableZoom
        enablePan
        enableRotate
        dampingFactor={0.07}
        enableDamping
        minPolarAngle={Math.PI * 0.12}
        maxPolarAngle={Math.PI * 0.44}
      />
      <CameraArrival
        position={[0, 21, 27]}
        startOffset={[0, 14, 18]}
        target={[0, 0.4, 0]}
        controlsRef={controlsRef}
        resetKey={`${planetSeed}-${regionId}`}
      />

      <color attach="background" args={[theme.sky]} />
      <fog attach="fog" args={[theme.fog, theme.fogNear, theme.fogFar]} />

      <ambientLight intensity={0.42} color={theme.fillColor} />
      <directionalLight position={[-22, 26, 18]} intensity={1.75} color={theme.sunColor} castShadow />
      <directionalLight position={[18, 12, -16]} intensity={0.45} color={theme.fillColor} />

      <RegionRelief seedVal={seedVal} theme={theme} />
      <AnimatedLiquid theme={theme} />
      <BiomeLandmarks seedVal={seedVal} theme={theme} />
      <AtmosphericWisps seedVal={seedVal} theme={theme} />
      <SectorSurveyGrid
        seedVal={seedVal}
        theme={theme}
        onSectorHover={handleSectorHover}
        onSectorClick={handleSectorClick}
      />
    </>
  );
}
