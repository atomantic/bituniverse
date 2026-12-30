import React, { useRef, useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame } from "../../utils/threeHost";
import { hashString } from "../../config/planetTypes";
import { Group, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry } from "./ThreeElements";
import { isDragEvent } from "../../utils/sceneInteraction";
import {
  planetSurfaceVertexShader,
  planetSurfaceFragmentShader,
  planetCloudVertexShader,
  planetCloudFragmentShader,
  planetAtmosphereVertexShader,
  planetAtmosphereFragmentShader,
  planetRingVertexShader,
  planetRingFragmentShader,
} from "../../shaders/CosmicShaders";
import { motionDelta, motionTime } from "../../utils/sceneKit";

export default function ProceduralPlanet({
  radius = 1,
  seed = 0,
  color = "#D8C3A5",
  type = 2,
  planetTypeConfig,
  position = [0, 0, 0],
  lightPos = [-40, 22, 34],
  hasAtmosphere = true,
  atmosphereOpacity = 0.25,
  atmosphereColor,
  rotationSpeed = 0.2,
  detail = 48,
  onHover,
  onUnhover,
  onClick,
  isHovered = false,
  showClouds = true,
}) {
  const groupRef = useRef();
  const meshRef = useRef();
  const cloudRef = useRef();
  const worldCenterRef = useRef(new THREE.Vector3());

  const typeConfig = planetTypeConfig ?? null;
  const typeId = type;
  const palette = typeConfig?.colorPalette;
  const hasRings = typeConfig?.hasRings ?? false;
  const resolvedAtmosphereColor =
    atmosphereColor ?? typeConfig?.atmosphereColor ?? "#A9C4B5";
  const seedVal = useMemo(
    () => (typeof seed === "number" ? seed : hashString(String(seed || "")) % 100000),
    [seed]
  );

  // Determine whether this planet type gets a cloud layer
  const hasCloudLayer =
    showClouds && hasAtmosphere && [3, 4, 5, 6, 8].includes(typeId);
  const cloudCoverage = typeId === 8 ? 0.65 : typeId === 5 ? 0.55 : typeId === 6 ? 0.48 : 0.32;
  const cloudTint = useMemo(() => {
    if (typeId === 8) return new THREE.Color("#c8f560");
    if (typeId === 3) return new THREE.Color("#f0d3a8");
    return new THREE.Color("#eef6ff");
  }, [typeId]);

  const lightVec = useMemo(
    () => new THREE.Vector3(lightPos[0], lightPos[1], lightPos[2]),
    [lightPos]
  );

    const planetMaterial = useMemo(() => {
      const baseCol = new THREE.Color(color);
      const cLow = palette?.low ? palette.low.clone() : baseCol.clone().multiplyScalar(0.55);
      const cMid = palette?.mid ? palette.mid.clone() : baseCol.clone();
      const cHigh = palette?.high ? palette.high.clone() : baseCol.clone().lerp(new THREE.Color("#ffffff"), 0.4);
      const atmoCol = new THREE.Color(resolvedAtmosphereColor);

      return new THREE.ShaderMaterial({
        vertexShader: planetSurfaceVertexShader,
        fragmentShader: planetSurfaceFragmentShader,
        uniforms: {
          colorLow: { value: cLow },
          colorMid: { value: cMid },
          colorHigh: { value: cHigh },
          atmosphereColor: { value: atmoCol },
          lightPos: { value: lightVec.clone() },
          planetType: { value: typeId },
          seed: { value: seedVal },
          time: { value: 0 },
          hoverBoost: { value: 0 },
        },
      });
    }, [color, palette, resolvedAtmosphereColor, lightVec, typeId, seedVal]);

    const cloudMaterial = useMemo(() => {
      if (!hasCloudLayer) return null;
      return new THREE.ShaderMaterial({
        vertexShader: planetCloudVertexShader,
        fragmentShader: planetCloudFragmentShader,
        uniforms: {
          cloudColor: { value: cloudTint },
          lightPos: { value: lightVec.clone() },
          time: { value: 0 },
          seed: { value: seedVal + 137 },
          coverage: { value: cloudCoverage },
        },
        transparent: true,
        depthWrite: false,
      });
    }, [hasCloudLayer, cloudTint, lightVec, seedVal, cloudCoverage]);

    const atmosphereMaterial = useMemo(() => {
      if (!hasAtmosphere) return null;
      const intensity = Math.max(0.55, (atmosphereOpacity || 0.25) * 3.4);
      return new THREE.ShaderMaterial({
        vertexShader: planetAtmosphereVertexShader,
        fragmentShader: planetAtmosphereFragmentShader,
        uniforms: {
          atmosphereColor: { value: new THREE.Color(resolvedAtmosphereColor) },
          lightPos: { value: lightVec.clone() },
          intensity: { value: intensity },
        },
        transparent: true,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    }, [hasAtmosphere, resolvedAtmosphereColor, lightVec, atmosphereOpacity]);

    const innerRingR = radius * 1.38;
    const outerRingR = radius * 2.35;

    const ringMaterial = useMemo(() => {
      if (!hasRings) return null;
      const innerCol = palette?.high ? palette.high.clone() : new THREE.Color(color);
      const outerCol = palette?.mid
        ? palette.mid.clone().lerp(new THREE.Color(resolvedAtmosphereColor), 0.35)
        : new THREE.Color(resolvedAtmosphereColor);
      return new THREE.ShaderMaterial({
        vertexShader: planetRingVertexShader,
        fragmentShader: planetRingFragmentShader,
        uniforms: {
          ringColorInner: { value: innerCol },
          ringColorOuter: { value: outerCol },
          planetCenter: { value: new THREE.Vector3(0, 0, 0) },
          lightPos: { value: lightVec.clone() },
          planetRadius: { value: radius },
          innerRadius: { value: innerRingR },
          outerRadius: { value: outerRingR },
          seed: { value: seedVal },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    }, [hasRings, palette, color, resolvedAtmosphereColor, lightVec, radius, innerRingR, outerRingR, seedVal]);

    // Dispose all custom materials cleanly
    useEffect(() => () => planetMaterial.dispose(), [planetMaterial]);
    useEffect(() => () => cloudMaterial?.dispose(), [cloudMaterial]);
    useEffect(() => () => atmosphereMaterial?.dispose(), [atmosphereMaterial]);
    useEffect(() => () => ringMaterial?.dispose(), [ringMaterial]);

    const axialTilt = useMemo(() => ((seedVal % 40) - 20) * (Math.PI / 180), [seedVal]);

    useFrame(({ clock }, delta) => {
      const t = motionTime(clock);
      const dt = motionDelta(Math.min(delta, 0.05));
      planetMaterial.uniforms.time.value = t;
      planetMaterial.uniforms.hoverBoost.value = THREE.MathUtils.lerp(
        planetMaterial.uniforms.hoverBoost.value,
        isHovered ? 1.0 : 0.0,
        0.15
      );
      if (cloudMaterial) {
        cloudMaterial.uniforms.time.value = t;
      }
      if (meshRef.current && rotationSpeed > 0) {
        meshRef.current.rotation.y += dt * 0.132 * rotationSpeed;
      }
      if (cloudRef.current && rotationSpeed > 0) {
        cloudRef.current.rotation.y += dt * 0.174 * rotationSpeed;
      }
      if (ringMaterial && groupRef.current) {
        groupRef.current.getWorldPosition(worldCenterRef.current);
        ringMaterial.uniforms.planetCenter.value.copy(worldCenterRef.current);
      }
    });

    return (
      <Group ref={groupRef} position={position} rotation={[0, 0, axialTilt]}>
        <Mesh
          ref={meshRef}
          material={planetMaterial}
          onPointerOver={(e) => {
            e.stopPropagation();
            onHover?.();
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            onUnhover?.();
          }}
          onClick={(e) => {
            if (isDragEvent(e)) return;
            e.stopPropagation();
            onClick?.();
          }}
        >
          <SphereGeometry args={[radius, detail, detail]} />
        </Mesh>

        {hasCloudLayer && cloudMaterial && (
          <Mesh ref={cloudRef} material={cloudMaterial}>
            <SphereGeometry args={[radius * 1.022, Math.max(24, Math.floor(detail * 0.75)), Math.max(24, Math.floor(detail * 0.75))]} />
          </Mesh>
        )}

        {hasAtmosphere && atmosphereMaterial && (
          <Mesh material={atmosphereMaterial}>
            <SphereGeometry args={[radius * 1.12, Math.max(24, Math.floor(detail * 0.75)), Math.max(24, Math.floor(detail * 0.75))]} />
          </Mesh>
        )}

        {hasRings && ringMaterial && (
          <Mesh material={ringMaterial} rotation={[Math.PI / 2, 0, 0]}>
            <RingGeometry args={[innerRingR, outerRingR, 96]} />
          </Mesh>
        )}

        {/* Subtle orbital selection halo when hovered in Solar System view */}
        {isHovered && (
          <Mesh rotation={[Math.PI / 2, 0, 0]}>
            <RingGeometry args={[radius * 1.24, radius * 1.32, 48]} />
            <MeshBasicMaterial
              color="#4df4ff"
              transparent
              opacity={0.75}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </Mesh>
        )}
      </Group>
    );
}
