import React, { useState } from "react";
import { useLocation, useParams, useBasename, prependBasename } from "../utils/router";
import { HIERARCHY_BY_VIEW } from "../utils/keyspaceHierarchy";
import { generateGalaxyName } from "../utils/galaxyNames";
import { Icon } from "./Icons";

export default function ShareOverlay({ active, onClose, view, destination = 0n }) {
  const [tour, setTour] = useState(false);
  const [message, setMessage] = useState("");
  const { pathname } = useLocation();
  const { galaxyId } = useParams();
  const base = useBasename();
  if (!active) return null;

  const galaxy = generateGalaxyName(galaxyId);
  const path = tour
    ? "/galaxy/" + galaxyId + "#tour=" + destination.toString(16).padStart(64, "0")
    : pathname;
  const url = window.location.origin + prependBasename(path, base);
  const description = tour
    ? `Travel from ${galaxy} to one 256-bit value in 12 steps.`
    : `Explore ${galaxy} at the ${HIERARCHY_BY_VIEW[view].name.toLowerCase()} scale in BitUniverse.`;

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied to clipboard");
    } catch {
      setMessage("Clipboard unavailable. Select the link above to copy it.");
    }
  }

  return (
    <div className="shade" onClick={onClose}>
      <section
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="circle dismiss" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
        <div className="kicker">BitUniverse</div>
        <h2 id="share-title">Share your journey</h2>
        <div className="tabs">
          {["This location", "Play a tour"].map((label, i) => (
            <button
              key={label}
              aria-pressed={tour === !!i}
              onClick={() => {
                setTour(!!i);
                setMessage("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <p>{description}</p>
        <code>{url}</code>
        <p>
          {tour
            ? "This link plays the full route and reveals its final value."
            : "Anyone with this link can see these coordinates."}
        </p>
        <div className="actions">
          <button className="primary" onClick={() => copy(url)}>
            Copy link
          </button>
          <button className="glass" onClick={() => copy(description + "\n\n" + url)}>
            Copy with context
          </button>
        </div>
        <p role="status">{message}</p>
      </section>
    </div>
  );
}
