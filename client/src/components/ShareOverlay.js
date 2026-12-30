import React, { useState } from "react";
import Modal from "./Modal";
import { useLocation, useParams, useBasename, prependBasename } from "../utils/router";
import { HIERARCHY_BY_VIEW } from "../utils/keyspaceHierarchy";
import { generateGalaxyName } from "../utils/galaxyNames";

export default function ShareOverlay({ label, onClose, view, destination = 0n }) {
  const [tour, setTour] = useState(false);
  const [message, setMessage] = useState("");
  const { pathname } = useLocation();
  const { galaxyId } = useParams();
  const base = useBasename();
  const galaxy = generateGalaxyName(galaxyId);
  const path = tour
    ? "/galaxy/" + galaxyId + "#tour=" + destination.toString(16).padStart(64, "0")
    : pathname;
  const url = window.location.origin + prependBasename(path, base);
  const scaleName = view === "string" ? HIERARCHY_BY_VIEW[view].name : HIERARCHY_BY_VIEW[view].name.toLowerCase();
  const description = tour
    ? `Travel from ${galaxy} to one 256-bit value in 12 steps.`
    : `Explore ${galaxy} at the ${scaleName} scale in BitUniverse.`;

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied to clipboard");
    } catch {
      setMessage("Clipboard unavailable. Select the link above to copy it.");
    }
  }

  return (
    <Modal label={label} onClose={onClose} titleId="share-title">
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
    </Modal>
  );
}
