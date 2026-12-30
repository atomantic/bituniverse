import React, { useRef, useMemo, useCallback, useEffect, useLayoutEffect } from "react";
import * as THREE from "three";
import { useFrame, useSceneEnvironment } from "../utils/threeHost";
import { OrbitControls } from "../components/3d/ScenePrimitives";
import {
  AmbientLight,
  DirectionalLight,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
} from "../components/3d/ThreeElements";
import {
  buildTerrainSlabGeometry,
  createPaletteSampler,
  LiquidSurface,
  TerrainSurveyGrid,
} from "../components/3d/TerrainPrimitives";
import { useParams, useNavigate } from "../utils/router";
import { buildHierarchyPath } from "../utils/keyspaceHierarchy";
import { getRandomPlanetType, hashString } from "../config/planetTypes";
import {
  CameraArrival,
  smoothFbm2D,
  ridgedFbm2D,
  getPlanetBiomeTheme,
  createSeededRandom,
  getSoftParticleTexture,
  motionDelta,
} from "../utils/sceneKit";
import { planetSeed } from "../utils/solarSystemData";

// 22 x 14 = 308 sectors (matches VISIBLE_SECTORS in keyspaceHierarchy.js)
const COLS = 22;
const ROWS = 14;
const SLAB_W = 40;
const SLAB_D = 26;
const WATER_LEVEL = 0.0;
const PALETTE_STOPS = [0, 0.25, 0.5, 0.78, 1];
const SURVEY_PILLAR = { topRadius: 0.04, bottomRadius: 0.22, height: 2.8, segments: 12, opacity: 0.32 };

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

// Sculpted continuous planetary region relief + cutaway geological crust base
function RegionRelief({ seedVal, theme, heightAt }) {
  const { terrainGeo, crustGeo, rimEdgesGeo } = useMemo(() => {
    const samplePalette = createPaletteSampler(theme.palette, PALETTE_STOPS);
    const geo = buildTerrainSlabGeometry({
      width: SLAB_W,
      depth: SLAB_D,
      segX: 140,
      segZ: 96,
      heightAt,
      colorAt: (x, y, z, outColor) => {
        // Slight slope/ridge micro-variation
        const variation = smoothFbm2D(x * 0.9, z * 0.9, seedVal + 409, 2) * 0.06;
        return samplePalette((y + 1.8) / 5.4, outColor).addScalar(variation);
      },
    });

    // Subtle geological cutaway pedestal slab beneath the relief
    const base = new THREE.BoxGeometry(SLAB_W + 0.4, 1.4, SLAB_D + 0.4);
    base.translate(0, -2.55, 0);

    const rimBox = new THREE.BoxGeometry(SLAB_W + 0.6, 1.45, SLAB_D + 0.6);
    const rimEdges = new THREE.EdgesGeometry(rimBox);
    rimBox.dispose();

    return { terrainGeo: geo, crustGeo: base, rimEdgesGeo: rimEdges };
  }, [seedVal, theme, heightAt]);

  useEffect(
    () => () => {
      terrainGeo.dispose();
      crustGeo.dispose();
      rimEdgesGeo.dispose();
    },
    [terrainGeo, crustGeo, rimEdgesGeo]
  );

  return (
    <Group>
      <Mesh geometry={terrainGeo} receiveShadow castShadow>
        <MeshStandardMaterial vertexColors roughness={0.82} metalness={0.08} />
      </Mesh>
      <Mesh geometry={crustGeo}>
        <MeshStandardMaterial color="#0b0c18" roughness={0.95} metalness={0.2} />
      </Mesh>
      {/* Glowing holographic surveyor rim frame around the region slab */}
      <LineSegments position={[0, -1.85, 0]} geometry={rimEdgesGeo}>
        <LineBasicMaterial color={theme.accent} transparent opacity={0.35} />
      </LineSegments>
    </Group>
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

  useLayoutEffect(() => {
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
  return <InstancedMesh ref={meshRef} args={[geometry, material, instances.length]} castShadow />;
}

// Floating atmospheric cloud/ember wisps drifting over the region
export function AtmosphericWisps({ seedVal, theme }) {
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
    const step = motionDelta(delta) * 0.65;
    if (step === 0) return;
    const pos = ptsRef.current.geometry.attributes.position;
    for (let i = 0; i < count; i++) {
      let x = pos.getX(i) + step;
      if (x > SLAB_W * 0.55) x = -SLAB_W * 0.55;
      pos.setX(i, x);
    }
    pos.needsUpdate = true;
  });

  const spriteTex = useMemo(() => getSoftParticleTexture(), []);

  return (
    <Points ref={ptsRef} geometry={geometry}>
      <PointsMaterial
        map={spriteTex}
        color={theme.isLiquidEmissive ? theme.accent : "#d8f0ff"}
        size={theme.isLiquidEmissive ? 0.55 : 0.78}
        transparent
        opacity={0.55}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </Points>
  );
}

export default function RegionView({ interactive = true, onChildHover }) {
  const params = useParams();
  const { galaxyId, starId, planetId, regionId } = params;
  const navigate = useNavigate();
  const controlsRef = useRef();

  const seed = planetSeed(galaxyId, starId, planetId);
  const planetType = useMemo(() => getRandomPlanetType(seed), [seed]);
  const theme = useMemo(() => getPlanetBiomeTheme(planetType.id), [planetType.id]);
  const seedVal = useMemo(() => hashString(`${seed}:r${regionId}`), [seed, regionId]);

  const heightAt = useCallback((x, z) => sampleRegionHeight(x, z, seedVal), [seedVal]);

  const handleSectorClick = useCallback(
    (idx) => {
      navigate(buildHierarchyPath("sector", { ...params, sectorId: idx }));
    },
    [navigate, params]
  );

  useSceneEnvironment({ background: theme.sky, fog: [theme.fog, theme.fogNear, theme.fogFar] });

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
        resetKey={`${seed}-${regionId}`}
      />

      <AmbientLight intensity={0.42} color={theme.fillColor} />
      <DirectionalLight position={[-22, 26, 18]} intensity={1.75} color={theme.sunColor} castShadow />
      <DirectionalLight position={[18, 12, -16]} intensity={0.45} color={theme.fillColor} />

      <RegionRelief seedVal={seedVal} theme={theme} heightAt={heightAt} />
      <LiquidSurface
        width={SLAB_W}
        depth={SLAB_D}
        segX={72}
        segZ={48}
        y={WATER_LEVEL}
        theme={theme}
        waveAmp={0.08}
        shallowLerp={0.35}
        opacity={theme.isLiquidEmissive ? 0.96 : 0.84}
      />
      <BiomeLandmarks seedVal={seedVal} theme={theme} />
      <AtmosphericWisps seedVal={seedVal} theme={theme} />
      <TerrainSurveyGrid
        slabW={SLAB_W}
        slabD={SLAB_D}
        cols={COLS}
        rows={ROWS}
        hitSegX={44}
        hitSegZ={28}
        minY={WATER_LEVEL}
        heightAt={heightAt}
        indexOrder="row-major"
        seedVal={seedVal}
        theme={theme}
        interactive={interactive}
        onChildHover={onChildHover}
        onCellClick={handleSectorClick}
        gridLift={0.08}
        gridClearance={0.06}
        hitClearance={0.05}
        padScale={0.94}
        padOpacity={0.38}
        pillar={SURVEY_PILLAR}
        showBeacon
        calloutY={2.9}
        formatCallout={({ idx, rawY }) => ({
          title: `Sector #${idx} · ${classifyElevation(rawY, theme)}`,
          subtitle: `Elev ${(rawY * 420).toFixed(0)}m · ~10⁴⁷ keys`,
        })}
      />
    </>
  );
}
