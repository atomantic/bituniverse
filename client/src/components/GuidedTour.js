import React, { useEffect, useState } from "react";
import { Icon } from "./Icons";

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

export default function GuidedTour({ index, move, finish, close, paused, setPaused }) {
  const [hidden, setHidden] = useState(document.hidden);
  const last = index === CAPTIONS.length - 1;
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    if (paused || last || hidden) return;
    const timer = setTimeout(() => move(index + 1), 5500);
    return () => clearTimeout(timer);
  }, [index, move, paused, last, hidden]);

  return (
    <div className="tour">
      <div className="tour-caption" key={index} aria-live="polite">
        {CAPTIONS[index]}
      </div>
      <div className="actions">
        <button
          className="circle"
          disabled={!index}
          aria-label="Previous stop"
          onClick={() => move(index - 1)}
        >
          <Icon name="left" />
        </button>
        {last ? (
          <button className="primary" onClick={finish}>
            Inspect bits
          </button>
        ) : (
          <button className="primary" onClick={() => setPaused(!paused)}>
            <Icon name={paused ? "play" : "pause"} size={15} />
            {paused ? "Resume" : "Pause"}
          </button>
        )}
        <button className="circle" disabled={last} aria-label="Next stop" onClick={() => move(index + 1)}>
          <Icon name="right" />
        </button>
        <button className="circle" aria-label="End tour" title="End tour" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}
