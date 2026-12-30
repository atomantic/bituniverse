import React, { useEffect, useRef, useState } from "react";
import { HIERARCHY_LEVELS } from "../utils/keyspaceHierarchy";
import { Icon } from "./Icons";

export const TOUR_STEP_MS = 5500;
const MIN_RESUME_MS = 400;
const MAX_LABEL_CHARS = 28;

// One coordinate, revealed one scale at a time.
export const TOUR_TARGET = {
  galaxyId: 0,
  starId: 42,
  planetId: 3,
  regionId: 24,
  sectorId: 10,
  areaId: 5,
  groundId: 12,
  grainId: 100,
  moleculeId: 42,
  atomId: 250,
  quarkId: 99,
  stringId: 42,
};

export const CAPTIONS = [
  "Imagine a trillion galaxies. Together they map the 2²⁵⁶ possible patterns of 256 bits.",
  "Choose one star system. It marks about a thousandth of this galaxy’s range.",
  "Ten planets divide this system. Each one still holds about 10⁶¹ possibilities.",
  "We’ve picked one region out of ten million. The grid shows a sample of its sectors.",
  "Each step through this landscape cuts the search space by another factor of ten million.",
  "This small patch still represents a number with 41 digits.",
  "Zoom down to the ground. Now choose just one grain from ten million.",
  "Even a single grain holds more than a hundred trillion trillion possibilities.",
  "Inside that grain, one molecule still holds over ten billion billion values.",
  "An atom brings us down to roughly a trillion possibilities.",
  "One quark contains about 116,000 individual points. We’re one step away.",
  "One point out of 2²⁵⁶. Each crystal on the loop represents one of its 256 bits.",
];

export function formatTourContext({ label, hex, custom } = {}) {
  const cleanLabel = typeof label === "string" ? label.trim() : "";
  if (cleanLabel) {
    const clipped =
      cleanLabel.length > MAX_LABEL_CHARS
        ? cleanLabel.slice(0, MAX_LABEL_CHARS - 1).trimEnd() + "…"
        : cleanLabel;
    return `Tracing “${clipped}”`;
  }
  const cleanHex = typeof hex === "string" ? hex.trim().replace(/^0x/i, "").toUpperCase() : "";
  if (custom && cleanHex) {
    return `Tracing ···${cleanHex.slice(-8)}`;
  }
  return "Guided tour";
}

export function formatStepFactor(index, range) {
  const level = HIERARCHY_LEVELS[index];
  if (!level) return "";
  if (index === 0) {
    if (range?.count != null && range.count < level.keysPerUnit) {
      return "Remainder galaxy";
    }
    return "1 of 10¹² galaxies";
  }
  if (index === 1) {
    if (range?.siblings != null && range.siblings < 1000n) {
      return `÷ ${Number(range.siblings).toLocaleString("en-US")}`;
    }
    return "÷ 1,000";
  }
  if (index === 2) {
    if (range?.siblings != null && range.siblings < 10n) {
      return `÷ ${Number(range.siblings).toLocaleString("en-US")}`;
    }
    return "÷ 10";
  }
  if (index < HIERARCHY_LEVELS.length - 1) {
    if (range?.siblings != null && range.siblings < 10000000n) {
      return `÷ ${Number(range.siblings).toLocaleString("en-US")}`;
    }
    return "÷ 10⁷";
  }
  const finalSiblings = range?.siblings ?? level.total;
  return `÷ ${Number(finalSiblings).toLocaleString("en-US")}`;
}

export function getTourCaption(index, range) {
  const level = HIERARCHY_LEVELS[index];
  if (!level) return "";
  if (range?.count != null && range.count < level.keysPerUnit) {
    if (index === 0) {
      return "This remainder galaxy holds the leftover values past the first trillion full galaxies.";
    }
    return "This is the partial range left over at the end of its parent.";
  }
  return CAPTIONS[index] ?? "";
}

export function describeTourStep(index, { range, label, hex, custom, paused } = {}) {
  const last = index === CAPTIONS.length - 1;
  return {
    last,
    caption: getTourCaption(index, range),
    contextLabel: formatTourContext({ label, hex, custom }),
    stepFactor: formatStepFactor(index, range),
    statusHint: last ? "Arrived · Drag to orbit" : paused ? "Paused · Drag to orbit" : null,
    canOrbit: Boolean(paused || last),
  };
}

export default function GuidedTour({
  index,
  move,
  finish,
  close,
  paused,
  setPaused,
  label,
  hex,
  custom,
  range,
}) {
  const [hidden, setHidden] = useState(() =>
    typeof document !== "undefined" ? document.hidden : false,
  );
  const primaryRef = useRef(null);
  const remainingRef = useRef(TOUR_STEP_MS);
  const startedAtRef = useRef(null);
  // A new tour can open on the stop the previous one was showing, so the index alone is not enough.
  const stopKey = `${hex}:${index}`;
  const prevStopRef = useRef(stopKey);

  const meta = describeTourStep(index, { range, label, hex, custom, paused });
  const { last } = meta;

  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (prevStopRef.current !== stopKey) {
      prevStopRef.current = stopKey;
      remainingRef.current = TOUR_STEP_MS;
    }
    if (paused || last || hidden) return undefined;
    const wait = Math.max(remainingRef.current, MIN_RESUME_MS);
    startedAtRef.current = performance.now();
    const timer = setTimeout(() => {
      remainingRef.current = TOUR_STEP_MS;
      move(index + 1);
    }, wait);
    return () => {
      clearTimeout(timer);
      if (startedAtRef.current != null) {
        const elapsed = performance.now() - startedAtRef.current;
        remainingRef.current = Math.max(remainingRef.current - elapsed, MIN_RESUME_MS);
        startedAtRef.current = null;
      }
    };
  }, [index, stopKey, move, paused, last, hidden]);

  return (
    <div className="tour">
      <div className="tour-meta">
        <span className="tour-context">{meta.contextLabel}</span>
        <span className="tour-factor">{meta.stepFactor}</span>
        {meta.statusHint && <span className="tour-status">{meta.statusHint}</span>}
      </div>
      <div className="tour-caption" key={index}>
        {meta.caption}
      </div>
      <div
        className="tour-progress"
        aria-hidden="true"
        style={{ "--tour-step-progress": (index + 1) / CAPTIONS.length }}
      >
        <div
          key={stopKey}
          className={last ? "tour-progress-fill done" : "tour-progress-fill"}
          style={
            last
              ? undefined
              : {
                  animationDuration: `${TOUR_STEP_MS}ms`,
                  animationPlayState: paused || hidden ? "paused" : "running",
                }
          }
        />
      </div>
      <div className="actions">
        <button
          type="button"
          className="circle"
          aria-disabled={!index}
          aria-label="Previous stop"
          onClick={(event) => {
            if (!index) return;
            if (index === 1 && event.currentTarget === document.activeElement) {
              primaryRef.current?.focus({ preventScroll: true });
            }
            move(index - 1);
          }}
        >
          <Icon name="left" />
        </button>
        <button
          ref={primaryRef}
          type="button"
          className="primary"
          onClick={last ? finish : () => setPaused(!paused)}
        >
          {last ? (
            "Inspect bits"
          ) : (
            <>
              <Icon name={paused ? "play" : "pause"} size={15} />
              {paused ? "Resume" : "Pause"}
            </>
          )}
        </button>
        <button
          type="button"
          className="circle"
          aria-disabled={last}
          aria-label="Next stop"
          onClick={(event) => {
            if (last) return;
            if (index === CAPTIONS.length - 2 && event.currentTarget === document.activeElement) {
              primaryRef.current?.focus({ preventScroll: true });
            }
            move(index + 1);
          }}
        >
          <Icon name="right" />
        </button>
        <button
          type="button"
          className="circle"
          aria-label="End tour"
          title="End tour"
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}
