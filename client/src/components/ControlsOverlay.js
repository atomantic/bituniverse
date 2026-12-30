import React from "react";
import Modal from "./Modal";
import { shortcuts } from "./Explorer";

const toolControls = Object.entries(shortcuts).map(([key, [, label]]) => [label, key.toUpperCase()]);

const controls = [
  ["Orbit / zoom", "Drag / pinch or scroll"],
  ["Rotate camera", "Shift + ← ↑ ↓ →"],
  ["Enter selection", "Click / Enter / Space"],
  ["Go up", "Esc / Backspace"],
  ["Previous / next", "←  →"],
  ["Zoom rail (focused)", "← → / Home / End"],
  ["Bit grid (focused)", "← ↑ ↓ → / Space"],
  ["Flip 3D bit (key view)", "Click crystal"],
  ["Random galaxy", "J"],
  ["Focus galaxy core / reset", "M / O"],
  ["Guided tour", "T"],
  ["Pause tour", "Space"],
  ["Step tour", "← → / N / P"],
  ...toolControls,
];

export default function ControlsOverlay({ label, onClose }) {
  return (
    <Modal label={label} onClose={onClose} titleId="controls-title">
      <h2 id="controls-title">Controls</h2>
      {controls.map(([action, keys]) => (
        <div className="line" key={action}>
          {action}
          <kbd>{keys}</kbd>
        </div>
      ))}
    </Modal>
  );
}
