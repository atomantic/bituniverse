import React, { useEffect, useMemo } from "react";
import { Icon } from "./Icons";
import { DEEP_ZOOM_LEVELS, HIERARCHY_BY_VIEW, KEYS_PER_PLANET, KEYS_PER_STAR } from "../utils/keyspaceHierarchy";
import { TOTAL_KEYS, KEYS_PER_GALAXY } from "../utils/constants";
import { AGE_OF_UNIVERSE_SECONDS, formatCount, formatPow10, searchStats, superscript } from "../utils/bruteForce";

function bigIntLog10(bn) {
  const s = bn.toString();
  if (s === "0") return 0;
  const digits = s.length;
  const lead = parseFloat(s.slice(0, Math.min(15, digits)));
  return Math.log10(lead) + (digits - Math.min(15, digits));
}

function viewKeysLog10(view) {
  if (view === "galaxy") return bigIntLog10(KEYS_PER_GALAXY);
  if (view === "solarSystem") return bigIntLog10(KEYS_PER_STAR);
  if (view === "planet") return bigIntLog10(KEYS_PER_PLANET);
  const lvl = DEEP_ZOOM_LEVELS.find((l) => l.id === view);
  if (lvl) return bigIntLog10(lvl.keysPerUnit);
  return null;
}

const QUANTITIES = [
  { id: "people-met", label: "People you'll meet in a lifetime", log10: 4.0, note: "~10,000", flavor: "social" },
  { id: "btc-used", label: "Used Bitcoin addresses (ever)", log10: 8.65, note: "~4.5 × 10⁸", flavor: "btc" },
  { id: "earth-pop", label: "Humans alive on Earth", log10: 9.9, note: "~8 billion", flavor: "world" },
  { id: "milky-stars", label: "Stars in the Milky Way", log10: 11.4, note: "~250 billion", flavor: "cosmic" },
  { id: "obs-galaxies", label: "Galaxies in the observable universe", log10: 12.0, note: "~10¹²", flavor: "cosmic" },
  { id: "earth-sand", label: "Grains of sand on Earth", log10: 19.0, note: "~7.5 × 10¹⁸", flavor: "world" },
  { id: "obs-stars", label: "Stars in the observable universe", log10: 23.4, note: "~10²³", flavor: "cosmic" },
  { id: "human-atoms", label: "Atoms in the human body", log10: 27.85, note: "~7 × 10²⁷", flavor: "world" },
  { id: "earth-atoms", label: "Atoms in the Earth", log10: 50.1, note: "~1.3 × 10⁵⁰", flavor: "world" },
  { id: "sun-atoms", label: "Atoms in the Sun", log10: 57.1, note: "~1.2 × 10⁵⁷", flavor: "cosmic" },
  { id: "milky-atoms", label: "Atoms in the Milky Way", log10: 68.0, note: "~10⁶⁸", flavor: "cosmic" },
  { id: "keyspace", label: "SHA-256 keyspace (2²⁵⁶)", log10: 77.06, note: "~1.16 × 10⁷⁷", flavor: "keyspace" },
  { id: "obs-atoms", label: "Atoms in the observable universe", log10: 80.0, note: "~10⁸⁰", flavor: "cosmic" },
  { id: "chess-games", label: "Possible chess games (Shannon)", log10: 120.0, note: "~10¹²⁰", flavor: "abstract" },
];

const FLAVOR_COLOR = {
  social: "rgba(180, 184, 224, 0.58)",
  world: "rgba(123, 255, 160, 0.65)",
  cosmic: "rgba(186, 152, 255, 0.78)",
  abstract: "rgba(255, 155, 61, 0.68)",
  btc: "rgba(247, 147, 26, 0.92)",
  keyspace: "rgba(77, 244, 255, 0.95)",
};

// Footnote thought experiment: everyone alive, a billion keys a second each,
// for the whole age of the universe. Uses the population bar above.
const EVERYONE = searchStats(
  10 ** QUANTITIES.find((q) => q.id === "earth-pop").log10 * 1e9,
  AGE_OF_UNIVERSE_SECONDS,
);

const AXIS_MIN = 0;
const AXIS_MAX = 130;
const TICKS = [0, 20, 40, 60, 80, 100, 120];

function barPercent(log10) {
  return Math.max(0, Math.min(100, ((log10 - AXIS_MIN) / (AXIS_MAX - AXIS_MIN)) * 100));
}

export default function ScaleComparison({ active, onClose, view }) {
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

  const currentLog10 = useMemo(() => viewKeysLog10(view), [view]);
  const rows = useMemo(() => [...QUANTITIES].sort((a, b) => a.log10 - b.log10), []);

  if (!active) return null;

  const totalKeysLog = bigIntLog10(TOTAL_KEYS);

  return (
    <div className="shade" onClick={onClose}>
      <section
        className="panel compare"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scale-comparison-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="circle dismiss" aria-label="Close Compare scales" onClick={onClose}>
          <Icon name="close" />
        </button>
        <div className="kicker">Logarithmic scale</div>
        <h2 id="scale-comparison-title">Compare scales</h2>
        <p className="panel-lead">
          Each 10 orders of magnitude is a 10-billion-fold jump. The cyan bar is the full SHA-256
          keyspace ({totalKeysLog.toFixed(2)} orders of magnitude); the orange bar is every Bitcoin
          address ever used.
        </p>

        <div className="compare-chart">
          {rows.map((q) => (
            <ComparisonRow
              key={q.id}
              label={q.label}
              note={q.note}
              log10={q.log10}
              color={FLAVOR_COLOR[q.flavor]}
              isKeyspace={q.flavor === "keyspace"}
              currentLog10={currentLog10}
            />
          ))}

          {currentLog10 != null && (
            <ComparisonRow
              label={`Current view (${labelForView(view)})`}
              note={currentLog10 === 0 ? "1 key" : `~${formatCount(10 ** currentLog10)} keys`}
              log10={currentLog10}
              color="rgba(255, 224, 102, 0.94)"
              isCurrent
              currentLog10={null}
            />
          )}

          <div className="compare-axis-row" aria-hidden="true">
            <div className="compare-axis">
              {TICKS.map((t) => (
                <span key={t} className="compare-tick" style={{ left: `${barPercent(t)}%` }}>
                  {t === 0 ? "10⁰" : `10${superscript(t)}`}
                </span>
              ))}
            </div>
          </div>
        </div>

        <p className="compare-footnote">
          Even if every person on Earth had checked a billion keys per second since the Big Bang,
          together they would have tried just 1 key in every {formatPow10(EVERYONE.logShort)}.
          Bitcoin&apos;s security rests entirely on this absurd emptiness.
        </p>
      </section>
    </div>
  );
}

function ComparisonRow({ label, note, log10, color, isKeyspace, isCurrent, currentLog10 }) {
  const pct = barPercent(log10);
  const showCurrentMarker = currentLog10 != null && Math.abs(currentLog10 - log10) < 0.4;
  const rowClass = isKeyspace
    ? "compare-row keyspace"
    : isCurrent
      ? "compare-row current"
      : "compare-row";

  return (
    <div className={rowClass}>
      <span className="compare-label">{label}</span>
      <span className="compare-note">{note}</span>
      <div className="compare-bar-track">
        <div
          className="compare-bar-fill"
          style={{
            width: `${pct}%`,
            background: color,
            boxShadow: isKeyspace
              ? "0 0 12px rgba(77, 244, 255, 0.55)"
              : isCurrent
                ? "0 0 10px rgba(255, 224, 102, 0.5)"
                : "none",
          }}
        />
        {showCurrentMarker && (
          <div className="compare-marker" style={{ left: `${barPercent(currentLog10)}%` }} />
        )}
      </div>
    </div>
  );
}

function labelForView(view) {
  return HIERARCHY_BY_VIEW[view]?.name ?? view;
}
