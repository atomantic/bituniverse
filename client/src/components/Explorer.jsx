import React, { useEffect, useRef, useState } from "react";
import { HIERARCHY_LEVELS as levels } from "../utils/keyspaceHierarchy";
import { BIT_ONE_ACCENT, BIT_ZERO_ACCENT, formatBitFlipSummary } from "../utils/quarkKeyInteraction";
import { Icon, Mark } from "./Icons";
import GuidedTour, { CAPTIONS } from "./GuidedTour";
import useSoundscape from "../utils/useSoundscape";

export const shortcuts = {
  f: ["lookup", "Find a location"],
  k: ["bookmarks", "Bookmarks"],
  h: ["history", "History"],
  x: ["compare", "Compare scales"],
  b: ["calculator", "Time calculator"],
  a: ["auto", "Auto-explore"],
  c: ["controls", "Controls"],
  i: ["info", "Location details"],
  s: ["share", "Share location"],
};

export const GALAXY_CAMERA_VIEWS = [
  { command: "reset", label: "Oblique", shortcut: "O" },
  { command: "edge", label: "Edge-on" },
  { command: "top", label: "Top" },
  { command: "core", label: "Core", shortcut: "M" },
];

const VIEW_LABEL_BY_COMMAND = Object.fromEntries(
  GALAXY_CAMERA_VIEWS.map((view) => [view.command, view.label])
);

function Button({ name, label, children, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} className="circle" {...props}>
      <Icon name={name} />
      {children}
    </button>
  );
}

export function Rail({ index, move }) {
  const track = useRef(null);
  const [focused, setFocused] = useState(null);
  useEffect(() => {
    const bar = track.current;
    const active = bar?.children[index];
    if (!bar || !active) return;
    if (bar.contains(document.activeElement)) active.focus({ preventScroll: true });
    bar.scrollTo({
      left: active.offsetLeft + (active.offsetWidth - bar.clientWidth) / 2,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [index]);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const center = () => {
      const bar = track.current;
      const active = bar?.children[index];
      if (!bar || !active) return;
      bar.scrollLeft = active.offsetLeft + (active.offsetWidth - bar.clientWidth) / 2;
    };
    window.addEventListener("resize", center);
    return () => window.removeEventListener("resize", center);
  }, [index]);
  function browse(event, i) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = levels.length - 1;
    const target = {
      ArrowLeft: Math.max(0, i - 1),
      ArrowRight: Math.min(last, i + 1),
      Home: 0,
      End: last,
    }[event.key];
    if (target == null) return;
    // Consume even boundary presses so the scene doesn't step to a sibling.
    event.preventDefault();
    track.current.children[target].focus();
  }
  return (
    <nav aria-label="Zoom depth">
      <div className="track" ref={track} role="toolbar" aria-label="Choose a level">
        {levels.map((l, i) => (
          <button
            key={l.id}
            tabIndex={i === (focused ?? index) ? 0 : -1}
            onFocus={() => setFocused(i)}
            onBlur={() => setFocused(null)}
            onKeyDown={(event) => browse(event, i)}
            aria-current={i === index ? "step" : undefined}
            className={i < index ? "past" : ""}
            title={l.fullLabel}
            onClick={() => move(i)}
          >
            <span>
              <Icon name={l.id} size={23} />
            </span>
            {l.name}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function Tools({ show }) {
  return (
    <div className="shade" onClick={() => show(null)}>
      <section className="panel tools" onClick={(e) => e.stopPropagation()}>
        <Button className="circle dismiss" name="close" label="Close" onClick={() => show(null)} />
        <h2>Tools</h2>
        {Object.entries(shortcuts).map(([key, [id, label]]) => (
          <button className="line" onClick={() => show(id)} key={id}>
            {label}
            <kbd>{key.toUpperCase()}</kbd>
          </button>
        ))}
      </section>
    </div>
  );
}

export function Power({ base, exponent }) {
  return (
    <>
      {base}<sup aria-hidden="true">{exponent}</sup>
      <span className="sr-only"> to the power {exponent}</span>
    </>
  );
}

function Quantity({ count }) {
  if (count === 1n)
    return (
      <>
        1 of <Power base={2} exponent={256} /> possible values
      </>
    );
  const exp = count.toString().length - 1;
  return (
    <>
      {exp < 8 ? (
        count.toLocaleString("en-US")
      ) : (
        <>
          ~<Power base={10} exponent={exp} />
        </>
      )}{" "}
      possible keys
    </>
  );
}

export function formatLiveAnnouncement({ index, title, tour = null, flipSummary = null, auto = false }) {
  const level = levels[index];
  if (!level) return "";
  const safeTitle = title ?? "";
  const hasPrefix = safeTitle === level.name || safeTitle.startsWith(`${level.name} `);
  const locationName = !safeTitle ? level.name : hasPrefix ? safeTitle : `${level.name} ${safeTitle}`;
  const location = `${locationName}, level ${level.depth} of ${levels.length}`;
  if (tour) {
    const caption = CAPTIONS[index];
    return caption ? `${location}. ${caption}` : location;
  }
  if (flipSummary && !auto) {
    return `${flipSummary.bitLabel} ${flipSummary.transitionLabel}, ${flipSummary.jumpLabel}${flipSummary.destinationLabel ? ` → ${flipSummary.destinationLabel}` : ""}`;
  }
  return location;
}

export default function Explorer({
  index,
  title,
  range,
  move,
  step,
  random,
  show,
  startTour,
  tour,
  onCamera,
  detail,
  auto,
  bitFlip = null,
  onUndoBitFlip,
  onDismissBitFlip,
  systemPlanets = null,
  focusedPlanetId = null,
  onPlanetFocus,
  onPlanetSelect,
}) {
  const level = levels[index];
  const sound = useSoundscape(level.depth);
  const [angles, setAngles] = useState(false);
  const [angle, setAngle] = useState("Oblique");
  const [worldsOpen, setWorldsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const angleTriggerRef = useRef(null);
  const worldsTriggerRef = useRef(null);
  const worldsMenuRef = useRef(null);
  const primaryRef = useRef(null);
  const tourOrAutoActive = Boolean(tour || auto);
  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);
  const wasTourOrAutoActive = useRef(tourOrAutoActive);
  useEffect(() => {
    if (wasTourOrAutoActive.current && !tourOrAutoActive && document.activeElement === document.body) {
      primaryRef.current?.focus({ preventScroll: true });
    }
    wasTourOrAutoActive.current = tourOrAutoActive;
  }, [tourOrAutoActive]);
  useEffect(() => {
    setAngles(false);
    setAngle("Oblique");
    setWorldsOpen(false);
    onPlanetFocus?.(null);
  }, [range.path, onPlanetFocus]);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const syncAngle = (event) => {
      const next = VIEW_LABEL_BY_COMMAND[event.detail];
      if (next) {
        setAngle(next);
        setAngles(false);
      }
    };
    window.addEventListener("bituniverse:camera", syncAngle);
    return () => window.removeEventListener("bituniverse:camera", syncAngle);
  }, []);
  useEffect(() => {
    if ((!angles && !worldsOpen) || typeof window === "undefined") return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (angles) {
        setAngles(false);
        angleTriggerRef.current?.focus();
      }
      if (worldsOpen) {
        setWorldsOpen(false);
        onPlanetFocus?.(null);
        worldsTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [angles, worldsOpen, onPlanetFocus]);

  function browseWorlds(event, i) {
    if (!systemPlanets?.length || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = systemPlanets.length - 1;
    const target = {
      ArrowDown: (i + 1) % systemPlanets.length,
      ArrowUp: (i - 1 + systemPlanets.length) % systemPlanets.length,
      Home: 0,
      End: last,
    }[event.key];
    if (target == null) return;
    event.preventDefault();
    worldsMenuRef.current?.children[target]?.focus();
  }

  const focusedPlanet =
    index === 1 && focusedPlanetId != null && systemPlanets
      ? systemPlanets.find((p) => p.id === focusedPlanetId) ?? null
      : null;
  const next = levels[index + 1];
  const action = next ? "Enter " + (next.id === "string" ? next.name : next.name.toLowerCase()) : "Inspect bits";
  const flipSummary = index === 11 && bitFlip ? formatBitFlipSummary(bitFlip) : null;
  const flipAccent = bitFlip?.to === 1 ? BIT_ONE_ACCENT : BIT_ZERO_ACCENT;
  const announcement = formatLiveAnnouncement({ index, title, tour, flipSummary, auto });
  return (
    <div className="explorer">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <header>
        <button className="brand" aria-label="BitUniverse home" onClick={() => move(0)}>
          <Mark />
          BitUniverse
        </button>
        <span className="tag">Bitcoin keyspace explorer</span>
        <div className="actions">
          {!tour && !auto && (
            <>
              <button className="glass guide" onClick={startTour}>
                <Icon name="play" size={13} />
                Guided tour
              </button>
              <Button name="search" label="Find a location" onClick={() => show("lookup")} />
              <Button name="share" label="Share location" onClick={() => show("share")} />
            </>
          )}
          {typeof AudioContext !== "undefined" && (
            <Button
              name={sound.enabled ? "sound" : "muted"}
              label="Sound"
              aria-pressed={sound.enabled}
              onClick={sound.toggle}
            />
          )}
          {!tour && !auto && <Button name="grid" label="Tools" onClick={() => show("tools")} />}
        </div>
      </header>
      {!tour && !auto && (
        <>
          <div className="camera">
            <Button name="plus" label="Zoom in" onClick={() => onCamera("in")} />
            <Button name="minus" label="Zoom out" onClick={() => onCamera("out")} />
            <Button name="rotateLeft" label="Rotate left" onClick={() => onCamera("left")} />
            <Button name="rotateRight" label="Rotate right" onClick={() => onCamera("right")} />
            <Button
              name="reset"
              label="Reset camera"
              onClick={() => {
                setAngle("Oblique");
                onCamera("reset");
              }}
            />
            {document.fullscreenEnabled && (
              <Button
                name="expand"
                label="Toggle fullscreen"
                aria-pressed={isFullscreen}
                onClick={() =>
                  (document.fullscreenElement
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen()
                  ).catch(() => {})
                }
              />
            )}
          </div>
          {index === 0 && (
            <div
              className="angles"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setAngles(false);
              }}
              onKeyDown={(e) => {
                if (angles && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
                  e.preventDefault();
                  e.stopPropagation();
                }
                if (angles && e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setAngles(false);
                  angleTriggerRef.current?.focus();
                }
              }}
            >
              <button
                ref={angleTriggerRef}
                type="button"
                className="glass"
                onClick={() => setAngles(!angles)}
                aria-expanded={angles}
                aria-controls={angles ? "galaxy-view-menu" : undefined}
              >
                <Icon name="planet" size={17} />
                {angle} view
                <Icon name="down" size={14} />
              </button>
              {angles && (
                <div id="galaxy-view-menu" role="group" aria-label="Galaxy camera viewpoints">
                  {GALAXY_CAMERA_VIEWS.map((view) => {
                    const active = angle === view.label;
                    return (
                      <button
                        key={view.command}
                        type="button"
                        aria-pressed={active}
                        className={active ? "active" : undefined}
                        onClick={() => {
                          setAngle(view.label);
                          setAngles(false);
                          onCamera(view.command);
                          angleTriggerRef.current?.focus({ preventScroll: true });
                        }}
                      >
                        <span>{view.label}</span>
                        {view.shortcut && <kbd>{view.shortcut}</kbd>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {index === 1 && systemPlanets?.length > 0 && (
            <div
              className="angles worlds"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setWorldsOpen(false);
                  onPlanetFocus?.(null);
                }
              }}
              onKeyDown={(e) => {
                if (worldsOpen && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
                  e.preventDefault();
                  e.stopPropagation();
                }
                if (worldsOpen && e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setWorldsOpen(false);
                  onPlanetFocus?.(null);
                  worldsTriggerRef.current?.focus();
                }
              }}
            >
              <button
                ref={worldsTriggerRef}
                type="button"
                className="glass"
                onClick={() => {
                  const nextOpen = !worldsOpen;
                  setWorldsOpen(nextOpen);
                  if (!nextOpen) onPlanetFocus?.(null);
                }}
                aria-expanded={worldsOpen}
                aria-controls={worldsOpen ? "system-worlds-menu" : undefined}
              >
                <Icon name="planet" size={17} />
                {focusedPlanet
                  ? `${focusedPlanet.proceduralName} · ${focusedPlanet.name}`
                  : `${systemPlanets.length} worlds`}
                <Icon name="down" size={14} />
              </button>
              {worldsOpen && (
                <div
                  id="system-worlds-menu"
                  ref={worldsMenuRef}
                  className="worlds-menu"
                  role="group"
                  aria-label="Planets in this star system"
                  onMouseLeave={() => {
                    if (!worldsMenuRef.current?.contains(document.activeElement)) {
                      onPlanetFocus?.(null);
                    }
                  }}
                >
                  {systemPlanets.map((p, i) => {
                    const active = focusedPlanetId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={active ? "world-item active" : "world-item"}
                        onMouseEnter={() => onPlanetFocus?.(p.id)}
                        onFocus={() => onPlanetFocus?.(p.id)}
                        onKeyDown={(event) => browseWorlds(event, i)}
                        onClick={() => {
                          setWorldsOpen(false);
                          onPlanetFocus?.(null);
                          onPlanetSelect?.(p.id);
                          primaryRef.current?.focus({ preventScroll: true });
                        }}
                      >
                        <span
                          className={p.hasRings ? "world-swatch ringed" : "world-swatch"}
                          style={{
                            background: p.colorHex,
                            boxShadow: `0 0 8px ${p.accentHex}`,
                          }}
                          aria-hidden="true"
                        />
                        <span className="world-copy">
                          <span className="world-name">{p.proceduralName}</span>
                          <span className="world-type">{p.name}</span>
                        </span>
                        <span className="world-meta">
                          <span>{p.distance.toFixed(0)} AU</span>
                          <kbd>#{p.id}</kbd>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {flipSummary && (
            <div className="bit-flip-banner">
              <div className="bit-flip-main">
                <span
                  className="bit-flip-dot"
                  style={{ background: flipAccent, boxShadow: `0 0 10px ${flipAccent}` }}
                  aria-hidden="true"
                />
                <span className="bit-flip-bit">
                  {flipSummary.bitLabel} <span className="bit-flip-arrow">{flipSummary.transitionLabel}</span>
                </span>
                <span className="bit-flip-sep" aria-hidden="true">·</span>
                <span className="bit-flip-jump">
                  {flipSummary.jumpLabel}
                  {flipSummary.destinationLabel && (
                    <span className="bit-flip-dest"> → {flipSummary.destinationLabel}</span>
                  )}
                </span>
              </div>
              <div className="bit-flip-actions">
                {bitFlip.galaxyChanged && (
                  <button
                    type="button"
                    className="bit-flip-action"
                    onClick={() => {
                      onDismissBitFlip?.();
                      move(0);
                    }}
                  >
                    View galaxy
                    <Icon name="right" size={12} />
                  </button>
                )}
                {onUndoBitFlip && (
                  <button type="button" className="bit-flip-action" onClick={onUndoBitFlip}>
                    Undo
                  </button>
                )}
                {onDismissBitFlip && (
                  <button
                    type="button"
                    className="bit-flip-dismiss"
                    aria-label="Dismiss bit flip notice"
                    title="Dismiss"
                    onClick={onDismissBitFlip}
                  >
                    <Icon name="close" size={13} />
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
      <footer>
        <div className="readout">
          <div className="identity">
            <div className="kicker">
              <i /> {level.name} <span>/</span> {String(level.depth).padStart(2, "0")} of 12
            </div>
            <div className="name">
              <h1 key={title}>
                {title}
              </h1>
            </div>
            <button className="details" onClick={() => show("info")} disabled={!!tour || auto}>
              {detail && (
                <span>
                  {detail}
                  <b>·</b>
                </span>
              )}
              <span className="details-metric">
                <span>
                  <Quantity count={range.count} />
                </span>
                {!tour && !auto && <Icon name="info" size={16} />}
              </span>
            </button>
          </div>
          {tour ? (
            <GuidedTour index={index} move={move} {...tour} />
          ) : (
            !auto && (
              <div className="actions descent" role="group" aria-label={level.name + " navigation"}>
                <Button name="left" label={"Previous " + level.name} onClick={() => step(-1)} />
                <Button name="right" label={"Next " + level.name} onClick={() => step(1)} />
                {index === 0 ? (
                  <Button name="shuffle" label="Random galaxy" onClick={random} />
                ) : (
                  <Button
                    name="up"
                    label={"Back to " + levels[index - 1].name}
                    onClick={(event) => {
                      const { activeElement, body } = document;
                      if (index === 1 && (activeElement === event.currentTarget || activeElement === body)) {
                        primaryRef.current?.focus({ preventScroll: true });
                      }
                      move(index - 1);
                    }}
                  />
                )}
                <button
                  ref={primaryRef}
                  className="primary"
                  onClick={() => (next ? move(index + 1) : show("info"))}
                >
                  {action}
                  <Icon name={next ? "down" : "grid"} />
                </button>
              </div>
            )
          )}
        </div>
        <Rail index={index} move={move} />
      </footer>
    </div>
  );
}
