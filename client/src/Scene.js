import React, { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { OrbitControls, Stars } from "./components/3d/ScenePrimitives";
import { Box, Typography } from "@mui/material";
import GalaxiesView from "./views/GalaxiesView";
import SolarSystemView from "./views/SolarSystemView";
import PlanetView from "./views/PlanetView";
import GlobeView from "./views/GlobeView";
import ContinentView from "./views/ContinentView";
import RegionView from "./views/RegionView";
import AreaView from "./views/AreaView";
import GroundView from "./views/GroundView";
import GrainView from "./views/GrainView";
import MoleculeView from "./views/MoleculeView";
import AtomView from "./views/AtomView";
import QuarkView from "./views/QuarkView";
import { GalaxyLocationWidget, GalaxyKeyspaceWidget } from "./components/GalaxyInfoPanel";
import StarInfoWidget from "./components/StarInfoPanel";
import {
  PlanetOverviewWidget,
  PlanetDetailWidget,
  PlanetHoverWidget,
} from "./components/PlanetInfoPanel";
import {
  MapWidget,
  SectorWidget,
  RegionWidget as RegionInfoWidget,
  AreaWidget as AreaInfoWidget,
  GroundWidget,
  GrainWidget,
  MoleculeWidget,
  AtomWidget,
  QuarkWidget,
} from "./components/DeepZoomWidgets";
import ScaleContextWidget from "./components/ScaleContextWidget";
import GuidedTour from "./components/GuidedTour";
import KeyLookup from "./components/KeyLookup";
import ShareOverlay from "./components/ShareOverlay";
import NavigationHistory from "./components/NavigationHistory";
import BruteForceCalculator from "./components/BruteForceCalculator";
import AutoExplore from "./components/AutoExplore";
import Bookmarks from "./components/Bookmarks";
import ScaleComparison from "./components/ScaleComparison";
import ControlsOverlay from "./components/ControlsOverlay";
import ZoomDepthGauge from "./components/ZoomDepthGauge";
import BreadcrumbNav from "./components/BreadcrumbNav";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { getGalaxyPosition, getGalaxyProperties } from "./utils/helpers";
import { KEYS_PER_GALAXY, TOTAL_KEYS } from "./utils/constants";
import {
  BLOOM_PARAMS,
  CAMERA,
  ORBIT_CONTROLS,
  FOG,
  DEBUG_LOGGING,
} from "./config/renderConfig";
import {
  createKeyboardListener,
  KEYBOARD_ACTIONS,
} from "./utils/keyboardManager";
import * as THREE from "three";
import { generateGalaxyName } from "./utils/galaxyNames";
import { generatePlanetName } from "./utils/planetStats";
import {
  computeHexKey,
  DEEP_ZOOM_LEVELS,
} from "./utils/keyspaceHierarchy";
import { RESET_CAMERA_EVENT } from "./utils/sceneKit";

// Ordered list of deep-zoom view names (after planet)
const DEEP_VIEWS = ["map", "sector", "region", "area", "ground", "grain", "molecule", "atom", "quark"];

// URL segment names for each deep level (used in path building)
const URL_SEGMENTS = ["region", "sector", "area", "ground", "grain", "molecule", "atom", "quark", "string"];

// Param names at each deep level
const PARAM_NAMES = ["regionId", "sectorId", "areaId", "groundId", "grainId", "moleculeId", "atomId", "quarkId", "stringId"];

// Build a URL path from params up to a given view level
function buildPath(params, upToView) {
  const { galaxyId, starId, planetId } = params;
  let path = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`;
  const deepIdx = DEEP_VIEWS.indexOf(upToView);
  if (deepIdx < 0) return path;
  for (let i = 0; i <= deepIdx; i++) {
    const paramVal = params[PARAM_NAMES[i]];
    if (paramVal == null) break;
    path += `/${URL_SEGMENTS[i]}/${paramVal}`;
  }
  return path;
}

// 3D content inside Canvas
function SceneContent({
  baseKeyOffset,
  onKeyOffsetChange,
  setIsControlsVisible,
  setIsInfoVisible,
  setIsTourActive,
  setIsKeyLookupActive,
  setIsShareActive,
  setIsHistoryActive,
  setIsBruteForceActive,
  setIsAutoExploreActive,
  setIsBookmarksActive,
  setIsScaleComparisonActive,
  onGalaxySelect,
  onStarHover,
  onPlanetHover,
  onDeepHover,
  hoveredChild,
  view = "galaxy",
}) {
  const { camera } = useThree();
  const controlsRef = useRef();
  const [galaxies, setGalaxies] = useState([]);
  const params = useParams();
  const { galaxyId, starId, planetId } = params;
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const totalGalaxies = Number(TOTAL_KEYS / KEYS_PER_GALAXY);
    if (location.pathname === "/") {
      navigate("/galaxy/0", { replace: true });
      return;
    }
    if (galaxyId) {
      const galaxyIndex = parseInt(galaxyId, 10);
      if (isNaN(galaxyIndex)) {
        navigate("/galaxy/0", { replace: true });
        return;
      }
      let wrappedIndex = galaxyIndex;
      if (galaxyIndex >= totalGalaxies) {
        wrappedIndex = galaxyIndex % totalGalaxies;
      } else if (galaxyIndex < 0) {
        wrappedIndex = ((galaxyIndex % totalGalaxies) + totalGalaxies) % totalGalaxies;
      }
      onKeyOffsetChange(wrappedIndex);
      if (wrappedIndex !== galaxyIndex) {
        navigate(`/galaxy/${wrappedIndex}`, { replace: true });
      }
    }
  }, [galaxyId, location.pathname, navigate, onKeyOffsetChange]);

  useEffect(() => {
    const galaxyIndex = parseInt(baseKeyOffset, 10);
    const position = getGalaxyPosition(galaxyIndex);
    const properties = getGalaxyProperties(galaxyIndex);
    const galaxy = {
      key: galaxyIndex.toString(),
      startKey: galaxyIndex.toString(),
      position,
      type: "galaxy",
      class: properties.type,
      color: properties.color,
      size: properties.size,
      rarity: properties.rarity,
    };
    setGalaxies([galaxy]);
    onGalaxySelect(galaxy);
  }, [baseKeyOffset, onGalaxySelect]);

  // Keyboard navigation
  useEffect(() => {
    const totalGalaxies = Number(TOTAL_KEYS / KEYS_PER_GALAXY);
    // Always lands in [0, max) — even for negative multiples of max
    const wrapIndex = (index, max) => ((index % max) + max) % max;
    // Random galaxy id across the full keyspace via BigInt (avoids float
    // precision loss / exponential notation that parseInt would mangle)
    const randomGalaxyIndex = () => {
      const digits = String(totalGalaxies).length;
      let candidate;
      do {
        let s = "";
        for (let i = 0; i < digits; i++) {
          s += Math.floor(Math.random() * 10);
        }
        candidate = BigInt(s);
      } while (candidate >= BigInt(Math.ceil(totalGalaxies)));
      return candidate.toString();
    };
    const deepIdx = DEEP_VIEWS.indexOf(view);
    const levelDef = deepIdx >= 0 ? DEEP_ZOOM_LEVELS[deepIdx] : null;
    const visibleCount = levelDef?.visible ?? 0;

    // Cancellable camera animation helper
    let cameraAnimId = 0;
    const animateCamera = (controls, endPosition, duration = 1000) => {
      const animId = ++cameraAnimId;
      const startPosition = camera.position.clone();
      const startTime = Date.now();
      function animate() {
        if (animId !== cameraAnimId) return; // superseded or unmounted
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const t = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
        camera.position.lerpVectors(startPosition, endPosition, t);
        controls.update();
        if (progress < 1) requestAnimationFrame(animate);
      }
      animate();
    };

    const handlers = {
      [KEYBOARD_ACTIONS.TOGGLE_CONTROLS]: () => setIsControlsVisible((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_INFO]: () => setIsInfoVisible((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_TOUR]: () => setIsTourActive((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_KEY_LOOKUP]: () => setIsKeyLookupActive((prev) => !prev),
      [KEYBOARD_ACTIONS.SHARE_LOCATION]: () => setIsShareActive((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_HISTORY]: () => setIsHistoryActive((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_BRUTE_FORCE]: () => setIsBruteForceActive((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_AUTO_EXPLORE]: () => setIsAutoExploreActive((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_BOOKMARKS]: () => setIsBookmarksActive((prev) => !prev),
      [KEYBOARD_ACTIONS.TOGGLE_SCALE_COMPARISON]: () => setIsScaleComparisonActive((prev) => !prev),
      [KEYBOARD_ACTIONS.NAVIGATE_LEFT]: () => {
        if (deepIdx > 0) {
          const paramName = PARAM_NAMES[deepIdx];
          const curVal = parseInt(params[paramName], 10);
          const parentPath = buildPath(params, DEEP_VIEWS[deepIdx - 1]);
          navigate(`${parentPath}/${URL_SEGMENTS[deepIdx]}/${wrapIndex(curVal - 1, visibleCount)}`, { replace: true });
        } else if (view === "map") {
          const curVal = parseInt(params.regionId, 10);
          const basePath = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`;
          navigate(`${basePath}/region/${wrapIndex(curVal - 1, 49)}`, { replace: true });
        } else if (view === "planet") {
          const next = wrapIndex(parseInt(planetId, 10) - 1, 10);
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${next}`, { replace: true });
        } else if (view === "solarSystem") {
          const next = wrapIndex(parseInt(starId, 10) - 1, 100000000000);
          navigate(`/galaxy/${galaxyId}/star/${next}`, { replace: true });
        } else {
          const next = wrapIndex(baseKeyOffset - 1, totalGalaxies);
          onKeyOffsetChange(next);
          navigate(`/galaxy/${next}`, { replace: true });
        }
      },
      [KEYBOARD_ACTIONS.NAVIGATE_RIGHT]: () => {
        if (deepIdx > 0) {
          const paramName = PARAM_NAMES[deepIdx];
          const curVal = parseInt(params[paramName], 10);
          const parentPath = buildPath(params, DEEP_VIEWS[deepIdx - 1]);
          navigate(`${parentPath}/${URL_SEGMENTS[deepIdx]}/${wrapIndex(curVal + 1, visibleCount)}`, { replace: true });
        } else if (view === "map") {
          const curVal = parseInt(params.regionId, 10);
          const basePath = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`;
          navigate(`${basePath}/region/${wrapIndex(curVal + 1, 49)}`, { replace: true });
        } else if (view === "planet") {
          const next = wrapIndex(parseInt(planetId, 10) + 1, 10);
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${next}`, { replace: true });
        } else if (view === "solarSystem") {
          const next = wrapIndex(parseInt(starId, 10) + 1, 100000000000);
          navigate(`/galaxy/${galaxyId}/star/${next}`, { replace: true });
        } else {
          const next = wrapIndex(baseKeyOffset + 1, totalGalaxies);
          onKeyOffsetChange(next);
          navigate(`/galaxy/${next}`, { replace: true });
        }
      },
      [KEYBOARD_ACTIONS.RANDOM_JUMP]: () => {
        const randomIndex = randomGalaxyIndex();
        onKeyOffsetChange(parseInt(randomIndex, 10));
        navigate(`/galaxy/${randomIndex}`, { replace: true });
      },
      [KEYBOARD_ACTIONS.ZOOM_TO_CENTER]: () => {
        if (!camera || !controlsRef.current) return;
        const controls = controlsRef.current;
        const galaxyIndex = parseInt(baseKeyOffset, 10);
        const position = getGalaxyPosition(galaxyIndex);
        controls.target.set(position[0], position[1], position[2]);
        animateCamera(controls, new THREE.Vector3(position[0] + 50, position[1] + 50, position[2] + 50));
      },
      [KEYBOARD_ACTIONS.RESET_CAMERA]: () => {
        if (view !== "galaxy" || !controlsRef.current) {
          window.dispatchEvent(new CustomEvent(RESET_CAMERA_EVENT));
          return;
        }
        if (!camera) return;
        const controls = controlsRef.current;
        controls.target.set(0, 0, 0);
        animateCamera(controls, new THREE.Vector3(CAMERA.position[0], CAMERA.position[1], CAMERA.position[2]));
      },
      [KEYBOARD_ACTIONS.ZOOM_IN]: () => {
        if (deepIdx >= 0 && deepIdx < DEEP_VIEWS.length - 1) {
          const currentPath = buildPath(params, view);
          const nextSeg = URL_SEGMENTS[deepIdx + 1];
          const targetChild = hoveredChild !== null ? hoveredChild : 0;
          navigate(`${currentPath}/${nextSeg}/${targetChild}`);
        } else if (view === "planet" && galaxyId && starId && planetId) {
          const targetChild = hoveredChild !== null ? hoveredChild : 0;
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${targetChild}`);
        } else if (view === "solarSystem" && galaxyId && starId) {
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/0`);
        } else if (view === "galaxy" && galaxyId) {
          navigate(`/galaxy/${galaxyId}/star/0`);
        }
      },
      [KEYBOARD_ACTIONS.ZOOM_OUT]: () => {
        if (deepIdx > 0) {
          navigate(buildPath(params, DEEP_VIEWS[deepIdx - 1]));
        } else if (view === "map") {
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`);
        } else if (view === "planet" && galaxyId && starId) {
          navigate(`/galaxy/${galaxyId}/star/${starId}`);
        } else if (view === "solarSystem" && galaxyId) {
          navigate(`/galaxy/${galaxyId}`);
        }
      },
    };

    const handleKeyPress = createKeyboardListener(handlers);
    window.addEventListener("keydown", handleKeyPress);
    return () => {
      cameraAnimId++; // cancel any in-flight camera animation on rebind/unmount
      window.removeEventListener("keydown", handleKeyPress);
    };
  }, [baseKeyOffset, onKeyOffsetChange, navigate, camera, setIsControlsVisible, setIsInfoVisible, setIsTourActive, setIsKeyLookupActive, setIsShareActive, setIsHistoryActive, setIsBruteForceActive, setIsAutoExploreActive, setIsBookmarksActive, setIsScaleComparisonActive, onGalaxySelect, view, params, hoveredChild, galaxyId, starId, planetId]);

  return (
    <>
      <ambientLight intensity={0.5} />
      <pointLight position={[10, 10, 10]} intensity={1} />
      <pointLight position={[0, 0, 0]} intensity={2} color="#ffffff" />

      {/* Background starfield — rich on cosmic views, subtle on quantum views, hidden on bright terrain views */}
      {(view === "galaxy" || view === "solarSystem" || view === "planet" || view === "grain" || view === "molecule" || view === "atom" || view === "quark") && (
        <>
          <Stars
            radius={view === "galaxy" ? 10000 : 420}
            depth={view === "galaxy" ? 200 : 50}
            count={view === "galaxy" ? 100000 : view === "solarSystem" || view === "planet" ? 5000 : 1200}
            factor={view === "galaxy" ? 2 : 3}
            saturation={1}
            fade
            speed={0.001}
            color="#ffffff"
          />
          {view === "galaxy" && (
            <Stars
              radius={8000}
              depth={100}
              count={50000}
              factor={4}
              saturation={1.5}
              fade
              speed={0.0005}
              color="#ffffff"
            />
          )}
        </>
      )}

      {/* Only render Scene-level OrbitControls for galaxy view.
          SolarSystemView and all deeper views provide their own OrbitControls + CameraArrival. */}
      {view === "galaxy" && (
        <OrbitControls
          ref={controlsRef}
          {...ORBIT_CONTROLS}
          onEnd={(e) => {
            if (DEBUG_LOGGING) {
              const controls = e.target;
              const cam = controls.object;
              console.log("Camera position:", JSON.stringify({
                position: [cam.position.x, cam.position.y, cam.position.z],
                lookAt: controls.target,
              }));
            }
          }}
        />
      )}

      {view === "galaxy" ? (
        <GalaxiesView galaxyIndex={baseKeyOffset} onStarHover={onStarHover} />
      ) : view === "solarSystem" ? (
        <SolarSystemView onPlanetHover={onPlanetHover} onStarHover={onStarHover} />
      ) : view === "planet" ? (
        <PlanetView onPlanetHover={onPlanetHover} onRegionHover={onDeepHover} />
      ) : view === "map" ? (
        <GlobeView onSectorHover={onDeepHover} />
      ) : view === "sector" ? (
        <ContinentView onChildHover={onDeepHover} />
      ) : view === "region" ? (
        <RegionView onChildHover={onDeepHover} />
      ) : view === "area" ? (
        <AreaView onChildHover={onDeepHover} />
      ) : view === "ground" ? (
        <GroundView onGrainHover={onDeepHover} />
      ) : view === "grain" ? (
        <GrainView onMoleculeHover={onDeepHover} />
      ) : view === "molecule" ? (
        <MoleculeView onAtomHover={onDeepHover} />
      ) : view === "atom" ? (
        <AtomView onQuarkHover={onDeepHover} />
      ) : view === "quark" ? (
        <QuarkView onStringHover={onDeepHover} />
      ) : null}

      <EffectComposer>
        <Bloom
          mipmapBlur
          radius={view === "galaxy" ? BLOOM_PARAMS.bloomRadius : 0.65}
          levels={6}
          luminanceSmoothing={0.82}
          luminanceThreshold={
            view === "galaxy"
              ? BLOOM_PARAMS.bloomThreshold
              : ["map", "sector", "region", "area", "ground"].includes(view)
                ? 0.72
                : 0.42
          }
          intensity={
            view === "galaxy"
              ? BLOOM_PARAMS.bloomStrength
              : ["map", "sector", "region", "area", "ground"].includes(view)
                ? 0.45
                : ["quark", "atom", "solarSystem"].includes(view)
                  ? 1.15
                  : 0.75
          }
        />
      </EffectComposer>
    </>
  );
}

// Accessible HUD toggle button (real <button> so it is keyboard-focusable)
function HudToggleButton({ active = false, onClick, children }) {
  return (
    <Typography
      component="button"
      type="button"
      onClick={onClick}
      aria-pressed={active}
      sx={{
        background: "none", border: "none", padding: 0, font: "inherit",
        color: active ? "var(--theme-secondary)" : "var(--theme-accent)",
        fontSize: "0.5rem",
        opacity: active ? 0.8 : 0.4,
        cursor: "pointer", userSelect: "none",
        "&:hover": { opacity: 0.8 },
        "&:focus-visible": { outline: "1px solid var(--theme-secondary)", opacity: 0.9 },
      }}
    >
      {children}
    </Typography>
  );
}

// Main Scene component with HUD dashboard layout
function Scene({ baseKeyOffset, onKeyOffsetChange, view = "galaxy" }) {
  const params = useParams();
  const { galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId, stringId } = params;
  const [isControlsVisible, setIsControlsVisible] = useState(false);
  const [isInfoVisible, setIsInfoVisible] = useState(true);
  const [selectedBody, setSelectedBody] = useState(null);
  const [selectedStar, setSelectedStar] = useState(null);
  const [selectedPlanet, setSelectedPlanet] = useState(null);
  const [hoveredChild, setHoveredChild] = useState(null);
  const [hoveredString, setHoveredString] = useState(null);
  const [isTourActive, setIsTourActive] = useState(false);
  const [isKeyLookupActive, setIsKeyLookupActive] = useState(false);
  const [isShareActive, setIsShareActive] = useState(false);
  const [isHistoryActive, setIsHistoryActive] = useState(false);
  const [isBruteForceActive, setIsBruteForceActive] = useState(false);
  const [isAutoExploreActive, setIsAutoExploreActive] = useState(false);
  const [isBookmarksActive, setIsBookmarksActive] = useState(false);
  const [isScaleComparisonActive, setIsScaleComparisonActive] = useState(false);
  const [navHistory, setNavHistory] = useState([]);
  const location = useLocation();
  const historyIdRef = useRef(0);

  // Human-readable label for current location
  const currentLabel = useMemo(() => {
    const labelParts = [];
    if (galaxyId !== undefined) labelParts.push(generateGalaxyName(parseInt(galaxyId, 10)));
    if (starId !== undefined && view !== "galaxy") labelParts.push(`Star ${starId}`);
    if (planetId !== undefined && !["galaxy", "solarSystem"].includes(view)) {
      labelParts.push(generatePlanetName(`${galaxyId}${starId}${planetId}`));
    }
    const deepLabels = [
      { param: regionId, label: "Region" },
      { param: sectorId, label: "Sector" },
      { param: areaId, label: "Area" },
      { param: groundId, label: "Ground" },
      { param: grainId, label: "Grain" },
      { param: moleculeId, label: "Molecule" },
      { param: atomId, label: "Atom" },
      { param: quarkId, label: "Quark" },
      { param: stringId, label: "String" },
    ];
    for (const { param, label } of deepLabels) {
      if (param !== undefined) labelParts.push(`${label} ${param}`);
    }
    return labelParts.join(" > ") || "Home";
  }, [view, galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId, stringId]);

  // Track navigation history
  useEffect(() => {
    const path = location.pathname;

    setNavHistory((prev) => {
      // Skip duplicate consecutive entries (same path)
      if (prev.length > 0 && prev[prev.length - 1].path === path) return prev;
      historyIdRef.current += 1;
      const entry = { id: historyIdRef.current, path, view, label: currentLabel, timestamp: Date.now() };
      // Cap at 100 entries
      const next = [...prev, entry];
      return next.length > 100 ? next.slice(-100) : next;
    });
  }, [location.pathname, view, currentLabel]);

  const handleDeepHover = useCallback((idx) => {
    setHoveredChild(idx);
    if (view === "quark") setHoveredString(idx);
  }, [view]);

  // Breadcrumbs
  const breadcrumbs = useMemo(() => {
    const items = [];
    if (galaxyId !== undefined) {
      const gName = generateGalaxyName(parseInt(galaxyId, 10));
      if (view === "galaxy") {
        items.push({ label: gName });
      } else {
        items.push({ label: gName, path: `/galaxy/${galaxyId}` });
      }
    }
    if (starId !== undefined && view !== "galaxy") {
      if (view === "solarSystem") {
        items.push({ label: `Star ${starId}` });
      } else {
        items.push({ label: "Star", path: `/galaxy/${galaxyId}/star/${starId}` });
      }
    }
    if (planetId !== undefined && !["galaxy", "solarSystem"].includes(view)) {
      const pSeed = `${galaxyId}${starId}${planetId}`;
      const pName = generatePlanetName(pSeed);
      if (view === "planet") {
        items.push({ label: pName });
      } else {
        items.push({ label: pName, path: `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}` });
      }
    }

    // Deep zoom breadcrumbs
    const deepLevels = [
      { view: "map",      id: regionId,   label: `Region ${regionId}` },
      { view: "sector",   id: sectorId,   label: `Sector ${sectorId}` },
      { view: "region",   id: areaId,     label: `Area ${areaId}` },
      { view: "area",     id: groundId,   label: `Ground ${groundId}` },
      { view: "ground",   id: grainId,    label: `Grain ${grainId}` },
      { view: "grain",    id: moleculeId, label: `Molecule ${moleculeId}` },
      { view: "molecule", id: atomId,     label: `Atom ${atomId}` },
      { view: "atom",     id: quarkId,    label: `Quark ${quarkId}` },
      { view: "quark",    id: stringId,   label: `String ${stringId}` },
    ];

    const deepIdx = DEEP_VIEWS.indexOf(view);
    if (deepIdx >= 0) {
      for (let i = 0; i <= deepIdx; i++) {
        const lvl = deepLevels[i];
        if (lvl.id == null) break;
        if (i === deepIdx) {
          items.push({ label: lvl.label });
        } else {
          items.push({ label: lvl.label, path: buildPath(params, lvl.view) });
        }
      }
    }

    return items;
  }, [view, params, galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId, stringId]);

  const totalGalaxies = Number(TOTAL_KEYS / KEYS_PER_GALAXY);
  const keyspacePosition = (parseInt(baseKeyOffset, 10) / totalGalaxies) * 100;

  const navigate = useNavigate();
  const [warpPulse, setWarpPulse] = useState(false);
  const prevViewRef = useRef(view);

  useEffect(() => {
    if (prevViewRef.current !== view) {
      prevViewRef.current = view;
      setHoveredChild(null);
      setHoveredString(null);
      setWarpPulse(true);
      const timer = setTimeout(() => setWarpPulse(false), 380);
      return () => clearTimeout(timer);
    }
  }, [view]);

  const activeStringId = hoveredString !== null ? hoveredString : parseInt(stringId ?? "0", 10) || 0;

  const activeHexKey = useMemo(() => {
    if (view !== "quark") return null;
    return computeHexKey(
      galaxyId, starId, planetId, regionId, sectorId, areaId,
      groundId, grainId, moleculeId, atomId, quarkId, activeStringId
    );
  }, [view, activeStringId, galaxyId, starId, planetId, regionId, sectorId, areaId, groundId, grainId, moleculeId, atomId, quarkId]);

  const stepDeeper = useCallback(() => {
    const deepIdx = DEEP_VIEWS.indexOf(view);
    if (view === "galaxy") {
      navigate(`/galaxy/${galaxyId ?? 0}/star/0`);
    } else if (view === "solarSystem") {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/0`);
    } else if (view === "planet") {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${hoveredChild ?? 0}`);
    } else if (deepIdx >= 0 && deepIdx < DEEP_VIEWS.length - 1) {
      const currentPath = buildPath(params, view);
      const nextSeg = URL_SEGMENTS[deepIdx + 1];
      navigate(`${currentPath}/${nextSeg}/${hoveredChild ?? 0}`);
    }
  }, [view, galaxyId, starId, planetId, hoveredChild, params, navigate]);

  const stepUp = useCallback(() => {
    const deepIdx = DEEP_VIEWS.indexOf(view);
    if (deepIdx > 0) {
      navigate(buildPath(params, DEEP_VIEWS[deepIdx - 1]));
    } else if (view === "map") {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`);
    } else if (view === "planet") {
      navigate(`/galaxy/${galaxyId}/star/${starId}`);
    } else if (view === "solarSystem") {
      navigate(`/galaxy/${galaxyId}`);
    }
  }, [view, galaxyId, starId, planetId, params, navigate]);

  const stepSiblingKey = useCallback((delta) => {
    if (view !== "quark") return;
    const cur = parseInt(stringId ?? "0", 10) || 0;
    const next = ((cur + delta) % 500 + 500) % 500;
    const parentPath = buildPath(params, "atom");
    navigate(`${parentPath}/string/${next}`, { replace: true });
  }, [view, stringId, params, navigate]);

  const ALL_VIEW_META = {
    galaxy:      { depth: 1,  name: "Galaxy",          next: "Star System" },
    solarSystem: { depth: 2,  name: "Star System",     next: "Planet" },
    planet:      { depth: 3,  name: "Planet",          next: "Region" },
    map:         { depth: 4,  name: "Region",          next: "Sector" },
    sector:      { depth: 5,  name: "Sector",          next: "Area" },
    region:      { depth: 6,  name: "Area",            next: "Ground" },
    area:        { depth: 7,  name: "Ground",          next: "Grain" },
    ground:      { depth: 8,  name: "Grain",           next: "Molecule" },
    grain:       { depth: 9,  name: "Molecule",        next: "Atom" },
    molecule:    { depth: 10, name: "Atom",            next: "Quark" },
    atom:        { depth: 11, name: "Quark",           next: "Bitcoin Key" },
    quark:       { depth: 12, name: "Bitcoin Key",     next: null },
  };
  const currentMeta = ALL_VIEW_META[view] || ALL_VIEW_META.galaxy;

  const handleStarSelect = useCallback((star) => {
    if (star) { setSelectedStar(star); setSelectedPlanet(null); }
  }, []);
  const handlePlanetSelect = useCallback((planet) => {
    if (planet) setSelectedPlanet(planet);
  }, []);

  return (
    <Box sx={{ position: "relative", width: "100%", height: "100%" }}>
      <Canvas
        camera={view === "galaxy" ? CAMERA : { position: [0, 0, 20], fov: 75, near: 0.1, far: 10000 }}
        gl={{ antialias: true, logarithmicDepthBuffer: true }}
        style={{ position: "absolute", inset: 0, background: "#000" }}
      >
        <color attach="background" args={[FOG.color]} />
        <fog attach="fog" args={[FOG.color, FOG.near, FOG.far]} />
        <SceneContent
          baseKeyOffset={baseKeyOffset}
          onKeyOffsetChange={onKeyOffsetChange}
          setIsControlsVisible={setIsControlsVisible}
          setIsInfoVisible={setIsInfoVisible}
          setIsTourActive={setIsTourActive}
          setIsKeyLookupActive={setIsKeyLookupActive}
          setIsShareActive={setIsShareActive}
          setIsHistoryActive={setIsHistoryActive}
          setIsBruteForceActive={setIsBruteForceActive}
          setIsAutoExploreActive={setIsAutoExploreActive}
          setIsBookmarksActive={setIsBookmarksActive}
          setIsScaleComparisonActive={setIsScaleComparisonActive}
          onGalaxySelect={setSelectedBody}
          onStarHover={handleStarSelect}
          onPlanetHover={handlePlanetSelect}
          onDeepHover={handleDeepHover}
          hoveredChild={hoveredChild}
          view={view}
        />
      </Canvas>

      {/* Subtle scale-shift radial warp pulse overlay */}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          zIndex: 5,
          background:
            "radial-gradient(circle at center, rgba(77, 244, 255, 0.18) 0%, rgba(255, 97, 216, 0.08) 42%, rgba(0, 0, 0, 0) 75%)",
          opacity: warpPulse ? 1 : 0,
          transition: "opacity 0.35s ease-out",
        }}
      />

      {/* HUD Overlay */}
      <Box sx={{ position: "absolute", inset: 0, pointerEvents: "none", display: "flex", flexDirection: "column" }}>
        {/* Top Bar */}
        <Box sx={{
          pointerEvents: "auto", height: 36, display: "flex", alignItems: "center", justifyContent: "space-between", px: 1.5,
          background: "linear-gradient(180deg, rgba(10, 6, 30, 0.85) 0%, rgba(10, 6, 30, 0) 100%)",
          borderBottom: "1px solid rgba(77, 244, 255, 0.06)",
        }}>
          <BreadcrumbNav items={breadcrumbs} />
          <Typography sx={{ color: "var(--theme-secondary)", fontSize: "0.6rem", letterSpacing: "0.3em", textTransform: "uppercase", opacity: 0.5 }}>
            BITUNIVERSE
          </Typography>
        </Box>

        {/* Middle: Widget Columns */}
        <Box sx={{ flex: 1, display: "flex", overflow: "hidden" }}>
          {isInfoVisible && (
            <Box sx={{ width: 220, display: "flex", flexDirection: "column", gap: 0.75, p: 0.75, pointerEvents: "auto" }}>
              {view === "galaxy" && <GalaxyLocationWidget selectedBody={selectedBody} />}
              {view === "solarSystem" && selectedStar && <StarInfoWidget selectedStar={selectedStar} />}
              {view === "planet" && selectedPlanet && <PlanetOverviewWidget selectedPlanet={selectedPlanet} />}
              {view === "map" && <MapWidget regionId={regionId} hoveredChild={hoveredChild} />}
              {view === "sector" && <SectorWidget sectorId={sectorId} hoveredChild={hoveredChild} />}
              {view === "region" && <RegionInfoWidget areaId={areaId} hoveredChild={hoveredChild} />}
              {view === "area" && <AreaInfoWidget groundId={groundId} hoveredChild={hoveredChild} />}
              {view === "ground" && <GroundWidget grainId={grainId} hoveredChild={hoveredChild} />}
              {view === "grain" && <GrainWidget moleculeId={moleculeId} hoveredChild={hoveredChild} />}
              {view === "molecule" && <MoleculeWidget atomId={atomId} hoveredChild={hoveredChild} />}
              {view === "atom" && <AtomWidget quarkId={quarkId} hoveredChild={hoveredChild} />}
              {view === "quark" && (
                <QuarkWidget
                  stringId={activeStringId}
                  hexKey={activeHexKey}
                  isPreviewing={hoveredString !== null}
                />
              )}
            </Box>
          )}
          <ZoomDepthGauge view={view} />
          <Box sx={{ flex: 1, position: "relative", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", pb: 1.25 }}>
            {/* Scale Stepper Pill — effortless 1-click ascent/descent all the way to Bitcoin Key */}
            <Box
              sx={{
                pointerEvents: "auto",
                display: "flex",
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 0.55,
                borderRadius: "999px",
                background: "rgba(8, 6, 26, 0.78)",
                backdropFilter: "blur(10px)",
                border: view === "quark"
                  ? "1px solid rgba(255, 97, 216, 0.35)"
                  : "1px solid rgba(77, 244, 255, 0.22)",
                boxShadow: view === "quark"
                  ? "0 0 22px rgba(255, 97, 216, 0.16)"
                  : "0 0 18px rgba(77, 244, 255, 0.1)",
              }}
            >
              {view !== "galaxy" && (
                <Typography
                  component="button"
                  type="button"
                  onClick={stepUp}
                  sx={{
                    background: "none", border: "none", padding: "2px 6px", font: "inherit",
                    color: "var(--theme-accent)", fontSize: "0.54rem", cursor: "pointer",
                    opacity: 0.75, borderRadius: "4px",
                    "&:hover": { opacity: 1, background: "rgba(77, 244, 255, 0.12)", color: "#4df4ff" },
                  }}
                >
                  ↑ Ascend
                </Typography>
              )}

              <Typography sx={{ color: "var(--theme-text)", fontSize: "0.54rem", opacity: 0.5 }}>
                {currentMeta.depth}/12
              </Typography>
              <Typography sx={{ color: view === "quark" ? "#ff61d8" : "#4df4ff", fontSize: "0.58rem", fontWeight: 700, letterSpacing: "0.06em" }}>
                {currentMeta.name}
              </Typography>

              {currentMeta.next ? (
                <Typography
                  component="button"
                  type="button"
                  onClick={stepDeeper}
                  sx={{
                    background: "rgba(77, 244, 255, 0.12)",
                    border: "1px solid rgba(77, 244, 255, 0.32)",
                    padding: "2px 8px",
                    font: "inherit",
                    color: "#4df4ff",
                    fontSize: "0.54rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    borderRadius: "999px",
                    "&:hover": { background: "rgba(77, 244, 255, 0.24)" },
                  }}
                >
                  ↓ Dive to {currentMeta.next}
                </Typography>
              ) : (
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  <Typography
                    component="button"
                    type="button"
                    onClick={() => stepSiblingKey(-1)}
                    sx={{
                      background: "rgba(255, 97, 216, 0.12)",
                      border: "1px solid rgba(255, 97, 216, 0.35)",
                      padding: "2px 7px",
                      font: "inherit",
                      color: "#ff8ae2",
                      fontSize: "0.52rem",
                      cursor: "pointer",
                      borderRadius: "999px",
                      "&:hover": { background: "rgba(255, 97, 216, 0.25)" },
                    }}
                  >
                    ← Prev Key
                  </Typography>
                  <Typography
                    component="button"
                    type="button"
                    onClick={() => stepSiblingKey(1)}
                    sx={{
                      background: "rgba(255, 97, 216, 0.12)",
                      border: "1px solid rgba(255, 97, 216, 0.35)",
                      padding: "2px 7px",
                      font: "inherit",
                      color: "#ff8ae2",
                      fontSize: "0.52rem",
                      cursor: "pointer",
                      borderRadius: "999px",
                      "&:hover": { background: "rgba(255, 97, 216, 0.25)" },
                    }}
                  >
                    Next Key →
                  </Typography>
                </Box>
              )}
            </Box>
          </Box>
          {isInfoVisible && (
            <Box sx={{ width: 220, display: "flex", flexDirection: "column", gap: 0.75, p: 0.75, pointerEvents: "auto" }}>
              {view === "galaxy" && <GalaxyKeyspaceWidget selectedBody={selectedBody} />}
              {view === "solarSystem" && selectedPlanet && <PlanetHoverWidget selectedPlanet={selectedPlanet} />}
              {view === "planet" && selectedPlanet && <PlanetDetailWidget selectedPlanet={selectedPlanet} />}
              <ScaleContextWidget view={view} />
            </Box>
          )}
        </Box>

        {/* Bottom Bar */}
        <Box sx={{
          pointerEvents: "auto", height: 32, display: "flex", alignItems: "center", justifyContent: "space-between", px: 1.5,
          background: "linear-gradient(0deg, rgba(10, 6, 30, 0.85) 0%, rgba(10, 6, 30, 0) 100%)",
          borderTop: "1px solid rgba(77, 244, 255, 0.06)",
        }}>
          <Typography sx={{ color: "var(--theme-secondary)", fontSize: "0.55rem", opacity: 0.6 }}>256-bit Keyspace Universe</Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography sx={{ color: "var(--theme-accent)", fontSize: "0.5rem", opacity: 0.5 }}>Position</Typography>
              <Box sx={{ width: 120, height: 2, background: "rgba(77, 244, 255, 0.15)", borderRadius: 1, position: "relative" }}>
                <Box sx={{
                  position: "absolute", left: `${keyspacePosition}%`, top: "50%", transform: "translate(-50%, -50%)",
                  width: 8, height: 8, borderRadius: "50%", background: "var(--theme-secondary)", boxShadow: "0 0 6px var(--theme-glow-secondary)",
                }} />
              </Box>
              <Typography sx={{ color: "var(--theme-text)", fontSize: "0.5rem" }}>{Math.round(keyspacePosition)}%</Typography>
            </Box>
            <HudToggleButton active={isTourActive} onClick={() => setIsTourActive((v) => !v)}>[T] Tour</HudToggleButton>
            <HudToggleButton active={isKeyLookupActive} onClick={() => setIsKeyLookupActive((v) => !v)}>[F] Find Key</HudToggleButton>
            <HudToggleButton active={isShareActive} onClick={() => setIsShareActive((v) => !v)}>[S] Share</HudToggleButton>
            <HudToggleButton active={isHistoryActive} onClick={() => setIsHistoryActive((v) => !v)}>[H] History</HudToggleButton>
            <HudToggleButton active={isBruteForceActive} onClick={() => setIsBruteForceActive((v) => !v)}>[B] Brute Force</HudToggleButton>
            <HudToggleButton active={isAutoExploreActive} onClick={() => setIsAutoExploreActive((v) => !v)}>[A] Auto-Explore</HudToggleButton>
            <HudToggleButton active={isBookmarksActive} onClick={() => setIsBookmarksActive((v) => !v)}>[K] Bookmarks</HudToggleButton>
            <HudToggleButton active={isScaleComparisonActive} onClick={() => setIsScaleComparisonActive((v) => !v)}>[X] Compare</HudToggleButton>
            <HudToggleButton onClick={() => setIsControlsVisible((v) => !v)}>[C] Controls</HudToggleButton>
          </Box>
        </Box>
      </Box>

      <ControlsOverlay isVisible={isControlsVisible} />
      <GuidedTour active={isTourActive} onExit={() => setIsTourActive(false)} />
      <KeyLookup active={isKeyLookupActive} onClose={() => setIsKeyLookupActive(false)} />
      <ShareOverlay active={isShareActive} onClose={() => setIsShareActive(false)} view={view} />
      <NavigationHistory active={isHistoryActive} onClose={() => setIsHistoryActive(false)} history={navHistory} currentPath={location.pathname} />
      <BruteForceCalculator active={isBruteForceActive} onClose={() => setIsBruteForceActive(false)} />
      <AutoExplore active={isAutoExploreActive} onClose={() => setIsAutoExploreActive(false)} />
      <Bookmarks active={isBookmarksActive} onClose={() => setIsBookmarksActive(false)} currentPath={location.pathname} currentView={view} currentLabel={currentLabel} />
      <ScaleComparison active={isScaleComparisonActive} onClose={() => setIsScaleComparisonActive(false)} view={view} />
    </Box>
  );
}

export default Scene;
