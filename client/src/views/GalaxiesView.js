import React, { useEffect, useRef, useState } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import { Galaxy } from "../components/3d/Galaxy";
import SceneCallout from "../components/3d/SceneCallout";
import { CAMERA } from "../config/renderConfig";
import { buildHierarchyPath, STARS_PER_GALAXY } from "../utils/keyspaceHierarchy";
import { useNavigate } from "../utils/router";
import { DRAG_CLICK_THRESHOLD_PX } from "../utils/sceneInteraction";

const starIdOf = (star) => star.starId ?? star.index % Number(STARS_PER_GALAXY);

export default function GalaxiesView({
  galaxyIndex = 0,
  interactive = true,
  onChildHover,
}) {
  const index = Number.isFinite(galaxyIndex) ? galaxyIndex : 0;
  const galaxyInstanceRef = useRef(null);
  const calloutAnchorRef = useRef(null);
  const hoveredStarRef = useRef(null);
  const { camera, gl, events } = useThree();
  const navigate = useNavigate();
  const [galaxyObject, setGalaxyObject] = useState(null);
  const [hoveredStar, setHoveredStar] = useState(null);

  hoveredStarRef.current = interactive ? hoveredStar : null;

  // Build on mount and whenever galaxyIndex changes, cleaning up GPU buffers on change/unmount
  useEffect(() => {
    setHoveredStar(null);
    const instance = new Galaxy(index);
    galaxyInstanceRef.current = instance;

    if (camera) {
      camera.up.set(...CAMERA.up);
      camera.position.set(...CAMERA.position);
      if (CAMERA.fov) camera.fov = CAMERA.fov;
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      instance.update(0, camera);
    }

    setGalaxyObject(instance.toThreeObject());

    return () => {
      instance.cleanup();
      if (galaxyInstanceRef.current === instance) {
        galaxyInstanceRef.current = null;
      }
    };
  }, [index, camera]);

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

    // A cancelled gesture is neither a drag nor a click: drop the pointer-down record
    // so a later click without a fresh pointerdown is ignored.
    const handlePointerCancel = () => {
      isPointerDown = false;
      pointerDownPos = null;
    };

    const handleMouseMove = (event) => {
      if (!interactive || isPointerDown || !galaxyInstanceRef.current) return;
      const now = performance.now();
      if (now - lastMoveTime < 55) return;
      lastMoveTime = now;
      galaxyInstanceRef.current.handleMouseMove(event, camera, canvas);
    };

    const handleClick = (event) => {
      if (!interactive || !galaxyInstanceRef.current || !pointerDownPos) return;
      const dist = Math.hypot(
        event.clientX - pointerDownPos.x,
        event.clientY - pointerDownPos.y
      );
      if (dist > DRAG_CLICK_THRESHOLD_PX) return;
      galaxyInstanceRef.current.handleClick(event, camera, canvas);
    };

    const handlePointerLeave = () => {
      if (isPointerDown) return;
      galaxyInstanceRef.current?.clearHover();
      canvas.style.cursor = "default";
    };

    targetEl.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    targetEl.addEventListener("mousemove", handleMouseMove);
    targetEl.addEventListener("click", handleClick);
    targetEl.addEventListener("pointerleave", handlePointerLeave);
    return () => {
      targetEl.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      targetEl.removeEventListener("mousemove", handleMouseMove);
      targetEl.removeEventListener("click", handleClick);
      targetEl.removeEventListener("pointerleave", handlePointerLeave);
      canvas.style.cursor = "default";
    };
  }, [camera, galaxyObject, gl, events, interactive]);

  useEffect(() => {
    if (interactive) return;
    setHoveredStar(null);
    galaxyInstanceRef.current?.clearHover();
    gl.domElement.style.cursor = "default";
  }, [interactive, gl]);

  // Wire up star hover and star click navigation callbacks
  useEffect(() => {
    if (!galaxyInstanceRef.current || !galaxyObject) return;

    galaxyInstanceRef.current.onStarHover = (star) => {
      setHoveredStar((prev) => (prev?.index === star?.index ? prev : star));
      onChildHover?.(star ? starIdOf(star) : null);
    };
    galaxyInstanceRef.current.onStarClick = (star) => {
      if (star) {
        navigate(buildHierarchyPath("star", { galaxyId: index, starId: starIdOf(star) }));
      }
    };

    return () => {
      if (galaxyInstanceRef.current) {
        galaxyInstanceRef.current.onStarHover = null;
        galaxyInstanceRef.current.onStarClick = null;
      }
    };
  }, [galaxyObject, onChildHover, index, navigate]);

  // Live 60fps animation: gentle galactic rotation, swirling accretion disk, star twinkle & raymarched bulge
  useFrame((state, delta) => {
    const instance = galaxyInstanceRef.current;
    if (!instance) return;
    instance.update(delta, state.camera);
    const activeStar = hoveredStarRef.current;
    if (activeStar && calloutAnchorRef.current && instance.stars) {
      instance.rootGroup.updateMatrixWorld();
      calloutAnchorRef.current.position
        .copy(activeStar.localPosition)
        .applyMatrix4(instance.stars.matrixWorld);
    }
  });

  if (!galaxyObject) return null;
  const activeStar = interactive ? hoveredStar : null;
  return (
    <>
      <primitive object={galaxyObject} />
      {activeStar && (
        <group
          ref={calloutAnchorRef}
          position={[activeStar.position.x, activeStar.position.y, activeStar.position.z]}
        >
          <SceneCallout
            position={[0, 0, 0]}
            placement="above"
            title={`Star #${activeStar.starId}`}
            subtitle={`${activeStar.temperature.toLocaleString("en-US")} K · ${activeStar.mass} M☉ · ~10⁶² keys`}
            action="Click to enter"
            accent={activeStar.colorHex}
          />
        </group>
      )}
    </>
  );
}
