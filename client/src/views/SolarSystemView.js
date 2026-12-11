import React, { useEffect, useRef, useState, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { OrbitControls, Html } from "../components/3d/ScenePrimitives";
import * as THREE from "three";
import { useParams, useNavigate } from "../utils/router";
import { NUM_STARS } from "../config/renderConfig";
import { starTypes } from "../config/starDistributions";
import ProceduralPlanet from "../components/3d/ProceduralPlanet";
import {
  getRandomPlanetType,
  generatePlanetColor,
  hashString,
} from "../config/planetTypes";
import { generatePlanetName } from "../utils/planetStats";
import { ORBIT_CONTROLS } from "../config/renderConfig";
import {
  starPhotosphereVertexShader,
  starPhotosphereFragmentShader,
  starCoronaVertexShader,
  starCoronaFragmentShader,
} from "../shaders/CosmicShaders";
import { CameraArrival, createSeededRandom } from "../utils/sceneKit";

const STAR_ORIGIN = [0, 0, 0];

// Generate deterministic planet data based on galaxy and star IDs
function generatePlanetData(galaxyId, starId) {
  const planets = [];
  const baseSeed = `${galaxyId}:${starId}`;

  for (let i = 0; i < 10; i++) {
    const planetSeed = `${galaxyId}${starId}${i}`;
    const rand = createSeededRandom(`${baseSeed}:p${i}`);
    const planetType = getRandomPlanetType(planetSeed);
    const baseDistance = 18 + i * 13.5 + rand() * 5.5;
    const rotationSpeed = 0.14 + rand() * 0.25;
    const orbitalSpeed = 0.28 / Math.pow(baseDistance / 18, 0.75);
    const rotationOffset = rand() * Math.PI * 2;
    const [minSize, maxSize] = planetType.sizeRange;
    const size = (minSize + rand() * (maxSize - minSize)) * 0.42;
    const color = generatePlanetColor(planetType, planetSeed);
    const orbitTilt = (rand() - 0.5) * 0.16;
    const orbitRoll = (rand() - 0.5) * 0.12;
    const moonCount = planetType.id <= 1 ? 2 : rand() > 0.62 ? 1 : 0;
    const moons = Array.from({ length: moonCount }, (_, mIdx) => ({
      radius: size * (0.16 + rand() * 0.1),
      distance: size * (1.8 + mIdx * 0.9 + (planetType.hasRings ? 1.1 : 0)),
      speed: 0.7 + rand() * 0.8,
      offset: rand() * Math.PI * 2,
      tilt: (rand() - 0.5) * 0.4,
      color: mIdx === 0 ? "#b8c4d4" : "#d4bfa8",
    }));

    planets.push({
      id: i,
      type: planetType.id,
      name: planetType.name,
      proceduralName: generatePlanetName(planetSeed),
      distance: baseDistance,
      orbitTilt,
      orbitRoll,
      size,
      rotationSpeed,
      orbitalSpeed,
      rotationOffset,
      color: color.getHex(),
      seed: planetSeed,
      hasAtmosphere: planetType.hasAtmosphere,
      atmosphereOpacity: planetType.atmosphereOpacity,
      atmosphereColor: planetType.atmosphereColor,
      metalness: planetType.metalness,
      roughness: planetType.roughness,
      terrainExaggeration: planetType.terrainExaggeration,
      planetTypeConfig: planetType,
      moons,
    });
  }

  return planets;
}

// Glowing orbital path ring that brightens smoothly on planet hover
function OrbitalPath({ distance, isHovered, accentColor }) {
  const geometry = useMemo(() => {
    const curve = new THREE.EllipseCurve(0, 0, distance, distance, 0, Math.PI * 2, false, 0);
    const pts = curve.getPoints(160).map((p) => new THREE.Vector3(p.x, 0, p.y));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [distance]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <line geometry={geometry}>
      <lineBasicMaterial
        color={isHovered ? "#4df4ff" : accentColor || "#6ec6ff"}
        opacity={isHovered ? 0.65 : 0.14}
        transparent
      />
    </line>
  );
}

// Orbiting moons around larger planets
function PlanetMoons({ moons }) {
  const groupRefs = useRef([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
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
        <mesh
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
        >
          <sphereGeometry args={[m.radius, 12, 12]} />
          <meshStandardMaterial color={m.color} roughness={0.85} metalness={0.08} />
        </mesh>
      ))}
    </>
  );
}

// Animated orbiting planet with live starlight & crisp hover badge
function OrbitingPlanet({ planet, isSelected, isHovered, onHover, onUnhover, onClick }) {
  const groupRef = useRef();

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const elapsed = clock.getElapsedTime();
    const angle = -(planet.rotationOffset + planet.orbitalSpeed * elapsed * 0.42);
    groupRef.current.position.set(Math.cos(angle) * planet.distance, 0, Math.sin(angle) * planet.distance);
  });

  const initAngle = -planet.rotationOffset;
  const initX = Math.cos(initAngle) * planet.distance;
  const initZ = Math.sin(initAngle) * planet.distance;

  return (
    <group ref={groupRef} position={[initX, 0, initZ]}>
      <ProceduralPlanet
        radius={planet.size}
        seed={planet.seed}
        color={planet.color}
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
        isSelected={isSelected}
        isHovered={isHovered}
      />
      {planet.moons?.length > 0 && <PlanetMoons moons={planet.moons} />}

      {isHovered && (
        <Html position={[0, planet.size + 1.9, 0]} center style={{ pointerEvents: "none" }}>
          <div
            style={{
              background: "rgba(8, 6, 24, 0.88)",
              border: "1px solid rgba(77, 244, 255, 0.45)",
              borderRadius: 5,
              padding: "5px 10px",
              fontFamily: '"Roboto Mono", monospace',
              whiteSpace: "nowrap",
              boxShadow: "0 0 18px rgba(77, 244, 255, 0.25)",
            }}
          >
            <div style={{ color: "#4df4ff", fontSize: "0.7rem", fontWeight: 600 }}>
              {planet.proceduralName}
            </div>
            <div style={{ color: "#b6f7ff", fontSize: "0.52rem", opacity: 0.8 }}>
              {planet.name} · {planet.distance.toFixed(1)} AU · Click to enter
            </div>
          </div>
        </Html>
      )}
    </group>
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

  useEffect(() => {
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
      groupRef.current.rotation.y += delta * 0.012;
    }
  });

  return (
    <group ref={groupRef}>
      <instancedMesh ref={meshRef} args={[geometry, material, count]} />
    </group>
  );
}

// Living boiling photosphere star + volumetric corona + prominence loops
function LivingStar({ starColor, seed, isHovered, onHover, onUnhover, onClick }) {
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

  useEffect(
    () => () => {
      photosphereMat.dispose();
      innerCoronaMat.dispose();
      outerCoronaMat.dispose();
      prominences.forEach((p) => p.geo.dispose());
    },
    [photosphereMat, innerCoronaMat, outerCoronaMat, prominences]
  );

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    photosphereMat.uniforms.time.value = t;
    photosphereMat.uniforms.boost.value = THREE.MathUtils.lerp(
      photosphereMat.uniforms.boost.value,
      isHovered ? 1.0 : 0.0,
      0.12
    );
    innerCoronaMat.uniforms.time.value = t;
    outerCoronaMat.uniforms.time.value = t * 0.75;
    if (starRef.current) starRef.current.rotation.y += delta * 0.06;
    if (flareGroupRef.current) flareGroupRef.current.rotation.y += delta * 0.08;
  });

  return (
    <group>
      {/* Boiling convective photosphere (informational only — select an orbiting planet to descend) */}
      <mesh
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
        <sphereGeometry args={[5.5, 64, 64]} />
      </mesh>

      {isHovered && (
        <Html position={[0, 8.2, 0]} center style={{ pointerEvents: "none" }}>
          <div
            style={{
              background: "rgba(6, 8, 22, 0.9)",
              border: `1px solid ${starColor}`,
              borderRadius: "6px",
              padding: "5px 10px",
              color: "#e6f4ff",
              fontFamily: '"Roboto Mono", monospace',
              fontSize: "11px",
              whiteSpace: "nowrap",
              boxShadow: `0 0 18px ${starColor}44`,
            }}
          >
            <div style={{ fontWeight: 700, color: "#fff" }}>Host Star</div>
            <div style={{ fontSize: "9px", opacity: 0.78, color: "#9ee6ff" }}>
              Select an orbiting planet to descend
            </div>
          </div>
        </Html>
      )}

      {/* Inner turbulent corona */}
      <mesh material={innerCoronaMat}>
        <sphereGeometry args={[7.8, 48, 48]} />
      </mesh>

      {/* Outer volumetric solar halo */}
      <mesh material={outerCoronaMat}>
        <sphereGeometry args={[12.5, 48, 48]} />
      </mesh>

      {/* Solar prominence arches */}
      <group ref={flareGroupRef}>
        {prominences.map((p, idx) => (
          <mesh key={idx} geometry={p.geo} rotation={p.rot}>
            <meshBasicMaterial
              color={starColor}
              transparent
              opacity={0.38}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function SolarSystem({ galaxyId, starId, onPlanetHover, onStarHover }) {
  const controlsRef = useRef();
  const navigate = useNavigate();
  const [hoveredPlanet, setHoveredPlanet] = useState(null);
  const [hoveredStar, setHoveredStar] = useState(false);

  const starType = useMemo(
    () => Math.abs(parseInt(starId, 10) || 0) % starTypes.color.length,
    [starId]
  );
  const starColor = starTypes.color[starType];
  const starSeed = useMemo(() => hashString(`${galaxyId}:${starId}`), [galaxyId, starId]);
  const planets = useMemo(() => generatePlanetData(galaxyId, starId), [galaxyId, starId]);

  // Immediately report star telemetry to HUD on mount / star change
  useEffect(() => {
    onStarHover?.({
      type: starType,
      color: starTypes.color[starType],
      temperature: starTypes.temperature[starType],
      mass: starTypes.mass[starType],
      luminosity: starTypes.luminosity[starType],
    });
  }, [starType, onStarHover]);

  // Update hovered planet HUD live on hover
  useEffect(() => {
    onPlanetHover?.(hoveredPlanet);
  }, [hoveredPlanet, onPlanetHover]);

  useEffect(
    () => () => {
      document.body.style.cursor = "default";
    },
    []
  );

  const handlePlanetClick = (planet) => {
    onPlanetHover?.(planet);
    navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planet.id}`);
  };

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
      />

      {/* Deep cosmic starlight */}
      <color attach="background" args={["#02030a"]} />
      <fog attach="fog" args={["#02030a", 240, 620]} />
      <ambientLight intensity={0.22} color="#8ba6d9" />
      <pointLight position={[0, 0, 0]} intensity={4.5} distance={400} decay={0.5} color={starColor} />

      <LivingStar
        starColor={starColor}
        seed={starSeed}
        isHovered={hoveredStar}
        onHover={() => setHoveredStar(true)}
        onUnhover={() => setHoveredStar(false)}
      />

      <AsteroidBelt seed={starSeed} starColor={starColor} />

      {planets.map((planet) => (
        <group key={planet.id} rotation={[planet.orbitTilt, 0, planet.orbitRoll]}>
          <OrbitalPath
            distance={planet.distance}
            isHovered={hoveredPlanet?.id === planet.id}
            accentColor={planet.atmosphereColor}
          />
          <OrbitingPlanet
            planet={planet}
            isSelected={false}
            isHovered={hoveredPlanet?.id === planet.id}
            onHover={() => {
              setHoveredPlanet(planet);
              document.body.style.cursor = "pointer";
            }}
            onUnhover={() => {
              setHoveredPlanet((prev) => (prev?.id === planet.id ? null : prev));
              document.body.style.cursor = "default";
            }}
            onClick={() => handlePlanetClick(planet)}
          />
        </group>
      ))}
    </>
  );
}

export default function SolarSystemView({ onPlanetHover, onStarHover }) {
  const { galaxyId, starId } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    if (!galaxyId || !starId) {
      navigate("/");
      return;
    }
    const starIdNum = parseInt(starId, 10);
    if (isNaN(starIdNum) || starIdNum < 0 || starIdNum >= NUM_STARS) {
      navigate(`/galaxy/${galaxyId}/star/0`);
    }
  }, [galaxyId, starId, navigate]);

  return (
    <SolarSystem
      galaxyId={galaxyId}
      starId={starId}
      onPlanetHover={onPlanetHover}
      onStarHover={onStarHover}
    />
  );
}
