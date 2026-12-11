import React, { useEffect, useState } from "react";
import { computeKeyMetrics, computeBitcoinWif } from "../utils/bitcoinKeyUtils";
import { generateGalaxyName } from "../utils/galaxyNames";
import { HIERARCHY_LEVELS, keyToLocation } from "../utils/keyspaceHierarchy";
import { Icon } from "./Icons";
import { generatePlanetStats } from "../utils/planetStats";
import { CAPTIONS } from "./GuidedTour";
import { useNavigate } from "../utils/router";

const format = (n) => n.toString(16).padStart(64, "0").toUpperCase();

export function BitEditor({ value }) {
  const navigate = useNavigate();
  const hex = format(value);
  const metrics = computeKeyMetrics(hex);
  const [original] = useState(value);
  const [wif, setWif] = useState(null);
  const [message, setMessage] = useState("Copy hex");
  useEffect(() => {
    let current = true;
    setWif(null);
    setMessage("Copy hex");
    computeBitcoinWif(hex).then((result) => {
      if (current) setWif(result);
    });
    return () => {
      current = false;
    };
  }, [hex]);
  const go = (n) => navigate(keyToLocation(format(n)).path, { replace: true });
  async function copy() {
    try {
      await navigator.clipboard.writeText(hex);
      setMessage("Copied");
    } catch {
      setMessage("Select hex to copy");
    }
  }
  return (
    <>
      <div className="kicker">Bit inspector</div>
      <h2>Flip a bit</h2>
      <p>Change a square to move through the map. The top left bit spans half the universe.</p>
      <div className="matrix">
        {metrics.bits.map((bit, i) => (
          <button
            key={i}
            aria-label={"Bit " + (255 - i)}
            aria-pressed={!!bit}
            title={"Bit " + (255 - i) + " · " + bit}
            onClick={() => go(value ^ (1n << BigInt(255 - i)))}
          >
            {bit}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {metrics.ones} ones · {metrics.zeros} zeros ·{" "}
        {metrics.validSecp256k1 ? "Valid scalar" : "Outside scalar range"}
      </p>
      <strong>{generateGalaxyName(keyToLocation(hex).galaxyId)}</strong>
      <code>{hex}</code>
      <div className="actions">
        <button className="glass" onClick={copy}>
          {message}
        </button>
        <button className="glass" disabled={original === value} onClick={() => go(original)}>
          Undo all
        </button>
      </div>
      {wif && (
        <details>
          <summary>Educational WIF</summary>
          <code>{wif}</code>
        </details>
      )}
      <p>Public demonstration values. Never use these for funds.</p>
    </>
  );
}

function Telemetry({ index, config, star, planet, count }) {
  let rows;
  if (index === 0 && config) {
    rows = {
      Morphology: config.archetypeLabel,
      Palette: config.paletteName,
      "Spiral arms": config.arms,
      "Halo clusters": config.globularCount,
    };
  } else if (index === 1 && star) {
    rows = {
      Temperature: star.temperature + " K",
      Mass: star.mass + " M☉",
      Luminosity: star.luminosity + " L☉",
    };
  } else if (index === 2 && planet?.planetTypeConfig) {
    const data = generatePlanetStats(planet.seed, planet.planetTypeConfig);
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

export default function Inspector({ range, index, title, move, close, config, star, planet }) {
  const { start, count, ids } = range;
  return (
    <div className="shade inspector" onClick={close}>
      <section
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-label="Location details"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="circle dismiss" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
        {index === 11 ? (
          <BitEditor value={start} />
        ) : (
          <>
            <div className="kicker">Inside this {HIERARCHY_LEVELS[index].name}</div>
            <h2>{title}</h2>
            <Telemetry {...{ index, config, star, planet, count }} />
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
