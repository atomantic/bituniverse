import React, { useRef, useMemo, useState, useCallback, useEffect } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "../components/3d/ScenePrimitives";
import { useParams, useNavigate } from "react-router-dom";
import { hashString } from "../config/planetTypes";
import { CameraArrival } from "../utils/sceneKit";

// 9^3 = 729 crystal lattice sites (matches VISIBLE_MOLECULES in keyspaceHierarchy.js)
const GRID_DIM = 9;
const NODE_COUNT = GRID_DIM * GRID_DIM * GRID_DIM;
const SPACING = 2.25;

// Translucent outer quartz grain prism framing the crystalline lattice
function QuartzGrainShell() {
  const shellRef = useRef();
  const geo = useMemo(() => {
    const g = new THREE.OctahedronGeometry(15.5, 1);
    g.scale(1.12, 0.94, 1.05);
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame((_, delta) => {
    if (shellRef.current) {
      shellRef.current.rotation.y += delta * 0.035;
    }
  });

  return (
    <group ref={shellRef}>
      <mesh geometry={geo}>
        <meshPhysicalMaterial
          color="#4df4ff"
          transparent
          opacity={0.04}
          roughness={0.08}
          metalness={0.2}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[geo]} />
        <lineBasicMaterial color="#4df4ff" transparent opacity={0.14} />
      </lineSegments>
    </group>
  );
}

// Living 9x9x9 Bravais crystalline lattice with harmonic phonon vibrations & dual-species nodes
function CrystalLattice({ seedVal, onMoleculeHover, onMoleculeClick }) {
  const meshRef = useRef();
  const hoverCageRef = useRef();
  const { raycaster, pointer, camera } = useThree();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const { nodes, bondGeo } = useMemo(() => {
    const list = [];
    const offset = ((GRID_DIM - 1) * SPACING) / 2;
    const bondPts = [];

    const posAt = (x, y, z) => {
      // Slight tetrahedral quartz shear offset so it feels genuinely crystalline
      const shear = ((y % 2) * 0.35 - 0.175) * SPACING * 0.35;
      return new THREE.Vector3(
        x * SPACING - offset + shear,
        y * SPACING - offset,
        z * SPACING - offset + (((x + y) % 2) * 0.25 - 0.125)
      );
    };

    const grid = [];
    let idx = 0;
    const colSi = new THREE.Color("#ff8ae2");
    const colO = new THREE.Color("#4df4ff");
    const colCore = new THREE.Color("#ffd166");

    for (let x = 0; x < GRID_DIM; x++) {
      grid[x] = [];
      for (let y = 0; y < GRID_DIM; y++) {
        grid[x][y] = [];
        for (let z = 0; z < GRID_DIM; z++) {
          const p = posAt(x, y, z);
          const parity = (x + y + z) % 2;
          const distFromCenter = p.length() / (offset * 1.4);
          const isDopant = hashString(`${seedVal}:d:${idx}`) % 19 === 0;
          const baseColor = isDopant
            ? colCore.clone()
            : parity === 0
              ? colO.clone().lerp(new THREE.Color("#7bfffa"), 0.25 * (1 - distFromCenter))
              : colSi.clone().lerp(new THREE.Color("#9b5de5"), 0.35 * distFromCenter);
          const radius = isDopant ? 0.34 : parity === 0 ? 0.26 : 0.21;
          const species = isDopant ? "Trace Gold-Lattice Dopant" : parity === 0 ? "SiO₄ Silicate Tetrahedra" : "Bridging Oxygen Site";
          const node = { idx, x, y, z, p, baseColor, radius, species, phase: (x * 0.6 + y * 0.8 + z * 0.5) };
          grid[x][y][z] = node;
          list.push(node);
          idx++;
        }
      }
    }

    // Build nearest-neighbor crystalline bonds
    for (let x = 0; x < GRID_DIM; x++) {
      for (let y = 0; y < GRID_DIM; y++) {
        for (let z = 0; z < GRID_DIM; z++) {
          const a = grid[x][y][z].p;
          if (x < GRID_DIM - 1) bondPts.push(a, grid[x + 1][y][z].p);
          if (y < GRID_DIM - 1) bondPts.push(a, grid[x][y + 1][z].p);
          if (z < GRID_DIM - 1) bondPts.push(a, grid[x][y][z + 1].p);
          // Add tetrahedral diagonal bonds on alternating cells
          if ((x + y + z) % 2 === 0 && x < GRID_DIM - 1 && y < GRID_DIM - 1 && z < GRID_DIM - 1) {
            bondPts.push(a, grid[x + 1][y + 1][z + 1].p);
          }
        }
      }
    }

    const bGeo = new THREE.BufferGeometry().setFromPoints(bondPts);
    return { nodes: list, bondGeo: bGeo };
  }, [seedVal]);

  const nodeGeo = useMemo(() => new THREE.OctahedronGeometry(1, 1), []);
  const nodeMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        roughness: 0.16,
        metalness: 0.35,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        emissive: new THREE.Color("#10243d"),
        emissiveIntensity: 0.45,
      }),
    []
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (!meshRef.current) return;
    for (let i = 0; i < NODE_COUNT; i++) {
      const n = nodes[i];
      dummy.position.copy(n.p);
      dummy.scale.setScalar(n.radius);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
      meshRef.current.setColorAt(i, n.baseColor);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [nodes, dummy]);

  useEffect(
    () => () => {
      nodeGeo.dispose();
      nodeMat.dispose();
      bondGeo.dispose();
    },
    [nodeGeo, nodeMat, bondGeo]
  );

  const prevHoverRef = useRef(null);
  useEffect(() => {
    if (!meshRef.current || !meshRef.current.instanceColor) {
      prevHoverRef.current = hoveredIdx;
      return;
    }
    const prev = prevHoverRef.current;
    if (prev !== null && prev !== hoveredIdx && nodes[prev]) {
      meshRef.current.setColorAt(prev, nodes[prev].baseColor);
    }
    if (hoveredIdx !== null && nodes[hoveredIdx]) {
      meshRef.current.setColorAt(hoveredIdx, new THREE.Color("#ffffff"));
    }
    prevHoverRef.current = hoveredIdx;
    meshRef.current.instanceColor.needsUpdate = true;
  }, [hoveredIdx, nodes]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (meshRef.current) {
      // Subtle harmonic phonon vibration wave rippling through the crystal lattice
      for (let i = 0; i < NODE_COUNT; i++) {
        const n = nodes[i];
        const wave = Math.sin(t * 1.9 + n.phase) * 0.085;
        dummy.position.set(n.p.x, n.p.y + wave, n.p.z);
        const s = n.radius * (i === hoveredIdx ? 1.55 : 1.0 + wave * 0.45);
        dummy.scale.setScalar(s);
        dummy.rotation.set(t * 0.25 + n.phase, t * 0.35, 0);
        dummy.updateMatrix();
        meshRef.current.setMatrixAt(i, dummy.matrix);
      }
      meshRef.current.instanceMatrix.needsUpdate = true;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(meshRef.current);
      const idx = hits.length > 0 ? hits[0].instanceId : null;
      if (idx !== hoveredIdx) {
        setHoveredIdx(idx);
        onMoleculeHover?.(idx);
        document.body.style.cursor = idx !== null ? "pointer" : "default";
      }
    }
    if (hoverCageRef.current) {
      hoverCageRef.current.rotation.y = t * 1.2;
      hoverCageRef.current.rotation.x = t * 0.7;
    }
  });

  const hovered = hoveredIdx !== null ? nodes[hoveredIdx] : null;

  return (
    <group>
      <instancedMesh
        ref={meshRef}
        args={[nodeGeo, nodeMat, NODE_COUNT]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId != null) onMoleculeClick?.(e.instanceId);
        }}
      />
      <lineSegments geometry={bondGeo}>
        <lineBasicMaterial
          color="#4df4ff"
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </lineSegments>

      {hovered && (
        <group position={hovered.p}>
          <mesh ref={hoverCageRef}>
            <octahedronGeometry args={[0.72, 0]} />
            <meshBasicMaterial color="#4df4ff" wireframe transparent opacity={0.9} toneMapped={false} />
          </mesh>
          <Html position={[0, 1.15, 0]} center style={{ pointerEvents: "none" }}>
            <div
              style={{
                background: "rgba(8, 6, 26, 0.92)",
                border: "1px solid rgba(77, 244, 255, 0.5)",
                borderRadius: 5,
                padding: "4px 10px",
                fontFamily: '"Roboto Mono", monospace',
                whiteSpace: "nowrap",
                boxShadow: "0 0 18px rgba(77, 244, 255, 0.32)",
              }}
            >
              <div style={{ color: "#4df4ff", fontSize: "0.66rem", fontWeight: 600 }}>
                Atom Site #{hovered.idx} · {hovered.species}
              </div>
              <div style={{ color: "#b6f7ff", fontSize: "0.48rem", opacity: 0.85 }}>
                Lattice ({hovered.x}, {hovered.y}, {hovered.z}) · ~10¹² keys · Click to inspect atom
              </div>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

export default function GrainView({ onMoleculeHover }) {
  const { galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId } = useParams();
  const navigate = useNavigate();
  const controlsRef = useRef();

  const base = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${regionId}/sector/${sectorId}/area/${areaId}/ground/${groundId}/grain/${grainId}/molecule/${moleculeId}`;
  const seedStr = `${galaxyId}:${starId}:${planetId}:r${regionId}:s${sectorId}:a${areaId}:g${groundId}:gr${grainId}:m${moleculeId}`;
  const seedVal = useMemo(() => hashString(seedStr), [seedStr]);

  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  const handleMoleculeClick = useCallback(
    (idx) => {
      navigate(`${base}/atom/${idx}`);
    },
    [navigate, base]
  );

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        minDistance={5}
        maxDistance={48}
        target={[0, 0, 0]}
        enableZoom
        enablePan
        enableRotate
        enableDamping
        dampingFactor={0.06}
      />
      <CameraArrival
        position={[15, 11, 21]}
        startOffset={[10, 8, 16]}
        target={[0, 0, 0]}
        controlsRef={controlsRef}
        resetKey={seedStr}
      />

      <color attach="background" args={["#040614"]} />
      <fog attach="fog" args={["#040614", 35, 90]} />

      <ambientLight intensity={0.35} color="#7aa8ff" />
      <pointLight position={[0, 0, 0]} intensity={2.2} color="#4df4ff" distance={34} />
      <pointLight position={[14, 14, 14]} intensity={1.4} color="#ff61d8" distance={45} />
      <directionalLight position={[-10, 12, 10]} intensity={1.1} color="#e6f7ff" />

      <QuartzGrainShell />
      <CrystalLattice
        seedVal={seedVal}
        onMoleculeHover={onMoleculeHover}
        onMoleculeClick={handleMoleculeClick}
      />
    </>
  );
}
