import React, { useEffect, useRef, useCallback, useState } from "react";
import { Icon } from "./Icons";
import { useNavigate } from "../utils/router";
import {
  HIERARCHY_LEVELS,
  DEEP_ZOOM_LEVELS,
  STARS_PER_GALAXY,
  PLANETS_PER_STAR,
  buildHierarchyPath,
  randomGalaxyId,
} from "../utils/keyspaceHierarchy";

const STEP_PAUSES = {
  galaxy: 4000,
  star: 3500,
  planet: 3500,
  string: 5000,
};

// Steps the auto-explorer takes, with pause duration (ms) at each
const EXPLORE_STEPS = HIERARCHY_LEVELS.map((level) => ({
  level: level.id,
  pause: STEP_PAUSES[level.id] ?? 3000,
  label: level.name,
}));

// Random int in [0, max)
function randInt(max) {
  return Math.floor(Math.random() * max);
}

// Build the URL path for a given step index using the stored random choices
function buildPathForStep(stepIdx, choices) {
  return buildHierarchyPath(EXPLORE_STEPS[stepIdx].level, choices);
}

export default function AutoExplore({ active, onClose }) {
  const navigate = useNavigate();
  const timerRef = useRef(null);
  const stopRef = useRef(null);
  const activeRef = useRef(active);
  const [currentStep, setCurrentStep] = useState(0);
  const [cycleCount, setCycleCount] = useState(0);
  const choicesRef = useRef(null);

  // Keep activeRef in sync
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  // Generate random choices for one full cycle
  const generateChoices = useCallback(() => {
    const choices = {
      galaxyId: randomGalaxyId(),
      starId: randInt(Number(STARS_PER_GALAXY)),
      planetId: randInt(Number(PLANETS_PER_STAR)),
    };
    for (const level of DEEP_ZOOM_LEVELS) {
      choices[level.paramName] = randInt(level.visible);
    }
    choicesRef.current = choices;
    return choices;
  }, []);

  const stepRef = useRef(0);

  // Advance to the next step. Side effects (navigation, timers) live outside
  // any setState updater — React may double-invoke updaters, which would
  // duplicate the timeout chain and make the explorer accelerate.
  const advanceStep = useCallback(() => {
    if (!activeRef.current) return;

    let next = stepRef.current + 1;
    if (next >= EXPLORE_STEPS.length) {
      setCycleCount((c) => c + 1);
      generateChoices();
      next = 0;
    }
    stepRef.current = next;
    setCurrentStep(next);
    navigate(buildPathForStep(next, choicesRef.current), { replace: true });
    timerRef.current = setTimeout(() => advanceStep(), EXPLORE_STEPS[next].pause);
  }, [navigate, generateChoices]);

  // Start/stop the auto-explore loop
  useEffect(() => {
    if (active) {
      stopRef.current?.focus({ preventScroll: true });
      // Start: generate choices and navigate to the first step
      const choices = generateChoices();
      stepRef.current = 0;
      setCurrentStep(0);
      setCycleCount(0);
      const path = buildPathForStep(0, choices);
      navigate(path);
      timerRef.current = setTimeout(() => advanceStep(), EXPLORE_STEPS[0].pause);
    } else {
      // Stop
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [active, navigate, generateChoices, advanceStep]);

  // Close on Escape or any non-modifier keypress
  useEffect(() => {
    if (!active) return;
    const handleKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Let Escape and 'a' close auto-explore
      if (e.key === "Escape" || e.key.toLowerCase() === "a") {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [active, onClose]);

  if (!active) return null;

  return (
    <button ref={stopRef} className="glass auto-stop" onClick={onClose}>
      <Icon name="pause" size={15}/> Stop auto-explore
      <span>{cycleCount + 1} · {currentStep + 1}/{EXPLORE_STEPS.length}</span>
    </button>
  );
}
