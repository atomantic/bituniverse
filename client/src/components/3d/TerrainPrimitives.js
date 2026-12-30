import React, { useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "../../utils/threeHost";
import SceneCallout from "./SceneCallout";
import {
  CylinderGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
} from "./ThreeElements";
import { liquidSurfaceVertexShader, liquidSurfaceFragmentShader } from "../../shaders/CosmicShaders";
import { isDragEvent, useHoverPick } from "../../utils/sceneInteraction";
import { motionTime } from "../../utils/sceneKit";

export function createPaletteSampler(palette, stops) {
  const colors = palette.map((value) => new THREE.Color(value));
  const scratch = new THREE.Color();
  const last = colors.length - 1;

  return (t, outColor = scratch) => {
    if (last === 0) return outColor.copy(colors[0]);

    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    if (stops) {
      let index = 0;
      while (index < last - 1 && clamped >= stops[index + 1]) index++;
      const fraction = (clamped - stops[index]) / (stops[index + 1] - stops[index]);
      return outColor.lerpColors(colors[index], colors[index + 1], fraction);
    }

    const scaled = clamped * last;
    const index = Math.min(last - 1, Math.floor(scaled));
    return outColor.lerpColors(colors[index], colors[index + 1], scaled - index);
  };
}

// colorAt(x, y, z, outColor) returns a color and can write into the reusable outColor.
export function buildTerrainSlabGeometry({ width, depth, segX, segZ, heightAt, colorAt }) {
  const geometry = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = colorAt ? new Float32Array(positions.count * 3) : null;
  const outColor = colorAt ? new THREE.Color() : null;

  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const y = heightAt(x, z);
    positions.setY(i, y);

    if (colorAt) {
      const color = colorAt(x, y, z, outColor);
      colors[i * 3] = THREE.MathUtils.clamp(color.r, 0, 1);
      colors[i * 3 + 1] = THREE.MathUtils.clamp(color.g, 0, 1);
      colors[i * 3 + 2] = THREE.MathUtils.clamp(color.b, 0, 1);
    }
  }

  if (colors) geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function LiquidSurface({ width, depth, segX, segZ, y, theme, waveAmp, shallowLerp, opacity }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: liquidSurfaceVertexShader,
        fragmentShader: liquidSurfaceFragmentShader,
        uniforms: {
          deepColor: { value: new THREE.Color(theme.waterColor).multiplyScalar(0.55) },
          shallowColor: {
            value: new THREE.Color(theme.waterColor).lerp(new THREE.Color(theme.accent), shallowLerp),
          },
          emissiveColor: { value: new THREE.Color(theme.waterEmissive) },
          emissiveStrength: { value: theme.waterEmissiveIntensity },
          time: { value: 0 },
          waveAmp: { value: waveAmp },
          opacity: { value: opacity },
        },
        transparent: true,
      }),
    [theme, waveAmp, shallowLerp, opacity]
  );

  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ clock }) => {
    material.uniforms.time.value = motionTime(clock);
  });

  return (
    <Mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} material={material}>
      <PlaneGeometry args={[width, depth, segX, segZ]} />
    </Mesh>
  );
}

function SurveyBeacon() {
  const ref = useRef();

  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.position.y = 1.15 + Math.sin(motionTime(clock) * 4) * 0.14;
    }
  });

  return (
    <Mesh ref={ref} rotation={[Math.PI / 2, 0, 0]} position={[0, 1.15, 0]}>
      <RingGeometry args={[0.35, 0.48, 24]} />
      <MeshBasicMaterial
        color="#7df7ff"
        transparent
        opacity={0.85}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </Mesh>
  );
}

// Optional cells carry view-specific callout data in indexOrder.
export function TerrainSurveyGrid({
  slabW,
  slabD,
  cols,
  rows,
  hitSegX,
  hitSegZ,
  minY,
  heightAt,
  cells,
  indexOrder,
  seedVal,
  theme,
  interactive = true,
  onChildHover,
  onCellClick,
  gridLift,
  gridClearance,
  hitClearance,
  padScale,
  padOpacity,
  pillar,
  showBeacon = false,
  calloutY,
  formatCallout,
}) {
  const hitMeshRef = useRef();
  const cellW = slabW / cols;
  const cellD = slabD / rows;

  const gridGeo = useMemo(() => {
    const points = [];
    const addPoint = (x, z) => {
      points.push(x, Math.max(minY + gridClearance, heightAt(x, z) + gridLift), z);
    };

    for (let r = 0; r <= rows; r++) {
      const z = r * cellD - slabD / 2;
      for (let c = 0; c < cols; c++) {
        addPoint(c * cellW - slabW / 2, z);
        addPoint((c + 1) * cellW - slabW / 2, z);
      }
    }
    for (let c = 0; c <= cols; c++) {
      const x = c * cellW - slabW / 2;
      for (let r = 0; r < rows; r++) {
        addPoint(x, r * cellD - slabD / 2);
        addPoint(x, (r + 1) * cellD - slabD / 2);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return geometry;
  }, [slabW, slabD, cols, rows, cellW, cellD, minY, gridClearance, gridLift, heightAt]);

  const hitGeo = useMemo(
    () =>
      buildTerrainSlabGeometry({
        width: slabW,
        depth: slabD,
        segX: hitSegX,
        segZ: hitSegZ,
        heightAt: (x, z) => Math.max(minY + hitClearance, heightAt(x, z) + 0.06),
      }),
    [slabW, slabD, hitSegX, hitSegZ, minY, hitClearance, heightAt]
  );

  useEffect(() => () => gridGeo.dispose(), [gridGeo]);
  useEffect(() => () => hitGeo.dispose(), [hitGeo]);

  const pointToIdx = useCallback(
    (point) => {
      const col = Math.floor(((point.x + slabW / 2) / slabW) * cols);
      const row = Math.floor(((point.z + slabD / 2) / slabD) * rows);
      if (col < 0 || col >= cols || row < 0 || row >= rows) return null;
      return indexOrder === "row-major" ? row * cols + col : col * rows + row;
    },
    [slabW, slabD, cols, rows, indexOrder]
  );

  const hoveredIdx = useHoverPick(hitMeshRef, {
    extractHit: (hit) => pointToIdx(hit.point),
    onHover: onChildHover,
    dynamic: false,
    resetKey: seedVal,
    enabled: interactive,
  });

  let hoverPosition;
  let callout;
  if (hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < cols * rows) {
    const col = indexOrder === "row-major" ? hoveredIdx % cols : Math.floor(hoveredIdx / rows);
    const row = indexOrder === "row-major" ? Math.floor(hoveredIdx / cols) : hoveredIdx % rows;
    const x = (col + 0.5) * cellW - slabW / 2;
    const z = (row + 0.5) * cellD - slabD / 2;
    const rawY = heightAt(x, z);
    hoverPosition = [x, Math.max(minY + gridClearance, rawY + 0.08) + 0.06, z];
    callout = formatCallout({ idx: hoveredIdx, rawY, cell: cells?.[hoveredIdx] });
  }

  return (
    <Group>
      <LineSegments geometry={gridGeo}>
        <LineBasicMaterial color={theme.accent} transparent opacity={0.14} />
      </LineSegments>

      <Mesh
        ref={hitMeshRef}
        geometry={hitGeo}
        onClick={(event) => {
          if (!interactive || isDragEvent(event)) return;
          event.stopPropagation();
          const idx = pointToIdx(event.point);
          if (idx !== null) onCellClick?.(idx);
        }}
      >
        <MeshBasicMaterial transparent opacity={0} depthWrite={false} />
      </Mesh>

      {hoverPosition && (
        <Group position={hoverPosition}>
          <Mesh rotation={[-Math.PI / 2, 0, 0]}>
            <PlaneGeometry args={[cellW * padScale, cellD * padScale]} />
            <MeshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={padOpacity}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </Mesh>
          <Mesh position={[0, pillar.height / 2, 0]}>
            <CylinderGeometry
              args={[pillar.topRadius, pillar.bottomRadius, pillar.height, pillar.segments, 1, true]}
            />
            <MeshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={pillar.opacity}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </Mesh>
          {showBeacon && <SurveyBeacon />}
          <SceneCallout
            position={[0, calloutY, 0]}
            title={callout.title}
            subtitle={callout.subtitle}
            action="Click to enter"
          />
        </Group>
      )}
    </Group>
  );
}
