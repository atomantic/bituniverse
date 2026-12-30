import React, { useEffect, useState, useRef, useMemo, useCallback, useLayoutEffect } from "react";
import { Canvas, parkPointer, useFrame, useSceneEnvironment, useThree } from "./utils/threeHost";
import * as THREE from "three";
import BloomComposer from "./components/3d/BloomComposer";
import { OrbitControls, Stars } from "./components/3d/ScenePrimitives";
import { AmbientLight, PointLight } from "./components/3d/ThreeElements";
import GalaxiesView from "./views/GalaxiesView";
import SolarSystemView from "./views/SolarSystemView";
import PlanetView from "./views/PlanetView";
import RegionView from "./views/RegionView";
import TerrainTileView from "./views/TerrainTileView";
import GrainView from "./views/GrainView";
import MoleculeView from "./views/MoleculeView";
import AtomView from "./views/AtomView";
import QuarkView from "./views/QuarkView";
import KeyView from "./views/KeyView";
import KeyLookup from "./components/KeyLookup";
import ShareOverlay from "./components/ShareOverlay";
import NavigationHistory from "./components/NavigationHistory";
import BruteForceCalculator from "./components/BruteForceCalculator";
import AutoExplore from "./components/AutoExplore";
import Bookmarks from "./components/Bookmarks";
import ScaleComparison from "./components/ScaleComparison";
import ControlsOverlay from "./components/ControlsOverlay";
import CanvasErrorBoundary, { WebGLAlert } from "./components/CanvasErrorBoundary";
import Explorer, { Tools, shortcuts } from "./components/Explorer";
import Inspector from "./components/Inspector";
import { TOUR_TARGET } from "./components/GuidedTour";
import { useParams, useNavigate, useLocation, usePopCount } from "./utils/router";
import { BLOOM_PARAMS, CAMERA, ORBIT_CONTROLS, FOG } from "./config/renderConfig";
import { generateGalaxyName } from "./utils/galaxyNames";
import { generatePlanetName } from "./utils/planetStats";
import {
  HIERARCHY_LEVELS as levels,
  HIERARCHY_BY_VIEW,
  resolveLocation,
  stepLocation,
  randomGalaxyId,
  keyToLocation,
} from "./utils/keyspaceHierarchy";
import {
  CAMERA_EVENT,
  RESET_CAMERA_EVENT,
  isCameraRotateCommand,
  prefersReducedMotion,
  rotateCameraAroundTarget,
} from "./utils/sceneKit";
import { describeLocationContext, generateSystemPlanets, planetSeed } from "./utils/solarSystemData";
import "./explorer.css";

export { CAMERA_EVENT };
export { default as Modal } from "./components/Modal";
export function formatDocumentTitle(title) {
  return title ? `${title} • BitUniverse` : "BitUniverse • Bitcoin Keyspace Explorer";
}
const ROTATE_BY_ARROW = {
  arrowleft: "left",
  arrowright: "right",
  arrowup: "up",
  arrowdown: "down",
};
export function getCameraRotateCommand(event) {
  if (!event || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return null;
  return ROTATE_BY_ARROW[event.key?.toLowerCase()] ?? null;
}
// Default galaxy framing is a little wider than the other views.
function defaultZoom(aspect, galaxy) {
  return Math.min(1, Math.max(0.36, aspect / (galaxy ? 1.21 : 0.97)));
}
function onCamera(command) {
  window.dispatchEvent(new CustomEvent(CAMERA_EVENT, { detail: command }));
}

// Mounted before SceneContent, so that a view's own useSceneEnvironment overrides it.
function BaseEnvironment() {
  useSceneEnvironment({ background: FOG.color, fog: [FOG.color, FOG.near, FOG.far] });
  return null;
}

function SceneContent({
  view,
  playing,
  playback,
  interactive = true,
  focusedPlanetId = null,
  onChildHover,
  onBitFlip,
  inspectedBit,
  onContextLostChange,
}) {
  const { camera, size, pointer, gl } = useThree();
  const controlsRef = useRef();
  const { galaxyId } = useParams();
  const flight = useRef(null);
  const cancelFlight = useCallback(() => {
    flight.current = null;
  }, []);
  const galaxy = view === "galaxy";

  useLayoutEffect(() => {
    const canvas = gl.domElement;
    const loseContext = (event) => {
      event.preventDefault();
      onContextLostChange(true);
    };
    const restoreContext = () => onContextLostChange(false);

    canvas.addEventListener("webglcontextlost", loseContext);
    canvas.addEventListener("webglcontextrestored", restoreContext);
    return () => {
      canvas.removeEventListener("webglcontextlost", loseContext);
      canvas.removeEventListener("webglcontextrestored", restoreContext);
    };
  }, [gl, onContextLostChange]);

  useLayoutEffect(() => {
    // A resting pointer must not pick something in a scene that just appeared beneath it.
    parkPointer(pointer);
  }, [pointer, view, playing]);

  useLayoutEffect(() => {
    const { width, height } = size;
    // Leave the bottom of the frame for the scale rail, even in portrait.
    const aspect = width / height;
    camera.setViewOffset(width, height, 0, height * (aspect < 0.9 ? 0.126 : 0.066), width, height);
    camera.zoom = defaultZoom(aspect, galaxy);
    camera.updateProjectionMatrix();
  }, [camera, size, view, galaxy]);

  // Starting a tour (or auto-explore) on the galaxy view begins from the default framing,
  // even when the visitor already sits on that galaxy after a preset or pan. `playback` keeps
  // its identity across Pause and Resume, so resuming keeps the visitor's own camera.
  useEffect(() => {
    if (!playback || !galaxy) return;
    flight.current = null;
    camera.position.set(...CAMERA.position);
    camera.zoom = defaultZoom(camera.aspect, true);
    camera.updateProjectionMatrix();
    const controls = controlsRef.current;
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    } else {
      camera.lookAt(0, 0, 0);
    }
  }, [playback, camera]);

  useEffect(() => {
    if (galaxy) {
      controlsRef.current?.target.set(0, 0, 0);
      controlsRef.current?.update?.();
    }
    const command = ({ detail }) => {
      flight.current = null;
      if (detail === "in" || detail === "out") {
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * (detail === "in" ? 1.28 : 1 / 1.28), 0.28, 5);
        camera.updateProjectionMatrix();
        return;
      }
      if (isCameraRotateCommand(detail)) {
        if (galaxy) {
          rotateCameraAroundTarget(camera, controlsRef.current, detail);
        }
        return;
      }
      camera.zoom = defaultZoom(camera.aspect, galaxy);
      camera.updateProjectionMatrix();
      if (!galaxy) {
        window.dispatchEvent(new CustomEvent(RESET_CAMERA_EVENT));
        return;
      }
      const end = {
        reset: CAMERA.position,
        edge: [0, 920, 19800],
        top: [0, 23800, 1200],
        core: [0, 220, 620],
      }[detail];
      if (!end) return;
      const to = new THREE.Vector3(...end);
      if (prefersReducedMotion()) {
        camera.position.copy(to);
        if (controlsRef.current) {
          controlsRef.current.target.set(0, 0, 0);
          controlsRef.current.update();
        } else {
          camera.lookAt(0, 0, 0);
        }
        return;
      }
      flight.current = { from: camera.position.clone(), to, t: 0 };
    };
    window.addEventListener(CAMERA_EVENT, command);
    return () => {
      flight.current = null;
      window.removeEventListener(CAMERA_EVENT, command);
    };
  }, [camera, galaxy, galaxyId]);

  useFrame((_, dt) => {
    if (playing) {
      // Playback owns the camera: a preset flight must not fight the orbit or resume after it.
      flight.current = null;
      if (!prefersReducedMotion()) {
        const turn = Math.min(dt, 0.06) * (galaxy ? 0.064 : 0.105);
        const { x, z } = camera.position;
        camera.position.x = x * Math.cos(turn) + z * Math.sin(turn);
        camera.position.z = z * Math.cos(turn) - x * Math.sin(turn);
        camera.lookAt(0, 0, 0);
      }
      return;
    }
    const f = flight.current;
    const controls = controlsRef.current;
    if (!f || !controls) return;
    f.t = Math.min(1, f.t + dt * 0.82);
    controls.target.set(0, 0, 0);
    camera.position.lerpVectors(f.from, f.to, THREE.MathUtils.smootherstep(f.t, 0, 1));
    controls.update();
    if (f.t === 1) flight.current = null;
  });
  return (
    <>
      <AmbientLight intensity={0.5} />
      <PointLight position={[10, 10, 10]} intensity={1} />
      <PointLight position={[0, 0, 0]} intensity={2} color="#ffffff" />

      {/* Background starfield — clean distant cosmos on galaxy view so the hero galaxy pops */}
      {(view === "galaxy" ||
        view === "star" ||
        view === "planet" ||
        view === "molecule" ||
        view === "atom" ||
        view === "quark" ||
        view === "string") && (
        <Stars
          radius={view === "galaxy" ? 65000 : 420}
          depth={view === "galaxy" ? 28000 : 50}
          count={view === "galaxy" ? 14000 : view === "star" || view === "planet" ? 5000 : 1200}
          factor={view === "galaxy" ? 2.4 : 3}
          saturation={0.75}
          speed={0.0006}
        />
      )}

      {/* Only render Scene-level OrbitControls for galaxy view.
          SolarSystemView and all deeper views provide their own OrbitControls + CameraArrival. */}
      {view === "galaxy" && (
        <OrbitControls
          ref={controlsRef}
          {...ORBIT_CONTROLS}
          onStart={cancelFlight}
        />
      )}

      {view === "galaxy" ? (
        <GalaxiesView
          galaxyIndex={Number(galaxyId)}
          interactive={interactive}
          onChildHover={onChildHover}
        />
      ) : view === "star" ? (
        <SolarSystemView
          interactive={interactive}
          focusedPlanetId={focusedPlanetId}
          onChildHover={onChildHover}
        />
      ) : view === "planet" ? (
        <PlanetView interactive={interactive} onChildHover={onChildHover} />
      ) : view === "region" ? (
        <RegionView interactive={interactive} onChildHover={onChildHover} />
      ) : ["sector", "area", "ground"].includes(view) ? (
        <TerrainTileView key={view} level={view} interactive={interactive} onChildHover={onChildHover} />
      ) : view === "grain" ? (
        <GrainView interactive={interactive} onChildHover={onChildHover} />
      ) : view === "molecule" ? (
        <MoleculeView interactive={interactive} onChildHover={onChildHover} />
      ) : view === "atom" ? (
        <AtomView interactive={interactive} onChildHover={onChildHover} />
      ) : view === "quark" ? (
        <QuarkView interactive={interactive} onChildHover={onChildHover} />
      ) : view === "string" ? (
        <KeyView
          interactive={interactive}
          onChildHover={onChildHover}
          onBitFlip={onBitFlip}
          inspectedBit={inspectedBit}
        />
      ) : null}

      <BloomComposer
        radius={
          view === "galaxy"
            ? BLOOM_PARAMS.bloomRadius
            : view === "star"
              ? 0.58
              : ["planet", "region", "sector", "area", "ground", "grain"].includes(view)
                ? 0.46
                : 0.55
        }
        threshold={
          view === "galaxy"
            ? BLOOM_PARAMS.bloomThreshold
            : view === "star"
              ? 0.64
              : view === "planet"
                ? 0.72
                : ["region", "sector", "area", "ground", "grain"].includes(view)
                  ? 0.76
                  : 0.58
        }
        strength={
          view === "galaxy"
            ? BLOOM_PARAMS.bloomStrength
            : view === "star"
              ? 0.62
              : view === "planet"
                ? 0.42
                : ["region", "sector", "area", "ground", "grain"].includes(view)
                  ? 0.34
                  : 0.68
        }
      />
    </>
  );
}

export const PANEL_LABELS = {
  ...Object.fromEntries(Object.values(shortcuts)),
  tools: "Tools",
};

export default function Scene({ view = "galaxy" }) {
  const params = useParams();
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const popCount = usePopCount();
  const seenPopCount = useRef(popCount);
  const range = useMemo(() => resolveLocation(view, params), [view, params]);
  const index = HIERARCHY_BY_VIEW[view].depth - 1;
  const [contextLost, setContextLost] = useState(false);
  const [panel, show] = useState(null);
  const [tour, setTour] = useState(null);
  const [paused, setPaused] = useState(false);
  const hoveredIdRef = useRef(null);
  const handleChildHover = useCallback((id) => {
    hoveredIdRef.current = id;
  }, []);
  const [focusedPlanetId, setFocusedPlanetId] = useState(null);
  const [inspectedBit, setInspectedBit] = useState(null);
  const [bitFlip, setBitFlip] = useState(null);
  const [history, setHistory] = useState([]);
  const historyId = useRef(0);
  const trail = useRef(TOUR_TARGET);
  const lastKeyAt = useRef(0);
  const auto = panel === "auto";
  const systemPlanets = useMemo(
    () =>
      index === 1 ? generateSystemPlanets(range.ids.galaxyId, range.ids.starId) : null,
    [index, range.ids.galaxyId, range.ids.starId]
  );
  const locationContext = useMemo(
    () => describeLocationContext(index, range.ids),
    [index, range.ids]
  );
  const title =
    index === 0
      ? generateGalaxyName(range.ids.galaxyId)
      : index === 2
        ? generatePlanetName(planetSeed(range.ids.galaxyId, range.ids.starId, range.ids.planetId))
        : index === 11
          ? range.start.toString(16).padStart(64, "0").slice(-8).toUpperCase()
          : levels[index].name + " " + Number(range.ids[levels[index].paramName]).toLocaleString("en-US");
  const detail = locationContext.detail;
  const currentLabel = levels
    .slice(0, index + 1)
    .map((l, i) => (i === 0 ? generateGalaxyName(range.ids.galaxyId) : l.name + " " + range.ids[l.paramName]))
    .join(" › ");

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.title = formatDocumentTitle(title);
    }
  }, [title]);

  useEffect(() => {
    if (range.path !== pathname) {
      navigate(range.path, { replace: true });
      return;
    }
    // Keep descendants when ascending. A new branch replaces its prefix.
    trail.current = { ...trail.current, ...range.ids };
    const entry = {
      path: pathname,
      id: ++historyId.current,
      view,
      label: currentLabel,
      timestamp: Date.now(),
    };
    setHistory((prev) => (prev.at(-1)?.path === pathname ? prev : [...prev.slice(-99), entry]));
  }, [range, pathname, navigate, view, currentLabel]);

  useLayoutEffect(() => {
    hoveredIdRef.current = null;
    setFocusedPlanetId(null);
  }, [pathname]);

  useEffect(() => {
    setBitFlip((prev) => (prev && prev.nextPath !== pathname ? null : prev));
  }, [pathname]);

  const close = () => {
    setInspectedBit(null);
    show(null);
  };

  // One effect for both, so that a popstate onto a tour link starts the tour instead of stopping it.
  useEffect(() => {
    const popped = seenPopCount.current !== popCount;
    seenPopCount.current = popCount;
    const match = /^#tour=([0-9a-f]{64})$/i.exec(hash);
    if (!match) {
      if (popped) {
        setTour(null);
        show((p) => (p === "auto" ? null : p));
      }
      return;
    }
    close();
    const destination = keyToLocation(match[1]);
    trail.current = destination;
    setTour({
      target: destination,
      label: null,
      hex: match[1].toUpperCase(),
      custom: true,
    });
    setPaused(false);
    navigate(resolveLocation("galaxy", destination).path, { replace: true });
  }, [hash, popCount, navigate]);

  const move = useCallback(
    (i) => {
      if (!levels[i]) return;
      if (auto) show(null);
      const target = tour?.target || { ...trail.current, ...params };
      navigate(resolveLocation(levels[i].id, target).path, { replace: !!tour });
    },
    [auto, navigate, params, tour],
  );
  const step = (delta) => navigate(stepLocation(view, params, delta), { replace: true });
  const random = () => navigate("/galaxy/" + randomGalaxyId());
  const trace = (destination, meta = {}) => {
    trail.current = destination;
    close();
    setTour({
      target: destination,
      label: meta.label ?? null,
      hex:
        meta.hex ??
        resolveLocation("string", destination).start.toString(16).padStart(64, "0").toUpperCase(),
      custom: Boolean(meta.custom),
    });
    setPaused(false);
    navigate(resolveLocation("galaxy", destination).path);
  };
  const handlePlanetSelect = useCallback(
    (planetId) => {
      setFocusedPlanetId(null);
      navigate(
        resolveLocation("planet", {
          galaxyId: range.ids.galaxyId,
          starId: range.ids.starId,
          planetId,
        }).path
      );
    },
    [navigate, range.ids.galaxyId, range.ids.starId]
  );
  const handleBitFlip = useCallback((flip) => {
    setBitFlip(flip);
  }, []);
  const handleUndoBitFlip = useCallback(() => {
    if (!bitFlip?.prevPath) return;
    const prevPath = bitFlip.prevPath;
    setBitFlip(null);
    navigate(prevPath);
  }, [bitFlip, navigate]);
  const dismissBitFlip = useCallback(() => setBitFlip(null), []);
  const endTour = () => setTour(null);
  const finishTour = () => {
    endTour();
    show("info");
  };
  const tourPlaying = Boolean(tour && !paused && index < levels.length - 1);
  const canvasInteractive = !tourPlaying && !auto && !panel;
  const sceneInteractive = !tour && !auto && !panel;

  useEffect(() => {
    if (!sceneInteractive) setFocusedPlanetId(null);
  }, [sceneInteractive]);

  const keydownRef = useRef(null);
  useLayoutEffect(() => {
    keydownRef.current = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const key = e.key.toLowerCase();
      if (panel) {
        const editing = e.target.closest?.("input,select,textarea,[contenteditable]");
        if (key === "escape" || (!editing && shortcuts[key]?.[0] === panel)) {
          e.preventDefault();
          close();
        }
        return;
      }
      if (e.target.closest?.("input,select,textarea,[contenteditable]")) return;
      if (e.target.closest?.("button") && ["enter", " "].includes(key)) return;
      // Safari allows 100 history updates per 10 seconds and throws after that.
      if (e.repeat && e.timeStamp - lastKeyAt.current < 125) {
        e.preventDefault();
        return;
      }
      lastKeyAt.current = e.timeStamp;
      const rotateCommand = getCameraRotateCommand(e);
      if (tour) {
        if (["escape", "t"].includes(key)) endTour();
        else if (key === "enter" && index === levels.length - 1) finishTour();
        else if (rotateCommand) {
          if (canvasInteractive) onCamera(rotateCommand);
          else return;
        }
        else if (["arrowright", "n", "enter"].includes(key)) move(index + 1);
        else if (["arrowleft", "p"].includes(key)) move(index - 1);
        else if (key === " " && index < levels.length - 1) setPaused((p) => !p);
        else if (key === "o" && canvasInteractive) onCamera("reset");
        else if (key === "m" && !index && canvasInteractive) onCamera("core");
        else return;
      } else if (shortcuts[key]) show(shortcuts[key][0]);
      else if (key === "t") trace(TOUR_TARGET);
      else if (key === "j") random();
      else if (key === "o") onCamera("reset");
      else if (key === "m" && !index) onCamera("core");
      else if (rotateCommand) onCamera(rotateCommand);
      else if (key === "arrowleft" || key === "arrowright") step(key === "arrowleft" ? -1 : 1);
      else if (key === "escape" || key === "backspace") move(index - 1);
      else if (key === "enter" || key === " ") {
        const hoveredId = hoveredIdRef.current;
        if (index === 11) show("info");
        else if (hoveredId == null) move(index + 1);
        else {
          const l = levels[index + 1];
          navigate(resolveLocation(l.id, { ...params, [l.paramName]: hoveredId }).path);
        }
      } else return;
      e.preventDefault();
    };
  });

  useEffect(() => {
    const keydown = (event) => keydownRef.current(event);
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);

  const modalProps = {
    label: panel === "info" && index === 11 ? "Bit inspector" : PANEL_LABELS[panel],
    onClose: close,
  };

  return (
    <div className="stage">
      <CanvasErrorBoundary>
        <Canvas
          camera={{ ...CAMERA, near: 0.05 }}
          dpr={[1, 1.6]}
          gl={{ antialias: false, logarithmicDepthBuffer: true }}
          style={{
            position: "absolute",
            inset: 0,
            isolation: "isolate",
            pointerEvents: canvasInteractive ? "auto" : "none",
          }}
        >
          <BaseEnvironment />
          <SceneContent
            view={view}
            playing={tourPlaying || auto}
            playback={tour ?? auto}
            interactive={sceneInteractive}
            focusedPlanetId={view === "star" && sceneInteractive ? focusedPlanetId : null}
            onChildHover={handleChildHover}
            onBitFlip={handleBitFlip}
            inspectedBit={view === "string" && panel === "info" ? inspectedBit : null}
            onContextLostChange={setContextLost}
          />
        </Canvas>
      </CanvasErrorBoundary>
      {contextLost && (
        <WebGLAlert>
          The 3D graphics context was lost. The view will resume automatically if the browser
          restores it. If it stays blank, reload the page. The other tools still work.
        </WebGLAlert>
      )}
      <div key={view} className="arrival" />
      <Explorer
        {...{ index, range, title, detail, move, step, random, show, auto, onCamera }}
        systemPlanets={systemPlanets}
        focusedPlanetId={focusedPlanetId}
        onPlanetFocus={setFocusedPlanetId}
        onPlanetSelect={handlePlanetSelect}
        bitFlip={view === "string" && !panel ? bitFlip : null}
        onUndoBitFlip={handleUndoBitFlip}
        onDismissBitFlip={dismissBitFlip}
        startTour={() => trace(TOUR_TARGET)}
        tour={
          tour && {
            paused,
            setPaused,
            label: tour.label,
            hex: tour.hex,
            custom: tour.custom,
            range,
            close: endTour,
            finish: finishTour,
          }
        }
      />
      <AutoExplore active={auto} onClose={close} />
      {panel && !auto && (
        <>
          {panel === "tools" && <Tools {...modalProps} show={show} />}
          {panel === "info" && (
            <Inspector
              {...modalProps}
              {...{ range, title, index, move }}
              locationRows={locationContext.inspectorRows}
              onBitInspect={setInspectedBit}
            />
          )}
          {panel === "controls" && <ControlsOverlay {...modalProps} />}
          {panel === "lookup" && (
            <KeyLookup
              {...modalProps}
              onTrace={trace}
              onTarget={(target) => {
                trail.current = target;
              }}
            />
          )}
          {panel === "share" && (
            <ShareOverlay
              {...modalProps}
              view={view}
              destination={resolveLocation("string", { ...trail.current, ...params }).start}
            />
          )}
          {panel === "history" && (
            <NavigationHistory {...modalProps} history={history} currentPath={pathname} />
          )}
          {panel === "calculator" && <BruteForceCalculator {...modalProps} />}
          {panel === "bookmarks" && (
            <Bookmarks {...modalProps} currentPath={pathname} currentLabel={currentLabel} />
          )}
          {panel === "compare" && (
            <ScaleComparison
              {...modalProps}
              view={view}
              onSelectLevel={(levelIndex) => {
                move(levelIndex);
                close();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
