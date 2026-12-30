import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { useFrame, useSceneEnvironment } from "../utils/threeHost";
import { OrbitControls } from "../components/3d/ScenePrimitives";
import {
  AmbientLight,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  SphereGeometry,
} from "../components/3d/ThreeElements";
import SceneCallout from "../components/3d/SceneCallout";
import * as THREE from "three";
import { useParams, useNavigate } from "../utils/router";
import { buildHierarchyPath } from "../utils/keyspaceHierarchy";
import ProceduralPlanet from "../components/3d/ProceduralPlanet";
import { hashString } from "../config/planetTypes";
import { ORBIT_CONTROLS } from "../config/renderConfig";
import {
  starPhotosphereVertexShader,
  starPhotosphereFragmentShader,
  starCoronaVertexShader,
  starCoronaFragmentShader,
} from "../shaders/CosmicShaders";
import {
  CameraArrival,
  createSeededRandom,
  motionDelta,
  motionTime,
} from "../utils/sceneKit";
import {
  PLANET_ORBITAL_RATE,
  computePlanetFrameCamera,
  generateSystemPlanets,
  getStarTelemetry,
} from "../utils/solarSystemData";
import { DEFAULT_HOVER_THROTTLE_MS, isPointerInViewport } from "../utils/sceneInteraction";

const STAR_ORIGIN = [0, 0, 0];

// Glowing orbital path ring that brightens smoothly on planet hover
function OrbitalPath({ distance, isHovered, accentColor }) {
  const geometry = useMemo(() => {
    const curve = new THREE.EllipseCurve(0, 0, distance, distance, 0, Math.PI * 2, false, 0);
    const pts = curve.getPoints(160).map((p) => new THREE.Vector3(p.x, 0, p.y));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [distance]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <Line geometry={geometry}>
      <LineBasicMaterial
        color={isHovered ? "#4df4ff" : accentColor || "#6ec6ff"}
        opacity={isHovered ? 0.65 : 0.14}
        transparent
      />
    </Line>
  );
}

// Orbiting moons around larger planets
function PlanetMoons({ moons }) {
  const groupRefs = useRef([]);

  useFrame(({ clock }) => {
    const t = motionTime(clock);
    moons.forEach((m, idx) => {
      const ref = groupRefs.current[idx];
      if (!ref) return;
      const a = m.offset + t * m.speed;
      ref.position.set(Math.cos(a) * m.distance, Math.sin(a * 0.5) * m.tilt * m.distance, Math.sin(a) * m.distance);
    });
  });

  return (
    <>
      {moons.map((m, idx) => (
        <Mesh
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
        >
          <SphereGeometry args={[m.radius, 12, 12]} />
          <MeshStandardMaterial color={m.color} roughness={0.85} metalness={0.08} />
        </Mesh>
      ))}
    </>
  );
}

// Animated orbiting planet with live starlight & crisp hover badge
function OrbitingPlanet({ planet, isHovered, onHover, onUnhover, onClick }) {
  const groupRef = useRef();

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const elapsed = motionTime(clock);
    const angle = -(planet.rotationOffset + planet.orbitalSpeed * elapsed * PLANET_ORBITAL_RATE);
    groupRef.current.position.set(Math.cos(angle) * planet.distance, 0, Math.sin(angle) * planet.distance);
  });

  const initAngle = -planet.rotationOffset;
  const initX = Math.cos(initAngle) * planet.distance;
  const initZ = Math.sin(initAngle) * planet.distance;

  return (
    <Group ref={groupRef} position={[initX, 0, initZ]}>
      <ProceduralPlanet
        radius={planet.size}
        seed={planet.seed}
        type={planet.type}
        planetTypeConfig={planet.planetTypeConfig}
        lightPos={STAR_ORIGIN}
        hasAtmosphere={planet.hasAtmosphere}
        atmosphereOpacity={planet.atmosphereOpacity}
        atmosphereColor={planet.atmosphereColor}
        rotationSpeed={planet.rotationSpeed}
        detail={36}
        onHover={onHover}
        onUnhover={onUnhover}
        onClick={onClick}
        isHovered={isHovered}
      />
      {planet.moons?.length > 0 && <PlanetMoons moons={planet.moons} />}

      {isHovered && (
        <SceneCallout
          position={[0, planet.size + 0.6, 0]}
          placement="above"
          title={planet.proceduralName}
          subtitle={`${planet.name} · ${planet.distance.toFixed(1)} AU · ~10⁶¹ keys`}
          action="Click to enter"
          accent={planet.accentHex}
        />
      )}
    </Group>
  );
}

// Procedural instanced asteroid belt + subtle ecliptic dust disk
function AsteroidBelt({ seed, starColor }) {
  const meshRef = useRef();
  const groupRef = useRef();
  const count = 2400;

  const { geometry, material, transforms, colors } = useMemo(() => {
    const rand = createSeededRandom(`belt:${seed}`);
    const geo = new THREE.DodecahedronGeometry(0.24, 0);
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0.18,
      flatShading: true,
    });
    const list = [];
    const cols = [];
    const baseA = new THREE.Color("#6b625c");
    const baseB = new THREE.Color("#9e948c");
    const tint = new THREE.Color(starColor);
    for (let i = 0; i < count; i++) {
      const inner = i < count * 0.72;
      const dist = inner ? 68 + rand() * 14 : 152 + rand() * 24;
      const angle = rand() * Math.PI * 2;
      const y = (rand() - 0.5) * (inner ? 3.5 : 7.5);
      const sx = 0.45 + rand() * 1.4;
      const sy = 0.4 + rand() * 1.1;
      const sz = 0.45 + rand() * 1.4;
      list.push({
        x: Math.cos(angle) * dist,
        y,
        z: Math.sin(angle) * dist,
        rx: rand() * Math.PI,
        ry: rand() * Math.PI,
        rz: rand() * Math.PI,
        sx,
        sy,
        sz,
      });
      const c = baseA.clone().lerp(baseB, rand()).lerp(tint, 0.12);
      cols.push(c);
    }
    return { geometry: geo, material: mat, transforms: list, colors: cols };
  }, [seed, starColor]);

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.rx, t.ry, t.rz);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
      meshRef.current.setColorAt(i, colors[i]);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [transforms, colors]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += motionDelta(delta) * 0.012;
    }
  });

  return (
    <Group ref={groupRef}>
      <InstancedMesh ref={meshRef} args={[geometry, material, count]} />
    </Group>
  );
}

// Living boiling photosphere star + volumetric corona + prominence loops
export function LivingStar({ starColor, seed, isHovered, onHover, onUnhover }) {
  const starRef = useRef();
  const flareGroupRef = useRef();
  const colorObj = useMemo(() => new THREE.Color(starColor), [starColor]);

  const photosphereMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: starPhotosphereVertexShader,
        fragmentShader: starPhotosphereFragmentShader,
        uniforms: {
          starColor: { value: colorObj },
          time: { value: 0 },
          seed: { value: seed },
          boost: { value: 0 },
        },
        toneMapped: false,
      }),
    [colorObj, seed]
  );

  const innerCoronaMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: starCoronaVertexShader,
        fragmentShader: starCoronaFragmentShader,
        uniforms: {
          starColor: { value: colorObj },
          time: { value: 0 },
          intensity: { value: 0.68 },
        },
        transparent: true,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [colorObj]
  );

  const outerCoronaMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: starCoronaVertexShader,
        fragmentShader: starCoronaFragmentShader,
        uniforms: {
          starColor: { value: colorObj.clone().lerp(new THREE.Color("#ffffff"), 0.25) },
          time: { value: 0 },
          intensity: { value: 0.3 },
        },
        transparent: true,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [colorObj]
  );

  // Magnetic prominence loops arching off the photosphere
  const prominences = useMemo(() => {
    const rand = createSeededRandom(`prom:${seed}`);
    return Array.from({ length: 5 }, () => {
      const r = 5.4;
      const archR = 1.6 + rand() * 1.4;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(r * 0.95, -archR * 0.7, 0),
        new THREE.Vector3(r + archR, -archR * 0.3, archR * 0.2),
        new THREE.Vector3(r + archR * 1.15, archR * 0.35, -archR * 0.15),
        new THREE.Vector3(r * 0.95, archR * 0.75, 0),
      ]);
      return {
        geo: new THREE.TubeGeometry(curve, 24, 0.14 + rand() * 0.08, 8, false),
        rot: [rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2],
      };
    });
  }, [seed]);

  useEffect(() => () => photosphereMat.dispose(), [photosphereMat]);
  useEffect(() => () => innerCoronaMat.dispose(), [innerCoronaMat]);
  useEffect(() => () => outerCoronaMat.dispose(), [outerCoronaMat]);
  useEffect(() => () => prominences.forEach((p) => p.geo.dispose()), [prominences]);

  useFrame(({ clock }, delta) => {
    const t = motionTime(clock);
    photosphereMat.uniforms.time.value = t;
    photosphereMat.uniforms.boost.value = THREE.MathUtils.lerp(
      photosphereMat.uniforms.boost.value,
      isHovered ? 1.0 : 0.0,
      0.12
    );
    innerCoronaMat.uniforms.time.value = t;
    outerCoronaMat.uniforms.time.value = t * 0.75;
    if (starRef.current) starRef.current.rotation.y += motionDelta(delta) * 0.06;
    if (flareGroupRef.current) flareGroupRef.current.rotation.y += motionDelta(delta) * 0.08;
  });

  return (
    <Group>
      {/* Boiling convective photosphere (informational only — select an orbiting planet to descend) */}
      <Mesh
        ref={starRef}
        material={photosphereMat}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover?.();
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onUnhover?.();
        }}
      >
        <SphereGeometry args={[5.5, 64, 64]} />
      </Mesh>

      {isHovered && (
        <SceneCallout
          position={[0, 8.2, 0]}
          title="Host Star"
          subtitle="Select an orbiting planet to descend"
          accent={starColor}
        />
      )}

      {/* Inner turbulent corona */}
      <Mesh material={innerCoronaMat}>
        <SphereGeometry args={[7.8, 48, 48]} />
      </Mesh>

      {/* Outer volumetric solar halo */}
      <Mesh material={outerCoronaMat}>
        <SphereGeometry args={[12.5, 48, 48]} />
      </Mesh>

      {/* Solar prominence arches */}
      <Group ref={flareGroupRef}>
        {prominences.map((p, idx) => (
          <Mesh key={idx} geometry={p.geo} rotation={p.rot}>
            <MeshBasicMaterial
              color={starColor}
              transparent
              opacity={0.38}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </Mesh>
        ))}
      </Group>
    </Group>
  );
}

function SolarSystem({
  galaxyId,
  starId,
  interactive = true,
  focusedPlanetId = null,
  onChildHover,
}) {
  const controlsRef = useRef();
  const lastPickRef = useRef(0);
  const navigate = useNavigate();
  const [hoveredPlanet, setHoveredPlanet] = useState(null);
  const [hoveredStar, setHoveredStar] = useState(false);

  const starColor = getStarTelemetry(starId).color;
  const starSeed = useMemo(() => hashString(`${galaxyId}:${starId}`), [galaxyId, starId]);
  const planets = useMemo(() => generateSystemPlanets(galaxyId, starId), [galaxyId, starId]);

  const focusedPlanet = useMemo(
    () => (focusedPlanetId != null ? planets.find((p) => p.id === focusedPlanetId) ?? null : null),
    [planets, focusedPlanetId]
  );
  const getFocusPosition = useCallback(
    (clock) => (focusedPlanet ? computePlanetFrameCamera(focusedPlanet, motionTime(clock)) : null),
    [focusedPlanet]
  );
  const activePlanet = interactive ? focusedPlanet ?? hoveredPlanet : null;

  useFrame(({ events, pointer }) => {
    if (!interactive || !isPointerInViewport(pointer)) return;
    const now = performance.now();
    if (now - lastPickRef.current < DEFAULT_HOVER_THROTTLE_MS) return;
    lastPickRef.current = now;
    events.update();
  });

  // Keyboard descent follows the hovered or roster-focused planet
  useEffect(() => {
    onChildHover?.(activePlanet?.id ?? null);
  }, [activePlanet, onChildHover]);

  useEffect(() => {
    if (interactive) return;
    setHoveredPlanet(null);
    setHoveredStar(false);
    document.body.style.cursor = "default";
  }, [interactive]);

  useEffect(
    () => () => {
      document.body.style.cursor = "default";
    },
    []
  );

  const handlePlanetClick = (planet) => {
    if (!interactive) return;
    navigate(buildHierarchyPath("planet", { galaxyId, starId, planetId: planet.id }));
  };

  useSceneEnvironment({ background: "#02030a", fog: ["#02030a", 240, 620] });

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        {...ORBIT_CONTROLS}
        minDistance={14}
        maxDistance={320}
        target={[0, 0, 0]}
        enableDamping
        dampingFactor={0.06}
        zoomSpeed={1.2}
      />
      <CameraArrival
        position={[42, 36, 64]}
        startOffset={[28, 36, 52]}
        target={[0, 0, 0]}
        controlsRef={controlsRef}
        resetKey={`${galaxyId}-${starId}`}
        focusKey={interactive ? focusedPlanet?.id ?? null : null}
        getFocusPosition={getFocusPosition}
      />

      {/* Deep cosmic starlight */}
      <AmbientLight intensity={0.22} color="#8ba6d9" />
      <PointLight position={[0, 0, 0]} intensity={4.5} distance={400} decay={0.5} color={starColor} />

      <LivingStar
        starColor={starColor}
        seed={starSeed}
        isHovered={interactive && hoveredStar}
        onHover={() => {
          if (interactive) setHoveredStar(true);
        }}
        onUnhover={() => setHoveredStar(false)}
      />

      <AsteroidBelt seed={starSeed} starColor={starColor} />

      {planets.map((planet) => (
        <Group key={planet.id} rotation={[planet.orbitTilt, 0, planet.orbitRoll]}>
          <OrbitalPath
            distance={planet.distance}
            isHovered={activePlanet?.id === planet.id}
            accentColor={planet.atmosphereColor}
          />
          <OrbitingPlanet
            planet={planet}
            isHovered={activePlanet?.id === planet.id}
            onHover={() => {
              if (!interactive) return;
              setHoveredPlanet(planet);
              document.body.style.cursor = "pointer";
            }}
            onUnhover={() => {
              setHoveredPlanet((prev) => (prev?.id === planet.id ? null : prev));
              document.body.style.cursor = "default";
            }}
            onClick={() => handlePlanetClick(planet)}
          />
        </Group>
      ))}
    </>
  );
}

export default function SolarSystemView({
  interactive = true,
  focusedPlanetId = null,
  onChildHover,
}) {
  const { galaxyId, starId } = useParams();

  return (
    <SolarSystem
      galaxyId={galaxyId}
      starId={starId}
      interactive={interactive}
      focusedPlanetId={focusedPlanetId}
      onChildHover={onChildHover}
    />
  );
}
