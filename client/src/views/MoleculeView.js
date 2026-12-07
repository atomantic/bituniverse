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

// Matches VISIBLE_ATOMS = 500 in keyspaceHierarchy.js
const ATOM_COUNT = 500;

const ELEMENTS = [
  { symbol: "Si", name: "Silicon", z: 14, color: "#ffaa44", radius: 0.36 },
  { symbol: "O",  name: "Oxygen",  z: 8,  color: "#ff4866", radius: 0.28 },
  { symbol: "C",  name: "Carbon",  z: 6,  color: "#4df4ff", radius: 0.31 },
  { symbol: "N",  name: "Nitrogen",z: 7,  color: "#7b8cff", radius: 0.29 },
  { symbol: "H",  name: "Hydrogen",z: 1,  color: "#eaf6ff", radius: 0.19 },
  { symbol: "S",  name: "Sulfur",  z: 16, color: "#ffe047", radius: 0.35 },
];

// Build an authentic 3D helical-polymer & aromatic ring macromolecule with real covalent bonds
function buildMacromolecule(seedVal) {
  const rand = createSeededRandom(`mol:${seedVal}`);
  const atoms = [];
  const bonds = [];

  // 3 intertwined molecular ribbons + side-chain aromatic rings totaling 500 atoms
  const strands = 3;
  const backboneCount = 210;
  const backboneIndices = [];

  for (let i = 0; i < backboneCount; i++) {
    const s = i % strands;
    const step = Math.floor(i / strands);
    const t = step / (backboneCount / strands);
    const angle = t * Math.PI * 5.2 + (s * Math.PI * 2) / strands;
    const radius = 3.2 + Math.sin(t * Math.PI * 2 + s) * 1.45;
    const y = (t - 0.5) * 16.5;
    const x = Math.cos(angle) * radius + (rand() - 0.5) * 0.35;
    const z = Math.sin(angle) * radius + (rand() - 0.5) * 0.35;
    const el = ELEMENTS[i % 4];
    atoms.push({
      idx: atoms.length,
      pos: new THREE.Vector3(x, y, z),
      el,
      color: new THREE.Color(el.color),
      phase: rand() * Math.PI * 2,
    });
    backboneIndices.push(atoms.length - 1);
    if (step > 0) {
      const prevIdx = (step - 1) * strands + s;
      bonds.push([prevIdx, atoms.length - 1]);
    }
    // Cross-strand hydrogen/disulfide bridges
    if (step % 4 === 0 && s > 0) {
      const neighborIdx = step * strands + (s - 1);
      if (atoms[neighborIdx].pos.distanceTo(atoms[atoms.length - 1].pos) < 6.5) {
        bonds.push([neighborIdx, atoms.length - 1]);
      }
    }
  }

  // Attach branching 5/6-membered molecular rings and ligand clusters until we hit exactly 500 atoms
  let anchorCursor = 0;
  while (atoms.length < ATOM_COUNT) {
    const anchor = atoms[backboneIndices[anchorCursor % backboneIndices.length]];
    anchorCursor += 3;
    const outward = new THREE.Vector3(anchor.pos.x, (rand() - 0.5) * 1.2, anchor.pos.z).normalize();
    const perp = new THREE.Vector3(-outward.z, 0.35, outward.x).normalize();
    const ringSize = Math.min(6, ATOM_COUNT - atoms.length);
    let prev = anchor.idx;
    const firstRingIdx = atoms.length;

    for (let k = 0; k < ringSize; k++) {
      const a = (k / Math.max(ringSize, 3)) * Math.PI * 2;
      const dist = 1.35 + (k % 2) * 0.45;
      const offset = outward
        .clone()
        .multiplyScalar(1.1 + Math.cos(a) * dist * 0.75)
        .addScaledVector(perp, Math.sin(a) * dist * 0.85);
      offset.y += (rand() - 0.5) * 0.8;

      const elIdx = k === ringSize - 1 ? 4 : Math.floor(rand() * ELEMENTS.length);
      const el = ELEMENTS[elIdx];
      const idx = atoms.length;
      atoms.push({
        idx,
        pos: anchor.pos.clone().add(offset),
        el,
        color: new THREE.Color(el.color),
        phase: rand() * Math.PI * 2,
      });
      bonds.push([prev, idx]);
      prev = idx;
    }
    if (ringSize >= 5) {
      bonds.push([prev, firstRingIdx]);
    }
  }

  return { atoms, bonds };
}

// Translucent shimmering quantum electron density cloud around the molecule
function ElectronDensityShell() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: quantumFieldVertexShader,
        fragmentShader: quantumFieldFragmentShader,
        uniforms: {
          colorA: { value: new THREE.Color("#4df4ff") },
          colorB: { value: new THREE.Color("#ff61d8") },
          time: { value: 0 },
          pulseAmp: { value: 0.45 },
          opacity: { value: 0.16 },
        },
        transparent: true,
        side: THREE.DoubleSide,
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
    <mesh material={mat} scale={[0.78, 1.15, 0.78]}>
      <sphereGeometry args={[9.4, 48, 48]} />
    </mesh>
  );
}

function MolecularAssembly({ seedVal, onAtomHover, onAtomClick }) {
  const groupRef = useRef();
  const atomMeshRef = useRef();
  const bondMeshRef = useRef();
  const haloRef = useRef();
  const { raycaster, pointer, camera } = useThree();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const { atoms, bonds } = useMemo(() => buildMacromolecule(seedVal), [seedVal]);

  const atomGeo = useMemo(() => new THREE.SphereGeometry(1, 20, 20), []);
  const atomMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        roughness: 0.18,
        metalness: 0.28,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
      }),
    []
  );
  const bondGeo = useMemo(() => new THREE.CylinderGeometry(0.055, 0.055, 1, 8), []);
  const bondMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#8ceeff",
        emissive: "#226688",
        emissiveIntensity: 0.5,
        roughness: 0.25,
        metalness: 0.55,
      }),
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (atomMeshRef.current) {
      atoms.forEach((a, i) => {
        dummy.position.copy(a.pos);
        dummy.scale.setScalar(a.el.radius);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        atomMeshRef.current.setMatrixAt(i, dummy.matrix);
        atomMeshRef.current.setColorAt(i, a.color);
      });
      atomMeshRef.current.instanceMatrix.needsUpdate = true;
      if (atomMeshRef.current.instanceColor) atomMeshRef.current.instanceColor.needsUpdate = true;
    }

    if (bondMeshRef.current) {
      const up = new THREE.Vector3(0, 1, 0);
      const dir = new THREE.Vector3();
      const mid = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      bonds.forEach(([iA, iB], i) => {
        const pA = atoms[iA].pos;
        const pB = atoms[iB].pos;
        mid.addVectors(pA, pB).multiplyScalar(0.5);
        dir.subVectors(pB, pA);
        const len = dir.length();
        quat.setFromUnitVectors(up, dir.normalize());
        dummy.position.copy(mid);
        dummy.quaternion.copy(quat);
        dummy.scale.set(1, len, 1);
        dummy.updateMatrix();
        bondMeshRef.current.setMatrixAt(i, dummy.matrix);
      });
      bondMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [atoms, bonds]);

  useEffect(
    () => () => {
      atomGeo.dispose();
      atomMat.dispose();
      bondGeo.dispose();
      bondMat.dispose();
    },
    [atomGeo, atomMat, bondGeo, bondMat]
  );

  const prevHoverRef = useRef(null);
  useEffect(() => {
    if (!atomMeshRef.current || !atomMeshRef.current.instanceColor) {
      prevHoverRef.current = hoveredIdx;
      return;
    }
    const prev = prevHoverRef.current;
    if (prev !== null && prev !== hoveredIdx && atoms[prev]) {
      atomMeshRef.current.setColorAt(prev, atoms[prev].color);
    }
    if (hoveredIdx !== null && atoms[hoveredIdx]) {
      atomMeshRef.current.setColorAt(hoveredIdx, new THREE.Color("#ffffff"));
    }
    prevHoverRef.current = hoveredIdx;
    atomMeshRef.current.instanceColor.needsUpdate = true;
  }, [hoveredIdx, atoms]);

  useFrame(({ clock }, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.08;
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = clock.getElapsedTime() * 1.8;
    }
    if (!atomMeshRef.current) return;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(atomMeshRef.current);
    const idx = hits.length > 0 ? hits[0].instanceId : null;
    if (idx !== hoveredIdx) {
      setHoveredIdx(idx);
      onAtomHover?.(idx);
      document.body.style.cursor = idx !== null ? "pointer" : "default";
    }
  });

  const hovered = hoveredIdx !== null ? atoms[hoveredIdx] : null;

  return (
    <group ref={groupRef}>
      <instancedMesh
        ref={atomMeshRef}
        args={[atomGeo, atomMat, atoms.length]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId != null) onAtomClick?.(e.instanceId);
        }}
      />
      <instancedMesh ref={bondMeshRef} args={[bondGeo, bondMat, bonds.length]} />
      <ElectronDensityShell />

      {hovered && (
        <group position={hovered.pos}>
          <mesh ref={haloRef}>
            <torusGeometry args={[hovered.el.radius + 0.25, 0.035, 10, 32]} />
            <meshBasicMaterial color="#4df4ff" toneMapped={false} />
          </mesh>
          <Html position={[0, hovered.el.radius + 0.85, 0]} center style={{ pointerEvents: "none" }}>
            <div
              style={{
                background: "rgba(8, 6, 26, 0.92)",
                border: "1px solid rgba(77, 244, 255, 0.5)",
                borderRadius: 5,
                padding: "4px 10px",
                fontFamily: '"Roboto Mono", monospace',
                whiteSpace: "nowrap",
                boxShadow: "0 0 18px rgba(77, 244, 255, 0.3)",
              }}
            >
              <div style={{ color: "#4df4ff", fontSize: "0.66rem", fontWeight: 600 }}>
                Quark Cluster #{hovered.idx} · {hovered.el.name} ({hovered.el.symbol}-{hovered.el.z})
              </div>
              <div style={{ color: "#b6f7ff", fontSize: "0.48rem", opacity: 0.85 }}>
                ~10⁵ keys · Click to split into quarks
              </div>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

export default function MoleculeView({ onAtomHover }) {
  const { galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId } = useParams();
  const navigate = useNavigate();
  const controlsRef = useRef();

  const base = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${regionId}/sector/${sectorId}/area/${areaId}/ground/${groundId}/grain/${grainId}/molecule/${moleculeId}/atom/${atomId}`;
  const seedStr = `${galaxyId}:${starId}:${planetId}:r${regionId}:s${sectorId}:a${areaId}:g${groundId}:gr${grainId}:m${moleculeId}:a${atomId}`;
  const seedVal = useMemo(() => hashString(seedStr), [seedStr]);

  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  const handleAtomClick = useCallback(
    (idx) => {
      navigate(`${base}/quark/${idx}`);
    },
    [navigate, base]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        minDistance={5}
        maxDistance={38}
        target={[0, 0, 0]}
        enableZoom
        enablePan
        enableRotate
        enableDamping
        dampingFactor={0.06}
      />
      <CameraArrival
        position={[0, 5, 21]}
        startOffset={[0, 8, 16]}
        target={[0, 0, 0]}
        controlsRef={controlsRef}
        resetKey={seedStr}
      />

      <color attach="background" args={["#040412"]} />
      <fog attach="fog" args={["#040412", 28, 72]} />

      <ambientLight intensity={0.35} color="#8ab8ff" />
      <pointLight position={[0, 0, 0]} intensity={2.0} color="#4df4ff" distance={28} />
      <pointLight position={[12, 10, 12]} intensity={1.5} color="#ff61d8" distance={40} />
      <directionalLight position={[-8, 10, 10]} intensity={1.0} color="#ffffff" />

      <MolecularAssembly
        seedVal={seedVal}
        onAtomHover={onAtomHover}
        onAtomClick={handleAtomClick}
      />
    </>
  );
}
