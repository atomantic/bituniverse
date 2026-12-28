import React, { useState, useEffect } from "react";
import { Icon } from "./Icons";
import {
  AGE_OF_UNIVERSE_SECONDS,
  AGE_STEP,
  COMPUTER_PRESETS,
  KEYSPACE_LOG10,
  LAST_STEP,
  formatCount,
  formatCoverage,
  formatPow10,
  formatTime,
  insight,
  searchStats,
  spoken,
  stepToSeconds,
} from "../utils/bruteForce";

export default function BruteForceCalculator({ active, onClose }) {
  const [presetIdx, setPresetIdx] = useState(3); // default: all computers on Earth
  const [step, setStep] = useState(AGE_STEP); // default: the age of the universe

  useEffect(() => {
    if (!active) return;
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [active, onClose]);

  if (!active) return null;

  const preset = COMPUTER_PRESETS[presetIdx];
  const totalRate = preset.value * preset.rate;
  const elapsedSeconds = stepToSeconds(step);
  const universeAges = elapsedSeconds / AGE_OF_UNIVERSE_SECONDS;
  const { logChecked, logShort, exhausted, totalSeconds, universes } = searchStats(totalRate, elapsedSeconds);
  const barWidth = Math.min(10 ** (2 - logShort), 100);

  return (
    <div className="shade" onClick={onClose}>
      <section
        className="panel calc"
        role="dialog"
        aria-modal="true"
        aria-labelledby="brute-force-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="circle dismiss" aria-label="Close Time calculator" onClick={onClose}>
          <Icon name="close" />
        </button>
        <div className="kicker">256-bit security</div>
        <h2 id="brute-force-title">Time calculator</h2>
        <p className="panel-lead">
          How long would it take to find a specific key in the 256-bit keyspace ({formatPow10(KEYSPACE_LOG10)} total keys)?
          Adjust the computing power and see why brute force is impossible.
        </p>

        <div className="panel-section">
          <div className="section-head">
            <h3>Computing power</h3>
            <span className="metric">{formatCount(totalRate)} keys/s</span>
          </div>
          <div className="presets" role="group" aria-label="Computing power presets">
            {COMPUTER_PRESETS.map((p, i) => (
              <button
                key={p.label}
                type="button"
                className="chip"
                aria-pressed={presetIdx === i}
                onClick={() => setPresetIdx(i)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="panel-section">
          <div className="section-head">
            <label htmlFor="calc-elapsed">Time elapsed</label>
            <span className="metric">{formatTime(elapsedSeconds)}</span>
          </div>
          <input
            id="calc-elapsed"
            className="slider"
            type="range"
            aria-label="Time elapsed"
            aria-valuetext={spoken(formatTime(elapsedSeconds))}
            min={0}
            max={LAST_STEP}
            step={1}
            value={step}
            onChange={(e) => setStep(Number(e.target.value))}
          />
          <div className="slider-scale">
            <span>1 second</span>
            <span>10⁷⁰ universe ages</span>
          </div>
        </div>

        <div className="calc-card">
          <ResultRow label="Keys checked per second" value={formatCount(totalRate)} />
          {universeAges > 1.01 && (
            <ResultRow label="Universe ages elapsed" value={`${formatCount(universeAges)}×`} />
          )}
          <ResultRow
            label="Keys checked"
            value={exhausted ? `${formatPow10(KEYSPACE_LOG10)} (all of them)` : formatCount(10 ** logChecked)}
          />
          <ResultRow label="Keyspace covered" value={formatCoverage(logShort)} highlight />
          <div className="progress-track" aria-hidden="true">
            {/* The bar is almost always invisibly thin — that's the point.
                The 2 in the exponent converts the keyspace fraction to a percent. */}
            <div className="progress-fill" style={{ width: `${barWidth}%` }} />
          </div>
          <ResultRow label="Time to search all keys" value={formatTime(totalSeconds)} />
          <ResultRow
            label="That's about"
            value={universes < 1 ? "less than one universe lifetime" : `${formatCount(universes)} universe lifetimes`}
          />
        </div>

        <div className="calc-insight">
          <div className="insight-label">Insight</div>
          <p aria-live="polite">{insight(preset, elapsedSeconds)}</p>
        </div>
      </section>
    </div>
  );
}

function ResultRow({ label, value, highlight }) {
  return (
    <div className="calc-row">
      <span>{label}</span>
      <span className={highlight ? "metric highlight" : "metric"}>{value}</span>
    </div>
  );
}
