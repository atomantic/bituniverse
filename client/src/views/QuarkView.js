import React, { useRef, useMemo, useState, useCallback, useEffect } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "../components/3d/ScenePrimitives";
import { useParams, useNavigate } from "../utils/router";
import { hashString } from "../config/planetTypes";
import { computeHexKey } from "../utils/keyspaceHierarchy";
import { hexToBits } from "../utils/bitcoinKeyUtils";
import { CameraArrival, createSeededRandom } from "../utils/sceneKit";
import {
  quantumFieldVertexShader,
  quantumFieldFragmentShader,
} from "../shaders/CosmicShaders";

// Matches VISIBLE_STRINGS = 500 in keyspaceHierarchy.js
const STRING_COUNT = 500;

// Parametric (p=3, q=8) Calabi-Yau Torus Knot curve point
function torusKnotPoint(t, R = 3.4, r = 1.15, p = 3, q = 8) {
  const phi = t * Math.PI * 2;
  const cosQ = Math.cos(q * phi);
  const sinQ = Math.sin(q * phi);
  const cosP = Math.cos(p * phi);
  const sinP = Math.sin(p * phi);
  const rad = R + r * cosQ;
  return new THREE.Vector3(rad * cosP, r * sinQ * 1.45, rad * sinP);
}

// Centerpiece hero: The 256-Bit Harmonic Superstring Singularity representing THIS EXACT Bitcoin Key!
function BitcoinKeySingularity({ hexKey, inspectedBit = null }) {
  const groupRef = useRef();
  const bitMeshRef = useRef();
  const coreRingRef = useRef();
  const inspectRingRef = useRef();
  const inspectedRef = useRef(inspectedBit);
  inspectedRef.current = inspectedBit;

  const bits = useMemo(() => hexToBits(hexKey), [hexKey]);
  const prevBitsRef = useRef(bits);
  const clockTimeRef = useRef(0);
  const flashRef = useRef({ indices: new Set(), at: -10 });

  // Continuous vibrating superstring ribbon along the (3, 8) torus knot
  const { ribbonGeo, bitPositions } = useMemo(() => {
    const curvePts = [];
    for (let i = 0; i < 256; i++) {
      curvePts.push(torusKnotPoint(i / 256));
    }
    const curve = new THREE.CatmullRomCurve3(curvePts, true);
    const tube = new THREE.TubeGeometry(curve, 320, 0.065, 10, true);
    return { ribbonGeo: tube, bitPositions: curvePts };
  }, []);

  const bitGeo = useMemo(() => new THREE.OctahedronGeometry(0.18, 0), []);
  const bitMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        toneMapped: false,
      }),
    []
  );

  const coreFieldMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: quantumFieldVertexShader,
        fragmentShader: quantumFieldFragmentShader,
        uniforms: {
          colorA: { value: new THREE.Color("#ff61d8") },
          colorB: { value: new THREE.Color("#4df4ff") },
          time: { value: 0 },
          pulseAmp: { value: 0.18 },
          opacity: { value: 0.34 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    []
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const prev = prevBitsRef.current;
    if (prev !== bits) {
      const changed = new Set();
      for (let i = 0; i < 256; i++) {
        if (prev[i] !== bits[i]) changed.add(i);
      }
      if (changed.size > 0 && changed.size <= 32) {
        flashRef.current = { indices: changed, at: clockTimeRef.current };
      }
      prevBitsRef.current = bits;
    }
  }, [bits]);

  useEffect(() => {
    if (!bitMeshRef.current) return;
    const colOneA = new THREE.Color("#ff61d8");
    const colOneB = new THREE.Color("#ffd166");
    const colZero = new THREE.Color("#1f9de0");
    const colInspect = new THREE.Color("#ffffff");

    for (let i = 0; i < 256; i++) {
      const bit = bits[i];
      const isInspected = i === inspectedBit;
      const p = bitPositions[i];
      const radialBoost = (bit === 1 ? 1.07 : 0.96) + (isInspected ? 0.04 : 0);
      dummy.position.set(p.x * radialBoost, p.y * radialBoost, p.z * radialBoost);
      dummy.scale.setScalar(isInspected ? 2.05 : bit === 1 ? 1.25 : 0.68);
      dummy.updateMatrix();
      bitMeshRef.current.setMatrixAt(i, dummy.matrix);

      const c = isInspected
        ? colInspect
        : bit === 1
          ? colOneA.clone().lerp(colOneB, (i % 32) / 31)
          : colZero;
      bitMeshRef.current.setColorAt(i, c);
    }
    bitMeshRef.current.instanceMatrix.needsUpdate = true;
    if (bitMeshRef.current.instanceColor) bitMeshRef.current.instanceColor.needsUpdate = true;
  }, [bits, bitPositions, dummy, inspectedBit]);

  useEffect(
    () => () => {
      ribbonGeo.dispose();
      bitGeo.dispose();
      bitMat.dispose();
      coreFieldMat.dispose();
    },
    [ribbonGeo, bitGeo, bitMat, coreFieldMat]
  );

  useFrame(({ clock }, delta) => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = clock.getElapsedTime();
    clockTimeRef.current = t;
    coreFieldMat.uniforms.time.value = reduced ? 0 : t;
    if (!reduced && groupRef.current) {
      groupRef.current.rotation.y += delta * 0.22;
      groupRef.current.rotation.z = Math.sin(t * 0.45) * 0.12;
    }
    if (!reduced && coreRingRef.current) {
      coreRingRef.current.rotation.x = t * 0.6;
      coreRingRef.current.rotation.y = -t * 0.45;
    }
    if (bitMeshRef.current) {
      const inspected = inspectedRef.current;
      const flashAge = t - flashRef.current.at;
      const flashStrength =
        !reduced && flashAge >= 0 && flashAge < 0.55
          ? Math.sin((1 - flashAge / 0.55) * Math.PI)
          : 0;
      let inspectedPos = null;
      // Harmonic standing-wave shimmer across the 256 bit nodes
      for (let i = 0; i < 256; i++) {
        const bit = bits[i];
        const isInspected = i === inspected;
        const isFlashing = flashStrength > 0 && flashRef.current.indices.has(i);
        const p = bitPositions[i];
        const wave = reduced ? 0 : Math.sin(t * 3.2 - i * 0.25) * 0.05;
        const radialBoost = (bit === 1 ? 1.07 : 0.96) + wave + (isInspected ? 0.04 : 0);
        const px = p.x * radialBoost;
        const py = p.y * radialBoost;
        const pz = p.z * radialBoost;
        dummy.position.set(px, py, pz);
        let pulse =
          bit === 1
            ? reduced
              ? 1.25
              : 1.18 + Math.sin(t * 4.0 + i * 0.3) * 0.22
            : 0.65;
        if (isFlashing) pulse += flashStrength * 0.75;
        if (isInspected) {
          pulse = Math.max(pulse, 2.05);
          inspectedPos = [px, py, pz];
        }
        dummy.scale.setScalar(pulse);
        dummy.rotation.set(reduced ? i * 0.1 : t + i * 0.1, reduced ? 0 : t * 0.8, 0);
        dummy.updateMatrix();
        bitMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      bitMeshRef.current.instanceMatrix.needsUpdate = true;

      if (inspectRingRef.current) {
        if (inspectedPos) {
          inspectRingRef.current.visible = true;
          inspectRingRef.current.position.set(inspectedPos[0], inspectedPos[1], inspectedPos[2]);
          if (!reduced) {
            inspectRingRef.current.rotation.x = t * 1.9;
            inspectRingRef.current.rotation.y = t * 1.3;
          }
        } else {
          inspectRingRef.current.visible = false;
        }
      }
    }
  });

  return (
    <group ref={groupRef}>
      {/* Glowing harmonic superstring filament */}
      <mesh geometry={ribbonGeo}>
        <meshBasicMaterial
          color="#4df4ff"
          transparent
          opacity={0.45}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 256 individual bit crystals encoding this exact SHA-256 / Bitcoin private key */}
      <instancedMesh ref={bitMeshRef} args={[bitGeo, bitMat, 256]} />

      {/* Luminous dual-ring targeting reticle locked to whichever bit is hovered or focused in the Bit Inspector */}
      <group ref={inspectRingRef} visible={false}>
        <mesh>
          <torusGeometry args={[0.56, 0.04, 10, 32]} />
          <meshBasicMaterial
            color="#e7dfff"
            transparent
            opacity={0.95}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.56, 0.032, 10, 32]} />
          <meshBasicMaterial
            color="#4df4ff"
            transparent
            opacity={0.8}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Central Planck Singularity energy core */}
      <mesh material={coreFieldMat}>
        <sphereGeometry args={[1.65, 40, 40]} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.55, 24, 24]} />
        <meshBasicMaterial color="#fff2ff" toneMapped={false} />
      </mesh>

      {/* Gyroscopic cryptographic containment rings */}
      <group ref={coreRingRef}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[5.4, 0.025, 8, 96]} />
          <meshBasicMaterial color="#ff61d8" transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh rotation={[0, Math.PI / 3, Math.PI / 4]}>
          <torusGeometry args={[5.7, 0.02, 8, 96]} />
          <meshBasicMaterial color="#4df4ff" transparent opacity={0.28} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}

// Surrounding Quantum Foam of 500 interactive sibling Bitcoin private keys inside this Quark
function SiblingKeyField({ seedVal, activeStringId, onStringHover, onStringSelect }) {
  const meshRef = useRef();
  const groupRef = useRef();
  const { raycaster, pointer, camera } = useThree();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const { nodes, fluxGeo } = useMemo(() => {
    const rand = createSeededRandom(`quarkStrings:${seedVal}`);
    const list = [];
    const fluxPts = [];

    for (let i = 0; i < STRING_COUNT; i++) {
      // Arrange 500 sibling keys in an expansive double-spiral toroidal quantum manifold around the central key
      const t = i / STRING_COUNT;
      const majorAngle = t * Math.PI * 12 + (rand() - 0.5) * 0.35;
      const minorAngle = t * Math.PI * 2 + rand() * Math.PI * 2;
      const majorR = 13.0 + (rand() - 0.5) * 6.4;
      const minorR = 2.6 + rand() * 3.4;
      const x = (majorR + minorR * Math.cos(minorAngle)) * Math.cos(majorAngle);
      const y = minorR * Math.sin(minorAngle) * 1.15;
      const z = (majorR + minorR * Math.cos(minorAngle)) * Math.sin(majorAngle);
      const c = new THREE.Color().setHSL(0.52 + t * 0.35, 0.95, 0.62);
      list.push({
        idx: i,
        pos: new THREE.Vector3(x, y, z),
        color: c,
        phase: rand() * Math.PI * 2,
      });
    }

    // Connect nearby quantum foam strings with shimmering flux filaments
    for (let i = 0; i < STRING_COUNT - 1; i++) {
      if (list[i].pos.distanceTo(list[i + 1].pos) < 5.5) {
        fluxPts.push(list[i].pos, list[i + 1].pos);
      }
      if (i + 7 < STRING_COUNT && list[i].pos.distanceTo(list[i + 7].pos) < 6.0) {
        fluxPts.push(list[i].pos, list[i + 7].pos);
      }
    }

    return { nodes: list, fluxGeo: new THREE.BufferGeometry().setFromPoints(fluxPts) };
  }, [seedVal]);

  const geo = useMemo(() => new THREE.OctahedronGeometry(0.13, 0), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.15,
        metalness: 0.35,
        emissive: new THREE.Color("#180c30"),
        emissiveIntensity: 0.75,
        toneMapped: false,
      }),
    []
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (!meshRef.current) return;
    nodes.forEach((n, i) => {
      dummy.position.copy(n.pos);
      const isSelected = i === activeStringId;
      dummy.scale.setScalar(isSelected ? 2.1 : 1.0);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
      meshRef.current.setColorAt(i, isSelected ? new THREE.Color("#ffd166") : n.color);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [nodes, activeStringId, dummy]);

  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      fluxGeo.dispose();
    },
    [geo, mat, fluxGeo]
  );

  const prevHoverRef = useRef(null);
  useEffect(() => {
    if (!meshRef.current || !meshRef.current.instanceColor) {
      prevHoverRef.current = hoveredIdx;
      return;
    }
    const prev = prevHoverRef.current;
    if (prev !== null && prev !== hoveredIdx && nodes[prev]) {
      meshRef.current.setColorAt(
        prev,
        prev === activeStringId ? new THREE.Color("#ffd166") : nodes[prev].color
      );
    }
    if (hoveredIdx !== null && nodes[hoveredIdx]) {
      meshRef.current.setColorAt(hoveredIdx, new THREE.Color("#ffffff"));
    }
    prevHoverRef.current = hoveredIdx;
    meshRef.current.instanceColor.needsUpdate = true;
  }, [hoveredIdx, nodes, activeStringId]);

  useFrame((_, delta) => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && groupRef.current) {
      groupRef.current.rotation.y -= delta * 0.04;
    }
    if (!meshRef.current) return;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(meshRef.current);
    const idx = hits.length > 0 ? hits[0].instanceId : null;
    if (idx !== hoveredIdx) {
      setHoveredIdx(idx);
      onStringHover?.(idx);
      document.body.style.cursor = idx !== null ? "pointer" : "default";
    }
  });

  const hovered = hoveredIdx !== null ? nodes[hoveredIdx] : null;

  return (
    <group ref={groupRef}>
      <instancedMesh
        ref={meshRef}
        args={[geo, mat, STRING_COUNT]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId != null) onStringSelect?.(e.instanceId);
        }}
      />
      <lineSegments geometry={fluxGeo}>
        <lineBasicMaterial
          color="#ff61d8"
          transparent
          opacity={0.14}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </lineSegments>

      {hovered && (
        <Html position={[hovered.pos.x, hovered.pos.y + 0.85, hovered.pos.z]} center style={{ pointerEvents: "none" }}>
          <div
            style={{
              background: "rgba(8, 6, 26, 0.94)",
              border: "1px solid rgba(255, 97, 216, 0.55)",
              borderRadius: 5,
              padding: "4px 10px",
              fontFamily: '"Roboto Mono", monospace',
              whiteSpace: "nowrap",
              boxShadow: "0 0 18px rgba(255, 97, 216, 0.32)",
            }}
          >
            <div style={{ color: "#ff61d8", fontSize: "0.64rem", fontWeight: 600 }}>
              Key String #{hovered.idx.toLocaleString()}
            </div>
            <div style={{ color: "#b6f7ff", fontSize: "0.48rem", opacity: 0.85 }}>
              Click to focus this 256-bit Bitcoin key
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}

export default function QuarkView({ onStringHover, inspectedBit = null }) {
  const params = useParams();
  const navigate = useNavigate();
  const controlsRef = useRef();
  const {
    galaxyId,
    starId,
    planetId,
    regionId,
    sectorId,
    areaId,
    groundId,
    grainId,
    moleculeId,
    atomId,
    quarkId,
    stringId,
  } = params;

  const [hoveredString, setHoveredString] = useState(null);
  const activeStringNum = parseInt(stringId ?? "0", 10) || 0;
  const displayedStringId = hoveredString !== null ? hoveredString : activeStringNum;

  const activeHexKey = useMemo(
    () =>
      computeHexKey(
        galaxyId,
        starId,
        planetId,
        regionId,
        sectorId,
        areaId,
        groundId,
        grainId,
        moleculeId,
        atomId,
        quarkId,
        displayedStringId
      ),
    [
      galaxyId,
      starId,
      planetId,
      regionId,
      sectorId,
      areaId,
      groundId,
      grainId,
      moleculeId,
      atomId,
      quarkId,
      displayedStringId,
    ]
  );

  const baseQuarkPath = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${regionId}/sector/${sectorId}/area/${areaId}/ground/${groundId}/grain/${grainId}/molecule/${moleculeId}/atom/${atomId}/quark/${quarkId}`;
  const seedStr = `${galaxyId}:${starId}:${planetId}:r${regionId}:s${sectorId}:a${areaId}:g${groundId}:gr${grainId}:m${moleculeId}:a${atomId}:q${quarkId}`;
  const seedVal = useMemo(() => hashString(seedStr), [seedStr]);

  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  const handleStringHover = useCallback(
    (idx) => {
      setHoveredString(idx);
      onStringHover?.(idx);
    },
    [onStringHover]
  );

  const handleStringSelect = useCallback(
    (idx) => {
      navigate(`${baseQuarkPath}/string/${idx}`);
    },
    [navigate, baseQuarkPath]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        minDistance={4.5}
        maxDistance={38}
        target={[0, 0, 0]}
        enableZoom
        enablePan
        enableRotate
        enableDamping
        dampingFactor={0.06}
      />
      <CameraArrival
        position={[0, 5.5, 16.5]}
        startOffset={[0, 8, 15]}
        target={[0, 0, 0]}
        controlsRef={controlsRef}
        resetKey="quark"
      />

      <color attach="background" args={["#03010a"]} />
      <fog attach="fog" args={["#03010a", 26, 70]} />

      <ambientLight intensity={0.28} color="#a088ff" />
      <pointLight position={[0, 0, 0]} intensity={3.0} color="#ff61d8" distance={30} />
      <pointLight position={[12, 8, 12]} intensity={1.4} color="#4df4ff" distance={45} />
      <pointLight position={[-10, -8, -10]} intensity={1.0} color="#ffd166" distance={40} />

      <BitcoinKeySingularity hexKey={activeHexKey} inspectedBit={inspectedBit} />
      <SiblingKeyField
        seedVal={seedVal}
        activeStringId={activeStringNum}
        onStringHover={handleStringHover}
        onStringSelect={handleStringSelect}
      />
    </>
  );
}
