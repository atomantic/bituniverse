// @vitest-environment happy-dom
import React, { useCallback, useState } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import GuidedTour, {
  CAPTIONS,
  TOUR_STEP_MS,
  TOUR_TARGET,
  describeTourStep,
  formatStepFactor,
  formatTourContext,
  getTourCaption,
} from "./GuidedTour";
import { HIERARCHY_LEVELS, keyToLocation, resolveLocation } from "../utils/keyspaceHierarchy";
import { TOTAL_KEYS } from "../utils/constants";

describe("GuidedTour helpers", () => {
  it("formats default tour, phrase traces (with clipping), and hex traces", () => {
    expect(formatTourContext({})).toBe("Guided tour");
    expect(formatTourContext({ hex: "000000000000002a", custom: false })).toBe("Guided tour");
    expect(formatTourContext({ label: "  Hello, universe  ", custom: true })).toBe(
      "Tracing “Hello, universe”",
    );
    expect(
      formatTourContext({
        label: "A remarkably long public phrase that exceeds twenty-eight characters",
        custom: true,
      }),
    ).toBe("Tracing “A remarkably long public ph…”");
    expect(
      formatTourContext({
        hex: "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        custom: true,
      }),
    ).toBe("Tracing ···F20015AD");
  });

  it("reports exact narrowing scale factors across all 12 levels including remainder buckets", () => {
    const expected = [
      "1 of 10¹² galaxies",
      "÷ 1,000",
      "÷ 10",
      "÷ 10⁷",
      "÷ 10⁷",
      "÷ 10⁷",
      "÷ 10⁷",
      "÷ 10⁷",
      "÷ 10⁷",
      "÷ 10⁷",
      "÷ 10⁷",
      "÷ 115,792",
    ];
    HIERARCHY_LEVELS.forEach((level, idx) => {
      const range = resolveLocation(level.id, TOUR_TARGET);
      expect(formatStepFactor(idx, range)).toBe(expected[idx]);
    });

    // Final partial remainder bucket at the very end of 2^256
    const maxLoc = keyToLocation((TOTAL_KEYS - 1n).toString(16));
    const lastGalaxy = resolveLocation("galaxy", maxLoc);
    expect(formatStepFactor(0, lastGalaxy)).toBe("Remainder galaxy");
    const lastKey = resolveLocation("string", maxLoc);
    expect(formatStepFactor(11, lastKey)).toBe(
      `÷ ${Number(lastKey.siblings).toLocaleString("en-US")}`,
    );
  });

  it("switches to partial-range narration on remainder buckets without altering full stops", () => {
    const maxLoc = keyToLocation((TOTAL_KEYS - 1n).toString(16));
    const lastGalaxy = resolveLocation("galaxy", maxLoc);
    const lastPlanet = resolveLocation("planet", maxLoc);
    const lastQuark = resolveLocation("quark", maxLoc);
    const lastKey = resolveLocation("string", maxLoc);

    expect(getTourCaption(0, lastGalaxy)).toContain("remainder galaxy");
    expect(getTourCaption(2, lastPlanet)).toBe(
      "This is the partial range left over at the end of its parent.",
    );
    expect(getTourCaption(10, lastQuark)).toBe(
      "This is the partial range left over at the end of its parent.",
    );
    expect(getTourCaption(11, lastKey)).toBe(CAPTIONS[11]);

    const planetHtml = renderToStaticMarkup(
      <GuidedTour
        index={2}
        move={() => {}}
        finish={() => {}}
        close={() => {}}
        paused={true}
        setPaused={() => {}}
        range={lastPlanet}
      />,
    );
    expect(planetHtml).toContain("partial range left over");
    expect(planetHtml).not.toContain("10⁶¹");
  });

  it("describes orbit availability and status hints for playing, paused, and arrived stops", () => {
    const planetRange = resolveLocation("planet", TOUR_TARGET);
    const playing = describeTourStep(2, { range: planetRange, paused: false });
    expect(playing.last).toBe(false);
    expect(playing.canOrbit).toBe(false);
    expect(playing.statusHint).toBeNull();
    expect(playing.stepFactor).toBe("÷ 10");

    const paused = describeTourStep(2, {
      range: planetRange,
      label: "Hello, universe",
      custom: true,
      paused: true,
    });
    expect(paused.canOrbit).toBe(true);
    expect(paused.contextLabel).toBe("Tracing “Hello, universe”");
    expect(paused.statusHint).toBe("Paused · Drag to orbit");

    const arrived = describeTourStep(11, {
      range: resolveLocation("string", TOUR_TARGET),
      paused: false,
    });
    expect(arrived.last).toBe(true);
    expect(arrived.canOrbit).toBe(true);
    expect(arrived.statusHint).toBe("Arrived · Drag to orbit");
  });

  it("renders accessible controls, context, factor pill, and synced progress bar", () => {
    const range = resolveLocation("planet", TOUR_TARGET);
    const html = renderToStaticMarkup(
      <GuidedTour
        index={2}
        move={() => {}}
        finish={() => {}}
        close={() => {}}
        paused={true}
        setPaused={() => {}}
        label="Hello, universe"
        custom={true}
        range={range}
      />,
    );

    expect(html).toContain("Tracing “Hello, universe”");
    expect(html).toContain("÷ 10");
    expect(html).toContain("Paused · Drag to orbit");
    expect(html).toContain(`animation-duration:${TOUR_STEP_MS}ms`);
    expect(html).toContain("animation-play-state:paused");
    expect(html).toContain('aria-label="Previous stop"');
    expect(html).toContain('aria-label="Next stop"');
    expect(html).toContain('aria-label="End tour"');
    expect(html).toContain("Resume");

    const lastHtml = renderToStaticMarkup(
      <GuidedTour
        index={11}
        move={() => {}}
        finish={() => {}}
        close={() => {}}
        paused={false}
        setPaused={() => {}}
        range={resolveLocation("string", TOUR_TARGET)}
      />,
    );
    expect(lastHtml).toContain("Arrived · Drag to orbit");
    expect(lastHtml).toContain("Inspect bits");
    expect(lastHtml).toContain("tour-progress-fill done");
  });
});

describe("GuidedTour previous stop focus", () => {
  it("keeps the first stop reachable and transfers focus to the primary control", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    let index = 1;
    const move = vi.fn((nextIndex) => {
      index = nextIndex;
      act(() => root.render(<TourAtIndex index={index} move={move} />));
    });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    function TourAtIndex({ index: currentIndex, move: moveTour }) {
      return (
        <GuidedTour
          index={currentIndex}
          move={moveTour}
          finish={() => {}}
          close={() => {}}
          paused={true}
          setPaused={() => {}}
        />
      );
    }

    try {
      act(() => root.render(<TourAtIndex index={index} move={move} />));
      const previous = host.querySelector('[aria-label="Previous stop"]');
      previous.focus();
      expect(previous.getAttribute("aria-disabled")).toBe("false");
      act(() => previous.click());
      expect(move).toHaveBeenCalledWith(0);
      expect(host.querySelector('[aria-label="Previous stop"]').getAttribute("aria-disabled")).toBe("true");
      expect(document.activeElement).toBe(host.querySelector(".primary"));

      const firstStopPrevious = host.querySelector('[aria-label="Previous stop"]');
      expect(firstStopPrevious.disabled).toBe(false);
      act(() => firstStopPrevious.click());
      expect(move).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  });
});

function TourHarness({ start }) {
  const [index, setIndex] = useState(start);
  const [paused, setPaused] = useState(false);
  const move = useCallback((next) => setIndex(next), []);
  return (
    <GuidedTour
      index={index}
      move={move}
      finish={() => {}}
      close={() => {}}
      paused={paused}
      setPaused={setPaused}
    />
  );
}

describe("GuidedTour timers and tab visibility", () => {
  let host;
  let root;
  const stop = () => CAPTIONS.indexOf(host.querySelector(".tour-caption").textContent);
  const primary = () => host.querySelector(".primary");
  const isPaused = () => primary().textContent.trim() === "Resume";
  const advance = (ms) => act(async () => vi.advanceTimersByTimeAsync(ms));
  const tap = (el) => act(() => el.click());
  const setHidden = (value) =>
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
  const dispatchVisibility = () => act(() => document.dispatchEvent(new Event("visibilitychange")));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    // Undo the own-property override so later tests see the real document.hidden again.
    delete document.hidden;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const mount = (start) => act(() => root.render(<TourHarness start={start} />));

  it("holds the stop while paused, then resumes with the time that was left", async () => {
    mount(0);
    await advance(3000);
    tap(primary());
    expect(isPaused()).toBe(true);

    await advance(60000);
    expect(stop()).toBe(0);

    tap(primary());
    expect(isPaused()).toBe(false);
    await advance(2490);
    expect(stop()).toBe(0);
    await advance(20);
    expect(stop()).toBe(1);
  });

  it("gives a stop with less than the minimum resume time left at least 400 ms after resume", async () => {
    mount(0);
    await advance(5200);
    tap(primary());
    await advance(60000);
    expect(stop()).toBe(0);

    tap(primary());
    await advance(390);
    expect(stop()).toBe(0);
    await advance(20);
    expect(stop()).toBe(1);
  });

  it("pauses auto-advance while the tab is hidden and resumes with the time that was left", async () => {
    mount(0);
    await advance(2000);
    setHidden(true);
    dispatchVisibility();
    await advance(60000);
    expect(stop()).toBe(0);

    setHidden(false);
    dispatchVisibility();
    await advance(3490);
    expect(stop()).toBe(0);
    await advance(20);
    expect(stop()).toBe(1);
  });

  it("moves focus to Inspect bits when stepping from stop 11 to the last stop", () => {
    mount(10);
    const next = host.querySelector('[aria-label="Next stop"]');
    next.focus();
    tap(next);

    expect(stop()).toBe(11);
    expect(host.querySelector('[aria-label="Next stop"]').getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(primary());
    expect(primary().textContent).toBe("Inspect bits");
  });
});
