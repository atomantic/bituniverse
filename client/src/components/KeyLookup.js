import React, { useState, useEffect } from "react";
import { useNavigate } from "../utils/router";
import { HIERARCHY_LEVELS, keyToLocation, buildHierarchyPath } from "../utils/keyspaceHierarchy";
import { generateGalaxyName } from "../utils/galaxyNames";
import { Icon } from "./Icons";

export async function hashPhrase(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function KeyLookup({ active, onClose, onTrace, onTarget }) {
  const [phrase, setPhrase] = useState(true);
  const [text, setText] = useState("");
  const [digest, setDigest] = useState("");
  const [depth, setDepth] = useState("quark");
  const navigate = useNavigate();

  useEffect(() => {
    if (!active) setText("");
    if (!active || !phrase || !text) return;
    let cancelled = false;
    hashPhrase(text).then(
      (value) => {
        if (!cancelled) setDigest(value);
      },
      () => {
        if (!cancelled) setDigest(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [active, phrase, text]);

  useEffect(() => {
    if (!active) return;
    const close = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [active, onClose]);

  if (!active) return null;
  const hex = phrase ? digest : text.trim().replace(/^0x/i, "").replace(/\s/g, "");
  const target = hex && keyToLocation(hex);
  const edit = (value) => {
    setText(value);
    setDigest("");
  };
  function jump(e) {
    e.preventDefault();
    if (!target) return;
    onTarget?.(target);
    navigate(buildHierarchyPath(depth, target));
    onClose();
  }

  return (
    <div className="shade" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="lookup-title"
        className="panel lookup"
        onSubmit={jump}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="circle dismiss" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
        <div className="kicker">256-bit coordinates</div>
        <h2 id="lookup-title">Find a location</h2>
        <div className="tabs">
          {["Hash a phrase", "Hex lookup"].map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={phrase === !i}
              onClick={() => {
                edit("");
                setPhrase(!i);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <p>
          {phrase
            ? "SHA-256 turns any public text into a destination."
            : "Enter up to 64 hexadecimal digits."}{" "}
          Locations appear in your URL and browser history. Never enter a secret or wallet key.
        </p>
        <div className="entry">
          <input
            key={String(phrase)}
            autoFocus
            autoComplete="off"
            spellCheck="false"
            aria-label={phrase ? "Public text" : "Hex value"}
            placeholder={phrase ? "Try “Hello, universe”" : "0x…"}
            value={text}
            onChange={(e) => edit(e.target.value)}
            maxLength={phrase ? 256 : 96}
          />
          <button
            type="button"
            className="circle"
            aria-label="Random example"
            title="Random example"
            onClick={() =>
              edit(
                phrase
                  ? "Voyager " + Math.floor(Math.random() * 10000)
                  : Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
                      n.toString(16).padStart(2, "0"),
                    ).join(""),
              )
            }
          >
            <Icon name="shuffle" />
          </button>
        </div>
        <div className="result" aria-live="polite">
          {target ? (
            <>
              <strong>
                {generateGalaxyName(target.galaxyId)} · Star {target.starId} · Planet {target.planetId}
              </strong>
              <code>{hex.padStart(64, "0").toUpperCase()}</code>
            </>
          ) : digest === null ? (
            "Hashing requires HTTPS or localhost. Hex lookup is still available."
          ) : !phrase && text ? (
            "Use only digits and letters A–F, up to 64 digits."
          ) : (
            "Your destination will appear here."
          )}
        </div>
        <div className="actions">
          <select aria-label="Jump depth" value={depth} onChange={(e) => setDepth(e.target.value)}>
            {HIERARCHY_LEVELS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button className="glass" disabled={!target}>
            Jump
          </button>
          <button
            type="button"
            className="primary"
            disabled={!target}
            onClick={() =>
              onTrace(target, {
                label: phrase ? text.trim() : null,
                hex: hex.padStart(64, "0").toUpperCase(),
                custom: true,
              })
            }
          >
            <Icon name="play" size={14} />
            Trace route
          </button>
        </div>
      </form>
    </div>
  );
}
