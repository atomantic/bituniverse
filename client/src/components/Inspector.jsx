import React, { useEffect, useRef, useState } from "react";
import { computeKeyMetrics, computeBitcoinWif } from "../utils/bitcoinKeyUtils";
import { generateGalaxyName } from "../utils/galaxyNames";
import { HIERARCHY_LEVELS, describeBitScale, keyToLocation } from "../utils/keyspaceHierarchy";
import { Icon } from "./Icons";
import { generatePlanetStats } from "../utils/planetStats";
import { CAPTIONS } from "./GuidedTour";
import { useNavigate } from "../utils/router";
import { Power } from "./Explorer";

const format = (n) => n.toString(16).padStart(64, "0").toUpperCase();
const BIT_SCALES = Array.from({ length: 256 }, (_, i) => describeBitScale(255 - i));

export function BitEditor({ value, move, close, onBitInspect }) {
  const navigate = useNavigate();
  const hex = format(value);
  const metrics = computeKeyMetrics(hex);
  const location = keyToLocation(hex);
  const galaxyName = generateGalaxyName(location.galaxyId);
  const [original] = useState(value);
  const [wif, setWif] = useState(null);
  const [copyStatus, setCopyStatus] = useState("");
  const copyGenerationRef = useRef(0);
  const [activeCell, setActiveCell] = useState(0);
  const [hoveredCell, setHoveredCell] = useState(null);
  const [focusedCell, setFocusedCell] = useState(null);
  const [lastFlipped, setLastFlipped] = useState(null);
  const matrixRef = useRef(null);

  const inspectedCell = hoveredCell ?? focusedCell;

  useEffect(() => {
    onBitInspect?.(inspectedCell);
  }, [inspectedCell, onBitInspect]);

  useEffect(() => () => onBitInspect?.(null), [onBitInspect]);

  useEffect(() => {
    const generation = ++copyGenerationRef.current;
    let current = true;
    setWif(null);
    setCopyStatus("");
    computeBitcoinWif(hex).then((result) => {
      if (current) setWif(result);
    });
    return () => {
      current = false;
      if (copyGenerationRef.current === generation) copyGenerationRef.current++;
    };
  }, [hex]);

  const diff = original ^ value;
  let changedCount = 0;
  if (diff !== 0n) {
    for (let i = 0; i < 256; i++) {
      if ((diff >> BigInt(255 - i)) & 1n) changedCount++;
    }
  }

  const go = (n) => navigate(keyToLocation(format(n)).path, { replace: true });

  function flip(i) {
    setActiveCell(i);
    setLastFlipped(i);
    go(value ^ (1n << BigInt(255 - i)));
  }

  function undoAll() {
    setLastFlipped(null);
    go(original);
  }

  function browse(event, i) {
    if (event.altKey || event.shiftKey) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const row = Math.floor(i / 16);
    let target = null;
    if (!ctrl) {
      if (event.key === "ArrowRight") target = Math.min(255, i + 1);
      else if (event.key === "ArrowLeft") target = Math.max(0, i - 1);
      else if (event.key === "ArrowDown") target = i + 16 <= 255 ? i + 16 : i;
      else if (event.key === "ArrowUp") target = i - 16 >= 0 ? i - 16 : i;
      else if (event.key === "Home") target = row * 16;
      else if (event.key === "End") target = row * 16 + 15;
    } else {
      if (event.key === "Home") target = 0;
      else if (event.key === "End") target = 255;
    }
    if (target == null) return;
    event.preventDefault();
    setActiveCell(target);
    matrixRef.current?.children[target]?.focus();
  }

  async function copy() {
    const generation = copyGenerationRef.current;
    try {
      await navigator.clipboard.writeText(hex);
      if (generation === copyGenerationRef.current) setCopyStatus("Hex key copied to clipboard");
    } catch {
      if (generation === copyGenerationRef.current) setCopyStatus("Could not copy; select hex to copy");
    }
  }

  const displayCell = inspectedCell ?? lastFlipped;
  const displayScale = displayCell != null ? BIT_SCALES[displayCell] : null;

  return (
    <>
      <div className="kicker">Bit inspector</div>
      <h2 id="inspector-title">Flip a bit</h2>
      <p className="bit-lead">
        Click or press Space on any bit to move through the map. Use arrows to browse the 16×16 grid.
      </p>
      <div
        className="matrix"
        ref={matrixRef}
        role="group"
        aria-label="256-bit binary matrix"
        onMouseLeave={() => setHoveredCell(null)}
      >
        {metrics.bits.map((bit, i) => {
          const scale = BIT_SCALES[i];
          const changed = Boolean((diff >> BigInt(scale.bit)) & 1n);
          return (
            <button
              key={i}
              type="button"
              tabIndex={i === activeCell ? 0 : -1}
              className={changed ? "changed" : undefined}
              data-scale={scale.level.id}
              aria-label={`Bit ${scale.bit}, value ${bit}, flips by ${scale.jumpText}${changed ? ", flipped" : ""}`}
              aria-pressed={!!bit}
              title={`Bit ${scale.bit} (${bit}) · 2^${scale.bit} · ${scale.jumpText}`}
              onMouseEnter={() => setHoveredCell(i)}
              onFocus={() => {
                setActiveCell(i);
                setFocusedCell(i);
              }}
              onBlur={() => setFocusedCell((prev) => (prev === i ? null : prev))}
              onKeyDown={(event) => browse(event, i)}
              onClick={() => flip(i)}
            >
              {bit}
            </button>
          );
        })}
      </div>
      <div className={displayScale ? "bit-readout" : "bit-readout idle"}>
        {displayScale ? (
          <>
            <span className="bit-pill">
              <Icon name={displayScale.level.id} size={13} />
              {displayScale.level.name}
            </span>
            <span className="bit-detail">
              <strong>
                {inspectedCell != null ? `Bit ${displayScale.bit}` : `Flipped bit ${displayScale.bit}`}
              </strong>{" "}
              · <Power base={2} exponent={displayScale.bit} /> · {displayScale.jumpText}
            </span>
          </>
        ) : (
          <>
            <span className="bit-pill">
              <Icon name={BIT_SCALES[0].level.id} size={13} />
              {BIT_SCALES[0].level.name}
            </span>
            <span className="bit-detail">Hover or arrow through bits</span>
          </>
        )}
      </div>
      <p className="bit-metrics" aria-live="polite">
        {metrics.ones} ones · {metrics.zeros} zeros ·{" "}
        {metrics.validSecp256k1 ? "In Bitcoin private key range" : "Outside Bitcoin private key range"}
        {changedCount > 0 ? ` · ${changedCount} flipped` : ""}
      </p>
      <div className="bit-destination">
        <div className="bit-galaxy">
          <strong>{galaxyName}</strong>
          <span>Galaxy #{location.galaxyId.toLocaleString("en-US")}</span>
        </div>
        {move && (
          <button
            type="button"
            className="bit-visit"
            onClick={() => {
              move(0);
              close?.();
            }}
          >
            View galaxy
            <Icon name="right" size={13} />
          </button>
        )}
      </div>
      <code className="bit-hex">{hex}</code>
      <div className="actions">
        <button type="button" className="glass" onClick={copy}>Copy hex</button>
        <button
          type="button"
          className="glass"
          aria-disabled={original === value}
          onClick={original === value ? undefined : undoAll}
        >
          Undo all
        </button>
      </div>
      <span className="copy-status" role="status" aria-live="polite" aria-atomic="true">{copyStatus}</span>
      {wif && (
        <details className="bit-wif">
          <summary>Educational WIF</summary>
          <code>{wif}</code>
        </details>
      )}
      <p className="bit-disclaimer">Public demonstration values. Never use these for funds.</p>
    </>
  );
}

function Telemetry({ index, config, star, planet, locationRows, count }) {
  let rows;
  if (index === 0 && config) {
    rows = {
      Morphology: config.archetypeLabel,
      Palette: config.paletteName,
      "Spiral arms": config.arms,
      "Halo clusters": config.globularCount,
    };
  } else if (index === 1 && (locationRows || star)) {
    rows = locationRows || {
      Temperature: star.temperature + " K",
      Mass: star.mass + " M☉",
      Luminosity: star.luminosity + " L☉",
    };
  } else if (index === 2 && planet?.planetTypeConfig) {
    const data = generatePlanetStats(planet.seed, planet.planetTypeConfig, planet.distance);
    rows = {
      Biome: planet.name,
      Gravity: data.gravity,
      Temperature: data.surfaceTemp,
      Orbit: data.orbitalPeriod,
      Rotation: data.rotationPeriod,
    };
    if (data.atmosphere)
      rows.Atmosphere = data.atmosphere.map((g) => g.name + " " + g.percentage + "%").join(", ");
  } else if (index >= 3) {
    const next = HIERARCHY_LEVELS[index + 1];
    rows = {
      ...(locationRows || {}),
      "Next scale": next.name,
      "Visible sample": next.visible.toLocaleString("en-US"),
      "Total subdivisions": ((count - 1n) / next.keysPerUnit + 1n).toLocaleString("en-US"),
    };
  }
  return (
    rows &&
    Object.entries(rows).map(([label, value]) => (
      <div key={label} className="line">
        {label}
        <span>{value}</span>
      </div>
    ))
  );
}

export default function Inspector({
  range,
  index,
  title,
  move,
  close,
  config,
  star,
  planet,
  locationRows,
  onBitInspect,
}) {
  const { start, count, ids } = range;
  return (
    <div className="shade inspector" onClick={close}>
      <section
        className={index === 11 ? "panel bit-inspector" : "panel"}
        aria-labelledby="inspector-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="circle dismiss" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
        {index === 11 ? (
          <BitEditor value={start} move={move} close={close} onBitInspect={onBitInspect} />
        ) : (
          <>
            <div className="kicker">Inside this {HIERARCHY_LEVELS[index].name}</div>
            <h2 id="inspector-title">{title}</h2>
            <Telemetry {...{ index, config, star, planet, locationRows, count }} />
            <p>
              {count < HIERARCHY_LEVELS[index].keysPerUnit
                ? "This is the partial range left over at the end of its parent."
                : CAPTIONS[index]}
            </p>
            <h3>Possible values</h3>
            <code>{count.toLocaleString("en-US")}</code>
            <h3>First and last in hex</h3>
            <code>
              {format(start)}
              <br />
              {format(start + count - 1n)}
            </code>
            <h3>Route</h3>
            {HIERARCHY_LEVELS.slice(0, index + 1).map((l, i) => (
              <button
                className="line"
                key={l.id}
                aria-current={i === index ? "location" : undefined}
                onClick={() => {
                  move(i);
                  close();
                }}
              >
                {l.name}
                <span>#{ids[l.paramName]}</span>
              </button>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
