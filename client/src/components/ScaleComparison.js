import React, { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icons";
import { TOTAL_KEYS } from "../utils/constants";
import { formatPow10, superscript } from "../utils/bruteForce";
import {
  BITUNIVERSE_LEVEL_SCALES,
  EVERYONE_SEARCH_STATS,
  SCALE_TICKS,
  barPercent,
  bigIntLog10,
  buildComparisonChartRows,
  describeLevelComparison,
  getLevelScale,
} from "../utils/scaleComparison";

export default function ScaleComparison({ active, onClose, view, onSelectLevel }) {
  const current = getLevelScale(view);
  const [selectedId, setSelectedId] = useState(current.id);
  const [focusedIdx, setFocusedIdx] = useState(null);
  const stripRef = useRef(null);

  useEffect(() => {
    if (active) {
      setSelectedId(getLevelScale(view).id);
      setFocusedIdx(null);
    }
  }, [active, view]);

  useEffect(() => {
    if (!active) return undefined;
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [active, onClose]);

  const selected = getLevelScale(selectedId);
  const comparison = useMemo(() => describeLevelComparison(selected.id), [selected.id]);
  const rows = useMemo(
    () => buildComparisonChartRows(selected.id, current.id),
    [selected.id, current.id],
  );

  useEffect(() => {
    if (!active || !stripRef.current) return;
    const btn = stripRef.current.children[selected.index];
    if (!btn || typeof btn.scrollIntoView !== "function") return;
    const reduced =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    btn.scrollIntoView({
      inline: "nearest",
      block: "nearest",
      behavior: reduced ? "instant" : "smooth",
    });
  }, [active, selected.index]);

  if (!active) return null;

  const totalKeysLog = bigIntLog10(TOTAL_KEYS);
  const isCurrent = selected.id === current.id;

  function browseLevels(event, i) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = BITUNIVERSE_LEVEL_SCALES.length - 1;
    const target = {
      ArrowLeft: Math.max(0, i - 1),
      ArrowRight: Math.min(last, i + 1),
      Home: 0,
      End: last,
    }[event.key];
    if (target == null) return;
    event.preventDefault();
    event.stopPropagation();
    const nextLevel = BITUNIVERSE_LEVEL_SCALES[target];
    setSelectedId(nextLevel.id);
    setFocusedIdx(target);
    stripRef.current?.children[target]?.focus();
  }

  return (
    <div className="shade" onClick={onClose}>
      <section
        className="panel compare"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scale-comparison-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="circle dismiss"
          aria-label="Close Compare scales"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
        <div className="kicker">Logarithmic scale</div>
        <h2 id="scale-comparison-title">Compare scales</h2>
        <p className="panel-lead">
          Each 10 orders of magnitude is a 10-billion-fold jump. Select any BitUniverse level to see
          where it lands against physical reality ({totalKeysLog.toFixed(2)} orders across 2²⁵⁶).
        </p>

        <div
          className="compare-levels"
          ref={stripRef}
          role="toolbar"
          aria-label="Inspect a BitUniverse scale"
        >
          {BITUNIVERSE_LEVEL_SCALES.map((level, i) => {
            const activeItem = level.id === selected.id;
            const here = level.id === current.id;
            return (
              <button
                key={level.id}
                type="button"
                tabIndex={i === (focusedIdx ?? selected.index) ? 0 : -1}
                aria-pressed={activeItem}
                className={
                  here ? "compare-level-btn here" : "compare-level-btn"
                }
                title={`${level.name} (${level.keysLabel})${here ? " — Current view" : ""}`}
                onFocus={() => setFocusedIdx(i)}
                onBlur={() => setFocusedIdx(null)}
                onKeyDown={(event) => browseLevels(event, i)}
                onClick={() => setSelectedId(level.id)}
              >
                <Icon name={level.id} size={13} />
                <span>{level.name}</span>
                {here && <i className="compare-here-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div className="compare-spotlight" aria-live="polite">
          <div className="compare-spotlight-head">
            <div className="compare-spotlight-title">
              <span className="compare-spotlight-icon" aria-hidden="true">
                <Icon name={selected.id} size={15} />
              </span>
              <strong>{selected.name}</strong>
              <span className="compare-spotlight-meta">
                {selected.keysLabel} · {comparison.ordersLabel}
              </span>
            </div>
            {isCurrent ? (
              <span className="compare-here-badge">Current view</span>
            ) : (
              onSelectLevel && (
                <button
                  type="button"
                  className="compare-jump"
                  onClick={() => onSelectLevel(selected.index)}
                >
                  Go to {selected.name}
                  <Icon name="right" size={13} />
                </button>
              )
            )}
          </div>
          <p className="compare-spotlight-summary">{comparison.summary}</p>
        </div>

        <div className="compare-chart">
          {rows.map((row) => (
            <ComparisonRow
              key={row.id}
              label={row.label}
              note={row.note}
              log10={row.log10}
              color={row.color}
              isKeyspace={row.isKeyspace}
              isSelected={row.isSelected}
              isNearest={row.isNearest}
              guidePct={row.isSelected ? null : selected.pct}
            />
          ))}

          <div className="compare-axis-row" aria-hidden="true">
            <div className="compare-axis">
              {SCALE_TICKS.map((t) => (
                <span key={t} className="compare-tick" style={{ left: `${barPercent(t)}%` }}>
                  {t === 0 ? "10⁰" : `10${superscript(t)}`}
                </span>
              ))}
              <span
                className="compare-axis-pin"
                style={{ left: `${selected.pct}%` }}
              />
            </div>
          </div>
        </div>

        <p className="compare-footnote">
          Even if every person on Earth had checked a billion keys per second since the Big Bang,
          together they would have tried just 1 key in every {formatPow10(EVERYONE_SEARCH_STATS.logShort)}.
          Bitcoin&apos;s security rests entirely on this absurd emptiness.
        </p>
      </section>
    </div>
  );
}

function ComparisonRow({
  label,
  note,
  log10,
  color,
  isKeyspace,
  isSelected,
  isNearest,
  guidePct,
}) {
  const pct = barPercent(log10);
  const rowClass = [
    "compare-row",
    isKeyspace && "keyspace",
    isSelected && "current",
    isNearest && "nearest",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rowClass}>
      <span className="compare-label">
        {isNearest && <i className="compare-nearest-dot" aria-hidden="true" />}
        {label}
      </span>
      <span className="compare-note">{note}</span>
      <div className="compare-bar-track">
        <div
          className="compare-bar-fill"
          style={{
            width: `${pct}%`,
            background: color,
            boxShadow: isKeyspace
              ? "0 0 12px rgba(77, 244, 255, 0.55)"
              : isSelected
                ? "0 0 10px rgba(255, 224, 102, 0.5)"
                : "none",
          }}
        />
        {guidePct != null && (
          <div
            className={isNearest ? "compare-guide nearest" : "compare-guide"}
            style={{ left: `${guidePct}%` }}
            aria-hidden="true"
          />
        )}
      </div>
    </div>
  );
}
