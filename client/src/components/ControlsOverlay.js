import React from "react";
import { Icon } from "./Icons";

const controls = [
  ["Orbit / zoom", "Drag / pinch or scroll"],
  ["Rotate camera", "Shift + ← ↑ ↓ →"],
  ["Enter selection", "Click / Enter"],
  ["Go up", "Esc / Backspace"],
  ["Previous / next", "←  →"],
  ["Zoom rail (focused)", "← → / Home / End"],
  ["Bit grid (focused)", "← ↑ ↓ → / Space"],
  ["Flip 3D bit (key view)", "Click crystal"],
  ["Random galaxy", "J"],
  ["Focus core / reset", "M / O"],
  ["Guided tour", "T"],
  ["Pause tour", "Space"],
  ["Find a location", "F"],
  ["Share location", "S"],
  ["History", "H"],
  ["Time calculator", "B"],
  ["Auto-explore", "A"],
  ["Bookmarks", "K"],
  ["Compare scales", "X"],
  ["Location details", "I"],
  ["Show controls", "C"],
];

export default function ControlsOverlay({ isVisible, onClose }) {
  if (!isVisible) return null;
  return (
    <div className="shade" onClick={onClose}>
      <section className="panel" role="dialog" aria-label="Controls" onClick={(e) => e.stopPropagation()}>
        <button className="circle dismiss" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h2>Controls</h2>
        {controls.map(([action, keys]) => (
          <div className="line" key={action}>
            {action}
            <kbd>{keys}</kbd>
          </div>
        ))}
      </section>
    </div>
  );
}
