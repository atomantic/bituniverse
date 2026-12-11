import React, { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import BloomComposer from "./components/3d/BloomComposer";
import { OrbitControls, Stars } from "./components/3d/ScenePrimitives";
import { Box, Typography } from "./components/ui/Primitives";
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
import { useParams, useNavigate, useLocation } from "./utils/router";
import { getGalaxyPosition, getGalaxyProperties } from "./utils/helpers";
import {
  BLOOM_PARAMS,
  CAMERA,
  ORBIT_CONTROLS,
  FOG,
  DEBUG_LOGGING,
  NUM_STARS,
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
  HIERARCHY_BY_VIEW,
  PLANETS_PER_STAR,
  TOTAL_GALAXIES,
  VISIBLE_REGIONS,
  VISIBLE_STRINGS,
  buildHierarchyPath,
  randomGalaxyId,
} from "./utils/keyspaceHierarchy";
import { RESET_CAMERA_EVENT } from "./utils/sceneKit";

// Build a URL path from params up to a given view level, stopping at any missing param
function buildPath(params, upToView) {
  return buildHierarchyPath(upToView, params, { defaultId: null });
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
  onGalaxyConfig,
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
      if (galaxyIndex >= TOTAL_GALAXIES) {
        wrappedIndex = galaxyIndex % TOTAL_GALAXIES;
      } else if (galaxyIndex < 0) {
        wrappedIndex = ((galaxyIndex % TOTAL_GALAXIES) + TOTAL_GALAXIES) % TOTAL_GALAXIES;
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
    // Always lands in [0, max) — even for negative multiples of max
    const wrapIndex = (index, max) => ((index % max) + max) % max;
    const deepIdx = DEEP_ZOOM_LEVELS.findIndex((l) => l.id === view);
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
          const curVal = parseInt(params[levelDef.paramName], 10);
          const parentPath = buildPath(params, DEEP_ZOOM_LEVELS[deepIdx - 1].id);
          navigate(`${parentPath}/${levelDef.urlSegment}/${wrapIndex(curVal - 1, visibleCount)}`, { replace: true });
        } else if (view === "map") {
          const curVal = parseInt(params.regionId, 10);
          const basePath = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`;
          navigate(`${basePath}/region/${wrapIndex(curVal - 1, VISIBLE_REGIONS)}`, { replace: true });
        } else if (view === "planet") {
          const next = wrapIndex(parseInt(planetId, 10) - 1, Number(PLANETS_PER_STAR));
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${next}`, { replace: true });
        } else if (view === "solarSystem") {
          const next = wrapIndex(parseInt(starId, 10) - 1, NUM_STARS);
          navigate(`/galaxy/${galaxyId}/star/${next}`, { replace: true });
        } else {
          const next = wrapIndex(baseKeyOffset - 1, TOTAL_GALAXIES);
          onKeyOffsetChange(next);
          navigate(`/galaxy/${next}`, { replace: true });
        }
      },
      [KEYBOARD_ACTIONS.NAVIGATE_RIGHT]: () => {
        if (deepIdx > 0) {
          const curVal = parseInt(params[levelDef.paramName], 10);
          const parentPath = buildPath(params, DEEP_ZOOM_LEVELS[deepIdx - 1].id);
          navigate(`${parentPath}/${levelDef.urlSegment}/${wrapIndex(curVal + 1, visibleCount)}`, { replace: true });
        } else if (view === "map") {
          const curVal = parseInt(params.regionId, 10);
          const basePath = `/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`;
          navigate(`${basePath}/region/${wrapIndex(curVal + 1, VISIBLE_REGIONS)}`, { replace: true });
        } else if (view === "planet") {
          const next = wrapIndex(parseInt(planetId, 10) + 1, Number(PLANETS_PER_STAR));
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${next}`, { replace: true });
        } else if (view === "solarSystem") {
          const next = wrapIndex(parseInt(starId, 10) + 1, NUM_STARS);
          navigate(`/galaxy/${galaxyId}/star/${next}`, { replace: true });
        } else {
          const next = wrapIndex(baseKeyOffset + 1, TOTAL_GALAXIES);
          onKeyOffsetChange(next);
          navigate(`/galaxy/${next}`, { replace: true });
        }
      },
      [KEYBOARD_ACTIONS.RANDOM_JUMP]: () => {
        const randomIndex = randomGalaxyId();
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
        if (deepIdx >= 0 && deepIdx < DEEP_ZOOM_LEVELS.length - 1) {
          const currentPath = buildPath(params, view);
          const nextSeg = DEEP_ZOOM_LEVELS[deepIdx + 1].urlSegment;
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
          navigate(buildPath(params, DEEP_ZOOM_LEVELS[deepIdx - 1].id));
        } else if (view === "map") {
          navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`);
        } else if (view === "planet" && galaxyId && starId) {
          navigate(`/galaxy/${galaxyId}/star/${starId}`);
        } else if (view === "solarSystem" && galaxyId) {
          navigate(`/galaxy/${galaxyId}`);
        }
      },
    };

    const handleCameraPreset = (e) => {
      if (view !== "galaxy" || !controlsRef.current || !camera) return;
      const preset = e.detail;
      const controls = controlsRef.current;
      controls.target.set(0, 0, 0);
      const presets = {
        oblique: new THREE.Vector3(...CAMERA.position),
        edge: new THREE.Vector3(0, 920, 19800),
        top: new THREE.Vector3(0, 23800, 1200),
        core: new THREE.Vector3(0, 220, 620),
      };
      const targetPos = presets[preset];
      if (targetPos) {
        animateCamera(controls, targetPos, 1100);
      }
    };

    const handleKeyPress = createKeyboardListener(handlers);
    window.addEventListener("keydown", handleKeyPress);
    window.addEventListener("bituniverse:galaxy-camera-preset", handleCameraPreset);
    return () => {
      cameraAnimId++; // cancel any in-flight camera animation on rebind/unmount
      window.removeEventListener("keydown", handleKeyPress);
      window.removeEventListener("bituniverse:galaxy-camera-preset", handleCameraPreset);
    };
  }, [baseKeyOffset, onKeyOffsetChange, navigate, camera, setIsControlsVisible, setIsInfoVisible, setIsTourActive, setIsKeyLookupActive, setIsShareActive, setIsHistoryActive, setIsBruteForceActive, setIsAutoExploreActive, setIsBookmarksActive, setIsScaleComparisonActive, onGalaxySelect, view, params, hoveredChild, galaxyId, starId, planetId]);

  return (
    <>
      <ambientLight intensity={0.5} />
      <pointLight position={[10, 10, 10]} intensity={1} />
      <pointLight position={[0, 0, 0]} intensity={2} color="#ffffff" />

      {/* Background starfield — clean distant cosmos on galaxy view so the hero galaxy pops */}
      {(view === "galaxy" || view === "solarSystem" || view === "planet" || view === "grain" || view === "molecule" || view === "atom" || view === "quark") && (
        <Stars
          radius={view === "galaxy" ? 65000 : 420}
          depth={view === "galaxy" ? 28000 : 50}
          count={view === "galaxy" ? 7500 : view === "solarSystem" || view === "planet" ? 5000 : 1200}
          factor={view === "galaxy" ? 2.4 : 3}
          saturation={0.75}
          fade
          speed={0.0006}
          color="#dce8ff"
        />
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
        <GalaxiesView
          galaxyIndex={baseKeyOffset}
          onStarHover={onStarHover}
          onGalaxyConfig={onGalaxyConfig}
        />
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

      <BloomComposer
        radius={
          view === "galaxy"
            ? BLOOM_PARAMS.bloomRadius
            : view === "solarSystem"
              ? 0.58
              : ["planet", "map", "sector", "region", "area", "ground"].includes(view)
                ? 0.46
                : 0.55
        }
        threshold={
          view === "galaxy"
            ? BLOOM_PARAMS.bloomThreshold
            : view === "solarSystem"
              ? 0.64
              : view === "planet"
                ? 0.72
                : ["map", "sector", "region", "area", "ground"].includes(view)
                  ? 0.76
                  : 0.58
        }
        strength={
          view === "galaxy"
            ? BLOOM_PARAMS.bloomStrength
            : view === "solarSystem"
              ? 0.62
              : view === "planet"
                ? 0.42
                : ["map", "sector", "region", "area", "ground"].includes(view)
                  ? 0.34
                  : 0.68
        }
      />
    </>
  );
}

// Accessible HUD toggle button (real <button> so it is keyboard-focusable)
function HudToggleButton({ active = false, onClick, children }) {
  return (
    <Typography
      component="button"
      type="button"
      className="ui-hud-toggle"
      onClick={onClick}
      aria-pressed={active}
      sx={{
        background: "none", border: "none", padding: 0, font: "inherit",
        color: active ? "var(--theme-secondary)" : "var(--theme-accent)",
        fontSize: "0.5rem",
        cursor: "pointer", userSelect: "none",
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
  const [galaxyConfig, setGalaxyConfig] = useState(null);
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
    for (const lvl of DEEP_ZOOM_LEVELS) {
      const val = params[lvl.paramName];
      if (val !== undefined) labelParts.push(`${lvl.name} ${val}`);
    }
    return labelParts.join(" > ") || "Home";
  }, [view, params, galaxyId, starId, planetId]);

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
    const deepIdx = DEEP_ZOOM_LEVELS.findIndex((l) => l.id === view);
    if (deepIdx >= 0) {
      for (let i = 0; i <= deepIdx; i++) {
        const lvl = DEEP_ZOOM_LEVELS[i];
        const id = params[lvl.paramName];
        if (id == null) break;
        const crumbLabel = `${lvl.name} ${id}`;
        if (i === deepIdx) {
          items.push({ label: crumbLabel });
        } else {
          items.push({ label: crumbLabel, path: buildPath(params, lvl.id) });
        }
      }
    }

    return items;
  }, [view, params, galaxyId, starId, planetId]);

  const keyspacePosition = (parseInt(baseKeyOffset, 10) / TOTAL_GALAXIES) * 100;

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
    const deepIdx = DEEP_ZOOM_LEVELS.findIndex((l) => l.id === view);
    if (view === "galaxy") {
      navigate(`/galaxy/${galaxyId ?? 0}/star/0`);
    } else if (view === "solarSystem") {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/0`);
    } else if (view === "planet") {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}/region/${hoveredChild ?? 0}`);
    } else if (deepIdx >= 0 && deepIdx < DEEP_ZOOM_LEVELS.length - 1) {
      const currentPath = buildPath(params, view);
      const nextSeg = DEEP_ZOOM_LEVELS[deepIdx + 1].urlSegment;
      navigate(`${currentPath}/${nextSeg}/${hoveredChild ?? 0}`);
    }
  }, [view, galaxyId, starId, planetId, hoveredChild, params, navigate]);

  const stepUp = useCallback(() => {
    const deepIdx = DEEP_ZOOM_LEVELS.findIndex((l) => l.id === view);
    if (deepIdx > 0) {
      navigate(buildPath(params, DEEP_ZOOM_LEVELS[deepIdx - 1].id));
    } else if (view === "map") {
      navigate(`/galaxy/${galaxyId}/star/${starId}/planet/${planetId}`);
    } else if (view === "planet") {
      navigate(`/galaxy/${galaxyId}/star/${starId}`);
    } else if (view === "solarSystem") {
      navigate(`/galaxy/${galaxyId}`);
    }
  }, [view, galaxyId, starId, planetId, params, navigate]);

  const stepGalaxy = useCallback((delta) => {
    const cur = parseInt(galaxyId ?? baseKeyOffset ?? "0", 10) || 0;
    const next = ((cur + delta) % TOTAL_GALAXIES + TOTAL_GALAXIES) % TOTAL_GALAXIES;
    onKeyOffsetChange(next);
    navigate(`/galaxy/${next}`, { replace: true });
  }, [galaxyId, baseKeyOffset, onKeyOffsetChange, navigate]);

  const jumpRandomGalaxy = useCallback(() => {
    const randId = randomGalaxyId();
    onKeyOffsetChange(parseInt(randId, 10));
    navigate(`/galaxy/${randId}`, { replace: true });
  }, [onKeyOffsetChange, navigate]);

  const stepSiblingKey = useCallback((delta) => {
    if (view !== "quark") return;
    const cur = parseInt(stringId ?? "0", 10) || 0;
    const next = ((cur + delta) % VISIBLE_STRINGS + VISIBLE_STRINGS) % VISIBLE_STRINGS;
    const parentPath = buildPath(params, "atom");
    navigate(`${parentPath}/string/${next}`, { replace: true });
  }, [view, stringId, params, navigate]);

  const currentMeta = HIERARCHY_BY_VIEW[view] || HIERARCHY_BY_VIEW.galaxy;

  const handleStarSelect = useCallback((star) => {
    setSelectedStar(star || null);
    if (star) setSelectedPlanet(null);
  }, []);
  const handleCameraPreset = useCallback((preset) => {
    window.dispatchEvent(new CustomEvent("bituniverse:galaxy-camera-preset", { detail: preset }));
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
          onGalaxyConfig={setGalaxyConfig}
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
        <Box className="ui-scene-hud-middle" sx={{ flex: 1, display: "flex", overflow: "hidden" }}>
          {isInfoVisible && (
            <Box sx={{ width: 220, display: "flex", flexDirection: "column", gap: 0.75, p: 0.75, pointerEvents: "auto" }}>
              {view === "galaxy" && (
                <GalaxyLocationWidget
                  selectedBody={selectedBody}
                  galaxyConfig={galaxyConfig}
                  hoveredStar={selectedStar}
                  onPrevGalaxy={() => stepGalaxy(-1)}
                  onNextGalaxy={() => stepGalaxy(1)}
                  onRandomGalaxy={jumpRandomGalaxy}
                  onCameraPreset={handleCameraPreset}
                />
              )}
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
          <Box className="ui-scene-stepper" sx={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", pb: 1.25 }}>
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
              {view === "galaxy" ? (
                <>
                  <Typography
                    component="button"
                    type="button"
                    className="ui-scene-ascend"
                    onClick={() => stepGalaxy(-1)}
                    title="Previous Galaxy (←)"
                    sx={{
                      border: "1px solid rgba(77, 244, 255, 0.24)", padding: "2px 7px", font: "inherit",
                      fontSize: "0.52rem", cursor: "pointer", borderRadius: "999px",
                      color: "var(--theme-accent)", background: "rgba(77, 244, 255, 0.06)",
                    }}
                  >
                    ← Prev
                  </Typography>
                  <Typography sx={{ color: "#4df4ff", fontSize: "0.58rem", fontWeight: 700, letterSpacing: "0.04em" }}>
                    Galaxy #{(parseInt(galaxyId ?? baseKeyOffset ?? "0", 10) || 0).toLocaleString()}
                  </Typography>
                  <Typography
                    component="button"
                    type="button"
                    className="ui-scene-ascend"
                    onClick={() => stepGalaxy(1)}
                    title="Next Galaxy (→)"
                    sx={{
                      border: "1px solid rgba(77, 244, 255, 0.24)", padding: "2px 7px", font: "inherit",
                      fontSize: "0.52rem", cursor: "pointer", borderRadius: "999px",
                      color: "var(--theme-accent)", background: "rgba(77, 244, 255, 0.06)",
                    }}
                  >
                    Next →
                  </Typography>
                  <Typography
                    component="button"
                    type="button"
                    className="ui-scene-ascend"
                    onClick={jumpRandomGalaxy}
                    title="Jump to Random Galaxy (J)"
                    sx={{
                      border: "1px solid rgba(255, 97, 216, 0.28)", padding: "2px 7px", font: "inherit",
                      fontSize: "0.5rem", cursor: "pointer", borderRadius: "999px",
                      color: "#ff8ae2", background: "rgba(255, 97, 216, 0.08)",
                    }}
                  >
                    [J] Random
                  </Typography>
                </>
              ) : (
                <>
                  <Typography
                    component="button"
                    type="button"
                    className="ui-scene-ascend"
                    onClick={stepUp}
                    sx={{
                      border: "none", padding: "2px 6px", font: "inherit",
                      fontSize: "0.54rem", cursor: "pointer",
                      borderRadius: "4px",
                    }}
                  >
                    ↑ Ascend
                  </Typography>
                  <Typography sx={{ color: "var(--theme-text)", fontSize: "0.54rem", opacity: 0.5 }}>
                    {currentMeta.depth}/12
                  </Typography>
                  <Typography sx={{ color: view === "quark" ? "#ff61d8" : "#4df4ff", fontSize: "0.58rem", fontWeight: 700, letterSpacing: "0.06em" }}>
                    {currentMeta.name}
                  </Typography>
                </>
              )}

              {currentMeta.next ? (
                <Typography
                  component="button"
                  type="button"
                  className="ui-scene-dive"
                  onClick={stepDeeper}
                  sx={{
                    border: "1px solid rgba(77, 244, 255, 0.32)",
                    padding: "2px 8px",
                    font: "inherit",
                    color: "#4df4ff",
                    fontSize: "0.54rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    borderRadius: "999px",
                  }}
                >
                  ↓ Dive to {currentMeta.next}
                </Typography>
              ) : (
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  <Typography
                    component="button"
                    type="button"
                    className="ui-scene-key-nav"
                    onClick={() => stepSiblingKey(-1)}
                    sx={{
                      border: "1px solid rgba(255, 97, 216, 0.35)",
                      padding: "2px 7px",
                      font: "inherit",
                      color: "#ff8ae2",
                      fontSize: "0.52rem",
                      cursor: "pointer",
                      borderRadius: "999px",
                    }}
                  >
                    ← Prev Key
                  </Typography>
                  <Typography
                    component="button"
                    type="button"
                    className="ui-scene-key-nav"
                    onClick={() => stepSiblingKey(1)}
                    sx={{
                      border: "1px solid rgba(255, 97, 216, 0.35)",
                      padding: "2px 7px",
                      font: "inherit",
                      color: "#ff8ae2",
                      fontSize: "0.52rem",
                      cursor: "pointer",
                      borderRadius: "999px",
                    }}
                  >
                    Next Key →
                  </Typography>
                </Box>
              )}
            </Box>
            {view === "galaxy" && (
              <Typography
                sx={{
                  color: "var(--theme-accent)",
                  fontSize: "0.48rem",
                  opacity: 0.9,
                  mt: 0.5,
                  px: 1.25,
                  py: 0.25,
                  borderRadius: "999px",
                  background: "rgba(8, 6, 26, 0.72)",
                  letterSpacing: "0.05em",
                }}
              >
                Use ← / → keys to browse 1 trillion galaxies · [J] random · Click any star or press Enter to dive in
              </Typography>
            )}
          </Box>
          {isInfoVisible && (
            <Box className="ui-scene-hud-context" sx={{ width: 220, display: "flex", flexDirection: "column", gap: 0.75, p: 0.75, pointerEvents: "auto" }}>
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
