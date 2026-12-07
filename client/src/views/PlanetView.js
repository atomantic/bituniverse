import React, { useEffect, useRef, useMemo, useState, useCallback } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "../components/3d/ScenePrimitives";
import { useParams, useNavigate } from "react-router-dom";
import ProceduralPlanet from "../components/3d/ProceduralPlanet";
import {
  getRandomPlanetType,
  generatePlanetColor,
  hashString,
} from "../config/planetTypes";
import { ORBIT_CONTROLS } from "../config/renderConfig";
import { CameraArrival, createSeededRandom } from "../utils/sceneKit";

const LAT_DIVISIONS = 7;
const LON_DIVISIONS = 7;
const HERO_LIGHT_POS = [-48, 22, 38];

// Build an exact curved spherical quad patch hugging a specific (lat, lon) zone
function createCurvedZoneGeometry(radius, latIdx, lonIdx, segs = 12) {
  const phiStart = (latIdx / LAT_DIVISIONS) * Math.PI;
  const phiEnd = ((latIdx + 1) / LAT_DIVISIONS) * Math.PI;
  const thetaStart = (lonIdx / LON_DIVISIONS) * Math.PI * 2 - Math.PI;
  const thetaEnd = ((lonIdx + 1) / LON_DIVISIONS) * Math.PI * 2 - Math.PI;

  const positions = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const phi = phiStart + (phiEnd - phiStart) * (i / segs);
    for (let j = 0; j <= segs; j++) {
      const theta = thetaStart + (thetaEnd - thetaStart) * (j / segs);
      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.sin(theta);
      positions.push(x, y, z);
    }
  }
  const stride = segs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Build a glowing curved border loop around a specific (lat, lon) zone
function createCurvedZoneBorder(radius, latIdx, lonIdx, segs = 16) {
  const phiStart = (latIdx / LAT_DIVISIONS) * Math.PI;
  const phiEnd = ((latIdx + 1) / LAT_DIVISIONS) * Math.PI;
  const thetaStart = (lonIdx / LON_DIVISIONS) * Math.PI * 2 - Math.PI;
  const thetaEnd = ((lonIdx + 1) / LON_DIVISIONS) * Math.PI * 2 - Math.PI;
  const pts = [];
  const push = (phi, theta) => {
    pts.push(
      new THREE.Vector3(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta)
      )
    );
  };
  for (let j = 0; j <= segs; j++) push(phiStart, thetaStart + (thetaEnd - thetaStart) * (j / segs));
  for (let i = 1; i <= segs; i++) push(phiStart + (phiEnd - phiStart) * (i / segs), thetaEnd);
  for (let j = segs - 1; j >= 0; j--) push(phiEnd, thetaStart + (thetaEnd - thetaStart) * (j / segs));
  for (let i = segs - 1; i >= 0; i--) push(phiStart + (phiEnd - phiStart) * (i / segs), thetaStart);
  return new THREE.BufferGeometry().setFromPoints(pts);
}

// Holographic spherical region scanner grid + curved hover selection patch
function RegionScannerGrid({ planetRadius, onZoneHover, onZoneClick }) {
  const hitSphereRef = useRef();
  const scanRingRef = useRef();
  const { raycaster, pointer, camera } = useThree();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const gridLines = useMemo(() => {
    const points = [];
    const r = planetRadius * 1.032;

    for (let i = 1; i < LAT_DIVISIONS; i++) {
      const phi = (i / LAT_DIVISIONS) * Math.PI;
      const ringR = r * Math.sin(phi);
      const y = r * Math.cos(phi);
      for (let j = 0; j < 72; j++) {
        const t1 = (j / 72) * Math.PI * 2;
        const t2 = ((j + 1) / 72) * Math.PI * 2;
        points.push(
          new THREE.Vector3(ringR * Math.cos(t1), y, ringR * Math.sin(t1)),
          new THREE.Vector3(ringR * Math.cos(t2), y, ringR * Math.sin(t2))
        );
      }
    }

    for (let i = 0; i < LON_DIVISIONS; i++) {
      const theta = (i / LON_DIVISIONS) * Math.PI * 2 - Math.PI;
      for (let j = 0; j < 48; j++) {
        const p1 = (j / 48) * Math.PI;
        const p2 = ((j + 1) / 48) * Math.PI;
        points.push(
          new THREE.Vector3(r * Math.sin(p1) * Math.cos(theta), r * Math.cos(p1), r * Math.sin(p1) * Math.sin(theta)),
          new THREE.Vector3(r * Math.sin(p2) * Math.cos(theta), r * Math.cos(p2), r * Math.sin(p2) * Math.sin(theta))
        );
      }
    }

    return new THREE.BufferGeometry().setFromPoints(points);
  }, [planetRadius]);

  useEffect(() => () => gridLines.dispose(), [gridLines]);

  const pointToZoneIdx = useCallback((point) => {
    const r = point.length();
    const phi = Math.acos(THREE.MathUtils.clamp(point.y / r, -1, 1));
    const theta = Math.atan2(point.z, point.x); // [-PI, PI]
    const lat = Math.floor((phi / Math.PI) * LAT_DIVISIONS);
    const lon = Math.floor(((theta + Math.PI) / (Math.PI * 2)) * LON_DIVISIONS);
    return (
      Math.max(0, Math.min(LAT_DIVISIONS - 1, lat)) * LON_DIVISIONS +
      Math.max(0, Math.min(LON_DIVISIONS - 1, lon))
    );
  }, []);

  useFrame(({ clock }) => {
    if (scanRingRef.current) {
      scanRingRef.current.rotation.z = clock.getElapsedTime() * 0.14;
    }
    if (!hitSphereRef.current) return;
    raycaster.setFromCamera(pointer, camera);
    const intersects = raycaster.intersectObject(hitSphereRef.current);
    if (intersects.length > 0) {
      const idx = pointToZoneIdx(intersects[0].point);
      if (idx !== hoveredIdx) {
        setHoveredIdx(idx);
        onZoneHover?.(idx);
        document.body.style.cursor = "pointer";
      }
    } else if (hoveredIdx !== null) {
      setHoveredIdx(null);
      onZoneHover?.(null);
      document.body.style.cursor = "default";
    }
  });

  // Dynamic curved highlight patch & border for the hovered region
  const hoverMeshes = useMemo(() => {
    if (hoveredIdx === null) return null;
    const lat = Math.floor(hoveredIdx / LON_DIVISIONS);
    const lon = hoveredIdx % LON_DIVISIONS;
    const patchGeo = createCurvedZoneGeometry(planetRadius * 1.036, lat, lon, 12);
    const borderGeo = createCurvedZoneBorder(planetRadius * 1.042, lat, lon, 16);
    const phi = ((lat + 0.5) / LAT_DIVISIONS) * Math.PI;
    const theta = ((lon + 0.5) / LON_DIVISIONS) * Math.PI * 2 - Math.PI;
    const r = planetRadius * 1.18;
    const labelPos = [r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)];
    const latDeg = Math.round(90 - (phi * 180) / Math.PI);
    const lonDeg = Math.round((theta * 180) / Math.PI);
    return { patchGeo, borderGeo, labelPos, latDeg, lonDeg };
  }, [hoveredIdx, planetRadius]);

  useEffect(() => {
    return () => {
      hoverMeshes?.patchGeo.dispose();
      hoverMeshes?.borderGeo.dispose();
    };
  }, [hoverMeshes]);

  return (
    <group>
      {/* Subtle orbital meridian survey wireframe */}
      <lineSegments geometry={gridLines}>
        <lineBasicMaterial color="#4df4ff" opacity={0.14} transparent />
      </lineSegments>

      {/* Outer orbital scanner ring */}
      <mesh ref={scanRingRef} rotation={[Math.PI / 2.25, 0.25, 0]}>
        <ringGeometry args={[planetRadius * 1.38, planetRadius * 1.395, 96]} />
        <meshBasicMaterial
          color="#4df4ff"
          transparent
          opacity={0.18}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Invisible hit sphere for crisp region picking */}
      <mesh
        ref={hitSphereRef}
        onClick={(e) => {
          e.stopPropagation();
          onZoneClick?.(pointToZoneIdx(e.point));
        }}
      >
        <sphereGeometry args={[planetRadius * 1.035, 36, 36]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Curved holographic highlight patch on the hovered region */}
      {hoverMeshes && (
        <>
          <mesh geometry={hoverMeshes.patchGeo}>
            <meshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={0.28}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <line geometry={hoverMeshes.borderGeo}>
            <lineBasicMaterial color="#7df7ff" transparent opacity={0.95} />
          </line>
          <Html position={hoverMeshes.labelPos} center style={{ pointerEvents: "none" }}>
            <div
              style={{
                background: "rgba(8, 6, 26, 0.88)",
                border: "1px solid rgba(77, 244, 255, 0.45)",
                borderRadius: 5,
                padding: "4px 10px",
                fontFamily: '"Roboto Mono", monospace',
                whiteSpace: "nowrap",
                boxShadow: "0 0 16px rgba(77, 244, 255, 0.3)",
              }}
            >
              <div style={{ color: "#4df4ff", fontSize: "0.68rem", fontWeight: 600 }}>
                Region #{hoveredIdx}
              </div>
              <div style={{ color: "#b6f7ff", fontSize: "0.5rem", opacity: 0.8 }}>
                {Math.abs(hoverMeshes.latDeg)}°{hoverMeshes.latDeg >= 0 ? "N" : "S"}{" "}
                {Math.abs(hoverMeshes.lonDeg)}°{hoverMeshes.lonDeg >= 0 ? "E" : "W"} · Click to land
              </div>
            </div>
          </Html>
        </>
      )}
    </group>
  );
}

// Orbiting planetary moon(s) for cinematic depth in PlanetView
function OrbitingMoons({ planetRadius, seed }) {
  const moonRefs = useRef([]);
  const moons = useMemo(() => {
    const rand = createSeededRandom(`heroMoons:${seed}`);
    const count = 1 + (rand() > 0.45 ? 1 : 0);
    return Array.from({ length: count }, (_, idx) => ({
      radius: planetRadius * (0.11 + rand() * 0.08),
      distance: planetRadius * (2.5 + idx * 1.15),
      speed: 0.14 - idx * 0.04,
      offset: rand() * Math.PI * 2,
      tilt: (rand() - 0.5) * 0.35,
      color: idx === 0 ? "#c8cdd9" : "#d4b594",
    }));
  }, [planetRadius, seed]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    moons.forEach((m, idx) => {
      const mesh = moonRefs.current[idx];
      if (!mesh) return;
      const a = m.offset + t * m.speed;
      mesh.position.set(
        Math.cos(a) * m.distance,
        Math.sin(a) * m.tilt * m.distance,
        Math.sin(a) * m.distance
      );
      mesh.rotation.y = t * 0.12;
    });
  });

  return (
    <>
      {moons.map((m, idx) => (
        <group
          key={idx}
          ref={(el) => {
            moonRefs.current[idx] = el;
          }}
        >
          <ProceduralPlanet
            radius={m.radius}
            seed={`${seed}:moon${idx}`}
            color={m.color}
            type={7}
            lightPos={HERO_LIGHT_POS}
            hasAtmosphere={false}
            showClouds={false}
            rotationSpeed={0.08}
            detail={24}
            isSelected
          />
        </group>
      ))}
    </>
  );
}

export default function PlanetView({ onPlanetHover, onRegionHover }) {
  const { galaxyId, starId, planetId } = useParams();
  const navigate = useNavigate();
  const controlsRef = useRef();

  const planetData = useMemo(() => {
    const planetSeed = `${galaxyId}${starId}${planetId}`;
    const planetType = getRandomPlanetType(planetSeed);
    const [minSize, maxSize] = planetType.sizeRange;
    const h = hashString(planetSeed);
    const size = minSize + ((h % 100) / 100) * (maxSize - minSize);
    const color = generatePlanetColor(planetType, planetSeed);
    return {
      id: planetId,
      type: planetType.id,
      name: planetType.name,
      size,
      seed: planetSeed,
      color: color.getHex(),
      hasAtmosphere: planetType.hasAtmosphere,
      atmosphereOpacity: planetType.atmosphereOpacity,
      atmosphereColor: planetType.atmosphereColor,
      metalness: planetType.metalness,
      roughness: planetType.roughness,
      terrainExaggeration: planetType.terrainExaggeration,
      distance: 18 + parseInt(planetId || "0", 10) * 13.5,
      rotationSpeed: 0.14 + ((h >> 6) % 20) / 100,
      planetTypeConfig: planetType,
    };
  }, [galaxyId, starId, planetId]);

  // Normalized hero display radius so small dwarf planets and huge gas giants both frame grandly
  const planetRadius = 11.5;

  useEffect(() => {
    onPlanetHover?.(planetData);
  }, [planetData, onPlanetHover]);

  const handleZoneHover = useCallback(
    (idx) => {
      onRegionHover?.(idx);
    },
    [onRegionHover]
  );

  useEffect(
    () => () => {
      document.body.style.cursor = "default";
    },
    []
  );

  const handleZoneClick = useCallback(
    (idx) => {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${idx}`);
    },
    [navigate, galaxyId, starId, planetId]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        {...ORBIT_CONTROLS}
        minDistance={planetRadius * 1.45}
        maxDistance={90}
        maxPolarAngle={Math.PI}
        target={[0, 0, 0]}
        enableZoom
        enablePan={false}
        enableRotate
        zoomSpeed={1.4}
        dampingFactor={0.06}
        rotateSpeed={0.85}
      />
      <CameraArrival
        position={[0, 7, 30]}
        startOffset={[0, 12, 26]}
        target={[0, 0, 0]}
        controlsRef={controlsRef}
        resetKey={`${galaxyId}-${starId}-${planetId}`}
      />

      <color attach="background" args={["#02030b"]} />
      <fog attach="fog" args={["#02030b", 120, 420]} />
      <ambientLight intensity={0.2} color="#8ba6d9" />
      <directionalLight position={HERO_LIGHT_POS} intensity={2.2} color="#fff6e6" />
      <pointLight position={[28, -14, -22]} intensity={0.45} color="#4df4ff" />

      {/* Distant parent star sunflare in background */}
      <mesh position={[-95, 42, 72]}>
        <sphereGeometry args={[2.2, 16, 16]} />
        <meshBasicMaterial color="#fff8e0" toneMapped={false} />
      </mesh>

      <ProceduralPlanet
        radius={planetRadius}
        seed={planetData.seed}
        color={planetData.color}
        type={planetData.type}
        planetTypeConfig={planetData.planetTypeConfig}
        lightPos={HERO_LIGHT_POS}
        hasAtmosphere={planetData.hasAtmosphere}
        atmosphereOpacity={planetData.atmosphereOpacity}
        atmosphereColor={planetData.atmosphereColor}
        rotationSpeed={planetData.rotationSpeed}
        detail={72}
        isSelected
      />

      <OrbitingMoons planetRadius={planetRadius} seed={planetData.seed} />

      <RegionScannerGrid
        planetRadius={planetRadius}
        onZoneHover={handleZoneHover}
        onZoneClick={handleZoneClick}
      />
    </>
  );
}
