import React, { useRef, useMemo, useState, useCallback, useEffect } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "../components/3d/ScenePrimitives";
import { useParams, useNavigate } from "react-router-dom";
import { hashString } from "../config/planetTypes";
import { CameraArrival, createSeededRandom } from "../utils/sceneKit";
import {
  quantumFieldVertexShader,
  quantumFieldFragmentShader,
} from "../shaders/CosmicShaders";

// Matches VISIBLE_QUARKS = 500 in keyspaceHierarchy.js
const QUARK_COUNT = 500;
const NUCLEUS_RADIUS = 5.6;

const QUARK_FLAVORS = [
  { name: "Up",      charge: "+⅔e", qcd: "Red",        color: "#ff385c" },
  { name: "Down",    charge: "-⅓e", qcd: "Green",      color: "#38ff8c" },
  { name: "Charm",   charge: "+⅔e", qcd: "Blue",       color: "#3898ff" },
  { name: "Strange", charge: "-⅓e", qcd: "Anti-Red",   color: "#38f4ff" },
  { name: "Top",     charge: "+⅔e", qcd: "Anti-Green", color: "#ff58e8" },
  { name: "Bottom",  charge: "-⅓e", qcd: "Anti-Blue",  color: "#ffdf48" },
];

// Pulsing strong-force gluon containment shell around the hadron nucleus
function NuclearContainmentField() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: quantumFieldVertexShader,
        fragmentShader: quantumFieldFragmentShader,
        uniforms: {
          colorA: { value: new THREE.Color("#ff58b8") },
          colorB: { value: new THREE.Color("#ff9b3d") },
          time: { value: 0 },
          pulseAmp: { value: 0.28 },
          opacity: { value: 0.22 },
        },
        transparent: true,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    []
  );

  useEffect(() => () => mat.dispose(), [mat]);

  useFrame(({ clock }) => {
    mat.uniforms.time.value = clock.getElapsedTime();
  });

  return (
    <mesh material={mat}>
      <sphereGeometry args={[NUCLEUS_RADIUS + 1.15, 48, 48]} />
    </mesh>
  );
}

// 500 QCD quarks clustered into nucleon triplets with shimmering gluon exchange lines
function QuantumNucleus({ seedVal, onQuarkHover, onQuarkClick }) {
  const meshRef = useRef();
  const groupRef = useRef();
  const reticleRef = useRef();
  const { raycaster, pointer, camera } = useThree();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const { quarks, gluonGeo } = useMemo(() => {
    const rand = createSeededRandom(`atom:${seedVal}`);
    const list = [];
    const gluonPts = [];

    // Group quarks into nucleon triplet clusters so the nucleus looks physically structured
    const nucleonCount = Math.ceil(QUARK_COUNT / 3);
    let idx = 0;
    for (let n = 0; n < nucleonCount && idx < QUARK_COUNT; n++) {
      // Fibonacci-like spherical packing for nucleon centers
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = Math.cbrt(rand()) * (NUCLEUS_RADIUS - 0.8);
      const cx = r * Math.sin(phi) * Math.cos(theta);
      const cy = r * Math.sin(phi) * Math.sin(theta);
      const cz = r * Math.cos(phi);

      const triplet = [];
      for (let q = 0; q < 3 && idx < QUARK_COUNT; q++) {
        const qa = (q / 3) * Math.PI * 2 + rand() * 0.5;
        const qr = 0.42 + rand() * 0.25;
        const pos = new THREE.Vector3(
          cx + Math.cos(qa) * qr,
          cy + (rand() - 0.5) * 0.5,
          cz + Math.sin(qa) * qr
        );
        const flavor = QUARK_FLAVORS[(idx + Math.floor(rand() * 2)) % QUARK_FLAVORS.length];
        const item = {
          idx,
          pos,
          flavor,
          color: new THREE.Color(flavor.color),
          phase: rand() * Math.PI * 2,
          freq: 2.2 + rand() * 3.0,
        };
        list.push(item);
        triplet.push(pos);
        idx++;
      }
      // Strong-force gluon triangle inside each nucleon
      if (triplet.length === 3) {
        gluonPts.push(triplet[0], triplet[1], triplet[1], triplet[2], triplet[2], triplet[0]);
      }
    }

    const gGeo = new THREE.BufferGeometry().setFromPoints(gluonPts);
    return { quarks: list, gluonGeo: gGeo };
  }, [seedVal]);

  const quarkGeo = useMemo(() => new THREE.IcosahedronGeometry(0.24, 1), []);
  const quarkMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.15,
        metalness: 0.35,
        emissive: new THREE.Color("#221030"),
        emissiveIntensity: 0.8,
        toneMapped: false,
      }),
    []
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (!meshRef.current) return;
    quarks.forEach((q, i) => {
      dummy.position.copy(q.pos);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
      meshRef.current.setColorAt(i, q.color);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [quarks, dummy]);

  useEffect(
    () => () => {
      quarkGeo.dispose();
      quarkMat.dispose();
      gluonGeo.dispose();
    },
    [quarkGeo, quarkMat, gluonGeo]
  );

  const prevHoverRef = useRef(null);
  useEffect(() => {
    if (!meshRef.current || !meshRef.current.instanceColor) {
      prevHoverRef.current = hoveredIdx;
      return;
    }
    const prev = prevHoverRef.current;
    if (prev !== null && prev !== hoveredIdx && quarks[prev]) {
      meshRef.current.setColorAt(prev, quarks[prev].color);
    }
    if (hoveredIdx !== null && quarks[hoveredIdx]) {
      meshRef.current.setColorAt(hoveredIdx, new THREE.Color("#ffffff"));
    }
    prevHoverRef.current = hoveredIdx;
    meshRef.current.instanceColor.needsUpdate = true;
  }, [hoveredIdx, quarks]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.14;
      groupRef.current.rotation.x = Math.sin(t * 0.3) * 0.12;
    }
    if (meshRef.current) {
      // Zero-point quantum jitter inside the nucleus
      for (let i = 0; i < QUARK_COUNT; i++) {
        const q = quarks[i];
        const jx = Math.sin(t * q.freq + q.phase) * 0.08;
        const jy = Math.cos(t * (q.freq * 1.1) + q.phase) * 0.08;
        const jz = Math.sin(t * (q.freq * 0.9) - q.phase) * 0.08;
        dummy.position.set(q.pos.x + jx, q.pos.y + jy, q.pos.z + jz);
        dummy.scale.setScalar(i === hoveredIdx ? 1.65 : 0.9 + 0.18 * Math.sin(t * 3 + q.phase));
        dummy.updateMatrix();
        meshRef.current.setMatrixAt(i, dummy.matrix);
      }
      meshRef.current.instanceMatrix.needsUpdate = true;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(meshRef.current);
      const idx = hits.length > 0 ? hits[0].instanceId : null;
      if (idx !== hoveredIdx) {
        setHoveredIdx(idx);
        onQuarkHover?.(idx);
        document.body.style.cursor = idx !== null ? "pointer" : "default";
      }
    }
    if (reticleRef.current) {
      reticleRef.current.rotation.z = t * 2.2;
    }
  });

  const hovered = hoveredIdx !== null ? quarks[hoveredIdx] : null;

  return (
    <group ref={groupRef}>
      <instancedMesh
        ref={meshRef}
        args={[quarkGeo, quarkMat, QUARK_COUNT]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId != null) onQuarkClick?.(e.instanceId);
        }}
      />
      <lineSegments geometry={gluonGeo}>
        <lineBasicMaterial
          color="#ff9b54"
          transparent
          opacity={0.28}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </lineSegments>
      <NuclearContainmentField />

      {hovered && (
        <group position={hovered.pos}>
          <mesh ref={reticleRef}>
            <torusGeometry args={[0.58, 0.035, 10, 32]} />
            <meshBasicMaterial color="#4df4ff" toneMapped={false} />
          </mesh>
          <Html position={[0, 1.0, 0]} center style={{ pointerEvents: "none" }}>
            <div
              style={{
                background: "rgba(8, 6, 26, 0.94)",
                border: "1px solid rgba(77, 244, 255, 0.55)",
                borderRadius: 5,
                padding: "4px 10px",
                fontFamily: '"Roboto Mono", monospace',
                whiteSpace: "nowrap",
                boxShadow: "0 0 18px rgba(77, 244, 255, 0.35)",
              }}
            >
              <div style={{ color: "#4df4ff", fontSize: "0.66rem", fontWeight: 600 }}>
                Key String #{hovered.idx} · {hovered.flavor.name} ({hovered.flavor.qcd})
              </div>
              <div style={{ color: "#b6f7ff", fontSize: "0.48rem", opacity: 0.85 }}>
                Charge {hovered.flavor.charge} · 1 Bitcoin key · Click to inspect key
              </div>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

// High-velocity orbiting electron wavepackets + luminous orbital rings + harmonic wavefunction shell
function QuantumElectronShells() {
  const electronRefs = useRef([]);

  const orbitals = useMemo(() => {
    const configs = [
      { rx: 10.5, rz: 10.5, rot: [0.35, 0.2, 0.1], color: "#4df4ff", speed: 1.65, count: 2 },
      { rx: 12.2, rz: 10.8, rot: [1.15, -0.4, 0.65], color: "#68b5ff", speed: -1.35, count: 2 },
      { rx: 13.8, rz: 12.4, rot: [-0.85, 0.9, -0.45], color: "#b488ff", speed: 1.1, count: 2 },
      { rx: 15.2, rz: 13.6, rot: [0.6, 1.4, -0.95], color: "#ff61d8", speed: -0.92, count: 2 },
    ];
    return configs.map((cfg) => {
      const curve = new THREE.EllipseCurve(0, 0, cfg.rx, cfg.rz, 0, Math.PI * 2, false, 0);
      const pts = curve.getPoints(128).map((p) => new THREE.Vector3(p.x, 0, p.y));
      return { ...cfg, geo: new THREE.BufferGeometry().setFromPoints(pts) };
    });
  }, []);

  useEffect(() => () => orbitals.forEach((o) => o.geo.dispose()), [orbitals]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    let eIdx = 0;
    orbitals.forEach((o) => {
      for (let k = 0; k < o.count; k++) {
        const mesh = electronRefs.current[eIdx++];
        if (!mesh) continue;
        const a = t * o.speed + (k * Math.PI * 2) / o.count;
        mesh.position.set(Math.cos(a) * o.rx, 0, Math.sin(a) * o.rz);
      }
    });
  });

  let refCounter = 0;
  return (
    <>
      {orbitals.map((o, idx) => (
        <group key={idx} rotation={o.rot}>
          <line geometry={o.geo}>
            <lineBasicMaterial
              color={o.color}
              transparent
              opacity={0.28}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </line>
          {Array.from({ length: o.count }).map((_, k) => {
            const myRef = refCounter++;
            return (
              <group
                key={k}
                ref={(el) => {
                  electronRefs.current[myRef] = el;
                }}
              >
                <mesh>
                  <sphereGeometry args={[0.24, 16, 16]} />
                  <meshBasicMaterial color={o.color} toneMapped={false} />
                </mesh>
                <mesh>
                  <sphereGeometry args={[0.58, 12, 12]} />
                  <meshBasicMaterial
                    color={o.color}
                    transparent
                    opacity={0.28}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      ))}
    </>
  );
}

export default function AtomView({ onQuarkHover }) {
  const { galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId } = useParams();
  const navigate = useNavigate();
  const controlsRef = useRef();

  const base = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${regionId}/sector/${sectorId}/area/${areaId}/ground/${groundId}/grain/${grainId}/molecule/${moleculeId}/atom/${atomId}/quark/${quarkId}`;
  const seedStr = `${galaxyId}:${starId}:${planetId}:r${regionId}:s${sectorId}:a${areaId}:g${groundId}:gr${grainId}:m${moleculeId}:a${atomId}:q${quarkId}`;
  const seedVal = useMemo(() => hashString(seedStr), [seedStr]);

  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  const handleQuarkClick = useCallback(
    (idx) => {
      navigate(`${base}/string/${idx}`);
    },
    [navigate, base]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        minDistance={6}
        maxDistance={46}
        target={[0, 0, 0]}
        enableZoom
        enablePan
        enableRotate
        enableDamping
        dampingFactor={0.06}
      />
      <CameraArrival
        position={[0, 7, 23]}
        startOffset={[0, 10, 18]}
        target={[0, 0, 0]}
        controlsRef={controlsRef}
        resetKey={seedStr}
      />

      <color attach="background" args={["#04020d"]} />
      <fog attach="fog" args={["#04020d", 32, 85]} />

      <ambientLight intensity={0.28} color="#9e7bff" />
      <pointLight position={[0, 0, 0]} intensity={2.8} color="#ff6a33" distance={34} />
      <pointLight position={[14, 10, 14]} intensity={1.3} color="#4df4ff" distance={45} />
      <pointLight position={[-12, -8, -10]} intensity={1.0} color="#ff61d8" distance={40} />

      <QuantumNucleus
        seedVal={seedVal}
        onQuarkHover={onQuarkHover}
        onQuarkClick={handleQuarkClick}
      />
      <QuantumElectronShells />
    </>
  );
}
