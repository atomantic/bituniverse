import React, { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "../utils/router";
import {
  HIERARCHY_LEVELS,
  keyToLocation,
  buildHierarchyPath,
  compareHexKeys,
} from "../utils/keyspaceHierarchy";
import { hexToBits, isValidSecp256k1Key } from "../utils/bitcoinKeyUtils";
import { generateGalaxyName } from "../utils/galaxyNames";
import { Icon } from "./Icons";

export const PHRASE_EXAMPLES = ["Hello, universe", "BitUniverse", "Voyager 1"];

export const HEX_EXAMPLES = [
  { label: "Origin (0)", value: "0" },
  { label: "Key #1", value: "1" },
  { label: "Midpoint", value: "8" + "0".repeat(63) },
  { label: "Far edge", value: "F".repeat(64) },
];

const FINGERPRINT_COLS = 32;
const FINGERPRINT_ROWS = 8;

export async function hashPhrase(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Deterministically alter a single character in a public phrase so visitors can
 * observe the SHA-256 avalanche effect in one click.
 */
export function tweakPhraseOneChar(value) {
  if (typeof value !== "string" || !value.trim()) return PHRASE_EXAMPLES[0];
  let idx = value.length - 1;
  while (idx > 0 && /\s/.test(value[idx])) idx--;
  const ch = value[idx];
  const code = ch.charCodeAt(0);
  let next;
  if (code >= 97 && code <= 121) next = String.fromCharCode(code + 1); // a-y -> b-z
  else if (code === 122) next = "y"; // z -> y
  else if (code >= 65 && code <= 89) next = String.fromCharCode(code + 1); // A-Y -> B-Z
  else if (code === 90) next = "Y"; // Z -> Y
  else if (code >= 48 && code <= 56) next = String.fromCharCode(code + 1); // 0-8 -> 1-9
  else if (code === 57) next = "8"; // 9 -> 8
  else if (ch === "!") next = "?";
  else if (ch === "?") next = "!";
  else next = "!";
  return value.slice(0, idx) + next + value.slice(idx + 1);
}

/**
 * Step a valid hexadecimal key forward by +1 (mod 2^256), returning a clean
 * uppercase hexadecimal representation.
 */
export function incrementHexValue(value) {
  if (typeof value !== "string") return "1";
  const cleaned = value.trim().replace(/^0x/i, "").replace(/\s/g, "");
  if (!/^[0-9a-fA-F]{1,64}$/.test(cleaned)) return "1";
  const next = (BigInt("0x" + cleaned) + 1n) % (1n << 256n);
  return next.toString(16).toUpperCase();
}

export function formatComparisonLabel(value, isPhrase) {
  if (typeof value !== "string" || !value.trim()) return "";
  const trimmed = value.trim();
  if (isPhrase) {
    const clipped = trimmed.length > 20 ? trimmed.slice(0, 19).trimEnd() + "…" : trimmed;
    return `“${clipped}”`;
  }
  const cleaned = trimmed.replace(/^0x/i, "").replace(/\s/g, "").toUpperCase();
  if (cleaned.length <= 10) return `0x${cleaned}`;
  return `0x${cleaned.slice(0, 4)}…${cleaned.slice(-4)}`;
}

function BitFingerprintStrip({ bits, diffBits, flippedBits }) {
  const ones = useMemo(() => bits.reduce((acc, b) => acc + b, 0), [bits]);
  const label =
    diffBits && flippedBits != null
      ? `256-bit fingerprint: ${ones} ones, ${256 - ones} zeros, ${flippedBits} of 256 bits flipped compared to previous location`
      : `256-bit fingerprint: ${ones} ones, ${256 - ones} zeros`;

  return (
    <svg
      className="lookup-fingerprint"
      viewBox={`0 0 ${FINGERPRINT_COLS * 3} ${FINGERPRINT_ROWS * 2.2}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label}
    >
      {bits.map((bit, i) => {
        const col = i % FINGERPRINT_COLS;
        const row = Math.floor(i / FINGERPRINT_COLS);
        const flipped = Boolean(diffBits?.[i]);
        const fill = flipped
          ? bit === 1
            ? "#4df4ff"
            : "#1d7d96"
          : bit === 1
            ? "#b79aff"
            : "#2a2e45";
        return (
          <rect
            key={i}
            x={col * 3 + 0.4}
            y={row * 2.2 + 0.35}
            width={2.2}
            height={1.5}
            rx={0.4}
            fill={fill}
          />
        );
      })}
    </svg>
  );
}

export default function KeyLookup({ active, onClose, onTrace, onTarget }) {
  const [phrase, setPhrase] = useState(true);
  const [text, setText] = useState("");
  const [resolved, setResolved] = useState(null); // { text, hex }
  const [hashError, setHashError] = useState(false);
  const [baseline, setBaseline] = useState(null); // { text, hex }
  const [depth, setDepth] = useState("string");
  const lastValidRef = useRef(null);
  const inputRef = useRef(null);
  const navigate = useNavigate();

  // Focus the field after the parent Modal has called showModal(). Passive effects
  // run after all layout effects in a commit, so this lands after the dialog opens
  // (autoFocus ran earlier and was overridden by showModal's focus on Close).
  useEffect(() => {
    if (active) inputRef.current?.focus();
  }, [active, phrase]);

  // Reset state cleanly when modal closes
  useEffect(() => {
    if (!active) {
      setText("");
      setResolved(null);
      setHashError(false);
      setBaseline(null);
      lastValidRef.current = null;
    }
  }, [active]);

  // Compute local SHA-256 digest without flashing the result empty between keystrokes
  useEffect(() => {
    if (!active || !phrase) return;
    if (!text) {
      setResolved(null);
      setHashError(false);
      setBaseline(null);
      lastValidRef.current = null;
      return;
    }
    let cancelled = false;
    hashPhrase(text).then(
      (value) => {
        if (cancelled) return;
        setHashError(false);
        setResolved({ text, hex: value.toUpperCase() });
      },
      () => {
        if (cancelled) return;
        setHashError(true);
        setResolved(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [active, phrase, text]);

  // Escape key closes standalone KeyLookup usage
  useEffect(() => {
    if (!active) return;
    const close = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [active, onClose]);

  const rawHex = phrase
    ? (text ? resolved?.hex ?? "" : "")
    : text.trim().replace(/^0x/i, "").replace(/\s/g, "").toUpperCase();
  const paddedHex =
    rawHex && /^[0-9A-F]{1,64}$/.test(rawHex) ? rawHex.padStart(64, "0") : "";
  const target = useMemo(() => (paddedHex ? keyToLocation(paddedHex) : null), [paddedHex]);
  const currentSourceText = phrase ? resolved?.text ?? "" : text.trim();
  const isPending = Boolean(phrase && text && resolved?.text !== text && !hashError);

  // Track previous valid destination automatically so editing a letter or picking
  // another example immediately illuminates the SHA-256 avalanche diff.
  useEffect(() => {
    if (!active) return;
    if (!paddedHex || !target) {
      if (!phrase && !rawHex) {
        setBaseline(null);
        lastValidRef.current = null;
      }
      return;
    }
    const prev = lastValidRef.current;
    if (prev && prev.hex !== paddedHex) {
      setBaseline(prev);
    }
    lastValidRef.current = { text: currentSourceText, hex: paddedHex };
  }, [active, paddedHex, target, currentSourceText, phrase, rawHex]);

  const bits = useMemo(() => (paddedHex ? hexToBits(paddedHex) : null), [paddedHex]);
  const validSecp256k1 = useMemo(
    () => (paddedHex ? isValidSecp256k1Key(paddedHex) : true),
    [paddedHex],
  );
  const comparison = useMemo(() => {
    if (!paddedHex || !baseline?.hex || baseline.hex === paddedHex) return null;
    return compareHexKeys(baseline.hex, paddedHex);
  }, [baseline, paddedHex]);

  if (!active) return null;

  const switchMode = (nextPhrase) => {
    if (nextPhrase === phrase) return;
    setPhrase(nextPhrase);
    setText("");
    setResolved(null);
    setHashError(false);
    setBaseline(null);
    lastValidRef.current = null;
  };

  const handleRevert = () => {
    if (!baseline) return;
    lastValidRef.current = { text: baseline.text, hex: baseline.hex };
    setBaseline(null);
    if (phrase) {
      setResolved({ text: baseline.text, hex: baseline.hex });
      setHashError(false);
    }
    setText(baseline.text);
    inputRef.current?.focus();
  };

  const handleOneStepExperiment = () => {
    if (phrase) {
      setText(tweakPhraseOneChar(text || PHRASE_EXAMPLES[0]));
    } else {
      setText(incrementHexValue(text || "0"));
    }
  };

  const handleShuffle = () => {
    if (phrase) {
      setText("Voyager " + Math.floor(Math.random() * 10000));
    } else {
      setText(
        Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
          n.toString(16).padStart(2, "0"),
        )
          .join("")
          .toUpperCase(),
      );
    }
  };

  function jump(e) {
    e.preventDefault();
    if (!target || isPending) return;
    onTarget?.(target);
    navigate(buildHierarchyPath(depth, target));
    onClose();
  }

  const jumpVerb = comparison?.scale.level.id === "galaxy" ? "Jumped" : "Moved";
  const baselineLabel = baseline ? formatComparisonLabel(baseline.text, phrase) : "";
  const liveSummary =
    target && bits
      ? [
          `${generateGalaxyName(target.galaxyId)}, Star ${target.starId}, Planet ${target.planetId}, Galaxy #${target.galaxyId.toLocaleString("en-US")}`,
          !validSecp256k1 ? "Outside Bitcoin private key range" : null,
          comparison
            ? `${comparison.flippedBits}/256 bits (${comparison.flippedPercent}%), ${jumpVerb} ${comparison.scale.jumpText}${baselineLabel ? ` vs ${baselineLabel}` : ""}`
            : null,
        ]
          .filter(Boolean)
          .join(". ")
      : hashError
        ? "Hashing requires HTTPS or localhost. Hex lookup is still available."
        : !phrase && text
          ? "Use only digits and letters A–F, up to 64 digits."
          : "";

  return (
    <div className="shade" onClick={onClose}>
      <form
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
              onClick={() => switchMode(!i)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="lookup-lead">
          {phrase
            ? "SHA-256 maps any public text to a coordinate. Change one letter to feel the avalanche."
            : "Enter up to 64 hexadecimal digits. Step by +1 to compare linear hex motion against SHA-256."}{" "}
          Locations appear in your URL and history — never enter secrets or wallet keys.
        </p>
        <div className="entry">
          <input
            key={String(phrase)}
            ref={inputRef}
            autoComplete="off"
            spellCheck="false"
            aria-label={phrase ? "Public text" : "Hex value"}
            placeholder={phrase ? "Try “Hello, universe”" : "0x…"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={phrase ? 256 : 96}
          />
          <button
            type="button"
            className="circle"
            aria-label="Random example"
            title="Random example"
            onClick={handleShuffle}
          >
            <Icon name="shuffle" />
          </button>
        </div>
        <div className="lookup-examples" role="group" aria-label="Public examples">
          {phrase
            ? PHRASE_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="chip"
                  aria-pressed={text === example}
                  onClick={() => setText(example)}
                >
                  {example}
                </button>
              ))
            : HEX_EXAMPLES.map((example) => (
                <button
                  key={example.label}
                  type="button"
                  className="chip"
                  aria-pressed={
                    paddedHex !== "" &&
                    paddedHex === example.value.padStart(64, "0").toUpperCase()
                  }
                  onClick={() => setText(example.value)}
                >
                  {example.label}
                </button>
              ))}
          {target && (
            <button
              type="button"
              className="chip lookup-tweak"
              onClick={handleOneStepExperiment}
              title={
                phrase
                  ? "Change one character to observe the SHA-256 avalanche"
                  : "Increment this 256-bit coordinate by 1"
              }
            >
              {phrase ? "Change 1 letter" : "+1 key"}
            </button>
          )}
        </div>
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveSummary}
        </div>
        <div className={target ? "result lookup-card" : "result lookup-card empty"}>
          {target && bits ? (
            <>
              <div className="lookup-dest">
                <div className="lookup-dest-main">
                  <strong>{generateGalaxyName(target.galaxyId)}</strong>
                  <span>
                    Star {target.starId} · Planet {target.planetId}
                  </span>
                </div>
                <span className="lookup-galaxy-id">
                  Galaxy #{target.galaxyId.toLocaleString("en-US")}
                  {!validSecp256k1 && " · Outside Bitcoin private key range"}
                </span>
              </div>
              <BitFingerprintStrip
                bits={bits}
                diffBits={comparison?.diffBits ?? null}
                flippedBits={comparison?.flippedBits ?? null}
              />
              {comparison ? (
                <div className="lookup-avalanche">
                  <span className="lookup-avalanche-pill">
                    {comparison.flippedBits}/256 bits ({comparison.flippedPercent}%)
                  </span>
                  <span className="lookup-avalanche-text">
                    <strong>
                      {jumpVerb} {comparison.scale.jumpText}
                    </strong>
                    {baselineLabel && <> vs {baselineLabel}</>}
                  </span>
                  <button
                    type="button"
                    className="lookup-revert"
                    onClick={handleRevert}
                    aria-label={`Revert to ${baselineLabel || "previous input"}`}
                  >
                    Revert
                  </button>
                </div>
              ) : (
                <div className="lookup-hint">
                  {phrase
                    ? "Try “Change 1 letter” or edit the text to watch ~half the 256 bits flip."
                    : "Try “+1 key” or pick another landmark to compare cosmic distance."}
                </div>
              )}
              <code className="lookup-hex">{paddedHex}</code>
            </>
          ) : hashError ? (
            "Hashing requires HTTPS or localhost. Hex lookup is still available."
          ) : !phrase && text ? (
            "Use only digits and letters A–F, up to 64 digits."
          ) : (
            "Pick an example above or type any public phrase to map its 256-bit coordinates."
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
          <button type="submit" className="glass" disabled={!target || isPending}>
            Jump
          </button>
          <button
            type="button"
            className="primary"
            disabled={!target || isPending}
            onClick={() =>
              onTrace(target, {
                label: phrase ? currentSourceText.trim() : null,
                hex: paddedHex,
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
