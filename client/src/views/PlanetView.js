import React, { useEffect, useRef, useMemo, useCallback } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { OrbitControls } from "../components/3d/ScenePrimitives";
import SceneCallout from "../components/3d/SceneCallout";
import { useParams, useNavigate } from "../utils/router";
import { buildHierarchyPath } from "../utils/keyspaceHierarchy";
import ProceduralPlanet from "../components/3d/ProceduralPlanet";
import { ORBIT_CONTROLS } from "../config/renderConfig";
import {
  CameraArrival,
  motionTime,
} from "../utils/sceneKit";
import { isDragEvent, useHoverPick } from "../utils/sceneInteraction";
import { describePlanet } from "../utils/solarSystemData";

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
function RegionScannerGrid({
  planetRadius,
  resetKey,
  interactive = true,
  onZoneHover,
  onZoneClick,
}) {
  const hitSphereRef = useRef();
  const scanRingRef = useRef();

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

  const hoveredIdx = useHoverPick(hitSphereRef, {
    extractHit: (hit) => pointToZoneIdx(hit.point),
    onHover: onZoneHover,
    dynamic: false,
    resetKey,
    enabled: interactive,
  });

  useFrame(({ clock }) => {
    if (scanRingRef.current) {
      scanRingRef.current.rotation.z = motionTime(clock) * 0.14;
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
          if (!interactive || isDragEvent(e)) return;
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
          <SceneCallout
            position={hoverMeshes.labelPos}
            title={`Region #${hoveredIdx}`}
            subtitle={`${Math.abs(hoverMeshes.latDeg)}°${hoverMeshes.latDeg >= 0 ? "N" : "S"} ${Math.abs(hoverMeshes.lonDeg)}°${hoverMeshes.lonDeg >= 0 ? "E" : "W"} · ~10⁵⁴ keys`}
            action="Click to enter"
          />
        </>
      )}
    </group>
  );
}

// Orbiting planetary moon(s) for cinematic depth in PlanetView
function OrbitingMoons({ planet, planetRadius }) {
  const moonRefs = useRef([]);
  const { moons, size, seed } = planet;

  useFrame(({ clock }) => {
    const t = motionTime(clock);
    moons.forEach((moon, idx) => {
      const mesh = moonRefs.current[idx];
      if (!mesh) return;
      const a = moon.offset + t * (0.14 - idx * 0.04);
      const distance = planetRadius * (2.5 + idx * 1.15);
      mesh.position.set(
        Math.cos(a) * distance,
        Math.sin(a) * moon.tilt * distance,
        Math.sin(a) * distance
      );
      mesh.rotation.y = t * 0.12;
    });
  });

  return (
    <>
      {moons.map((moon, idx) => (
        <group
          key={idx}
          ref={(el) => {
            moonRefs.current[idx] = el;
          }}
        >
          <ProceduralPlanet
            radius={moon.radius / size * planetRadius}
            seed={`${seed}:moon${idx}`}
            color={moon.color}
            type={7}
            lightPos={HERO_LIGHT_POS}
            hasAtmosphere={false}
            showClouds={false}
            rotationSpeed={0.08}
            detail={24}
          />
        </group>
      ))}
    </>
  );
}

export default function PlanetView({ interactive = true, onPlanetHover, onRegionHover }) {
  const params = useParams();
  const { galaxyId, starId, planetId } = params;
  const navigate = useNavigate();
  const controlsRef = useRef();

  const planet = useMemo(
    () => describePlanet(galaxyId, starId, planetId),
    [galaxyId, starId, planetId]
  );

  // Normalized hero display radius so small dwarf planets and huge gas giants both frame grandly
  const planetRadius = 11.5;

  useEffect(() => {
    onPlanetHover?.(planet);
  }, [planet, onPlanetHover]);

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
      navigate(buildHierarchyPath("map", { ...params, regionId: idx }));
    },
    [navigate, params]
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
        position={[0, 10, 41]}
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
        seed={planet.seed}
        type={planet.type}
        planetTypeConfig={planet.planetTypeConfig}
        lightPos={HERO_LIGHT_POS}
        hasAtmosphere={planet.hasAtmosphere}
        atmosphereOpacity={planet.atmosphereOpacity}
        atmosphereColor={planet.atmosphereColor}
        rotationSpeed={planet.rotationSpeed}
        detail={72}
      />

      <OrbitingMoons planet={planet} planetRadius={planetRadius} />

      <RegionScannerGrid
        planetRadius={planetRadius}
        resetKey={planet.seed}
        interactive={interactive}
        onZoneHover={handleZoneHover}
        onZoneClick={handleZoneClick}
      />
    </>
  );
}
