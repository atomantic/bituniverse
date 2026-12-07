import React, { useRef, useMemo, useState, useCallback, useEffect } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "../components/3d/ScenePrimitives";
import { useParams, useNavigate } from "react-router-dom";
import { getRandomPlanetType, hashString } from "../config/planetTypes";
import {
  CameraArrival,
  smoothFbm2D,
  getPlanetBiomeTheme,
  createSeededRandom,
  getSoftParticleTexture,
} from "../utils/sceneKit";

// Matches VISIBLE_GRAINS = 2000 in keyspaceHierarchy.js
const GRAIN_COUNT = 2000;
const BED_SIZE = 18;
const MINERAL_TYPES = ["Quartz Crystal", "Feldspar Shard", "Silica Grain", "Obsidian Micro-Facet", "Mica Flake"];

function sampleBedY(x, z, seedVal) {
  const ripple = Math.sin(x * 0.85 + z * 0.3) * 0.25;
  const swell = smoothFbm2D(x * 0.22, z * 0.22, seedVal, 4) * 1.1;
  return swell + ripple;
}

// Sculpted irregular crystal grain geometry (organic facets instead of plain spheres)
function createFacetedGrainGeo() {
  const geo = new THREE.IcosahedronGeometry(0.19, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    // Deterministic facet warp per vertex direction
    const n = 0.78 + 0.34 * Math.abs(Math.sin(vx * 11.3 + vy * 7.7 + vz * 13.1));
    pos.setXYZ(i, vx * n, vy * n * 0.78, vz * n);
  }
  geo.computeVertexNormals();
  return geo;
}

// Sunlit underlying micro-sediment bed
function SedimentBed({ seedVal, theme }) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(BED_SIZE + 6, BED_SIZE + 6, 96, 96);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cDark = new THREE.Color(theme.grainColors[3] || theme.palette[0]).multiplyScalar(0.55);
    const cLight = new THREE.Color(theme.grainColors[0] || theme.palette[2]).multiplyScalar(0.75);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleBedY(x, z, seedVal) - 0.14;
      pos.setY(i, y);
      const t = THREE.MathUtils.clamp((y + 1.2) / 2.4, 0, 1);
      const c = cDark.clone().lerp(cLight, t);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
  }, [seedVal, theme]);

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.92} metalness={0.08} />
    </mesh>
  );
}

// 2,000 faceted, iridescent, macro-scale sand grains packed right before the camera
function MacroGrainField({ seedVal, theme, onGrainHover, onGrainClick }) {
  const meshRef = useRef();
  const ringRef = useRef();
  const { raycaster, pointer, camera } = useThree();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const { geometry, material, grains } = useMemo(() => {
    const rand = createSeededRandom(`grains:${seedVal}`);
    const geo = createFacetedGrainGeo();
    const mat = new THREE.MeshPhysicalMaterial({
      roughness: 0.28,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
      flatShading: true,
    });

    const list = [];
    const palette = theme.grainColors.map((hex) => new THREE.Color(hex));
    for (let i = 0; i < GRAIN_COUNT; i++) {
      // Spiral-jittered dense macro packing so the foreground is rich with clickable grains
      const rNorm = Math.sqrt((i + rand()) / GRAIN_COUNT);
      const angle = i * 2.3999632 + rand() * 0.4; // golden angle distribution
      const rad = rNorm * (BED_SIZE * 0.48);
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;
      const baseY = sampleBedY(x, z, seedVal);
      const sx = 0.65 + rand() * 1.25;
      const sy = 0.55 + rand() * 0.95;
      const sz = 0.65 + rand() * 1.25;
      const y = baseY + sy * 0.12;
      const cBase = palette[Math.floor(rand() * palette.length)].clone();
      // Subtle quartz/mineral sparkle tint
      if (rand() > 0.78) cBase.lerp(new THREE.Color("#ffffff"), 0.4);
      const mineral = MINERAL_TYPES[Math.floor(rand() * MINERAL_TYPES.length)];
      list.push({
        idx: i,
        x,
        y,
        z,
        rx: rand() * Math.PI * 2,
        ry: rand() * Math.PI * 2,
        rz: rand() * Math.PI * 2,
        sx,
        sy,
        sz,
        color: cBase,
        mineral,
      });
    }
    return { geometry: geo, material: mat, grains: list };
  }, [seedVal, theme]);

  useEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < GRAIN_COUNT; i++) {
      const g = grains[i];
      dummy.position.set(g.x, g.y, g.z);
      dummy.rotation.set(g.rx, g.ry, g.rz);
      dummy.scale.set(g.sx, g.sy, g.sz);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
      meshRef.current.setColorAt(i, g.color);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [grains]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  // Highlight only the changed grain on hover
  const prevHoverRef = useRef(null);
  useEffect(() => {
    if (!meshRef.current || !meshRef.current.instanceColor) {
      prevHoverRef.current = hoveredIdx;
      return;
    }
    const prev = prevHoverRef.current;
    if (prev !== null && prev !== hoveredIdx && grains[prev]) {
      meshRef.current.setColorAt(prev, grains[prev].color);
    }
    if (hoveredIdx !== null && grains[hoveredIdx]) {
      meshRef.current.setColorAt(hoveredIdx, new THREE.Color("#7df7ff"));
    }
    prevHoverRef.current = hoveredIdx;
    meshRef.current.instanceColor.needsUpdate = true;
  }, [hoveredIdx, grains]);

  useFrame(({ clock }) => {
    if (ringRef.current) {
      ringRef.current.rotation.z = clock.getElapsedTime() * 1.4;
    }
    if (!meshRef.current) return;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(meshRef.current);
    const idx = hits.length > 0 ? hits[0].instanceId : null;
    if (idx !== hoveredIdx) {
      setHoveredIdx(idx);
      onGrainHover?.(idx);
      document.body.style.cursor = idx !== null ? "pointer" : "default";
    }
  });

  const hovered = hoveredIdx !== null ? grains[hoveredIdx] : null;

  return (
    <group>
      <instancedMesh
        ref={meshRef}
        args={[geometry, material, GRAIN_COUNT]}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId != null) onGrainClick?.(e.instanceId);
        }}
      />

      {hovered && (
        <group position={[hovered.x, hovered.y + 0.25, hovered.z]}>
          <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.38, 0.48, 24]} />
            <meshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={0.9}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <Html position={[0, 0.95, 0]} center style={{ pointerEvents: "none" }}>
            <div
              style={{
                background: "rgba(8, 6, 26, 0.92)",
                border: "1px solid rgba(77, 244, 255, 0.5)",
                borderRadius: 5,
                padding: "4px 10px",
                fontFamily: '"Roboto Mono", monospace',
                whiteSpace: "nowrap",
                boxShadow: "0 0 16px rgba(77, 244, 255, 0.3)",
              }}
            >
              <div style={{ color: "#4df4ff", fontSize: "0.66rem", fontWeight: 600 }}>
                Molecule Site #{hovered.idx.toLocaleString()} · {hovered.mineral}
              </div>
              <div style={{ color: "#b6f7ff", fontSize: "0.48rem", opacity: 0.85 }}>
                ~10¹⁹ keys · Click to enter crystal lattice
              </div>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

// Sparkling micro-dust catching the macro raking light
function MacroDust({ seedVal, accent }) {
  const ref = useRef();
  const geo = useMemo(() => {
    const rand = createSeededRandom(`dust:${seedVal}`);
    const count = 180;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * BED_SIZE;
      pos[i * 3 + 1] = 0.2 + rand() * 3.8;
      pos[i * 3 + 2] = (rand() - 0.5) * BED_SIZE;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, [seedVal]);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = clock.getElapsedTime() * 0.025;
  });

  const spriteTex = useMemo(() => getSoftParticleTexture(), []);

  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial
        map={spriteTex}
        color={accent}
        size={0.28}
        transparent
        opacity={0.65}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
}

export default function GroundView({ onGrainHover }) {
  const params = useParams();
  const { galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId } = params;
  const navigate = useNavigate();
  const controlsRef = useRef();

  const planetSeed = `${galaxyId}${starId}${planetId}`;
  const planetType = useMemo(() => getRandomPlanetType(planetSeed), [planetSeed]);
  const theme = useMemo(() => getPlanetBiomeTheme(planetType.id), [planetType.id]);
  const seedStr = `${planetSeed}:r${regionId}:s${sectorId}:a${areaId}:g${groundId}:gr${grainId}`;
  const seedVal = useMemo(() => hashString(seedStr), [seedStr]);

  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  const handleGrainClick = useCallback(
    (idx) => {
      navigate(
        `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${regionId}/sector/${sectorId}/area/${areaId}/ground/${groundId}/grain/${grainId}/molecule/${idx}`
      );
    },
    [navigate, galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        minDistance={2.2}
        maxDistance={22}
        target={[0, 0.1, 0]}
        enableZoom
        enablePan
        enableRotate
        zoomSpeed={1.3}
        enableDamping
        dampingFactor={0.07}
        minPolarAngle={Math.PI * 0.1}
        maxPolarAngle={Math.PI * 0.44}
      />
      <CameraArrival
        position={[0, 5.2, 8.8]}
        startOffset={[0, 5.5, 7.5]}
        target={[0, 0.1, 0]}
        controlsRef={controlsRef}
        resetKey={seedStr}
      />

      <color attach="background" args={[theme.sky]} />
      <fog attach="fog" args={[theme.fog, 14, 38]} />

      <ambientLight intensity={0.45} color={theme.fillColor} />
      <directionalLight position={[-10, 9, 8]} intensity={2.1} color={theme.sunColor} castShadow />
      <pointLight position={[6, 4, -6]} intensity={0.9} color={theme.accent} distance={24} />

      <SedimentBed seedVal={seedVal} theme={theme} />
      <MacroGrainField
        seedVal={seedVal}
        theme={theme}
        onGrainHover={onGrainHover}
        onGrainClick={handleGrainClick}
      />
      <MacroDust seedVal={seedVal} accent={theme.accent} />
    </>
  );
}
