import React, { useEffect, useRef, useState, useCallback } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import { Galaxy } from "../components/3d/Galaxy";
import { CAMERA } from "../config/renderConfig";
import { TOTAL_GALAXIES, STARS_PER_GALAXY } from "../utils/keyspaceHierarchy";
import { useParams, useNavigate } from "../utils/router";

// Helper function to wrap galaxy index across the 1 trillion galaxies
function wrapGalaxyIndex(index) {
  const totalGalaxies = TOTAL_GALAXIES;
  return ((index % totalGalaxies) + totalGalaxies) % totalGalaxies;
}

function GalaxyWrapper({ galaxyIndex = 0, interactive = true, onStarHover, onGalaxyConfig }) {
  const galaxyInstanceRef = useRef(null);
  const { camera, gl, events } = useThree();
  const navigate = useNavigate();
  const [galaxyObject, setGalaxyObject] = useState(null);
  const previousIndexRef = useRef(null);

  const buildGalaxy = useCallback(
    (idx) => {
      if (galaxyInstanceRef.current) {
        galaxyInstanceRef.current.cleanup();
        galaxyInstanceRef.current = null;
      }

      const instance = new Galaxy(idx);
      galaxyInstanceRef.current = instance;
      onGalaxyConfig?.(instance.config);

      if (camera) {
        camera.up.set(...CAMERA.up);
        camera.position.set(...CAMERA.position);
        if (CAMERA.fov) camera.fov = CAMERA.fov;
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        instance.update(0, camera);
      }

      setGalaxyObject(instance.toThreeObject());
    },
    [camera, onGalaxyConfig]
  );

  // Build on mount and whenever galaxyIndex changes
  useEffect(() => {
    if (previousIndexRef.current === galaxyIndex) return;
    previousIndexRef.current = galaxyIndex;
    buildGalaxy(galaxyIndex);
  }, [galaxyIndex, buildGalaxy]);

  // Clean up GPU buffers on unmount
  useEffect(() => {
    return () => {
      if (galaxyInstanceRef.current) {
        galaxyInstanceRef.current.cleanup();
        galaxyInstanceRef.current = null;
      }
      previousIndexRef.current = null;
    };
  }, []);

  // Handle mouse move and click events on R3F's connected container
  // (OrbitControls captures pointers on events.connected, so click fires there rather than on <canvas>)
  useEffect(() => {
    if (!galaxyInstanceRef.current || !galaxyObject) return;

    const canvas = gl.domElement;
    const targetEl = events?.connected || canvas;
    let pointerDownPos = null;
    let isPointerDown = false;
    let lastMoveTime = 0;

    const handlePointerDown = (event) => {
      if (event.button !== 0) return;
      isPointerDown = true;
      pointerDownPos = { x: event.clientX, y: event.clientY };
    };

    const handlePointerUp = () => {
      isPointerDown = false;
    };

    const handleMouseMove = (event) => {
      if (isPointerDown || !galaxyInstanceRef.current) return;
      const now = performance.now();
      if (now - lastMoveTime < 55) return;
      lastMoveTime = now;
      galaxyInstanceRef.current.handleMouseMove(event, camera, canvas);
    };

    const handleClick = (event) => {
      if (!galaxyInstanceRef.current) return;
      if (pointerDownPos) {
        const dist = Math.hypot(
          event.clientX - pointerDownPos.x,
          event.clientY - pointerDownPos.y
        );
        if (dist > 6) return;
      }
      galaxyInstanceRef.current.handleClick(event, camera, canvas);
    };

    const handlePointerLeave = () => {
      galaxyInstanceRef.current?.clearHover();
      canvas.style.cursor = "default";
    };

    targetEl.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    targetEl.addEventListener("mousemove", handleMouseMove);
    targetEl.addEventListener("click", handleClick);
    canvas.addEventListener("pointerleave", handlePointerLeave);
    return () => {
      targetEl.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      targetEl.removeEventListener("mousemove", handleMouseMove);
      targetEl.removeEventListener("click", handleClick);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      canvas.style.cursor = "default";
    };
  }, [camera, galaxyObject, gl, events]);

  useEffect(() => {
    if (interactive) return;
    galaxyInstanceRef.current?.clearHover();
    gl.domElement.style.cursor = "default";
  }, [interactive, gl]);

  // Wire up star hover and star click navigation callbacks
  useEffect(() => {
    if (!galaxyInstanceRef.current || !galaxyObject) return;

    galaxyInstanceRef.current.onStarHover = onStarHover;
    galaxyInstanceRef.current.onStarClick = (star) => {
      if (star) {
        navigate(`/galaxy/${galaxyIndex}/star/${star.index % Number(STARS_PER_GALAXY)}`);
      }
    };

    return () => {
      if (galaxyInstanceRef.current) {
        galaxyInstanceRef.current.onStarHover = null;
        galaxyInstanceRef.current.onStarClick = null;
      }
    };
  }, [galaxyObject, onStarHover, galaxyIndex, navigate]);

  // Live 60fps animation: gentle galactic rotation, swirling accretion disk, star twinkle & raymarched bulge
  useFrame((state, delta) => {
    if (galaxyInstanceRef.current) {
      galaxyInstanceRef.current.update(delta, state.camera);
    }
  });

  if (!galaxyObject) return null;
  return <primitive object={galaxyObject} />;
}

export default function GalaxiesView({
  galaxyIndex: propGalaxyIndex,
  interactive = true,
  onStarHover,
  onGalaxyConfig,
}) {
  const { galaxyId } = useParams();
  const galaxyIndex = galaxyId !== undefined ? galaxyId : propGalaxyIndex;
  const numericIndex = Number(galaxyIndex);
  const wrappedIndex = wrapGalaxyIndex(numericIndex);
  const initialIndex = isNaN(numericIndex) ? 0 : wrappedIndex;

  return (
    <GalaxyWrapper
      galaxyIndex={initialIndex}
      interactive={interactive}
      onStarHover={onStarHover}
      onGalaxyConfig={onGalaxyConfig}
    />
  );
}
